// 練習の図（2026年12月5日 本人「図があったほうがいい。ジュニアサッカー大学のHPを参考にして」）
// 参考にしたのは図の「描き方」だけ：芝の緑・白い点線のエリアと黄色のマーカー・攻めは青／守りはピンクの丸・
// 白い矢印（パス＝線、走る＝点線、ドリブル＝波線）。ロゴや図そのものはまねていない。
// 図は練習の名前とやり方の文から自動で描く（自分で足した練習も、名前に「3対2」「鬼」などがあれば描ける）。
// 同じ練習はいつも同じ図になる（名前から乱数のたねを作る）。インターネットは使わない。

const W = 320, H = 200;
const AX = 22, AY = 18, AW = W - 44, AH = H - 36;             // エリア（点線の四角）
const COL = { a: '#17608f', b: '#e0306f', f: '#f4dc4a', cone: '#f2c94c' };
const LABEL = { a: '攻め', b: '守り', f: 'フリーマン' };

// ---------- 小さな道具 ----------
function seedOf(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; }
function rng(seed) { let a = seed; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r1 = (n) => Math.round(n * 10) / 10;
const X = (fx) => AX + AW * fx, Y = (fy) => AY + AH * fy;
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const NUM = { '１': 1, '２': 2, '３': 3, '４': 4, '一': 1, '二': 2, '三': 3, '四': 4 };
const num = (s) => (s == null ? 0 : Number(NUM[s] ?? s));

// エリアの中に、たがいにはなれた点を n こ（ミッチェルのやり方）
function scatter(n, rand, box = [0.08, 0.08, 0.92, 0.92], avoid = []) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    let best = null, bd = -1;
    for (let k = 0; k < 14; k++) {
      const p = { x: X(box[0] + (box[2] - box[0]) * rand()), y: Y(box[1] + (box[3] - box[1]) * rand()) };
      const d = Math.min(99, ...pts.concat(avoid).map((q) => dist(p, q)));
      if (d > bd) { bd = d; best = p; }
    }
    pts.push(best);
  }
  return pts;
}

// ---------- 描く部品（SVGの文字列） ----------
class Fig {
  constructor(seedText) { this.rand = rng(seedOf(seedText)); this.back = []; this.mid = []; this.top = []; this.used = new Set(); }
  area(o = {}) {
    const { x = AX, y = AY, w = AW, h = AH } = o;
    this.back.push(`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="1.2" stroke-dasharray="4 3"/>`);
    if (o.half) this.back.push(`<line x1="${r1(x + w / 2)}" y1="${r1(y)}" x2="${r1(x + w / 2)}" y2="${r1(y + h)}" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>`);
    for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) this.cone(cx, cy);
  }
  cone(x, y, r = 3.2) { this.back.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="${r}" fill="${COL.cone}" stroke="#8a6d12" stroke-width=".8"/>`); }
  gate(x, y, vertical = true, len = 22) {
    const [x1, y1, x2, y2] = vertical ? [x, y - len / 2, x, y + len / 2] : [x - len / 2, y, x + len / 2, y];
    this.back.push(`<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${COL.cone}" stroke-opacity=".7" stroke-width="1.4" stroke-dasharray="2 2"/>`);
    this.cone(x1, y1); this.cone(x2, y2);
    this.used.add('gate');
  }
  // マーカーゴール（コーンの間に白い線）と本物のゴール（白いわく）
  goal(x, y, side, real = false, len = 26) {
    const v = side === 'l' || side === 'r';
    const d = side === 'r' || side === 'b' ? 1 : -1;
    if (real) {
      const dep = 7;
      const [gx, gy, gw, gh] = v ? [d > 0 ? x : x - dep, y - len / 2, dep, len] : [x - len / 2, d > 0 ? y : y - dep, len, dep];
      this.back.push(`<rect x="${r1(gx)}" y="${r1(gy)}" width="${r1(gw)}" height="${r1(gh)}" fill="rgba(255,255,255,.18)" stroke="#fff" stroke-width="1.6"/>`);
      this.used.add('goal');
      return;
    }
    const [x1, y1, x2, y2] = v ? [x, y - len / 2, x, y + len / 2] : [x - len / 2, y, x + len / 2, y];
    this.back.push(`<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`);
    this.cone(x1, y1); this.cone(x2, y2);
    this.used.add('mgoal');
  }
  line(x1, y1, x2, y2) { this.back.push(`<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${COL.cone}" stroke-width="3" stroke-linecap="round"/>`); this.used.add('line'); }
  zone(x, y, w, h) { this.back.push(`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="rgba(255,255,255,.08)" stroke="#fff" stroke-opacity=".7" stroke-width="1" stroke-dasharray="3 2"/>`); }
  rect(x, y, w, h, team) { this.back.push(`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="2" fill="${team ? COL[team] : '#fff'}" fill-opacity=".16" stroke="${team ? COL[team] : '#fff'}" stroke-opacity=".9" stroke-width="1.2"/>`); }
  courtLine(x1, y1, x2, y2) { this.back.push(`<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="#fff" stroke-opacity=".75" stroke-width="1.6"/>`); }
  text(x, y, s, o = {}) {
    this.top.push(`<text x="${r1(x)}" y="${r1(y)}" font-size="${o.size || 9}" font-weight="700" fill="${o.color || '#fff'}" text-anchor="${o.anchor || 'middle'}" stroke="rgba(0,0,0,.45)" stroke-width="2.4" paint-order="stroke">${s}</text>`);
  }
  // 人。team：a 攻め（青）・b 守り（ピンク）・f フリーマン（黄）
  man(p, team = 'a', o = {}) {
    const fade = o.fade ? ' opacity=".45"' : '';
    if (o.tail) this.mid.push(`<rect x="${r1(p.x - 2)}" y="${r1(p.y + 5)}" width="4" height="8" rx="1" fill="${COL.f}" transform="rotate(${o.tail} ${r1(p.x)} ${r1(p.y)})"/>`);
    this.mid.push(`<circle cx="${r1(p.x)}" cy="${r1(p.y)}" r="7.2" fill="${COL[team]}" stroke="#fff" stroke-opacity=".9" stroke-width="1.4" filter="url(#sh)"${fade}/>`);
    if (o.label) this.text(p.x, p.y + (o.labelUp ? -11 : 18), o.label, { size: 8.5 });
    this.used.add(o.role || team);
    if (o.ball) this.ball({ x: p.x + o.ball[0], y: p.y + o.ball[1] });
    return p;
  }
  ball(p) { this.top.push(`<circle cx="${r1(p.x)}" cy="${r1(p.y)}" r="3.3" fill="#151515" stroke="#fff" stroke-width="1"/>`); this.used.add('ball'); }
  // 矢印。kind：pass（線）・run（点線）・drib（波線）
  arrow(p, q, kind = 'pass', trim = [10, 9]) {
    const L = dist(p, q);
    if (L < trim[0] + trim[1] + 6) return;
    const ux = (q.x - p.x) / L, uy = (q.y - p.y) / L;
    const s = { x: p.x + ux * trim[0], y: p.y + uy * trim[0] };
    const e = { x: q.x - ux * trim[1], y: q.y - uy * trim[1] };
    const head = 6.5;
    const b = { x: e.x - ux * head, y: e.y - uy * head };
    let d;
    if (kind === 'drib') {
      const len = dist(s, b), nx = -uy, ny = ux, pts = [];
      for (let t = 0; t <= len; t += 2) { const a = Math.sin((t / 9) * Math.PI * 2) * 2.6 * Math.min(1, (len - t) / 6); pts.push(`${r1(s.x + ux * t + nx * a)},${r1(s.y + uy * t + ny * a)}`); }
      pts.push(`${r1(b.x)},${r1(b.y)}`);
      d = `<polyline points="${pts.join(' ')}" fill="none" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/>`;
    } else {
      d = `<line x1="${r1(s.x)}" y1="${r1(s.y)}" x2="${r1(b.x)}" y2="${r1(b.y)}" stroke="#fff" stroke-width="1.3"${kind === 'run' ? ' stroke-dasharray="3.5 2.5"' : ''}/>`;
    }
    const nx = -uy * head * 0.5, ny = ux * head * 0.5;
    this.top.unshift(`${d}<polygon points="${r1(e.x)},${r1(e.y)} ${r1(b.x + nx)},${r1(b.y + ny)} ${r1(b.x - nx)},${r1(b.y - ny)}" fill="#fff"/>`);
    this.used.add(kind);
  }
  svg(title) {
    const stripes = Array.from({ length: 8 }, (_, i) => (i % 2 ? `<rect x="${i * 40}" y="0" width="40" height="${H}" fill="#000" fill-opacity=".06"/>` : '')).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}の図" xmlns="http://www.w3.org/2000/svg">`
      + '<defs><filter id="sh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.3" flood-color="#000" flood-opacity=".45"/></filter>'
      + '<linearGradient id="turf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#23893f"/><stop offset="1" stop-color="#1b7436"/></linearGradient></defs>'
      + `<rect width="${W}" height="${H}" fill="url(#turf)"/>${stripes}${this.back.join('')}${this.mid.join('')}${this.top.join('')}</svg>`;
  }
  legend() {
    const u = this.used, out = [];
    const dot = (c) => `<i class="dot" style="background:${c}"></i>`;
    if (u.has('a')) out.push(dot(COL.a) + (u.has('b') || u.has('oni') ? '攻め' : '選手'));
    if (u.has('kid')) out.push(dot(COL.a) + '選手');
    if (u.has('b')) out.push(dot(COL.b) + '守り');
    if (u.has('oni')) out.push(dot(COL.b) + (this.oniLabel || '鬼'));
    if (u.has('pk')) out.push(dot(COL.b) + 'もう1人');
    if (u.has('f')) out.push(dot(COL.f) + 'フリーマン');
    if (u.has('pass')) out.push('<i class="ln"></i>パス');
    if (u.has('run')) out.push('<i class="ln dash"></i>走る');
    if (u.has('drib')) out.push('<i class="ln wave"></i>ドリブル');
    return out.map((s) => `<span>${s}</span>`).join('');
  }
}

// ---------- 名前と文から、どの図にするか決める ----------
const has = (s, re) => re.test(s);
const SKIP = /^今月の問題|^みんなで話す|^答えは言わない|^水・休けい|^なわとび/;

export function figureSpec(dr) {
  const name = dr?.name || '';
  const how = dr?.how || '';
  const all = name + ' ' + how;
  if (!name || SKIP.test(name)) return null;
  const vs = name.match(/(\d)対(\d)/) || (/ルールを作るゲーム/.test(name) ? [0, 3, 3] : null);
  if (vs) return gameSpec(name, how, +vs[1], +vs[2]);
  if (has(name, /キープ/) && has(all, /2人|1対1/)) return { type: 'pairs', mode: 'keep', ball: true };
  if (has(name, /数字あつまれ/)) return { type: 'groups' };
  if (has(name, /けんぱ/)) return { type: 'hop' };
  if (has(name, /ビブスキャッチ/)) return { type: 'toss' };
  if (has(name, /赤白|ジャンケン/)) return { type: 'pairs', mode: 'chase' };
  if (has(name, /タッチゲーム/)) return { type: 'pairs', mode: 'touch' };
  if (has(name, /キャッチボール/)) return { type: 'pairs', mode: 'catch', ball: true };
  if (has(name, /ずもう/)) return { type: 'pairs', mode: 'push' };
  if (has(name, /まねっこ/)) return { type: 'pairs', mode: 'follow', ball: has(name, /ドリブル/) };
  if (has(name, /キープ合戦/)) return { type: 'pairs', mode: 'keep', ball: true, two: true };
  if (has(name, /合戦|リレー/)) return { type: 'teams', ball: has(all, /ボール|ドリブル/) };
  const ball = has(all, /ドリブル|1人1球|ボールあり/) && !has(name, /手で/);
  if (has(all, /鬼|しっぽ|にげ|王様|タッチ/) || has(name, /陣地|ゲート|うばい/)) {
    const oniN = has(name, /しっぽ/) && !has(all, /鬼/) ? 0
      : has(name, /王様|ドリブル鬼|手つなぎ|増やし|リズム鬼|動物/) || has(how, /コーチ（鬼役）/) ? 1
      : num((how.match(/鬼[^。]*?(\d)〜?\d?人/) || [])[1]) || (has(all, /鬼/) ? 2 : 0);
    return {
      type: 'tag', ball, oni: Math.min(oniN, 3),
      oniLabel: has(name, /王様/) ? '王様' : has(how, /コーチ（鬼役）/) ? 'コーチ' : '鬼',
      tails: has(name, /しっぽ/), teams: has(name, /チーム/), freeze: has(name, /こおり/),
      link: has(name, /手つなぎ/) ? 'all' : has(name, /増やし/) ? 'oni' : '',
      lines: has(name, /ライン鬼/), gates: has(name, /ゲート/), pass: has(name, /パス鬼/),
      bases: has(name, /陣地とりあそび/) ? 'corners' : has(name, /陣地/) ? 'many' : '', out: has(name, /うばい/),
    };
  }
  if (has(name, /^ランニング|ピタッと|走/)) return { type: 'free' };
  return null;
}

function gameSpec(name, how, a, b) {
  const all = name + ' ' + how;
  // 「1対2 守る（攻め2人・守り1人）」のように、名前と人数の向きが逆のときは文に合わせる
  const ab = how.match(/攻め(\d)人・守り(\d)人/) || how.match(/(\d)人が攻め、(\d)人が守り/);
  if (ab) { a = +ab[1]; b = +ab[2]; }
  const s = { type: 'game', a, b, free: 0, freePos: 'ends', target: 'goals', k: 1, twoWay: a === b, real: false, line: false, extra: 0, wait: 0, zone: false, passer: false, sideGoals: false, corners: false };
  const fm = all.match(/フリーマン(\d)人/);
  const plus = name.match(/＋(\d)/);
  if (fm) s.free = +fm[1]; else if (plus && !/フリーマン/.test(name) && /キープ/.test(name)) s.free = +plus[1]; else if (/フリーマン/.test(all)) s.free = 1;
  if (/中のフリーマン|真ん中にフリーマン/.test(all)) s.freePos = 'center'; else if (s.free === 1) s.freePos = 'side';
  // ボール回し（四角の中で、多い方が回す）
  if (/ボール回し|キープ/.test(name) && (a > b || s.free)) return { ...s, type: 'rondo' };
  if (/通過/.test(name)) { s.target = 'line'; if (/ゴール|1点/.test(name) && /も1点/.test(name)) { s.target = 'goals'; s.line = true; } }
  const g = all.match(/ゲート(\d|[２-４二三四])つ|(\d|[２-４二三四])つのゲート|ゲートを(\d)つ/);
  if (/ゲート/.test(name) || (/ゲート/.test(how) && !/ゴール/.test(how))) {
    s.target = 'gates';
    s.k = num(g?.[1] || g?.[2] || g?.[3]) || (/四すみ/.test(how) ? 4 : 2);
    if (/四すみ/.test(how)) s.corners = true;
    if (/横/.test(how)) s.sideGoals = true;
  }
  if (s.target === 'goals') {
    const m = all.match(/ゴール(\d|[２-４二三四])つ|(\d|[２-４二三四])つのゴール|(\d)ゴール|ゴールを(\d)つ|ゴールが(\d)つ|(\d)つずつ/);
    let k = num(m?.[1] || m?.[2] || m?.[3] || m?.[4] || m?.[5] || m?.[6]) || 1;
    if (/両はし|2つずつ|ずつ/.test(all) && k > 2) k = 2;
    if (/たくさんゴール/.test(name)) k = 2;
    if (/前と横|横/.test(how)) { s.sideGoals = true; k = 1; }
    else if (k >= 4) k = 2;
    if (/2つの方向|両方向/.test(name)) { s.twoWay = true; }
    s.k = Math.min(k, 3);
    s.real = /シュート/.test(name) && !/マーカーゴール/.test(how) || /ゴールがあれば/.test(how);
    if (/ゴールエリア/.test(name)) { s.zone = true; s.real = true; }
  }
  // 一方向（攻めと守りが決まっている）か、両方向のゲームか
  if (/守りは|ゴールは1つ|\d人が攻め|\d人攻め|攻め\d人|攻める方に|相手側に/.test(how) || ['line', 'gates'].includes(s.target)) s.twoWay = false;
  if (/交代で守り|フリーマン|両はし|2つずつ|ゴールが\d|すぐ次|待ち/.test(all) && a >= b && s.target === 'goals') s.twoWay = true;
  const to = name.match(/→(\d)対(\d)/);
  if (to && +to[1] === a) s.extra = Math.max(0, +to[2] - b);
  if (/＋1$/.test(name)) s.extra = 1;
  if (/前を向いたら|背中に守り/.test(name)) { s.passer = true; if (/前を向いたら/.test(name)) s.target = 'none'; }
  if (/待ち|すぐ次|連続/.test(name)) s.wait = /待ち/.test(name) ? 2 : /すぐ次/.test(name) ? 3 : 1;
  return s;
}

// チームの並び（攻める向きは右）。列ごとの上下の位置
const FORM = {
  1: [[0.5]], 2: [[0.34], [0.66]], 3: [[0.5], [0.25, 0.75]], 4: [[0.5], [0.22, 0.78], [0.5]],
  5: [[0.3, 0.7], [0.5], [0.2, 0.8]], 6: [[0.3, 0.7], [0.15, 0.5, 0.85], [0.5]],
  7: [[0.3, 0.7], [0.15, 0.5, 0.85], [0.32, 0.68]], 8: [[0.5], [0.2, 0.8], [0.14, 0.5, 0.86], [0.32, 0.68]],
};
function formation(n, x0, x1, rand) {
  const cols = FORM[Math.min(Math.max(n, 1), 8)];
  const out = [];
  cols.forEach((col, i) => col.forEach((fy) => out.push({
    x: X(x0 + (cols.length === 1 ? 0.5 : i / (cols.length - 1)) * (x1 - x0)) + (rand() - 0.5) * 8,
    y: Y(0.08 + fy * 0.84) + (rand() - 0.5) * 10,
  })));
  return out;
}

// ---------- 種類ごとの描き方 ----------
function drawGame(f, s) {
  const { a, b } = s;
  const two = s.twoWay;
  f.area({ half: two });
  const R = AX + AW, Lx = AX;
  // ねらうところ（右）
  const targets = [];
  const ys = (k) => (k === 1 ? [0.5] : k === 2 ? [0.27, 0.73] : [0.2, 0.5, 0.8]);
  if (s.target === 'line') { f.line(R, AY + 6, R, AY + AH - 6); targets.push({ x: R, y: Y(0.5) }); }
  if (s.target === 'gates') {
    if (s.corners) {
      for (const [gx, gy] of [[X(0.14), AY + 12], [X(0.86), AY + 12], [X(0.14), AY + AH - 12], [X(0.86), AY + AH - 12]]) { f.gate(gx, gy, false, 20); targets.push({ x: gx, y: gy }); }
    } else {
      const gx = R - 12;
      ys(s.sideGoals ? 2 : Math.min(s.k, 3)).forEach((fy) => { f.gate(gx, Y(fy), true, 22); targets.push({ x: gx, y: Y(fy) }); });
      if (s.sideGoals) for (const gy of [AY + 12, AY + AH - 12]) { f.gate(X(0.66), gy, false, 22); targets.push({ x: X(0.66), y: gy }); }
    }
  }
  if (s.target === 'goals') {
    ys(s.k).forEach((fy) => { f.goal(R, Y(fy), 'r', s.real); targets.push({ x: R, y: Y(fy) }); });
    if (s.sideGoals) { f.goal(X(0.72), AY, 't', s.real); targets.push({ x: X(0.72), y: AY }); }
    if (two) {
      ys(s.k).forEach((fy) => f.goal(Lx, Y(fy), 'l', s.real));
      if (s.sideGoals) f.goal(X(0.28), AY + AH, 'b', s.real);
    }
    if (s.line) { f.line(R, AY + 6, R, Y(0.5) - 16); f.line(R, Y(0.5) + 16, R, AY + AH - 6); if (two) { f.line(Lx, AY + 6, Lx, Y(0.5) - 16); f.line(Lx, Y(0.5) + 16, Lx, AY + AH - 6); } }
    if (s.zone) f.zone(R - 58, Y(0.24), 58, AH * 0.52);
  }
  if (s.target === 'none' && !two) f.courtLine(R, AY, R, AY + AH);

  // 選手
  // 一方向：攻めは左〜まん中、守りは攻めとねらう所の間。両方向：まじり合う（守りは自分のゴール側）
  const blue = s.passer
    ? [{ x: X(0.12), y: Y(0.5) }, ...formation(Math.max(a - 1, 1), 0.48, 0.48, f.rand)]
    : two ? formation(a, a <= 2 ? 0.25 : 0.14, a <= 2 ? 0.55 : 0.64, f.rand)
    : formation(a, a <= 1 ? 0.3 : 0.18, a <= 1 ? 0.3 : 0.44, f.rand);
  const pink = [];
  const marks = blue.slice(s.passer ? 1 : 0);
  for (let i = 0; i < b; i++) {
    const m = marks[(marks.length - 1 - i % marks.length)];
    let p = two
      ? { x: m.x + 17 + f.rand() * 6, y: m.y + (f.rand() < 0.5 ? -1 : 1) * (6 + f.rand() * 8) }
      : { x: X(0.6 + 0.08 * Math.floor(i / marks.length)) + (f.rand() - 0.5) * 10, y: m.y + (f.rand() - 0.5) * 18 };
    if (i >= marks.length) p = { x: X(two ? 0.78 : 0.72), y: Y(i % 2 ? 0.7 : 0.32) };
    if (s.passer) p = { x: m.x + 18, y: m.y + (i ? 20 : -3) };
    p.x = Math.min(p.x, R - 26);
    pink.push(p);
  }
  if (two) {
    // 両方向：ピンクのチームも少し後ろにもいる（キーパーではない）
    if (b >= 3) pink[0] = { x: X(0.8), y: Y(0.5) + (f.rand() - 0.5) * 20 };
  }
  // ボールを持つ人とパス・ドリブル
  const carrier = s.passer ? blue[0] : blue.reduce((m, p) => (Math.abs(p.y - Y(0.5)) + p.x * 0.4 < Math.abs(m.y - Y(0.5)) + m.x * 0.4 ? p : m), blue[0]);
  const tgt = targets.length ? targets.reduce((m, t) => {
    const free = (q) => Math.min(...pink.map((p) => dist(p, q)));
    return free(t) > free(m) ? t : m;
  }, targets[0]) : { x: R - 10, y: Y(0.5) };
  blue.forEach((p, i) => f.man(p, 'a', { ball: p === carrier ? [8, 4] : null, label: i === 0 && !s.passer ? '' : '' }));
  pink.forEach((p) => f.man(p, 'b'));
  // パスを受けるのは、守りからいちばんはなれている味方（一方向）／いちばん前の味方（両方向）
  const room = (p) => Math.min(99, ...pink.map((q) => dist(p, q)));
  const others = blue.filter((p) => p !== carrier).sort((p, q) => (two && !s.passer ? q.x - p.x : room(q) - room(p)));
  const shoot = s.real || s.target === 'goals';
  if (s.passer) {
    // 前からパスをもらい、背中の守りをかわして前を向く
    const recv = blue[1], pk = pink[0];
    f.arrow(carrier, recv, 'pass');
    const turn = { x: recv.x + 22, y: recv.y + 34 };
    f.arrow(recv, turn, 'drib', [10, 2]);
    if (s.target !== 'none') f.arrow(turn, { x: R - 4, y: turn.y + 6 }, 'drib', [2, 4]);
    else f.arrow(turn, { x: turn.x + 40, y: turn.y }, 'pass', [2, 4]);
    if (pk) f.arrow(pk, { x: pk.x - 2, y: pk.y + 22 }, 'run', [10, 2]);
  } else if (others.length) {
    const recv = others[0];
    f.arrow(carrier, recv, 'pass');
    const end = s.target === 'line' ? { x: R - 2, y: recv.y + (recv.y < Y(0.5) ? -8 : 8) } : tgt;
    if (s.target === 'none') {
      // 前を向く
      f.arrow(recv, { x: recv.x + 34, y: recv.y + (recv.y < pink[0]?.y ? -22 : 22) }, 'drib');
    } else if (shoot) {
      const mid = { x: Math.min(recv.x + 46, end.x - 48), y: recv.y + (end.y - recv.y) * 0.45 };
      f.arrow(recv, mid, 'drib', [10, 2]);
      f.arrow(mid, end, 'pass', [2, 4]);
    } else f.arrow(recv, end, 'drib', [10, 4]);
    if (others[1]) f.arrow(others[1], { x: others[1].x + 40, y: others[1].y + (others[1].y < Y(0.5) ? -14 : 14) }, 'run');
  } else {
    const mid = { x: (carrier.x + tgt.x) / 2, y: carrier.y + (carrier.y <= pink[0].y ? -30 : 30) };
    f.arrow(carrier, mid, 'drib', [10, 2]);
    f.arrow(mid, tgt, shoot ? 'pass' : 'drib', [2, 4]);
  }
  if (pink[0] && !s.passer) f.arrow(pink.at(-1), carrier, 'run', [10, 14]);
  // フリーマン
  if (s.free) {
    const fp = s.freePos === 'center' ? [{ x: X(0.5), y: Y(0.5) }]
      : s.freePos === 'side' ? [{ x: X(0.5), y: AY - 1 }]
      : [{ x: AX - 1, y: Y(0.5) }, { x: R + 1, y: Y(0.5) }, { x: X(0.5), y: AY - 1 }].slice(0, s.free);
    fp.forEach((p) => f.man(p, 'f'));
  }
  if (s.extra) for (let i = 0; i < s.extra; i++) { const p = { x: AX + 12, y: Y(0.2 + 0.6 * i) }; f.man(p, 'b', { label: 'あとから' }); f.arrow(p, { x: p.x + 52, y: p.y + 10 }, 'run'); }
  if (s.wait) for (let i = 0; i < s.wait; i++) f.man({ x: X(0.4 + i * 0.09), y: AY + AH + 10 }, 'f', { fade: true, role: 'wait' });
  if (s.wait) f.text(X(0.4 + s.wait * 0.09) + 4, AY + AH + 13, '待ち', { anchor: 'start', size: 8.5 });
  if (s.passer) f.text(blue[0].x, blue[0].y + 18, 'パス', { size: 8.5 });
}

function drawRondo(f, s) {
  const size = 132, x = (W - size) / 2, y = (H - size) / 2;
  f.area({ x, y, w: size, h: size });
  const n = s.a, outs = [];
  // 外側の人：四角のふちにそって
  for (let i = 0; i < n; i++) {
    const t = (i / n + 0.125) % 1, per = t * 4, side = Math.floor(per), u = per - side;
    const p = [{ x: x + u * size, y }, { x: x + size, y: y + u * size }, { x: x + size - u * size, y: y + size }, { x, y: y + size - u * size }][side];
    outs.push(p);
  }
  const ins = Array.from({ length: s.b }, (_, i) => ({ x: x + size * (0.42 + 0.18 * i) + (f.rand() - 0.5) * 10, y: y + size * (0.45 + (i % 2 ? 0.14 : -0.06)) }));
  const frees = Array.from({ length: s.free }, (_, i) => ({ x: x + size * (i ? 0.5 : 0.28), y: y + size * (i ? 0.78 : 0.32) }));
  outs.forEach((p, i) => f.man(p, 'a', { ball: i === 0 ? [6, 6] : null }));
  ins.forEach((p) => f.man(p, 'b'));
  frees.forEach((p) => f.man(p, 'f'));
  f.arrow(outs[0], outs[1], 'pass');
  f.arrow(outs[1], outs[n > 3 ? 3 : 2] || outs[0], 'pass');
  if (n > 2) f.arrow(outs[2], { x: outs[2].x + (outs[2].x > W / 2 ? 0 : 0), y: outs[2].y + (outs[2].y > H / 2 ? -26 : 26) }, 'run', [10, 2]);
  f.arrow(ins[0], outs[1], 'run', [10, 14]);
}

function drawTag(f, s) {
  f.area();
  f.oniLabel = s.oniLabel;
  const kidsN = s.link === 'all' ? 8 : 9;
  if (s.lines) {
    for (const fx of [0.25, 0.5, 0.75]) f.courtLine(X(fx), AY, X(fx), AY + AH);
    for (const fy of [0.33, 0.66]) f.courtLine(AX, Y(fy), AX + AW, Y(fy));
  }
  const bases = [];
  if (s.bases === 'corners') for (const [bx, by] of [[AX + 4, AY + 4], [AX + AW - 34, AY + 4], [AX + 4, AY + AH - 34], [AX + AW - 34, AY + AH - 34]]) { f.rect(bx, by, 30, 30); bases.push({ x: bx + 15, y: by + 15 }); }
  if (s.bases === 'many') scatter(5, f.rand, [0.12, 0.15, 0.88, 0.85]).forEach((p) => { f.rect(p.x - 11, p.y - 11, 22, 22); bases.push(p); });
  if (s.gates) scatter(5, f.rand, [0.12, 0.15, 0.88, 0.85]).forEach((p, i) => { f.gate(p.x, p.y, i % 2 === 0, 18); bases.push(p); });
  let kids = scatter(kidsN, f.rand, [0.08, 0.1, 0.92, 0.9], bases);
  if (s.lines) kids = kids.map((p) => {
    // いちばん近いラインの上にのせる
    const vx = [0.25, 0.5, 0.75].map(X).reduce((m, x) => (Math.abs(x - p.x) < Math.abs(m - p.x) ? x : m));
    const hy = [0.33, 0.66].map(Y).reduce((m, y) => (Math.abs(y - p.y) < Math.abs(m - p.y) ? y : m));
    return Math.abs(vx - p.x) < Math.abs(hy - p.y) ? { x: vx, y: p.y } : { x: p.x, y: hy };
  });
  const onis = scatter(s.oni, f.rand, [0.3, 0.25, 0.7, 0.75], kids);
  const ballOff = [7, 5];
  if (s.link === 'all') {
    for (let i = 0; i + 1 < kids.length; i += 2) kids[i + 1] = { x: kids[i].x + 14, y: kids[i].y + 3 };
    for (let i = 0; i + 1 < kids.length; i += 2) f.mid.push(`<line x1="${r1(kids[i].x)}" y1="${r1(kids[i].y)}" x2="${r1(kids[i + 1].x)}" y2="${r1(kids[i + 1].y)}" stroke="#fff" stroke-width="2.4"/>`);
  }
  if (s.link && onis.length) { onis.push({ x: onis[0].x + 14, y: onis[0].y + 3 }); f.mid.push(`<line x1="${r1(onis[0].x)}" y1="${r1(onis[0].y)}" x2="${r1(onis[1].x)}" y2="${r1(onis[1].y)}" stroke="#fff" stroke-width="2.4"/>`); }
  const frozen = s.freeze ? [kids[2], kids[5]] : [];
  kids.forEach((p, i) => f.man(p, s.teams && i % 2 ? 'b' : 'a', {
    role: s.teams ? (i % 2 ? 'b' : 'a') : 'kid', ball: s.ball && !(s.pass && i > 0) ? ballOff : s.pass && i === 0 ? ballOff : null,
    tail: s.tails ? 20 + i * 37 % 140 : 0, fade: frozen.includes(p), label: frozen.includes(p) ? 'こおり' : '',
  }));
  onis.forEach((p, i) => f.man(p, 'b', { role: 'oni', label: i === 0 || !s.link ? s.oniLabel : '', labelUp: true, ball: s.ball && /ドリブル鬼/.test(s.name || '') ? ballOff : null }));
  const kind = s.ball ? 'drib' : 'run';
  const away = (k, o, len = 34) => { const L = dist(k, o) || 1; return { x: k.x + (k.x - o.x) / L * len, y: k.y + (k.y - o.y) / L * len }; };
  const free = kids.filter((k) => !frozen.includes(k));
  onis.slice(0, s.link ? 1 : 3).forEach((o) => {
    const k = free.reduce((m, q) => (dist(q, o) < dist(m, o) ? q : m), free[0]);
    f.arrow(o, k, 'run', [10, 13]);
    f.arrow(k, away(k, o), kind, [11, 2]);
  });
  if (s.freeze) { const k = free.reduce((m, q) => (dist(q, frozen[0]) < dist(m, frozen[0]) ? q : m), free[0]); f.arrow(k, frozen[0], kind, [11, 11]); }
  if (s.pass) { f.arrow(kids[0], kids[3], 'pass', [10, 10]); f.arrow(kids[3], kids[6], 'pass', [10, 10]); }
  if (!s.oni && s.tails) { f.arrow(kids[1], kids[4], kind, [11, 12]); f.arrow(kids[4], away(kids[4], kids[1]), kind, [11, 2]); }
  if (s.out) { const k = kids[3]; f.arrow(k, { x: AX - 8, y: k.y }, 'pass', [8, 0]); }
  if (bases.length && !s.oni) kids.slice(5, 7).forEach((k) => { const b = bases.reduce((m, q) => (dist(q, k) < dist(m, k) ? q : m), bases[0]); f.arrow(k, b, kind, [11, 8]); });
  if (s.gates) { const k = kids[6]; const g = bases.reduce((m, q) => (dist(q, k) < dist(m, k) ? q : m), bases[0]); f.arrow(k, { x: g.x + (g.x - k.x) * 0.6, y: g.y + (g.y - k.y) * 0.6 }, kind, [11, 2]); }
  if (s.ball) kids.slice(7, 9).forEach((k) => f.arrow(k, { x: k.x + 26 * (k.x < W / 2 ? 1 : -1), y: k.y + 14 }, 'drib', [11, 2]));
}

function drawPairs(f, s) {
  f.area();
  const spots = s.mode === 'chase' ? [0.2, 0.4, 0.6, 0.8].map((fy) => ({ x: X(0.5), y: Y(fy) }))
    : [[0.27, 0.3], [0.73, 0.3], [0.27, 0.72], [0.73, 0.72]].map(([fx, fy]) => ({ x: X(fx), y: Y(fy) }));
  if (s.mode === 'chase') { f.courtLine(X(0.16), AY + 8, X(0.16), AY + AH - 8); f.courtLine(X(0.84), AY + 8, X(0.84), AY + AH - 8); f.text(X(0.16), AY + AH + 12, '5m', { size: 8 }); f.text(X(0.84), AY + AH + 12, '5m', { size: 8 }); }
  spots.forEach((c, i) => {
    const sp = s.mode === 'catch' ? 34 : s.mode === 'follow' ? 18 : s.mode === 'keep' ? 18 : 12;
    let p = { x: c.x - sp, y: c.y }, q = { x: c.x + sp, y: c.y };
    if (s.mode === 'touch') { p = { x: c.x, y: c.y - 14 }; q = { x: c.x, y: c.y + 16 }; f.cone(c.x - 24, c.y - 14); f.cone(c.x + 24, c.y - 14); }
    if (s.mode === 'keep') f.zone(c.x - 34, c.y - 26, 68, 52);
    if (s.mode === 'follow') { p = { x: c.x - 30, y: c.y + 10 }; q = { x: c.x - 4, y: c.y - 2 }; }
    f.man(p, 'b', { role: 'pk', ball: (s.ball && s.mode !== 'catch' && (s.two || s.mode === 'follow')) ? [6, 6] : null });
    f.man(q, 'a', { role: 'kid', ball: s.ball && (s.mode === 'keep' || s.mode === 'follow') ? [6, 6] : null });
    if (s.mode === 'catch') { f.ball({ x: c.x - 18, y: c.y - 9 }); f.arrow(p, q, 'pass'); }
    if (s.mode === 'push') { f.arrow({ x: p.x - 10, y: p.y - 12 }, { x: p.x + 4, y: p.y - 12 }, 'pass', [0, 0]); f.arrow({ x: q.x + 10, y: q.y - 12 }, { x: q.x - 4, y: q.y - 12 }, 'pass', [0, 0]); }
    if (s.mode === 'follow') { const k = s.ball ? 'drib' : 'run'; const t = { x: c.x + 28, y: c.y - 16 + (i % 2) * 22 }; f.arrow(q, t, k, [10, 2]); f.arrow(p, { x: q.x + 6, y: q.y + 4 }, k, [10, 12]); }
    if (s.mode === 'touch') { f.arrow(q, { x: c.x + 22, y: c.y - 8 }, 'run', [10, 4]); f.arrow(p, { x: c.x + 14, y: c.y - 14 }, 'run', [10, 2]); }
    if (s.mode === 'keep') { const k = q; f.arrow(k, { x: k.x + 6, y: k.y + (i % 2 ? -20 : 20) }, 'drib', [10, 0]); }
    if (s.mode === 'chase' && i === 1) { f.arrow(q, { x: X(0.84) - 4, y: q.y + 4 }, 'run', [10, 4]); f.arrow(p, { x: q.x + 18, y: q.y + 4 }, 'run', [10, 4]); }
  });
}

function drawTeams(f, s) {
  f.area();
  f.rect(AX + 4, Y(0.32), 34, AH * 0.36, 'a'); f.rect(AX + AW - 38, Y(0.32), 34, AH * 0.36, 'b');
  const items = scatter(s.ball ? 0 : 9, f.rand, [0.3, 0.12, 0.7, 0.88]);
  items.forEach((p) => f.cone(p.x, p.y, 3));
  if (s.ball) [[0, 0], [7, 2], [-5, 5], [3, -6], [-3, -2]].forEach(([dx, dy]) => f.ball({ x: X(0.5) + dx, y: Y(0.5) + dy }));
  const blue = [{ x: X(0.36), y: Y(0.25) }, { x: X(0.25), y: Y(0.62) }, { x: X(0.4), y: Y(0.8) }];
  const pink = [{ x: X(0.64), y: Y(0.3) }, { x: X(0.72), y: Y(0.7) }, { x: X(0.58), y: Y(0.82) }];
  blue.forEach((p, i) => f.man(p, 'a', { ball: s.ball && i === 1 ? [7, 4] : null }));
  pink.forEach((p, i) => f.man(p, 'b', { ball: s.ball && i === 1 ? [-7, 4] : null }));
  const k = s.ball ? 'drib' : 'run';
  f.arrow(blue[1], { x: AX + 30, y: Y(0.52) }, k, [11, 2]);
  f.arrow(pink[1], { x: AX + AW - 30, y: Y(0.6) }, k, [11, 2]);
  f.arrow(blue[0], { x: X(0.5), y: Y(0.42) }, 'run', [10, 4]);
  f.arrow(pink[0], { x: AX + 40, y: Y(0.36) }, 'run', [10, 6]);
}

function drawGroups(f) {
  f.area();
  const centers = [{ x: X(0.25), y: Y(0.32) }, { x: X(0.72), y: Y(0.3) }, { x: X(0.45), y: Y(0.72) }];
  centers.forEach((c) => {
    f.back.push(`<circle cx="${r1(c.x)}" cy="${r1(c.y)}" r="21" fill="rgba(255,255,255,.08)" stroke="#fff" stroke-opacity=".6" stroke-dasharray="3 2"/>`);
    [[-9, -5], [9, -5], [0, 9]].forEach(([dx, dy]) => f.man({ x: c.x + dx, y: c.y + dy }, 'a', { role: 'kid' }));
  });
  const runners = [{ x: X(0.88), y: Y(0.8) }, { x: X(0.1), y: Y(0.75) }];
  runners.forEach((p, i) => { f.man(p, 'a', { role: 'kid' }); f.arrow(p, i ? centers[0] : centers[1], 'run', [10, 24]); });
  f.text(X(0.86), AY + 14, '「3！」', { size: 11, color: COL.cone });
}

function drawHop(f) {
  f.area();
  const cones = scatter(16, f.rand, [0.06, 0.1, 0.94, 0.9]);
  cones.forEach((p) => f.cone(p.x, p.y, 3));
  const path = [{ x: AX + 4, y: Y(0.55) }];
  for (let i = 0; i < 5; i++) path.push({ x: X(0.15 + i * 0.17), y: Y(0.5 + (i % 2 ? -0.22 : 0.18)) + (f.rand() - 0.5) * 10 });
  path.slice(0, -1).forEach((p, i) => f.arrow(p, path[i + 1], 'run', [i ? 4 : 10, 4]));
  f.man(path[0], 'a', { role: 'kid' });
}

function drawToss(f) {
  f.area();
  scatter(8, f.rand, [0.1, 0.18, 0.9, 0.9]).forEach((p) => {
    f.man(p, 'a', { role: 'kid' });
    f.top.push(`<path d="M${r1(p.x + 4)},${r1(p.y - 8)} Q${r1(p.x + 10)},${r1(p.y - 34)} ${r1(p.x + 16)},${r1(p.y - 12)}" fill="none" stroke="#fff" stroke-width="1.2" stroke-dasharray="3 2"/><rect x="${r1(p.x + 7)}" y="${r1(p.y - 28)}" width="7" height="6" rx="1.5" fill="${COL.f}"/>`);
  });
}

function drawFree(f) {
  f.area();
  scatter(10, f.rand, [0.08, 0.1, 0.92, 0.9]).forEach((p, i) => {
    f.man(p, 'a', { role: 'kid' });
    const a = f.rand() * Math.PI * 2;
    if (i % 2 === 0) f.arrow(p, { x: p.x + Math.cos(a) * 32, y: p.y + Math.sin(a) * 22 }, 'run', [10, 2]);
  });
}

// ---------- 外に出す ----------
// 練習1つ → <figure>（図＋見かた）。図にできない練習は ''
export function figureHtml(dr) {
  const s = figureSpec(dr);
  if (!s) return '';
  s.name = dr.name;
  const f = new Fig(dr.name + '|' + (dr.how || '').slice(0, 20));
  ({ game: drawGame, rondo: drawRondo, tag: drawTag, pairs: drawPairs, teams: drawTeams, groups: drawGroups, hop: drawHop, toss: drawToss, free: drawFree })[s.type](f, s);
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return `<figure class="fig">${f.svg(esc(dr.name))}<figcaption>${f.legend()}</figcaption></figure>`;
}
