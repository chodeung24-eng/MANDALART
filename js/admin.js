// =====================================================================
// 관리자 화면: 실시간 도달도 · 만다라트 계획 열람
// =====================================================================
const ADMIN_KEY = 'mandal-admin';
const A = { mode: 'enter', list: [], open: null, openData: null, sel: null, unsub: null };

(function init() {
  if (DEMO) { $('#demoBar').classList.remove('hidden'); $('#adRoom').value = 'demo'; }
  $$('[data-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  $('#adForm').addEventListener('submit', onLogin);
  $('#outBtn').onclick = () => { safeStore.del('localStorage', ADMIN_KEY); location.reload(); };
  $('#shareBtn').onclick = openShare;
  $('#sort').onchange = renderPeople; $('#search').oninput = renderPeople;
  const saved = JSON.parse(safeStore.get('localStorage', ADMIN_KEY) || 'null');
  if (saved) start(saved.room, saved.code).catch(() => { safeStore.del('localStorage', ADMIN_KEY); $('#login').classList.remove('hidden'); });
  else $('#login').classList.remove('hidden');
})();

function setMode(m) {
  A.mode = m; $$('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  $('#titleWrap').classList.toggle('hidden', m !== 'create');
  $('#adBtn').textContent = m === 'create' ? '방 만들고 들어가기' : '들어가기';
}
async function onLogin(e) {
  e.preventDefault(); const btn = $('#adBtn'); btn.disabled = true;
  const room = $('#adRoom').value.trim(), code = $('#adCode').value;
  try {
    if (A.mode === 'create') {
      if (!/^[A-Za-z0-9_-]{3,20}$/.test(room)) throw new Error('방 코드는 영문·숫자·-·_ 3~20자예요.');
      await Store.createRoom(room, $('#adTitle').value.trim() || room, code); toast('방을 만들었어요 🎉');
    }
    await start(room, code);
  } catch (err) { toast(errText(err)); }
  btn.disabled = false;
}

async function start(room, code) {
  const info = await Store.roomInfo(room); if (!info) throw new Error('no_room');
  A.list = await Store.adminList(room, code);
  Object.assign(A, { room, code, title: info.title });
  safeStore.set('localStorage', ADMIN_KEY, JSON.stringify({ room, code }));
  $('#login').classList.add('hidden'); $('#dash').classList.remove('hidden');
  $('#dTitle').textContent = info.title; $('#dCode').textContent = `· 방 코드 ${room}`;
  renderPeople();
  A.unsub = Store.subscribe(room, onPing, (st) => {
    $('#liveDot').classList.toggle('poll', st !== 'live');
    $('#liveTxt').textContent = st === 'live' ? '실시간 연결됨' : '자동 새로고침 중 (2.5초마다)';
  });
}

let refreshTimer = null; const flashIds = new Set();
function onPing(id) {
  if (id) flashIds.add(id);
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    try {
      const prev = new Map(A.list.map((p) => [p.id, p.updated_at]));
      A.list = await Store.adminList(A.room, A.code);
      A.list.forEach((p) => { if (prev.has(p.id) && prev.get(p.id) !== p.updated_at) flashIds.add(p.id); });
      renderPeople();
      if (A.open && (flashIds.has(A.open) || !id)) loadDetail(A.open, true);
      flashIds.clear();
    } catch (e) { if (String(e.message).includes('wrong_admin')) { toast('관리자 코드가 바뀌었어요.'); safeStore.del('localStorage', ADMIN_KEY); setTimeout(() => location.reload(), 1200); } }
  }, id ? 300 : 0);
}

function renderPeople() {
  const L = A.list;
  $('#stN').textContent = L.length + '명';
  $('#stAvg').textContent = (L.length ? Math.round((L.reduce((s, p) => s + Number(p.percent), 0) / L.length) * 10) / 10 : 0) + '%';
  $('#stToday').textContent = L.filter((p) => p.today_date === today() && Number(p.today_count) > 0).length + '명';
  $('#stJ').textContent = L.reduce((s, p) => s + p.journal_count, 0) + '개';
  const q = $('#search').value.trim(); const sort = $('#sort').value;
  const arr = L.filter((p) => !q || p.name.includes(q)).slice().sort((a, b) =>
    sort === 'pct' ? b.percent - a.percent : sort === 'low' ? a.percent - b.percent :
    sort === 'recent' ? new Date(b.updated_at) - new Date(a.updated_at) : a.name.localeCompare(b.name));
  $('#people').innerHTML = arr.length ? arr.map((p) => {
    const pct = Number(p.percent);
    const tdy = p.today_date === today() ? Number(p.today_count) || 0 : 0;
    return `<button class="card person ${flashIds.has(p.id) ? 'flash' : ''}" data-id="${p.id}">
      <div class="ava">${(() => { const lk = Rewards.look({ character: p.character, look: p.look }, new Set(Rewards.unlockedIds(pct, p.journal_count))); return Rewards.img(lk.thumb, lk.name); })()}</div>
      <div class="info"><div class="row"><b>${esc(p.name)}</b><span class="lv">Lv.${Rewards.level(pct)}</span><span class="grow"></span><b style="color:var(--violet)">${pct}%</b></div>
        <div class="goal">${p.goal ? '⭐ ' + esc(p.goal) : '<i>목표를 아직 안 정했어요</i>'}</div>
        <div class="exp"><i style="width:${pct}%"></i></div>
        <div class="muted" style="font-size:.78rem;margin-top:4px">${tdy ? `<b style="color:var(--mint)">오늘 ${tdy}칸 실천</b>` : '오늘 아직'} · 누적 ${p.done}/${p.total} · 기록 ${p.journal_count}개 · ${timeAgo(p.updated_at)}</div></div></button>`;
  }).join('') : `<div class="card"><p>아직 들어온 학생이 없어요. <b>🔗 학생 접속 주소</b>를 학생들에게 알려 주세요.</p></div>`;
  $$('.person').forEach((c) => (c.onclick = () => openDetail(c.dataset.id)));
}

function openShare() {
  const url = location.href.replace(/admin\.html.*$/, '').replace(/[?#].*$/, '') + 'index.html?room=' + encodeURIComponent(A.room);
  let qrSvg = '';
  try { const qr = qrcode(0, 'M'); qr.addData(url); qr.make(); qrSvg = qr.createSvgTag({ cellSize: 4, margin: 2 }); } catch { qrSvg = ''; }
  $('#modalRoot').innerHTML = `<div class="modal-bg"><div class="modal" style="text-align:center">
    <h2>학생 접속 주소</h2><p class="muted">학생은 이 주소로 들어와 이름과 PIN 4자리를 정해요.</p>
    <div class="qr">${qrSvg}</div>
    <input class="input" value="${esc(url)}" readonly id="shareUrl" style="text-align:center">
    <div class="row" style="margin-top:12px;justify-content:center"><button class="btn primary" id="copyUrl">주소 복사</button><button class="btn" id="mClose">닫기</button></div></div></div>`;
  $('#copyUrl').onclick = async () => { try { await navigator.clipboard.writeText(url); toast('복사했어요'); } catch { $('#shareUrl').select(); } };
  $('#mClose').onclick = () => ($('#modalRoot').innerHTML = '');
}

// ---------------- 학생 한 명 자세히 ----------------
async function openDetail(id) { A.open = id; A.sel = { kind: 'goal', si: -1, ai: -1 }; await loadDetail(id, false); }
async function loadDetail(id, quiet) {
  try { const r = await Store.adminBoard(A.room, A.code, id); A.openData = { ...r, data: normalizeData(r.data) }; renderDetail(); }
  catch (e) { if (!quiet) toast(errText(e)); if (String(e.message).includes('no_board')) closeDetail(); }
}
function closeDetail() { A.open = null; $('#modalRoot').innerHTML = ''; }

function renderDetail() {
  const b = A.openData; const d = b.data; const pct = Number(b.percent);
  const unl = new Set(Rewards.unlockedIds(pct, d.journal.length));
  const scroll = $('.modal') ? $('.modal').scrollTop : 0;
  $('#modalRoot').innerHTML = `<div class="modal-bg" id="mbg"><div class="modal wide">
    <div class="row" style="margin-bottom:10px"><h2 class="grow" style="margin:0">${esc(b.name)} <span class="lv">Lv.${Rewards.level(pct)}</span> <span class="muted" style="font-size:.9rem">${Rewards.title(pct)} · ${timeAgo(b.updated_at)} 업데이트</span></h2>
      <button class="btn sm" id="pinBtn">PIN 다시 정하기</button><button class="btn sm danger" id="delBtn">삭제</button><button class="btn sm" id="mClose">닫기 ✕</button></div>
    <div class="exp" style="height:16px"><i style="width:${pct}%"></i></div>
    <p style="margin:6px 0 14px"><b style="color:var(--violet);font-size:1.3rem">${pct}%</b> <span class="muted">누적 실천 ${b.done}/${b.total}번 · 오늘 ${d.todayDate === today() ? d.todayCount || 0 : 0}칸 실천 · ${totalCells(d.mode)}칸 만다라트 · ${(charOf(d.character) || {}).name || '캐릭터 미선택'} · 기록 ${d.journal.length}개</span></p>
    <div class="detail-grid">
      <div><div class="ro" id="roGrid">${gridHTML(d)}</div>
        ${d.goalDetail ? `<div class="card" style="margin-top:12px"><b>목표를 세운 까닭</b><p style="margin:4px 0 0;white-space:pre-wrap">${esc(d.goalDetail)}</p></div>` : ''}</div>
      <div><div class="card" id="cellInfo"></div>
        <div class="look-big" style="margin-top:12px">${(() => { const lk = Rewards.look(d, unl); return Rewards.img(lk.img, lk.name); })()}</div>
        <div style="margin-top:12px">${Rewards.roomHTML(d, unl)}</div></div>
    </div>
    <h3 style="margin-top:18px">✍️ 서술 기록</h3>
    ${d.journal.length ? [...d.journal].sort((x, y) => (y.date + y.id).localeCompare(x.date + x.id)).map((j) => `<div class="card entry" style="box-shadow:none;border:1.5px solid var(--line)"><div class="meta"><span style="font-size:1.2rem">${j.mood}</span><b>${esc(j.date)}</b>${j.sub >= 0 ? `<span class="tag" style="--c:${SUB_COLORS[j.sub]}">${esc(d.subs[j.sub].title || '세부 목표 ' + (j.sub + 1))}</span>` : '<span class="tag" style="--c:#E7E1FF">전체 목표</span>'}</div><p>${esc(j.text)}</p></div>`).join('') : '<p class="muted">아직 기록이 없어요.</p>'}
  </div></div>`;
  $('.modal').scrollTop = scroll;
  $('#mClose').onclick = closeDetail;
  $('#mbg').onclick = (e) => { if (e.target.id === 'mbg') closeDetail(); };
  $$('#roGrid .cell').forEach((c) => {
    if (A.sel && c.dataset.kind === A.sel.kind && +c.dataset.si === A.sel.si && +c.dataset.ai === A.sel.ai) c.classList.add('sel');
    c.onclick = () => { A.sel = { kind: c.dataset.kind, si: +c.dataset.si, ai: +c.dataset.ai }; renderDetail(); };
  });
  renderCellInfo(d);
  $('#pinBtn').onclick = async () => {
    const p = await ask(`${b.name} 학생의 새 PIN 4자리를 입력하세요.`, { input: true, placeholder: '숫자 4자리' }); if (p == null) return;
    try { await Store.adminResetPin(A.room, A.code, b.id, p.trim()); toast('PIN을 바꿨어요. 학생에게 알려 주세요.'); } catch (e) { toast(errText(e)); }
  };
  $('#delBtn').onclick = async () => {
    if (!(await ask(`${b.name} 학생의 만다라트를 완전히 지울까요? 되돌릴 수 없어요.`, { ok: '삭제', danger: true }))) return;
    try { await Store.adminDelete(A.room, A.code, b.id); closeDetail(); onPing(null); toast('지웠어요'); } catch (e) { toast(errText(e)); }
  };
}
function renderCellInfo(d) {
  const { kind, si, ai } = A.sel; const box = $('#cellInfo');
  if (kind === 'goal') { box.innerHTML = `<span class="kind" style="--c:#E7E1FF">⭐ 핵심 목표</span><h3>${esc(d.goal || '(비어 있음)')}</h3><p class="muted">칸을 누르면 그 칸의 내용과 실천 기록, 서술을 볼 수 있어요.</p>`; return; }
  const n = kind === 'sub' ? d.subs[si] : d.subs[si].acts[ai];
  const isLeaf = kind === 'act' || d.mode.acts === 0;
  const days = Array.from({ length: 28 }, (_, i) => dateStr(i - 27));
  const pc = kind === 'sub' ? subPct(d, si) : nodePct(n);
  box.innerHTML = `<span class="kind" style="--c:${SUB_COLORS[si]}">${kind === 'sub' ? '세부 목표 ' + (si + 1) : '실천 항목'}</span>
    <h3>${esc(n.title || '(비어 있음)')} <span class="muted">${Math.round(pc * 100)}%</span></h3>
    ${n.detail ? `<p style="white-space:pre-wrap;margin:4px 0">${esc(n.detail)}</p>` : ''}
    ${isLeaf ? `<p style="margin:6px 0"><b>${n.log.length}</b> / ${n.target}번 실천 ${isUpgraded(n) ? '<span class="up-badge">⭐ 달성</span>' : ''} ${n.log.includes(today()) ? '· 오늘 ✅' : ''}</p>
      <div class="cal">${days.map((x) => `<span class="${n.log.includes(x) ? 'on' : ''} ${x === today() ? 'today' : ''}" title="${x}"></span>`).join('')}</div>
      <p class="muted" style="font-size:.78rem;margin:4px 0 0">최근 4주 실천 기록</p>` : ''}
    ${kind === 'sub' && d.mode.acts > 0 ? posList(d.mode.acts).map((_, j) => { const a = n.acts[j]; return `<div class="rec-item"><span class="grow">${esc(a.title || '—')}</span><span class="muted">${a.title ? `${a.log.length}/${a.target}${isUpgraded(a) ? ' ⭐' : ''}` : ''}</span></div>`; }).join('') : ''}
    ${n.note ? `<label class="f">느낀 점</label><p style="white-space:pre-wrap;margin:0">${esc(n.note)}</p>` : ''}`;
}
