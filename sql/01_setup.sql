-- =====================================================================
-- 만다라트 성장 일기 · Supabase 설정 (v3: 매일 실천 체크 · 캐릭터 5종 · 이미지 보상) (SQL Editor에 통째로 붙여 넣고 Run)
--  표 3개 · 보안 규칙 · DB 함수 · 실시간 등록
--  원칙: 화면은 "이렇게 바꿨어요"만 보내고, PIN 확인과 도달도 계산은 DB가 합니다.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- 1) 표 ---------------------------------------------------------------
create table if not exists public.rooms (
  code        text primary key check (code ~ '^[A-Za-z0-9_-]{3,20}$'),
  title       text not null check (char_length(title) between 1 and 60),
  admin_hash  text not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.boards (
  id            uuid primary key default gen_random_uuid(),
  room_code     text not null references public.rooms(code) on delete cascade,
  name          text not null check (char_length(name) between 1 and 20),
  pin_hash      text not null,
  data          jsonb not null default '{}'::jsonb
                check (octet_length(data::text) < 300000),
  percent       numeric(5,1) not null default 0,
  checks_done   int not null default 0,
  checks_total  int not null default 0,
  journal_count int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (room_code, name)
);

-- 관리자 화면에 "누가 방금 바뀌었어요"만 알려 주는 표 (이름·내용 없음)
create table if not exists public.pings (
  board_id   uuid primary key references public.boards(id) on delete cascade,
  room_code  text not null references public.rooms(code) on delete cascade,
  updated_at timestamptz not null default now()
);

-- 2) 보안 규칙 (RLS) -----------------------------------------------------
--  rooms · boards : 정책 없음 → 브라우저가 직접 읽거나 쓸 수 없음 (DB 함수로만)
--  pings          : 읽기만 허용 → 실시간 알림용
alter table public.rooms  enable row level security;
alter table public.boards enable row level security;
alter table public.pings  enable row level security;

drop policy if exists pings_read on public.pings;
create policy pings_read on public.pings for select to anon, authenticated using (true);

-- 3) 도달도 계산 -----------------------------------------------------------
--  data.mode.subs : 세부 목표 수 (4 또는 8)
--  data.mode.acts : 세부 목표마다 실천 항목 수 (0 = 미니, 4, 8)
--  가장 안쪽 칸(acts=0이면 세부 목표, 아니면 실천 항목)마다
--    target : 목표 횟수 (1~365)   log : 실천한 날짜 목록 (하루 한 번)
--  도달도 = Σ min(실천 횟수, 목표) ÷ Σ 목표   (제목이 있는 칸만)
create or replace function public.calc_progress(p_data jsonb,
  out done int, out total int)
language plpgsql immutable
set search_path = public
as $$
declare
  n_subs int := least(greatest(coalesce((p_data->'mode'->>'subs')::int, 8), 1), 8);
  n_acts int := least(greatest(coalesce((p_data->'mode'->>'acts')::int, 8), 0), 8);
  leaf jsonb; tgt int; cnt int;
  i int; j int;
begin
  done := 0; total := 0;
  for i in 0 .. n_subs - 1 loop
    for j in 0 .. greatest(n_acts, 1) - 1 loop
      leaf := case when n_acts = 0 then p_data->'subs'->i else p_data->'subs'->i->'acts'->j end;
      continue when leaf is null or coalesce(btrim(leaf->>'title'), '') = '';
      tgt := least(greatest(coalesce(nullif(leaf->>'target', '')::int, 21), 1), 365);
      cnt := case when jsonb_typeof(leaf->'log') = 'array'
                  then (select count(distinct x) from jsonb_array_elements_text(leaf->'log') x) else 0 end;
      total := total + tgt;
      done  := done + least(cnt, tgt);
    end loop;
  end loop;
end $$;

-- 4) 학생(사용자) 함수 -------------------------------------------------------
create or replace function public.room_info(p_code text)
returns json language sql stable security definer
set search_path = public
as $$
  select json_build_object('code', code, 'title', title)
  from rooms where code = p_code;
$$;

create or replace function public.join_board(p_room text, p_name text, p_pin text)
returns json language plpgsql security definer
set search_path = public, extensions
as $$
declare b boards; v_name text := btrim(p_name);
begin
  if p_pin !~ '^[0-9]{4}$' then raise exception 'pin_format'; end if;
  if char_length(v_name) not between 1 and 20 then raise exception 'name_format'; end if;
  if not exists (select 1 from rooms where code = p_room) then raise exception 'no_room'; end if;

  select * into b from boards where room_code = p_room and name = v_name;
  if found then
    if b.pin_hash <> crypt(p_pin, b.pin_hash) then raise exception 'wrong_pin'; end if;
    return json_build_object('id', b.id, 'name', b.name, 'data', b.data, 'created', false);
  end if;

  insert into boards (room_code, name, pin_hash)
  values (p_room, v_name, crypt(p_pin, gen_salt('bf')))
  returning * into b;
  insert into pings (board_id, room_code) values (b.id, p_room);
  return json_build_object('id', b.id, 'name', b.name, 'data', b.data, 'created', true);
end $$;

create or replace function public.save_board(p_id uuid, p_pin text, p_data jsonb)
returns json language plpgsql security definer
set search_path = public, extensions
as $$
declare b boards; d int; t int; pct numeric; jc int;
begin
  select * into b from boards where id = p_id;
  if not found then raise exception 'no_board'; end if;
  if b.pin_hash <> crypt(p_pin, b.pin_hash) then raise exception 'wrong_pin'; end if;

  select done, total into d, t from calc_progress(p_data);
  pct := case when t > 0 then round(d * 100.0 / t, 1) else 0 end;
  jc  := case when jsonb_typeof(p_data->'journal') = 'array'
              then jsonb_array_length(p_data->'journal') else 0 end;

  update boards set data = p_data, percent = pct, checks_done = d, checks_total = t,
         journal_count = jc, updated_at = now()
  where id = p_id;

  insert into pings (board_id, room_code, updated_at) values (p_id, b.room_code, now())
  on conflict (board_id) do update set updated_at = excluded.updated_at;

  return json_build_object('percent', pct, 'done', d, 'total', t);
end $$;

-- 5) 관리자 함수 (관리자 코드가 맞을 때만) -------------------------------------
create or replace function public.create_room(p_code text, p_title text, p_admin_code text)
returns json language plpgsql security definer
set search_path = public, extensions
as $$
begin
  if char_length(p_admin_code) < 4 then raise exception 'admin_code_short'; end if;
  if exists (select 1 from rooms where code = p_code) then raise exception 'room_exists'; end if;
  insert into rooms (code, title, admin_hash)
  values (p_code, btrim(p_title), crypt(p_admin_code, gen_salt('bf')));
  return json_build_object('code', p_code, 'title', btrim(p_title));
end $$;

create or replace function public._check_admin(p_room text, p_admin_code text)
returns void language plpgsql stable security definer
set search_path = public, extensions
as $$
declare h text;
begin
  select admin_hash into h from rooms where code = p_room;
  if h is null then raise exception 'no_room'; end if;
  if h <> crypt(p_admin_code, h) then raise exception 'wrong_admin'; end if;
end $$;

create or replace function public.admin_list(p_room text, p_admin_code text)
returns json language plpgsql stable security definer
set search_path = public
as $$
begin
  perform _check_admin(p_room, p_admin_code);
  return coalesce((
    select json_agg(json_build_object(
      'id', id, 'name', name, 'percent', percent,
      'done', checks_done, 'total', checks_total,
      'journal_count', journal_count, 'updated_at', updated_at,
      'goal', data->>'goal', 'character', data->>'character', 'look', data->>'look',
      'today_date', data->>'todayDate', 'today_count', data->'todayCount', 'mode', data->'mode')
      order by percent desc, name)
    from boards where room_code = p_room), '[]'::json);
end $$;

create or replace function public.admin_board(p_room text, p_admin_code text, p_id uuid)
returns json language plpgsql stable security definer
set search_path = public
as $$
declare r json;
begin
  perform _check_admin(p_room, p_admin_code);
  select json_build_object('id', id, 'name', name, 'data', data, 'percent', percent,
                           'done', checks_done, 'total', checks_total, 'updated_at', updated_at)
    into r from boards where id = p_id and room_code = p_room;
  if r is null then raise exception 'no_board'; end if;
  return r;
end $$;

create or replace function public.admin_reset_pin(p_room text, p_admin_code text,
                                                  p_id uuid, p_new_pin text)
returns json language plpgsql security definer
set search_path = public, extensions
as $$
begin
  perform _check_admin(p_room, p_admin_code);
  if p_new_pin !~ '^[0-9]{4}$' then raise exception 'pin_format'; end if;
  update boards set pin_hash = crypt(p_new_pin, gen_salt('bf'))
  where id = p_id and room_code = p_room;
  return json_build_object('ok', true);
end $$;

create or replace function public.admin_delete_board(p_room text, p_admin_code text, p_id uuid)
returns json language plpgsql security definer
set search_path = public
as $$
begin
  perform _check_admin(p_room, p_admin_code);
  delete from boards where id = p_id and room_code = p_room;
  return json_build_object('ok', true);
end $$;

-- _check_admin 은 브라우저에서 직접 부르지 못하게
revoke execute on function public._check_admin(text, text) from public, anon, authenticated;

-- 6) 실시간 등록 (pings 만) ----------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and tablename = 'pings') then
    alter publication supabase_realtime add table public.pings;
  end if;
end $$;

-- 7) 확인 ------------------------------------------------------------------
select
  (select count(*) from pg_tables where schemaname = 'public'
     and tablename in ('rooms','boards','pings'))                         as "표 수 (기대값 3)",
  (select count(*) from pg_policies where schemaname = 'public')          as "보안 정책 수 (기대값 1)",
  (select count(*) from pg_publication_tables
     where pubname = 'supabase_realtime' and tablename = 'pings')         as "실시간 표 수 (기대값 1)";
