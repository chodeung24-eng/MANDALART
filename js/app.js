// =====================================================================
// 사용자 화면
// =====================================================================
const SESSION_KEY = 'mandal-session';
const MOODS = ['😆', '😊', '🙂', '😐', '😢'];
const SIZE_PRESETS = [
  { subs: 8, acts: 0, name: '미니 9칸', desc: '핵심 목표 + 세부 목표 8개. 세부 목표를 매일 체크' },
  { subs: 4, acts: 4, name: '라이트 25칸', desc: '세부 목표 4개 × 실천 4개' },
  { subs: 4, acts: 8, name: '집중 41칸', desc: '세부 목표 4개 × 실천 8개' },
  { subs: 8, acts: 4, name: '균형 49칸', desc: '세부 목표 8개 × 실천 4개' },
  { subs: 8, acts: 8, name: '정식 81칸', desc: '세부 목표 8개 × 실천 8개' },
];
const S = { tab: 'board', sel: { kind: 'goal', si: -1, ai: -1 }, recSet: 0, newIds: new Set(), onlyTodo: false, editJ: null, jMood: '😊' };

// ---------------- 시작 ----------------
(async function init() {
  if (DEMO) $('#demoBar').classList.remove('hidden');
  $('#loginHero').innerHTML = CHARACTERS.map((c) => `<span class="hero-c">${Rewards.img(`assets/thumb/${c.id}.webp`, c.name)}</span>`).join('');
  const q = new URLSearchParams(location.search);
  $('#lgRoom').value = q.get('room') || (DEMO ? 'demo' : '');
  showRoomTitle();
  $('#lgRoom').addEventListener('change', showRoomTitle);
  $('#loginForm').addEventListener('submit', onLogin);
  $('#logoutBtn').addEventListener('click', logout);
  $$('.tab').forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)));
  const ses = JSON.parse(safeStore.get('sessionStorage', SESSION_KEY) || 'null');
  if (ses) { try { await enter(ses.room, ses.name, ses.pin, false); return; } catch { safeStore.del('sessionStorage', SESSION_KEY); } }
  $('#login').classList.remove('hidden');
})();

async function showRoomTitle() {
  const code = $('#lgRoom').value.trim(); if (!code) return;
  try { const r = await Store.roomInfo(code); $('#roomTitle').textContent = r ? `📌 ${r.title}` : '⚠️ 아직 없는 방 코드예요'; } catch { $('#roomTitle').textContent = ''; }
}
async function onLogin(e) {
  e.preventDefault();
  const btn = $('#lgBtn'); btn.disabled = true;
  try { await enter($('#lgRoom').value.trim(), $('#lgName').value.trim(), $('#lgPin').value.trim(), true); }
  catch (err) { toast(errText(err)); }
  btn.disabled = false;
}
async function enter(room, name, pin, fresh) {
  const r = await Store.joinBoard(room, name, pin);
  Object.assign(S, { room, name: r.name, pin, id: r.id, data: normalizeData(r.data) });
  safeStore.set('sessionStorage', SESSION_KEY, JSON.stringify({ room, name: r.name, pin }));
  const pr = calcProgress(S.data);
  S.prevUnl = new Set(Rewards.unlockedIds(pr.percent, S.data.journal.length));
  $('#login').classList.add('hidden'); $('#main').classList.remove('hidden');
  render();
  if (!S.data.character) openCharModal(true);
  else if (r.created || (fresh && !S.data.goal)) openSizeModal(true);
}
function logout() { safeStore.del('sessionStorage', SESSION_KEY); location.href = location.pathname + '?room=' + encodeURIComponent(S.room || ''); }

// ---------------- 저장 ----------------
let saveTimer = null;
function changed({ grid = true, editor = false, top = true } = {}) {
  if (grid && S.tab === 'board') renderGrid();
  if (editor && S.tab === 'board') renderEditor();
  if (top) renderTop();
  checkUnlocks();
  $('#saveSt').textContent = '저장 중…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(doSave, 700);
}
async function doSave() {
  try {
    stampToday(S.data);
    const r = await Store.saveBoard(S.id, S.pin, S.data);
    $('#saveSt').textContent = '저장됨 ✓ ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    S.serverPct = r.percent;
  } catch (e) {
    $('#saveSt').innerHTML = `<span style="color:#C0392B">저장 실패 · ${esc(errText(e))}</span>`;
    if (String(e.message).includes('wrong_pin')) { toast('PIN이 바뀌었어요. 다시 들어와 주세요.'); setTimeout(logout, 1500); }
    else setTimeout(doSave, 4000);
  }
}
window.addEventListener('beforeunload', (e) => { if (saveTimer && $('#saveSt').textContent.startsWith('저장 중')) { doSave(); e.preventDefault(); } });

// ---------------- 보상 알림 ----------------
function checkUnlocks() {
  const pr = calcProgress(S.data);
  const now = new Set(Rewards.unlockedIds(pr.percent, S.data.journal.length));
  const fresh = [...now].filter((id) => !S.prevUnl.has(id) && !S.data.seen.includes(id));
  if (fresh.length) {
    const rs = fresh.map(rewardInfo);
    fresh.forEach((id) => { S.newIds.add(id); S.data.seen.push(id); });
    const newTier = fresh.filter((id) => /^t\d$/.test(id)).pop();
    if (newTier) S.data.look = newTier; // 새로 받은 모습을 바로 보여 주기
    fresh.filter((id) => id.startsWith('room_')).forEach((id) => (S.data.room.items[id.slice(5)] = true));
    toast(`<div class="reward-toast">${rs.slice(0, 4).map((r) => `<img src="${r.thumb}" alt="">`).join('')}<span>🎁 새 보상${rs.length > 1 ? ' ' + rs.length + '개' : ''}! <b>${esc(rs.map((r) => r.name).join(', '))}</b><br><small>캐릭터 · 방 탭에서 확인해 보세요</small></span></div>`, 'gold');
    confetti();
  }
  if (Rewards.level(pr.percent) > Rewards.level(S.lastPct ?? pr.percent)) toast(`⭐ 레벨 업! Lv.${Rewards.level(pr.percent)} ${Rewards.title(pr.percent)}`, 'gold');
  S.lastPct = pr.percent; S.prevUnl = now;
}
function confetti() {
  const colors = ['#6B5BD3', '#F07C8C', '#F7C948', '#58C08D', '#5B8DEF'];
  for (let i = 0; i < 40; i++) {
    const c = document.createElement('i'); c.className = 'confetti';
    c.style.left = Math.random() * 100 + 'vw'; c.style.background = colors[i % colors.length];
    c.style.animationDuration = 1.6 + Math.random() * 1.6 + 's'; c.style.animationDelay = Math.random() * .4 + 's';
    document.body.appendChild(c); setTimeout(() => c.remove(), 3800);
  }
}

// ---------------- 그리기 ----------------
function render() { renderTop(); renderTab(); }
function setTab(t) { S.tab = t; $$('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === t)); renderTab(); }
function renderTop() {
  const pr = calcProgress(S.data); const jc = S.data.journal.length;
  const lk = Rewards.look(S.data, new Set(Rewards.unlockedIds(pr.percent, jc)));
  $('#topAva').innerHTML = Rewards.img(lk.thumb, lk.name);
  $('#topName').textContent = S.name;
  $('#topLv').textContent = 'Lv.' + Rewards.level(pr.percent);
  $('#topTitle').textContent = Rewards.title(pr.percent);
  $('#topExp').style.width = pr.percent + '%';
  $('#topPct').textContent = pr.percent + '%';
  const nx = Rewards.next(pr.percent, S.data.character); const t = today();
  const todayN = leaves(S.data).filter(({ node }) => node.title && node.log.includes(t)).length;
  $('#topCount').textContent = `오늘 실천 ${todayN}칸 · 누적 ${pr.done}/${pr.total}` + (nx ? ` · 다음 보상 ${nx.name} ${nx.need}%` : ' · 모든 보상 획득!');
}
function renderTab() {
  const v = $('#view');
  if (S.tab === 'board') { v.innerHTML = boardTabHTML(); renderGrid(); renderEditor(); }
  if (S.tab === 'checks') renderChecksTab();
  if (S.tab === 'journal') renderJournalTab();
  if (S.tab === 'reward') renderRewardTab();
}

// ================= 만다라트 탭 =================
function boardTabHTML() {
  const m = S.data.mode; const p = SIZE_PRESETS.find((x) => x.subs === m.subs && x.acts === m.acts);
  return `<div class="board-wrap">
    <div class="card">
      <div class="row" style="margin-bottom:10px">
        <h2 class="grow" style="margin:0">내 만다라트 <span class="muted">· ${esc(p ? p.name : totalCells(m) + '칸')}</span></h2>
        <button class="btn sm" id="sizeBtn">📐 크기 바꾸기</button>
        <button class="btn sm" id="recAllBtn">💡 추천으로 채우기</button>
      </div>
      <div id="grid"></div>
      <p class="muted" style="margin:10px 0 0;text-align:center">칸을 누르면 오른쪽에서 내용과 체크리스트를 고칠 수 있어요. 칸의 색이 차오를수록 그 칸의 체크가 많이 된 거예요.</p>
    </div>
    <aside class="card editor" id="editor"></aside>
  </div>`;
}
function renderGrid() {
  const g = $('#grid'); if (!g) return;
  g.innerHTML = gridHTML(S.data);
  const { kind, si, ai } = S.sel;
  $$('.cell', g).forEach((c) => {
    if (c.dataset.kind === kind && +c.dataset.si === si && +c.dataset.ai === ai) c.classList.add('sel');
    c.onclick = () => { S.sel = { kind: c.dataset.kind, si: +c.dataset.si, ai: +c.dataset.ai }; S.recSet = 0; renderGrid(); renderEditor(); if (innerWidth < 900) $('#editor').scrollIntoView({ behavior: 'smooth' }); };
  });
  $('#sizeBtn') && ($('#sizeBtn').onclick = () => openSizeModal(false));
  $('#recAllBtn') && ($('#recAllBtn').onclick = () => { S.sel = { kind: 'goal', si: -1, ai: -1 }; renderGrid(); renderEditor(); setTimeout(() => $('#recFillAll') && $('#recFillAll').scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); });
}

function selNode() {
  const { kind, si, ai } = S.sel;
  if (kind === 'sub') return S.data.subs[si];
  if (kind === 'act') return S.data.subs[si].acts[ai];
  return null;
}
function renderEditor() {
  const ed = $('#editor'); if (!ed) return;
  const { kind, si, ai } = S.sel; const d = S.data; const m = d.mode;
  let h = '';
  if (kind === 'goal') {
    h += `<span class="kind" style="--c:#E7E1FF">⭐ 핵심 목표</span>
      <input class="input" id="edTitle" maxlength="40" value="${esc(d.goal)}" placeholder="예: 건강한 6학년 보내기">
      <label class="f">이 목표를 세운 까닭 (자유롭게 써요)</label>
      <textarea class="input" id="edDetail" placeholder="왜 이 목표가 나에게 중요한가요?">${esc(d.goalDetail)}</textarea>
      ${goalRecHTML()}`;
  } else {
    const n = selNode(); const color = SUB_COLORS[si];
    const isLeaf = kind === 'act' || m.acts === 0;
    const label = kind === 'sub' ? `세부 목표 ${si + 1}` : `실천 항목 · ${esc(d.subs[si].title || '세부 목표 ' + (si + 1))}`;
    h += `<span class="kind" style="--c:${color}">${label}</span>
      <input class="input" id="edTitle" maxlength="40" value="${esc(n.title)}" placeholder="${kind === 'sub' ? '예: 꾸준한 운동' : '예: 줄넘기 100개'}">
      <label class="f">자세한 내용</label>
      <textarea class="input" id="edDetail" placeholder="언제, 어디서, 어떻게 할까요?">${esc(n.detail)}</textarea>`;
    if (kind === 'sub' && m.acts > 0) {
      h += `<label class="f">실천 항목 (${m.acts}개)</label>`;
      posList(m.acts).forEach((_, j) => {
        const a = n.acts[j]; const pc = nodePct(a);
        h += `<div class="rec-item" style="cursor:pointer" data-goact="${j}"><span class="grow">${a.title ? esc(a.title) : '<i class="muted">비어 있음</i>'}<small>${a.title ? `실천 ${a.log.length}/${a.target}번${isUpgraded(a) ? ' · ⭐ 달성' : ''}${a.log.includes(today()) ? ' · 오늘 ✅' : ''}` : ''}</small></span><div class="mini-bar" style="width:70px;--c:${color}"><i style="width:${pc * 100}%"></i></div></div>`;
      });
      h += actRecHTML(si);
    }
    if (isLeaf) h += dailyHTML(n);
    h += `<label class="f">실천하며 느낀 점 (서술)</label>
      <textarea class="input" id="edNote" placeholder="해 보니 어땠나요? 어려웠던 점, 뿌듯했던 점을 적어요.">${esc(n.note)}</textarea>
      <div class="row" style="margin-top:12px"><span class="grow"></span><button class="btn sm danger" id="clearCell">이 칸 비우기</button></div>`;
  }
  ed.innerHTML = h;
  bindEditor();
}

// 매일 실천 체크 (하루 한 번) + 목표 횟수
function dailyHTML(n) {
  const t = today(); const did = n.log.includes(t); const cnt = n.log.length; const pc = Math.min(1, cnt / n.target);
  const days = Array.from({ length: 28 }, (_, i) => dateStr(i - 27));
  return `<div class="daily">
    <label class="f">매일 실천 체크 · 목표 횟수를 채우면 업그레이드!</label>
    <button class="today-btn ${did ? 'on' : ''}" id="todayBtn" ${n.title ? '' : 'disabled'}>${!n.title ? '먼저 이름을 써 주세요' : did ? '✅ 오늘 실천 완료! <small>(다시 누르면 취소)</small>' : '오늘 실천했어요 👆'}</button>
    <div class="row" style="margin-top:10px"><b class="cnt">${cnt}</b><span class="muted">/</span>
      <input type="number" class="input" id="tgt" min="1" max="365" value="${n.target}" style="width:80px;padding:6px 8px"><span class="muted">번</span>
      <span class="grow"></span>${isUpgraded(n) ? '<span class="up-badge">⭐ 업그레이드 달성</span>' : `<span class="muted">${Math.max(0, n.target - cnt)}번 남음</span>`}</div>
    <div class="mini-bar" style="margin-top:8px;height:10px;--c:var(--violet)"><i style="width:${pc * 100}%"></i></div>
    <div class="row" style="margin-top:8px"><span class="muted" style="font-size:.8rem">목표 횟수:</span>${TARGET_PRESETS.map((x) => `<button class="chip ${x === n.target ? 'on' : ''}" data-tg="${x}">${x}</button>`).join('')}</div>
    <div class="cal" title="최근 4주">${days.map((d) => `<span class="${n.log.includes(d) ? 'on' : ''} ${d === t ? 'today' : ''}" title="${d}"></span>`).join('')}</div>
    <p class="muted" style="font-size:.78rem;margin:4px 0 0">최근 4주 실천 기록 · 오늘은 테두리 칸</p>
  </div>`;
}
function toggleToday(n) {
  if (!n.title) return false;
  const t = today(); const was = isUpgraded(n);
  if (n.log.includes(t)) n.log = n.log.filter((x) => x !== t);
  else { n.log.push(t); n.log.sort(); }
  if (!was && isUpgraded(n)) { toast(`⭐ 업그레이드! "${esc(n.title)}" ${n.target}번 달성`, 'gold'); confetti(); }
  return n.log.includes(t);
}

function goalRecHTML() {
  const sets = Recommend.setsForGoal(S.data.goal);
  const set = sets[Math.min(S.recSet, sets.length - 1)];
  const n = S.data.mode.subs;
  return `<div class="rec-box">
    <h4>💡 목표에 맞는 세부 목표 추천</h4>
    <div class="row" style="margin-bottom:6px">${sets.map((s, i) => `<button class="chip ${s === set ? 'on' : ''}" data-recset="${i}">${s.icon} ${s.label}</button>`).join('')}</div>
    ${S.data.goal ? '' : '<p class="muted" style="margin:0 0 6px">핵심 목표를 쓰면 더 잘 맞는 추천이 나와요.</p>'}
    ${set.subs.map(([t, det], i) => `<div class="rec-item"><span class="grow">${esc(t)}<small>${esc(det)}</small></span><button class="btn sm" data-putsub="${i}">넣기</button></div>`).join('')}
    <label class="row ${S.data.mode.acts ? '' : 'hidden'}" style="margin-top:8px;font-size:.88rem"><input type="checkbox" id="recWithActs" checked> 실천 항목까지 함께 채우기</label>
    <button class="btn primary" style="width:100%;margin-top:8px" id="recFillAll">빈칸에 ${n}개 모두 채우기</button>
  </div>`;
}
function actRecHTML(si) {
  const recs = Recommend.actsForSub(S.data.subs[si].title, S.data.goal);
  return `<div class="rec-box"><h4>💡 추천 실천 항목 ${S.data.subs[si].title ? `· "${esc(S.data.subs[si].title)}"` : ''}</h4>
    ${S.data.subs[si].title ? '' : '<p class="muted" style="margin:0 0 6px">세부 목표 이름을 쓰면 더 잘 맞는 추천이 나와요.</p>'}
    ${recs.map((r, i) => `<div class="rec-item"><span class="grow">${esc(r.title)}</span><button class="btn sm" data-putact="${i}">넣기</button></div>`).join('')}
    <button class="btn primary" style="width:100%;margin-top:8px" id="recFillActs">빈칸 모두 채우기</button></div>`;
}
function bindEditor() {
  const ed = $('#editor'); const d = S.data; const { kind, si } = S.sel; const n = selNode();
  const t = $('#edTitle', ed), de = $('#edDetail', ed), no = $('#edNote', ed);
  t.oninput = () => { if (kind === 'goal') d.goal = t.value; else n.title = t.value; changed({ top: false }); };
  t.onchange = () => { if (kind !== 'act') renderEditor(); }; // 추천 다시 계산
  de.oninput = () => { if (kind === 'goal') d.goalDetail = de.value; else n.detail = de.value; changed({ grid: false, top: false }); };
  if (no) no.oninput = () => { n.note = no.value; changed({ grid: false, top: false }); };
  // 매일 실천
  if ($('#todayBtn', ed)) $('#todayBtn', ed).onclick = () => { toggleToday(n); changed({ editor: true }); };
  if ($('#tgt', ed)) $('#tgt', ed).onchange = (e) => { n.target = Math.min(365, Math.max(1, parseInt(e.target.value, 10) || DEFAULT_TARGET)); changed({ editor: true }); };
  $$('[data-tg]', ed).forEach((b) => (b.onclick = () => { n.target = +b.dataset.tg; changed({ editor: true }); }));
  // 추천
  $$('[data-recset]', ed).forEach((b) => (b.onclick = () => { S.recSet = +b.dataset.recset; renderEditor(); }));
  const curSet = () => { const sets = Recommend.setsForGoal(d.goal); return sets[Math.min(S.recSet, sets.length - 1)]; };
  const putSub = (i, s, withActs) => {
    const [title, detail, acts] = s; const tgt = d.subs[i]; tgt.title = title; tgt.detail = detail;
    if (withActs) {
      if (d.mode.acts > 0) acts.forEach((a, j) => { const x = tgt.acts[j]; if (!x.title) x.title = a; });
    }
  };
  $$('[data-putsub]', ed).forEach((b) => (b.onclick = () => {
    const idx = [...Array(d.mode.subs).keys()].find((i) => !d.subs[i].title);
    if (idx == null) return toast('빈 세부 목표 칸이 없어요. 칸을 눌러 직접 바꿔 주세요.');
    putSub(idx, curSet().subs[+b.dataset.putsub], $('#recWithActs').checked && d.mode.acts > 0); toast(`세부 목표 ${idx + 1}에 넣었어요`); changed({ editor: true });
  }));
  if ($('#recFillAll', ed)) $('#recFillAll', ed).onclick = () => {
    const set = curSet(); let k = 0; const used = new Set(d.subs.slice(0, d.mode.subs).map((s) => s.title));
    const pool = set.subs.filter(([tt]) => !used.has(tt));
    for (let i = 0; i < d.mode.subs; i++) if (!d.subs[i].title && pool[k]) putSub(i, pool[k++], $('#recWithActs').checked);
    toast(k ? `세부 목표 ${k}개를 채웠어요 ✨` : '빈칸이 없어요'); changed({ editor: true });
  };
  $$('[data-goact]', ed).forEach((r) => (r.onclick = () => { S.sel = { kind: 'act', si, ai: +r.dataset.goact }; renderGrid(); renderEditor(); }));
  const recs = () => Recommend.actsForSub(d.subs[si].title, d.goal);
  $$('[data-putact]', ed).forEach((b) => (b.onclick = () => {
    const j = [...Array(d.mode.acts).keys()].find((x) => !n.acts[x].title);
    if (j == null) return toast('빈 실천 항목 칸이 없어요.');
    n.acts[j].title = recs()[+b.dataset.putact].title; changed({ editor: true });
  }));
  if ($('#recFillActs', ed)) $('#recFillActs', ed).onclick = () => {
    const have = new Set(n.acts.map((a) => a.title)); const pool = recs().filter((r) => !have.has(r.title)); let k = 0;
    for (let j = 0; j < d.mode.acts; j++) if (!n.acts[j].title && pool[k]) { n.acts[j].title = pool[k++].title; }
    toast(k ? `실천 항목 ${k}개를 채웠어요 ✨` : '빈칸이 없어요'); changed({ editor: true });
  };
  if ($('#clearCell', ed)) $('#clearCell', ed).onclick = async () => {
    if (kind === 'goal') return;
    if (!(await ask('이 칸의 제목·내용·실천 기록을 비울까요?', { ok: '비우기', danger: true }))) return;
    const keepActs = n.acts;
    Object.assign(n, blankNode()); if (keepActs) n.acts = keepActs;
    if (kind === 'sub' && d.mode.acts > 0 && (await ask('실천 항목들도 함께 비울까요?', { ok: '함께 비우기', danger: true }))) n.acts = Array.from({ length: 8 }, blankNode);
    changed({ editor: true });
  };
}

// 크기 고르기
function openSizeModal(first) {
  const m = S.data.mode;
  const root = $('#modalRoot');
  root.innerHTML = `<div class="modal-bg"><div class="modal">
    <h2>${first ? '어떤 크기로 시작할까요?' : '만다라트 크기 바꾸기'}</h2>
    <p class="muted">처음엔 작게 시작해도 좋아요. 나중에 크기를 바꿔도 써 둔 내용은 지워지지 않고 숨겨 둬요.</p>
    <div class="size-opts">${SIZE_PRESETS.map((p, i) => `<button class="size-opt ${p.subs === m.subs && p.acts === m.acts ? 'on' : ''}" data-i="${i}"><b>${p.name}</b><small>${p.desc}</small></button>`).join('')}</div>
    <div class="row"><span class="grow"></span><button class="btn" id="mClose">${first ? '81칸으로 시작' : '닫기'}</button></div>
  </div></div>`;
  $$('.size-opt', root).forEach((b) => (b.onclick = () => {
    const p = SIZE_PRESETS[+b.dataset.i]; S.data.mode = { subs: p.subs, acts: p.acts };
    S.sel = { kind: 'goal', si: -1, ai: -1 }; root.innerHTML = ''; renderTab(); changed({ grid: false });
    toast(`${p.name}로 바꿨어요`);
  }));
  $('#mClose').onclick = () => { root.innerHTML = ''; };
}

// ================= 체크리스트 탭 (오늘의 실천) =================
function streak(log) {
  let n = 0; let off = log.includes(today()) ? 0 : -1;
  while (log.includes(dateStr(off))) { n++; off--; }
  return n;
}
function renderChecksTab() {
  const d = S.data; const v = $('#view'); const m = d.mode; const t = today();
  const all = leaves(d).filter(({ node }) => node.title);
  const doneToday = all.filter(({ node }) => node.log.includes(t)).length;
  let h = `<div class="card today-sum"><div class="grow"><h2 style="margin:0">오늘의 체크리스트 <span class="muted" style="font-size:.9rem">${t}</span></h2>
      <p class="muted" style="margin:2px 0 0">매일 실천하고 체크해요. 칸마다 목표 횟수를 채우면 ⭐ 업그레이드!</p></div>
      <div class="big-num">${doneToday}<small>/${all.length}</small></div></div>
    <div class="row" style="margin:12px 0"><span class="grow"></span><label class="row" style="font-size:.9rem"><input type="checkbox" id="onlyTodo" ${S.onlyTodo ? 'checked' : ''}> 오늘 아직 안 한 것만</label></div>`;
  let any = false;
  for (let i = 0; i < m.subs; i++) {
    const s = d.subs[i]; const pc = subPct(d, i);
    const lv = (m.acts === 0 ? [{ node: s, ai: -1 }] : [...Array(m.acts).keys()].map((j) => ({ node: s.acts[j], ai: j })))
      .filter(({ node }) => node.title).filter(({ node }) => !S.onlyTodo || !node.log.includes(t));
    if (!lv.length && !(s.title && !S.onlyTodo)) continue;
    any = true;
    h += `<div class="card cl-group" style="--c:${SUB_COLORS[i]}"><h3>${esc(s.title || '세부 목표 ' + (i + 1))}<span class="grow"></span><span class="muted">${Math.round(pc * 100)}%</span></h3>
      <div class="mini-bar" style="--c:${SUB_COLORS[i]}"><i style="width:${pc * 100}%"></i></div>
      ${lv.map(({ node, ai }) => { const did = node.log.includes(t); const st = streak(node.log); return `
        <div class="daily-row ${did ? 'did' : ''}">
          <button class="day-check" data-day="${i},${ai}" aria-label="오늘 실천 체크">${did ? '✓' : ''}</button>
          <div class="grow"><b>${esc(node.title)}</b>${isUpgraded(node) ? ' <span class="up-badge">⭐ 달성</span>' : ''}
            <div class="mini-bar" style="margin-top:4px;--c:${SUB_COLORS[i]}"><i style="width:${Math.min(1, node.log.length / node.target) * 100}%"></i></div>
            <small class="muted">${node.log.length}/${node.target}번${st > 1 ? ` · 🔥 ${st}일 연속` : ''}</small></div>
          <button class="btn sm ghost" data-edit="${i},${ai}">편집</button></div>`; }).join('') || '<p class="muted" style="margin:6px 0 0">실천 항목에 이름을 쓰면 여기에 나와요.</p>'}</div>`;
  }
  if (!any) h += `<div class="card"><p>${S.onlyTodo && all.length ? '🎉 오늘 할 일을 모두 했어요!' : '아직 실천 항목이 없어요. 만다라트 탭에서 목표를 채우거나 <b>💡 추천으로 채우기</b>를 눌러 보세요.'}</p></div>`;
  v.innerHTML = h;
  $('#onlyTodo').onchange = (e) => { S.onlyTodo = e.target.checked; renderChecksTab(); };
  $$('[data-day]', v).forEach((b) => (b.onclick = () => {
    const [i, ai] = b.dataset.day.split(',').map(Number);
    toggleToday(ai < 0 ? d.subs[i] : d.subs[i].acts[ai]); changed({ grid: false });
    setTimeout(renderChecksTab, S.onlyTodo ? 350 : 0);
  }));
  $$('[data-edit]', v).forEach((b) => (b.onclick = () => { const [i, ai] = b.dataset.edit.split(',').map(Number); S.sel = ai < 0 ? { kind: 'sub', si: i, ai: -1 } : { kind: 'act', si: i, ai }; setTab('board'); }));
}

// ================= 기록 탭 =================
function renderJournalTab() {
  const d = S.data; const v = $('#view'); const e = S.editJ ? d.journal.find((x) => x.id === S.editJ) : null;
  const subOpts = [...Array(d.mode.subs).keys()].map((i) => `<option value="${i}" ${e && e.sub === i ? 'selected' : ''}>${esc(d.subs[i].title || '세부 목표 ' + (i + 1))}</option>`).join('');
  const mood = e ? e.mood : S.jMood;
  const prompts = ['오늘 목표를 위해 무엇을 했나요?', '어려웠던 점과 이겨 낸 방법은?', '다음에는 어떻게 해 볼까요?', '나에게 해 주고 싶은 칭찬 한마디'];
  v.innerHTML = `<div class="journal-grid">
    <div class="card">
      <h2>${e ? '기록 고치기' : '오늘의 성장 기록'}</h2>
      <label class="f">날짜</label><input type="date" class="input" id="jDate" value="${e ? e.date : today()}">
      <label class="f">어떤 목표에 대한 기록인가요?</label>
      <select class="input" id="jSub"><option value="-1">전체 목표: ${esc(d.goal || '핵심 목표')}</option>${subOpts}</select>
      <label class="f">기분</label><div class="moods">${MOODS.map((m) => `<button type="button" class="${m === mood ? 'on' : ''}" data-mood="${m}">${m}</button>`).join('')}</div>
      <label class="f">자유롭게 써요</label>
      <div class="row" style="margin-bottom:6px">${prompts.map((p) => `<button class="chip" data-prompt="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <textarea class="input" id="jText" rows="7" maxlength="2000" placeholder="오늘 한 일, 느낀 점, 다짐을 써 보세요.">${e ? esc(e.text) : ''}</textarea>
      <div class="row" style="margin-top:10px"><span class="muted grow" id="jLen"></span>${e ? '<button class="btn" id="jCancel">취소</button>' : ''}<button class="btn primary" id="jSave">${e ? '고치기' : '기록 남기기'}</button></div>
      <p class="muted" style="margin-top:10px">기록 1개 · 3개 · 5개 · 10개를 남기면 특별 보상이 열려요.</p>
    </div>
    <div>${d.journal.length ? [...d.journal].sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).map((j) => `
      <div class="card entry"><div class="meta"><span style="font-size:1.3rem">${j.mood}</span><b>${esc(j.date)}</b>${j.sub >= 0 ? `<span class="tag" style="--c:${SUB_COLORS[j.sub]}">${esc(d.subs[j.sub].title || '세부 목표 ' + (j.sub + 1))}</span>` : '<span class="tag" style="--c:#E7E1FF">전체 목표</span>'}<span class="grow"></span><button class="btn sm ghost" data-je="${j.id}">고치기</button><button class="x" data-jd="${j.id}" title="지우기">×</button></div><p>${esc(j.text)}</p></div>`).join('') : '<div class="card"><p class="muted">아직 기록이 없어요. 첫 기록을 남기면 🪶 깃펜 책상이 생겨요!</p></div>'}</div>
  </div>`;
  const ta = $('#jText'); const len = () => ($('#jLen').textContent = ta.value.length + '자'); ta.oninput = len; len();
  $$('[data-mood]', v).forEach((b) => (b.onclick = () => { S.jMood = b.dataset.mood; $$('[data-mood]', v).forEach((x) => x.classList.toggle('on', x === b)); }));
  $$('[data-prompt]', v).forEach((b) => (b.onclick = () => { ta.value += (ta.value ? '\n' : '') + b.dataset.prompt + '\n'; ta.focus(); len(); }));
  $('#jSave').onclick = () => {
    const text = ta.value.trim(); if (!text) return toast('내용을 써 주세요.');
    const mood = ($('[data-mood].on', v) || {}).dataset?.mood || '😊';
    const rec = { date: $('#jDate').value || today(), sub: +$('#jSub').value, mood, text };
    if (e) Object.assign(e, rec); else d.journal.push({ id: uid(), ...rec });
    S.editJ = null; toast(e ? '기록을 고쳤어요' : '기록을 남겼어요 ✍️'); changed({ grid: false }); renderJournalTab();
  };
  if ($('#jCancel')) $('#jCancel').onclick = () => { S.editJ = null; renderJournalTab(); };
  $$('[data-je]', v).forEach((b) => (b.onclick = () => { S.editJ = b.dataset.je; renderJournalTab(); scrollTo({ top: 0, behavior: 'smooth' }); }));
  $$('[data-jd]', v).forEach((b) => (b.onclick = async () => { if (!(await ask('이 기록을 지울까요?', { ok: '지우기', danger: true }))) return; d.journal = d.journal.filter((x) => x.id !== b.dataset.jd); changed({ grid: false }); renderJournalTab(); }));
}

// ================= 캐릭터 고르기 =================
function openCharModal(first) {
  const root = $('#modalRoot'); const cur = S.data.character;
  root.innerHTML = `<div class="modal-bg"><div class="modal" style="width:min(720px,100%)">
    <h2>${first ? '함께할 캐릭터를 골라요' : '캐릭터 바꾸기'}</h2>
    <p class="muted">${first ? '목표에 가까워질수록 캐릭터가 보상을 받아요. 나중에 바꿔도 돼요.' : '바꿔도 지금까지 모은 보상은 그대로 이어져요. (같은 단계의 보상으로 바뀌어요)'}</p>
    <div class="char-pick">${CHARACTERS.map((c) => `<button class="char-opt ${c.id === cur ? 'on' : ''}" data-ch="${c.id}">${Rewards.img(c.file, c.name, 'char-img')}<b>${c.name}</b><small>${c.kind === 'animal' ? '간식 · 악세사리 · 산책 · 목욕' : '옷 · 휴식 · 취미 · 헤어 · 책'}</small></button>`).join('')}</div>
    ${first ? '' : '<div class="row"><span class="grow"></span><button class="btn" id="mClose">닫기</button></div>'}
  </div></div>`;
  $$('.char-opt', root).forEach((b) => (b.onclick = () => {
    const before = S.data.character; S.data.character = b.dataset.ch; root.innerHTML = '';
    render(); changed({ grid: false });
    toast(`${charOf(b.dataset.ch).name} 캐릭터와 함께해요!` + (before ? ' 보상도 그대로 이어졌어요.' : ''));
    if (first) openSizeModal(true);
  }));
  if ($('#mClose')) $('#mClose').onclick = () => { root.innerHTML = ''; };
}

// ================= 보상 탭 =================
function rewardInfo(id) {
  if (/^t\d$/.test(id)) { const t = Rewards.tiers(S.data.character).find((x) => x.id === id); return { name: t.name, thumb: t.thumb }; }
  if (id.startsWith('room_')) { const r = ROOM_ITEMS.find((x) => 'room_' + x.id === id); return { name: r.name, thumb: `assets/thumb/room_${r.id}.webp` }; }
  const w = WALLS.find((x) => 'wall_' + x.id === id); return { name: w.name, thumb: `assets/thumb/wall_${w.id}.webp` };
}
function renderRewardTab() {
  const d = S.data; const v = $('#view'); const pr = calcProgress(d); const jc = d.journal.length;
  const unl = new Set(Rewards.unlockedIds(pr.percent, jc));
  const ch = charOf(d.character) || CHARACTERS[0];
  const tiers = Rewards.tiers(ch.id); const lk = Rewards.look(d, unl);
  const nx = Rewards.next(pr.percent, ch.id);
  const lockTxt = (r) => (r.needJournal != null ? `기록 ${r.needJournal}개` : `${r.need}%`);
  const card = (src, name, sub, got, on, attr) => `<button class="rcard ${on ? 'on' : ''} ${got ? '' : 'locked'}" ${got ? attr : 'disabled'}>
      <span class="rimg">${Rewards.img(src, name)}${got ? '' : `<span class="lock">🔒<br>${sub}</span>`}${S.newIds.has(attr.split('"')[1]) ? '<span class="new">NEW</span>' : ''}</span>
      <b>${esc(name)}</b><small>${got ? (on ? '✓ 보여 주는 중' : esc(sub)) : sub + '에 열려요'}</small></button>`;
  v.innerHTML = `<div class="reward-grid">
    <div class="card">
      <div class="row" style="margin-bottom:8px"><span class="title-badge">Lv.${Rewards.level(pr.percent)} ${Rewards.title(pr.percent)}</span><span class="grow"></span><b style="color:var(--violet)">${pr.percent}%</b></div>
      <div class="look-big">${Rewards.img(lk.img, lk.name)}</div>
      <p style="text-align:center;margin:8px 0 2px;font-weight:700">${esc(lk.name)}</p>
      <p class="muted" style="text-align:center;margin:0 0 10px">${nx ? `다음 보상 <b>${esc(nx.name)}</b>까지 ${Math.max(0, Math.round((nx.need - pr.percent) * 10) / 10)}% 남았어요.${pr.total ? ` (실천 체크 약 ${Math.max(1, Math.ceil((nx.need / 100) * pr.total) - pr.done)}번)` : ''}` : '🎉 도달도 보상을 모두 모았어요!'}</p>
      <h3 style="margin-top:10px">내 방</h3>
      ${Rewards.roomHTML(d, unl)}
    </div>
    <div class="card">
      <div class="row"><div class="mini-char">${Rewards.img(`assets/thumb/${ch.id}.webp`, ch.name)}</div><div class="grow"><h2 style="margin:0">${ch.name}</h2><span class="muted">보상을 누르면 그 모습으로 바뀌어요</span></div><button class="btn sm" id="chBtn">캐릭터 바꾸기</button></div>
      <div class="rgrid">
        ${card(`assets/thumb/${ch.id}.webp`, '기본 모습', '처음부터', true, !d.look || !unl.has(d.look), 'data-look=""')}
        ${tiers.map((t) => card(t.thumb, t.name, unl.has(t.id) ? t.cat : `${t.need}%`, unl.has(t.id), d.look === t.id && unl.has(t.id), `data-look="${t.id}"`)).join('')}
      </div>
      <h2 style="margin-top:16px">방 꾸미기 <span class="muted" style="font-size:.85rem">· 모든 캐릭터 공통</span></h2>
      <h4 class="muted" style="margin:8px 0 6px">벽지</h4>
      <div class="rgrid small">${WALLS.map((w) => card(`assets/thumb/wall_${w.id}.webp`, w.name, lockTxt(w), unl.has('wall_' + w.id), (unl.has('wall_' + d.room.wall) ? d.room.wall : 'basic') === w.id, `data-wall="${w.id}"`)).join('')}</div>
      <h4 class="muted" style="margin:12px 0 6px">소품 (눌러서 놓기 · 치우기)</h4>
      <div class="rgrid small">${ROOM_ITEMS.map((r) => card(`assets/thumb/room_${r.id}.webp`, r.name, lockTxt(r), unl.has('room_' + r.id), d.room.items[r.id] && unl.has('room_' + r.id), `data-ri="${r.id}"`)).join('')}</div>
    </div></div>`;
  $('#chBtn').onclick = () => openCharModal(false);
  $$('[data-look]', v).forEach((b) => (b.onclick = () => { d.look = b.dataset.look || null; S.newIds.delete(b.dataset.look); changed({ grid: false }); renderRewardTab(); }));
  $$('[data-wall]', v).forEach((b) => (b.onclick = () => { d.room.wall = b.dataset.wall; S.newIds.delete('wall_' + b.dataset.wall); changed({ grid: false }); renderRewardTab(); }));
  $$('[data-ri]', v).forEach((b) => (b.onclick = () => { const id = b.dataset.ri; d.room.items[id] = !d.room.items[id]; S.newIds.delete('room_' + id); changed({ grid: false }); renderRewardTab(); }));
}
