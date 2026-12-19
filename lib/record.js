// 選手ノート（試合の記録）の計算。画面は app/coach/record.js、AI社員は tools/coach-staff/coach-tools.mjs の backup が使う。
// 2026-12-19 本人「選手ひとりひとりの成長の記録をとっていきたい。スタメン・交代・何分・どのポジション・よかったところと課題・結果・得点・アシスト・MVP」
// 試合1つ（g）：
//   { id, date, kind, grades:['4'], opp, size:8, form:'3-3-1', per:15, periods:2, squad:[選手id], start:[場所ごとの選手id],
//     events:[ {id,t,type:'sub',slot,in} / {id,t,type:'swap',a,b} / {id,t,type:'goal',by,as} / {id,t,type:'opp'} ]（t は試合の頭からの秒。ハーフの休みは入れない）,
//     clock:{base,at,p}, done, mvp, notes:{選手id:{good:[],next:[],goodText,nextText}}, memo }
// 練習1つ（t。2026-12-19 本人「練習もノートできるように」）：{ id, date, kind:'ground', grades:['4','5'], squad:[来た選手id], notes:（試合と同じ）, memo }

/** 学年のいつもの形（引き継ぎ TM.md：U7＝10-5-10・5人制、U8＝12-5-12・6人制、U9〜＝15-5-15・8人制） */
export const gameDefaults = (grade) => {
  const g = Number(grade);
  if (g === 1) return { size: 5, form: '1-2-1', per: 10, periods: 2 };
  if (g === 2) return { size: 6, form: '2-2-1', per: 12, periods: 2 };
  return { size: 8, form: '3-3-1', per: 15, periods: 2 };
};
export const TRAIN_KINDS = { ground: 'グラウンド', gym: '体育館', other: 'そのほか' };
export const GAME_KINDS = { tm: 'TM', cup: '大会・カップ戦', other: 'そのほか' };
export const FORMS = {
  4: ['1-2', '2-1'],
  5: ['1-2-1', '2-2', '2-1-1'],
  6: ['2-2-1', '2-1-2', '1-3-1'],
  7: ['2-3-1', '3-2-1', '3-1-2'],
  8: ['3-3-1', '2-4-1', '2-3-2', '3-2-2', '3-1-2-1'],
  11: ['4-4-2', '4-3-3', '4-2-3-1', '3-5-2'],
};
/** よかったところ・課題で共通のことば（同じことばなので「課題だったのが、よかったところになった」が分かる） */
export const SKILLS = ['止める・コントロール', 'パス', 'ドリブル', '1対1で仕かける', 'シュート', 'ボールをうばう', 'まわりを見る', '立ち位置・サポート', '切りかえ', '声かけ', 'あきらめない', 'チャレンジ', 'GKのプレー'];

const LINES = { 1: ['MF'], 2: ['DF', 'FW'], 3: ['DF', 'MF', 'FW'], 4: ['DF', '守りのMF', '攻めのMF', 'FW'] };
const SIDES = { 1: [''], 2: ['左', '右'], 3: ['左', '中', '右'], 4: ['左', '中左', '中右', '右'], 5: ['左', '中左', '中', '中右', '右'] };
/** 場所の一覧：0番はGK。x・y は 0〜100（下が自分のゴール） */
export function slotsOf(form) {
  const rows = String(form).split('-').map(Number);
  const names = LINES[rows.length] || LINES[3];
  const out = [{ label: 'GK', group: 'GK', x: 50, y: 90 }];
  rows.forEach((n, r) => {
    const y = rows.length === 1 ? 45 : 68 - (r * 54) / (rows.length - 1);
    for (let i = 0; i < n; i++) {
      const name = names[r] || 'MF';
      out.push({ label: (SIDES[n]?.[i] || '') + name, group: name.slice(-2), x: ((i + 0.5) / n) * 100, y });
    }
  });
  return out;
}

export const totalSec = (g) => g.per * 60 * g.periods;
/** いまの時計（秒）。ハーフのおわりで自動で止まる＝スマホを閉じていても、のびない */
export function clockSec(g, now = Date.now()) {
  const c = g.clock || {};
  const cap = ((c.p || 0) + 1) * g.per * 60;
  return Math.max(0, Math.min(cap, totalSec(g), (c.base || 0) + (c.at ? (now - c.at) / 1000 : 0)));
}
export const isRunning = (g, now = Date.now()) => !!g.clock?.at && clockSec(g, now) < ((g.clock.p || 0) + 1) * g.per * 60;
export const periodOf = (g, t) => Math.min(g.periods - 1, Math.max(0, Math.ceil(t / (g.per * 60)) - 1));
export const periodName = (g, p) => (g.periods === 1 ? '試合' : g.periods === 2 ? ['前半', '後半'][p] : `${p + 1}本目`);

export const sorted = (events) => (events || []).map((e, i) => [e, i]).sort((a, b) => a[0].t - b[0].t || a[1] - b[1]).map(([e]) => e);

/** その時間（秒）までの、出ている選手・出た時間・場所ごとの時間・得点 */
export function timeline(g, until = g.done ? totalSec(g) : clockSec(g)) {
  const slots = slotsOf(g.form);
  const on = slots.map((_, i) => g.start?.[i] || '');
  const sec = {}, pos = {}, outOf = {}, bad = new Set();
  const starters = on.filter(Boolean);
  const cameOn = new Set();
  let t = 0;
  const pass = (to) => {
    const d = to - t;
    if (d > 0) on.forEach((p, i) => { if (!p) return; sec[p] = (sec[p] || 0) + d; (pos[p] ||= {})[slots[i].label] = (pos[p][slots[i].label] || 0) + d; });
    t = Math.max(t, to);
  };
  for (const e of sorted(g.events)) {
    if (e.t > until) break;
    if (e.type === 'sub') {
      if (!(e.slot in on) || (e.in && on.includes(e.in))) { bad.add(e.id); continue; }
      pass(e.t);
      outOf[e.id] = on[e.slot];
      on[e.slot] = e.in || '';
      if (e.in && !starters.includes(e.in)) cameOn.add(e.in);
    } else if (e.type === 'swap') {
      if (!(e.a in on) || !(e.b in on)) { bad.add(e.id); continue; }
      pass(e.t);
      outOf[e.id] = [on[e.a], on[e.b]];
      [on[e.a], on[e.b]] = [on[e.b], on[e.a]];
    }
  }
  pass(until);
  return { slots, on, sec, pos, starters, cameOn, outOf, bad };
}
export const scoreOf = (g) => ({ us: (g.events || []).filter((e) => e.type === 'goal').length, them: (g.events || []).filter((e) => e.type === 'opp').length });
export const mins = (s) => Math.round((s || 0) / 60);
export const groupOf = (label) => label.slice(-2);

/** 選手1人の、その試合 */
export function playerGame(g, pid, tl = timeline(g)) {
  const started = tl.starters.includes(pid), sub = tl.cameOn.has(pid);
  if (!started && !sub && !(g.squad || []).includes(pid)) return null;
  const n = g.notes?.[pid] || {};
  return {
    id: g.id, date: g.date, kind: g.kind, opp: g.opp || '', started, sub, sec: tl.sec[pid] || 0, total: totalSec(g),
    pos: Object.entries(tl.pos[pid] || {}).sort((a, b) => b[1] - a[1]),
    goals: (g.events || []).filter((e) => e.type === 'goal' && e.by === pid).length,
    assists: (g.events || []).filter((e) => e.type === 'goal' && e.as === pid).length,
    mvp: g.mvp === pid, good: n.good || [], next: n.next || [], goodText: n.goodText || '', nextText: n.nextText || '', score: scoreOf(g),
  };
}
/** 選手1人の、その練習 */
export function playerTrain(t, pid) {
  if (!(t.squad || []).includes(pid)) return null;
  const n = t.notes?.[pid] || {};
  return { id: t.id, date: t.date, kind: t.kind, good: n.good || [], next: n.next || [], goodText: n.goodText || '', nextText: n.nextText || '' };
}
const newer = (a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1);
/** 選手1人の、これまで（おわった試合と練習。新しい順）。よかったところ・課題は、試合と練習を日にちの順に合わせて見る */
export function playerRecord(pid, games, from = '', trains = []) {
  const list = (games || []).filter((g) => g.done && (!from || g.date >= from))
    .map((g, i) => [g, i]).sort(([a, i], [b, j]) => (a.date === b.date ? j - i : a.date < b.date ? 1 : -1))
    .map(([g]) => playerGame(g, pid)).filter(Boolean);
  const tlist = (trains || []).filter((t) => !from || t.date >= from).map((t) => playerTrain(t, pid)).filter(Boolean).reverse().sort(newer);
  const all = [...list, ...tlist].sort(newer);      // 同じ日なら、練習が先・試合があと（新しい順なので試合が前）
  const sum = (f) => list.reduce((a, x) => a + f(x), 0);
  const pos = {}, groups = { GK: 0, DF: 0, MF: 0, FW: 0 }, good = {}, next = {}, first = {}, last = {};
  for (const x of list) for (const [l, s] of x.pos) { pos[l] = (pos[l] || 0) + s; groups[groupOf(l)] += s; }
  for (const x of [...all].reverse()) {
    for (const t of x.next) { next[t] = (next[t] || 0) + 1; first[t] ||= x.date; last[t] = 'next'; }
    for (const t of x.good) { good[t] = (good[t] || 0) + 1; last[t] = 'good'; }
  }
  return {
    list, trains: tlist, games: list.filter((x) => x.started || x.sub).length, came: list.length,
    starts: list.filter((x) => x.started).length, subs: list.filter((x) => x.sub).length,
    sec: sum((x) => x.sec), total: sum((x) => x.total), goals: sum((x) => x.goals), assists: sum((x) => x.assists), mvps: list.filter((x) => x.mvp).length,
    pos: Object.entries(pos).sort((a, b) => b[1] - a[1]), groups, good, next,
    grown: Object.keys(first).filter((t) => last[t] === 'good'),      // 前は課題 → いちばん新しくは「よかった」
    focus: Object.keys(last).filter((t) => last[t] === 'next'),       // いまの課題
    focusText: all.find((x) => x.nextText)?.nextText || '',
  };
}
