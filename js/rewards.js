// =====================================================================
// 캐릭터와 보상 (이미지 기반)
//  · 큰 화면에는 원본 이미지(assets/chars, assets/rewards, assets/room)를 그대로 씁니다.
//  · 작은 버튼·목록에는 미리보기(assets/thumb/*.webp)를 씁니다.
//  · 보상은 t1~t8 단계로 열리고, 캐릭터를 바꿔도 같은 단계의 보상으로 이어집니다.
// =====================================================================
const CHARACTERS = [
  { id: 'rabbit', name: '토끼', kind: 'animal', file: 'assets/chars/rabbit.png' },
  { id: 'cat', name: '고양이', kind: 'animal', file: 'assets/chars/cat.png' },
  { id: 'dog', name: '강아지', kind: 'animal', file: 'assets/chars/dog.png' },
  { id: 'boy', name: '남자', kind: 'human', file: 'assets/chars/boy.png' },
  { id: 'girl', name: '여자', kind: 'human', file: 'assets/chars/girl.jpg' },
];
const charOf = (id) => CHARACTERS.find((c) => c.id === id) || null;

// 단계별 열리는 도달도(%)
const TIER_NEED = [5, 15, 25, 40, 55, 70, 85, 100];

// 캐릭터별 보상 [이름, 모습, 갈래]  — 보상 시트(캐릭터 보상)와 같은 내용
const ANIMAL_REWARDS = [
  ['당근 쿠키', '당근 쿠키를 들고 먹는 모습', '간식'],
  ['분홍 리본', '머리에 분홍 리본을 단 모습', '악세사리'],
  ['동네 공원 산책', '동네 공원 길을 걷는 모습', '산책'],
  ['거품 목욕', '거품 가득한 욕조에 들어가 있는 모습', '목욕'],
  ['생일 케이크', '생일 케이크를 먹는 모습', '간식'],
  ['작은 왕관', '머리에 작은 왕관을 쓴 모습', '악세사리'],
  ['바닷가 산책', '바닷가를 걷는 모습', '산책'],
  ['온천 여행', '온천에 들어가 있는 모습', '목욕'],
];
const REWARD_NAMES = {
  rabbit: ANIMAL_REWARDS, cat: ANIMAL_REWARDS, dog: ANIMAL_REWARDS,
  boy: [
    ['줄무늬 티셔츠', '줄무늬 티셔츠를 입은 모습', '옷'],
    ['침대', '침대에서 잠든 모습', '휴식'],
    ['영화', '영화를 감상하는 모습', '취미'],
    ['헤드폰', '헤드폰을 쓰고 음악을 듣는 모습', '취미'],
    ['스케이트보드', '스케이트보드를 타는 모습', '취미'],
    ['반짝 헤어 왕관', '반짝이는 헤어 왕관을 쓴 모습', '헤어'],
    ['과학 백과사전', '과학 백과사전을 읽는 모습', '책'],
    ['통기타', '통기타를 연주하는 모습', '취미'],
  ],
  girl: [
    ['후드티', '후드티를 입은 모습', '옷'],
    ['침대', '침대에서 잠든 모습', '휴식'],
    ['영화', '영화를 감상하는 모습', '취미'],
    ['헤드폰', '헤드폰을 쓰고 음악을 듣는 모습', '취미'],
    ['배드민턴', '배드민턴을 하는 모습', '취미'],
    ['반짝 헤어 왕관', '반짝이는 헤어 왕관을 쓴 모습', '헤어'],
    ['과학 백과사전', '과학 백과사전을 읽는 모습', '책'],
    ['피아노', '피아노를 연주하는 모습', '취미'],
  ],
};

// 방 꾸미기 (공통) — 위치는 방 이미지 위의 % 자리
const ROOM_ITEMS = [
  { id: 'rug', name: '동그란 러그', need: 30, pos: [26, 54, 46] },
  { id: 'frame', name: '추억 액자', needJournal: 3, pos: [22, 14, 18] },
  { id: 'shelf', name: '책장', need: 50, pos: [52, 18, 26] },
  { id: 'bed', name: '포근한 침대', need: 65, pos: [8, 32, 42] },
  { id: 'pen', name: '깃펜 책상', needJournal: 1, pos: [62, 40, 30] },
  { id: 'plant', name: '초록 화분', need: 10, pos: [12, 64, 18] },
  { id: 'trophy', name: '도전 트로피', need: 100, pos: [68, 64, 16] },
];
const WALLS = [
  { id: 'basic', name: '크림 벽지', need: 0 },
  { id: 'star', name: '밤하늘 별빛', need: 90 },
];
const TITLES = [[0, '새싹 모험가'], [20, '꾸준한 탐험가'], [40, '용감한 도전자'], [60, '빛나는 수호자'], [80, '전설의 영웅'], [100, '만다라트 마스터']];

const Rewards = (() => {
  const tiers = (charId) => {
    const c = charOf(charId) || CHARACTERS[0];
    return REWARD_NAMES[c.id].map(([name, desc, cat], i) => ({
      id: 't' + (i + 1), need: TIER_NEED[i], name, desc, cat,
      img: `assets/rewards/${c.id}_t${i + 1}.png`, thumb: `assets/thumb/${c.id}_t${i + 1}.webp`,
    }));
  };
  const ok = (r, pct, jc) => (r.needJournal != null ? jc >= r.needJournal : pct >= r.need);
  function unlockedIds(pct, jc) {
    const out = TIER_NEED.map((n, i) => (pct >= n ? 't' + (i + 1) : null)).filter(Boolean);
    ROOM_ITEMS.forEach((r) => ok(r, pct, jc) && out.push('room_' + r.id));
    WALLS.forEach((w) => ok(w, pct, jc) && out.push('wall_' + w.id));
    return out;
  }
  const level = (pct) => Math.min(10, Math.floor(pct / 10) + 1);
  const title = (pct) => TITLES.filter(([n]) => pct >= n).pop()[1];
  // 다음 보상 (도달도 기준)
  function next(pct, charId) {
    const list = [...tiers(charId).map((t) => ({ ...t, kind: 'char' })), ...ROOM_ITEMS.filter((r) => r.need != null).map((r) => ({ ...r, kind: 'room', thumb: `assets/thumb/room_${r.id}.webp` })), ...WALLS.map((w) => ({ ...w, kind: 'wall', thumb: `assets/thumb/wall_${w.id}.webp` }))];
    return list.filter((r) => r.need > pct).sort((a, b) => a.need - b.need)[0] || null;
  }
  // 지금 보여 줄 모습 (고른 보상이 열려 있으면 그 이미지, 아니면 기본 캐릭터)
  function look(d, unl) {
    const c = charOf(d.character) || CHARACTERS[0];
    const t = d.look && unl.has(d.look) ? tiers(c.id).find((x) => x.id === d.look) : null;
    return t ? { img: t.img, thumb: t.thumb, name: `${c.name} · ${t.name}` } : { img: c.file, thumb: `assets/thumb/${c.id}.webp`, name: c.name };
  }
  const img = (src, alt, cls = '') => `<img class="${cls}" src="${src}" alt="${esc(alt)}" decoding="async" loading="lazy">`;
  // 방: 벽지 이미지 위에 소품 이미지를 겹쳐 놓기 (흰 배경은 곱하기 섞기로 방에 녹아들게)
  function roomHTML(d, unl) {
    const room = d.room || {};
    const wall = unl.has('wall_' + room.wall) ? room.wall : 'basic';
    const items = ROOM_ITEMS.filter((r) => room.items && room.items[r.id] && unl.has('room_' + r.id));
    return `<div class="room">${img(`assets/room/wall_${wall}.png`, '내 방', 'room-wall')}
      ${items.map((r) => `<img class="room-item" src="assets/mid/room_${r.id}.webp" alt="${esc(r.name)}" decoding="async" style="left:${r.pos[0]}%;top:${r.pos[1]}%;width:${r.pos[2]}%">`).join('')}
      ${items.length ? '' : '<span class="room-empty">도달도를 올리면 소품이 생겨요</span>'}</div>`;
  }
  return { tiers, ok, unlockedIds, level, title, next, look, img, roomHTML };
})();
