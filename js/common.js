// =====================================================================
// 공통: 저장소(Supabase 또는 체험 모드) · 만다라트 데이터 · 도달도 계산
// =====================================================================
const CFG = window.APP_CONFIG || {};
const DEMO = !CFG.SUPABASE_URL || !CFG.SUPABASE_KEY;

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

const safeStore = (() => {
  const mem = {};
  const get = (area, k) => { try { return window[area].getItem(k); } catch { return mem[area + k] ?? null; } };
  const set = (area, k, v) => { try { window[area].setItem(k, v); } catch { mem[area + k] = v; } };
  const del = (area, k) => { try { window[area].removeItem(k); } catch { delete mem[area + k]; } };
  return { get, set, del };
})();

function toast(msg, kind = '') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.innerHTML = msg;
  box.appendChild(t); setTimeout(() => t.classList.add('out'), 2800); setTimeout(() => t.remove(), 3300);
}

// confirm / prompt 대신 쓰는 화면 안 대화상자 (일부 환경은 confirm·prompt를 막아요)
function ask(message, { input = false, ok = '확인', danger = false, placeholder = '' } = {}) {
  return new Promise((resolve) => {
    const bg = document.createElement('div'); bg.className = 'modal-bg'; bg.style.zIndex = 80;
    bg.innerHTML = `<div class="modal" style="max-width:400px"><p style="margin:0 0 12px;font-weight:600;white-space:pre-wrap">${esc(message)}</p>
      ${input ? `<input class="input" id="askIn" placeholder="${esc(placeholder)}" inputmode="numeric" maxlength="4">` : ''}
      <div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" data-a="0">취소</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="1">${esc(ok)}</button></div></div>`;
    document.body.appendChild(bg);
    const done = (v) => { bg.remove(); resolve(v); };
    bg.querySelector('[data-a="0"]').onclick = () => done(input ? null : false);
    bg.querySelector('[data-a="1"]').onclick = () => done(input ? bg.querySelector('#askIn').value : true);
    bg.onclick = (e) => { if (e.target === bg) done(input ? null : false); };
    const f = bg.querySelector(input ? '#askIn' : '[data-a="1"]'); f && f.focus();
    if (input) bg.querySelector('#askIn').onkeydown = (e) => { if (e.key === 'Enter') done(e.target.value); };
  });
}

const ERR_TEXT = {
  wrong_pin: 'PIN 번호가 맞지 않아요.', pin_format: 'PIN은 숫자 4자리예요.', name_format: '이름은 1~20자로 써 주세요.',
  no_room: '그런 반(방) 코드가 없어요.', room_exists: '이미 있는 방 코드예요. 다른 코드를 써 주세요.',
  wrong_admin: '관리자 코드가 맞지 않아요.', admin_code_short: '관리자 코드는 4자 이상이에요.', no_board: '만다라트를 찾을 수 없어요.',
};
const errText = (e) => { const m = (e && (e.message || e)) + ''; const k = Object.keys(ERR_TEXT).find((x) => m.includes(x)); return k ? ERR_TEXT[k] : '문제가 생겼어요: ' + m; };

// ---------------------------------------------------------------------
// 만다라트 데이터
// ---------------------------------------------------------------------
const SUB_COLORS = ['#FFB4B4', '#FFD39A', '#FFF08A', '#B9EBA8', '#9EE3D6', '#A8D4FF', '#C6B8FF', '#F6B8E6'];
// 실천 칸: 매일 한 번 '오늘 실천' 체크 → log 에 날짜가 쌓이고, target(목표 횟수)에 닿으면 업그레이드
const DEFAULT_TARGET = 21;
const blankNode = () => ({ title: '', detail: '', note: '', target: DEFAULT_TARGET, log: [] });
const fixLeaf = (n) => { n.target = Math.min(365, Math.max(1, parseInt(n.target, 10) || DEFAULT_TARGET)); n.log = [...new Set(Array.isArray(n.log) ? n.log : [])].sort(); delete n.checks; return n; };
function makeEmptyData() {
  return {
    v: 1, mode: { subs: 8, acts: 8 }, goal: '', goalDetail: '',
    subs: Array.from({ length: 8 }, () => ({ ...blankNode(), acts: Array.from({ length: 8 }, blankNode) })),
    journal: [],
    character: null, look: null,
    room: { wall: 'basic', items: {} },
    seen: [],
  };
}
function normalizeData(d) {
  const base = makeEmptyData();
  if (!d || !d.subs) return base;
  const out = Object.assign(base, d);
  out.mode = Object.assign({ subs: 8, acts: 8 }, d.mode);
  out.subs = Array.from({ length: 8 }, (_, i) => {
    const s = Object.assign({ ...blankNode(), acts: [] }, (d.subs || [])[i]);
    fixLeaf(s);
    s.acts = Array.from({ length: 8 }, (_, j) => fixLeaf(Object.assign(blankNode(), (s.acts || [])[j])));
    return s;
  });
  out.journal = d.journal || []; out.seen = d.seen || [];
  out.character = charOf(d.character) ? d.character : null; out.look = d.look || null;
  delete out.equip; delete out.scene;
  out.room = Object.assign({ wall: 'basic', items: {} }, d.room);
  if (!['basic', 'star'].includes(out.room.wall)) out.room.wall = 'basic';
  return out;
}

// 배치: 3×3 블록 안의 자리(0~8, 가운데 4). 4개일 때는 십자 모양.
const POS8 = [0, 1, 2, 3, 5, 6, 7, 8];
const POS4 = [1, 3, 5, 7];
const posList = (n) => (n === 4 ? POS4 : POS8);
function totalCells(m) { return m.acts === 0 ? m.subs + 1 : (m.subs + 1) + m.subs * (m.acts + 1); }

// 가장 안쪽 칸(체크리스트가 붙는 칸) 목록
function leaves(d) {
  const out = [];
  for (let i = 0; i < d.mode.subs; i++) {
    if (d.mode.acts === 0) out.push({ si: i, ai: -1, node: d.subs[i] });
    else for (let j = 0; j < d.mode.acts; j++) out.push({ si: i, ai: j, node: d.subs[i].acts[j] });
  }
  return out;
}
const nodeCount = (n) => (n.title ? n.log.length : 0);
const nodePct = (n) => (n.title ? Math.min(1, n.log.length / n.target) : 0);
const isUpgraded = (n) => !!n.title && n.log.length >= n.target;
function subPct(d, i) {
  if (d.mode.acts === 0) return nodePct(d.subs[i]);
  let done = 0, total = 0;
  for (let j = 0; j < d.mode.acts; j++) { const a = d.subs[i].acts[j]; if (!a.title) continue; total += a.target; done += Math.min(a.log.length, a.target); }
  return total ? done / total : 0;
}
// DB의 calc_progress 와 같은 계산: (각 실천 칸의 min(체크 수, 목표)) 합 ÷ 목표 합
function calcProgress(d) {
  let done = 0, total = 0;
  leaves(d).forEach(({ node }) => { if (!node.title) return; total += node.target; done += Math.min(node.log.length, node.target); });
  return { done, total, percent: total ? Math.round((done * 1000) / total) / 10 : 0 };
}

// ---------------------------------------------------------------------
// 만다라트 격자 그리기 (사용자·관리자 공용)
// ---------------------------------------------------------------------
function gridHTML(d, opt = {}) {
  const { subs, acts } = d.mode;
  const sp = posList(subs);
  const cell = (kind, si, ai, text, color, pct, extra = '') => {
    const ph = { goal: '핵심 목표', sub: '세부 목표', act: '실천 항목' }[kind];
    const fill = pct != null ? `<span class="fill" style="height:${Math.round(pct * 100)}%"></span>` : '';
    const done = pct === 1 ? '<span class="done-badge" title="목표 달성! 업그레이드">⭐</span>' : '';
    return `<button type="button" class="cell ${kind} ${text ? '' : 'empty'} ${extra}" data-kind="${kind}" data-si="${si}" data-ai="${ai}" style="--c:${color}">${fill}<span class="t">${text ? esc(text) : `<i>${ph}</i>`}</span>${done}</button>`;
  };
  const isLeafSub = acts === 0;
  const centerBlock = () => {
    const cells = Array(9).fill('<span class="cell void"></span>');
    cells[4] = cell('goal', -1, -1, d.goal, '#FFFFFF', null, 'core');
    sp.forEach((pos, i) => { cells[pos] = cell('sub', i, -1, d.subs[i].title, SUB_COLORS[i], isLeafSub ? nodePct(d.subs[i]) : subPct(d, i), 'mid'); });
    return `<div class="block center">${cells.join('')}</div>`;
  };
  if (acts === 0) return `<div class="mgrid mini">${centerBlock()}</div>`;
  const ap = posList(acts);
  const blocks = Array(9).fill('<div class="block void"></div>');
  blocks[4] = centerBlock();
  sp.forEach((bpos, i) => {
    const s = d.subs[i];
    const cells = Array(9).fill('<span class="cell void"></span>');
    cells[4] = cell('sub', i, -1, s.title, SUB_COLORS[i], subPct(d, i), 'head');
    ap.forEach((pos, j) => { cells[pos] = cell('act', i, j, s.acts[j].title, SUB_COLORS[i], nodePct(s.acts[j])); });
    blocks[bpos] = `<div class="block">${cells.join('')}</div>`;
  });
  return `<div class="mgrid full s${subs} a${acts}">${blocks.join('')}</div>`;
}

// ---------------------------------------------------------------------
// 저장소: Supabase (실제 배포) 또는 체험 모드(이 브라우저 localStorage)
// ---------------------------------------------------------------------
const Store = DEMO ? makeDemoStore() : makeSupabaseStore();

function makeSupabaseStore() {
  const db = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY);
  const rpc = async (fn, args) => { const { data, error } = await db.rpc(fn, args); if (error) throw error; return data; };
  return {
    demo: false,
    roomInfo: (code) => rpc('room_info', { p_code: code }),
    createRoom: (code, title, admin) => rpc('create_room', { p_code: code, p_title: title, p_admin_code: admin }),
    joinBoard: (room, name, pin) => rpc('join_board', { p_room: room, p_name: name, p_pin: pin }),
    saveBoard: (id, pin, data) => rpc('save_board', { p_id: id, p_pin: pin, p_data: data }),
    adminList: (room, admin) => rpc('admin_list', { p_room: room, p_admin_code: admin }),
    adminBoard: (room, admin, id) => rpc('admin_board', { p_room: room, p_admin_code: admin, p_id: id }),
    adminResetPin: (room, admin, id, pin) => rpc('admin_reset_pin', { p_room: room, p_admin_code: admin, p_id: id, p_new_pin: pin }),
    adminDelete: (room, admin, id) => rpc('admin_delete_board', { p_room: room, p_admin_code: admin, p_id: id }),
    // 실시간 구독: pings 표가 바뀌면 onChange(board_id). 6초 안에 연결 안 되면 폴링으로 대비.
    subscribe(room, onChange, onStatus) {
      let live = false, pollTimer = null;
      const ch = db.channel('pings-' + room)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'pings', filter: 'room_code=eq.' + room },
          (p) => onChange((p.new && p.new.board_id) || (p.old && p.old.board_id)))
        .subscribe((st) => { if (st === 'SUBSCRIBED') { live = true; clearInterval(pollTimer); pollTimer = null; onStatus && onStatus('live'); } });
      const startPoll = () => { if (!pollTimer) { pollTimer = setInterval(() => onChange(null), 2500); onStatus && onStatus('poll'); } };
      setTimeout(() => { if (!live) startPoll(); }, 6000);
      const full = setInterval(() => onChange(null), 15000);
      return () => { db.removeChannel(ch); clearInterval(pollTimer); clearInterval(full); };
    },
  };
}

function makeDemoStore() {
  const KEY = 'mandalart-demo-v3';
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('mandalart-demo') : null;
  const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 'h' + h; };
  const load = () => { try { return JSON.parse(safeStore.get('localStorage', KEY)) || null; } catch { return null; } };
  const save = (db) => safeStore.set('localStorage', KEY, JSON.stringify(db));
  let db = load();
  if (!db) { db = seedDemo(hash); save(db); }
  const wait = (v) => new Promise((r) => setTimeout(() => r(clone(v)), 60));
  const fail = (code) => Promise.reject(new Error(code));
  const reload = () => { db = load() || db; };
  const notify = (id) => { save(db); bc && bc.postMessage({ id }); };
  const checkAdmin = (room, admin) => { reload(); const r = db.rooms[room]; if (!r) throw new Error('no_room'); if (r.admin !== hash(admin)) throw new Error('wrong_admin'); };
  return {
    demo: true,
    async roomInfo(code) { reload(); const r = db.rooms[code]; return r ? wait({ code, title: r.title }) : wait(null); },
    async createRoom(code, title, admin) {
      reload(); if (!/^[A-Za-z0-9_-]{3,20}$/.test(code)) return fail('room code');
      if (admin.length < 4) return fail('admin_code_short'); if (db.rooms[code]) return fail('room_exists');
      db.rooms[code] = { title, admin: hash(admin) }; save(db); return wait({ code, title });
    },
    async joinBoard(room, name, pin) {
      reload(); name = name.trim();
      if (!/^\d{4}$/.test(pin)) return fail('pin_format'); if (!name || name.length > 20) return fail('name_format');
      if (!db.rooms[room]) return fail('no_room');
      let b = Object.values(db.boards).find((x) => x.room === room && x.name === name);
      if (b) { if (b.pin !== hash(pin)) return fail('wrong_pin'); return wait({ id: b.id, name: b.name, data: b.data, created: false }); }
      b = { id: uid(), room, name, pin: hash(pin), data: {}, percent: 0, done: 0, total: 0, journal_count: 0, updated_at: new Date().toISOString() };
      db.boards[b.id] = b; notify(b.id); return wait({ id: b.id, name, data: {}, created: true });
    },
    async saveBoard(id, pin, data) {
      reload(); const b = db.boards[id]; if (!b) return fail('no_board'); if (b.pin !== hash(pin)) return fail('wrong_pin');
      const pr = calcProgress(normalizeData(data));
      Object.assign(b, { data, percent: pr.percent, done: pr.done, total: pr.total, journal_count: (data.journal || []).length, updated_at: new Date().toISOString() });
      notify(id); return wait({ percent: pr.percent, done: pr.done, total: pr.total });
    },
    async adminList(room, admin) {
      try { checkAdmin(room, admin); } catch (e) { return fail(e.message); }
      const list = Object.values(db.boards).filter((b) => b.room === room)
        .map((b) => ({ id: b.id, name: b.name, percent: b.percent, done: b.done, total: b.total, journal_count: b.journal_count, updated_at: b.updated_at, goal: b.data.goal, character: b.data.character, look: b.data.look, today_date: b.data.todayDate, today_count: b.data.todayCount, mode: b.data.mode }))
        .sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name));
      return wait(list);
    },
    async adminBoard(room, admin, id) {
      try { checkAdmin(room, admin); } catch (e) { return fail(e.message); }
      const b = db.boards[id]; if (!b || b.room !== room) return fail('no_board');
      return wait({ id, name: b.name, data: b.data, percent: b.percent, done: b.done, total: b.total, updated_at: b.updated_at });
    },
    async adminResetPin(room, admin, id, pin) {
      try { checkAdmin(room, admin); } catch (e) { return fail(e.message); }
      if (!/^\d{4}$/.test(pin)) return fail('pin_format'); db.boards[id].pin = hash(pin); save(db); return wait({ ok: true });
    },
    async adminDelete(room, admin, id) {
      try { checkAdmin(room, admin); } catch (e) { return fail(e.message); }
      delete db.boards[id]; notify(id); return wait({ ok: true });
    },
    subscribe(room, onChange, onStatus) {
      const h = (e) => onChange(e.data && e.data.id);
      bc && bc.addEventListener('message', h);
      const st = (e) => { if (e.key === KEY) onChange(null); };
      window.addEventListener('storage', st);
      const poll = setInterval(() => onChange(null), 4000);
      onStatus && onStatus('live');
      return () => { bc && bc.removeEventListener('message', h); window.removeEventListener('storage', st); clearInterval(poll); };
    },
  };
}

// 체험 모드 첫 실행 때 넣는 예시 반 (방 코드 demo · 관리자 코드 1234 · 학생 PIN 0000)
function seedDemo(hash) {
  const db = { rooms: { demo: { title: '체험용 우리 반', admin: hash('1234') } }, boards: {} };
  const samples = [
    ['김하늘', '건강한 몸 만들기', 'health', 0.8, 6, 'rabbit'],
    ['이바다', '책 50권 읽기', 'reading', 0.45, 3, 'girl'],
    ['박구름', '수학 실력 올리기', 'study', 0.2, 1, 'dog'],
  ];
  samples.forEach(([name, goal, setId, rate, nj, ch], k) => {
    const d = makeEmptyData(); d.goal = goal; d.character = ch;
    const set = REC_SETS.find((s) => s.id === setId);
    let seed = k * 97 + 13; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    set.subs.forEach(([t, det, acts], i) => {
      d.subs[i].title = t; d.subs[i].detail = det;
      acts.forEach((a, j) => { const n = d.subs[i].acts[j]; n.title = a; n.log = daysBack(Math.round(DEFAULT_TARGET * rate * (0.4 + rnd() * 1.2))); });
    });
    d.journal = Array.from({ length: nj }, (_, i) => ({ id: uid(), date: today(), mood: '😊', sub: i % 8, text: `${goal}을(를) 위해 오늘 ${set.subs[i % 8][2][0]}을(를) 해 봤다. 생각보다 할 만했다!` }));
    const pr = calcProgress(d);
    const unl = new Set(Rewards.unlockedIds(pr.percent, nj));
    d.look = [...unl].filter((x) => /^t\d$/.test(x)).pop() || null;
    ROOM_ITEMS.filter((r) => unl.has('room_' + r.id)).forEach((r) => (d.room.items[r.id] = true));
    d.seen = [...unl]; stampToday(d);
    const id = 'demo' + k;
    db.boards[id] = { id, room: 'demo', name, pin: hash('0000'), data: d, percent: pr.percent, done: pr.done, total: pr.total, journal_count: nj, updated_at: new Date(Date.now() - k * 3600e3).toISOString() };
  });
  return db;
}

// 날짜 도우미 (기기 시간대 기준)
function dateStr(offset = 0) { const d = new Date(); d.setDate(d.getDate() + offset); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
function daysBack(n) { return Array.from({ length: n }, (_, i) => dateStr(-n + i + (n ? 1 : 0))); }
// 관리자 화면용: 오늘 실천한 칸 수
function stampToday(d) { const t = today(); d.todayDate = t; d.todayCount = leaves(d).filter(({ node }) => node.title && node.log.includes(t)).length; }

function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return '방금'; if (s < 3600) return Math.floor(s / 60) + '분 전';
  if (s < 86400) return Math.floor(s / 3600) + '시간 전'; return Math.floor(s / 86400) + '일 전';
}
