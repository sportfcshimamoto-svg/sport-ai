// よどいこ係アプリの計算（画面なし）。2026年12月25日
// ①振り分け：毎月、どのグループも4枠ずつ（日にちと時間枠まで決める） ②LINEの当選報告を読む ③返金の回数を数える
import { isHoliday } from './coach.js';

const WD = '日月火水木金土';
const dt = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const wd = (s) => WD[dt(s).getDay()];
export const md = (s) => { const [, m, d] = s.split('-').map(Number); return m + '/' + d; };
export const addMonth = (month, n) => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
export const monthName = (month) => +month.split('-')[1] + '月';
export const lineUrl = (text) => 'https://line.me/R/share?text=' + encodeURIComponent(text);
export const hm = (min) => Math.floor(min / 60) + ':' + String(min % 60).padStart(2, '0');

// ---------- ①振り分け ----------
/** 1か月に1人が抽選に出す枠の数（2026-12-25 本人「毎月全員でひとり4枠をフルで使って」） */
export const MAX_SLOTS = 4;

/** はじめからチェックを入れる日：土日祝。年末年始（12/28〜1/3）は、1月のLINEに入っていなかったので外す */
export const usualDay = (date) => {
  const [, m, d] = date.split('-').map(Number);
  if ((m === 12 && d >= 28) || (m === 1 && d <= 3)) return false;
  const w = dt(date).getDay();
  return w === 0 || w === 6 || !!isHoliday(date);
};

export const datesOf = (slots) => [...new Set(slots.map((s) => s.date))].sort();

/**
 * 枠（日にちと時間）にグループを当てる（2026-12-25 本人「日にちとどの時間枠で抽選するかも指定しないと」）。どのグループも、ちがう枠に4回ずつ。1枠のグループの数は、なるべく同じ
 * slots：抽選する枠 [{date,s,e,key}]　start：先頭のグループ　groups：人がいるグループの番号 → { rows:[{date,s,e,key,pair:[0,1,2…]}], end：次の月の先頭 }
 */
export function allot(slots, start, groups) {
  const n = groups.length, S = slots.length, own = ({ date, s, e, key }) => ({ date, s, e, key });
  const order = [...slots].sort((a, b) => a.s - b.s || a.date.localeCompare(b.date));   // 時間の順に当てると、どのグループも早い枠とおそい枠が半分ずつになる
  if (!n || !S) return { rows: [], end: start };
  const total = n * Math.min(MAX_SLOTS, S), at = Math.max(0, groups.findIndex((g) => g >= start));
  const rows = order.map((x, i) => {
    const pair = [];
    for (let k = Math.floor(i * total / S); k < Math.floor((i + 1) * total / S); k++) pair.push(groups[(at + k) % n]);
    return { ...own(x), pair: pair.sort((a, b) => a - b) };
  });
  return { rows: rows.sort((a, b) => a.date.localeCompare(b.date) || a.s - b.s), end: groups[(at + Math.ceil(total / S)) % n] };   // 毎月同じ並びにならないように、先頭をずらす
}
/**
 * よどいこがいるかどうか（2026-12-26 本人「緑地と三小に時間が書いてあったら、よどいこはいらない。一小やその他に時間があっても、よどいこを優先で使う」）
 * places：表でその日に時間が書いてある、よどいこのほかの場所 { '2027-02-06': ['緑地'] }
 */
export const ENOUGH = ['緑地', '三小'];
export const noNeed = (places, date) => (places?.[date] || []).some((x) => ENOUGH.includes(x));
/** 表のよどいこの枠と、一小・その他だけの土日祝（よどいこの列がまだ空でも、9-11・11-13 を抽選する） */
export function withPlaces(slots, places = {}) {
  const have = new Set(slots.map((s) => s.date));
  const more = Object.keys(places).filter((d) => places[d].length && usualDay(d) && !have.has(d) && !noNeed(places, d)).flatMap((d) => makeSlots(d));
  return [...slots, ...more];
}
/** 1日の2枠。時間を言わなければ 9-11・11-13 */
export const makeSlots = (date, times = SLOT_TIMES.slice(0, 2)) => times.map(([s, e]) => ({ date, s, e, key: slotKey(date, s, e), name: '' }));
/**
 * はじめから抽選に選ぶ枠のしるし。基本は1日に 9-11 と 11-13 の2枠を同じグループが抽選する（2026-12-25 本人）ので、2枠そろっている日だけ。
 * そういう日が2日ないときは、ある枠を全部使う
 */
export function usualSlots(slots, places = {}) {
  const ok = slots.filter((x) => usualDay(x.date) && !noNeed(places, x.date)), two = SLOT_TIMES.slice(0, 2);
  const has = (d, [s, e]) => ok.some((x) => x.date === d && x.s === s && x.e === e);
  const full = datesOf(ok).filter((d) => two.every((t) => has(d, t)));
  return new Set((full.length * 2 < MAX_SLOTS ? ok : ok.filter((x) => full.includes(x.date) && two.some(([s]) => s === x.s))).map((x) => x.key));
}
/** 4枠でないグループ → [{ g, n }] */
export const notFull = (rows, groups) => groups.map((g) => ({ g, n: rows.filter((r) => r.pair.includes(g)).length })).filter((x) => x.n !== MAX_SLOTS);

// ---------- 自分の枠（2026-12-25 本人「割り振られた枠の中の、どの枠が当選したかを選べたらいい」） ----------
/** 追加枠（割り振り以外で、自分から抽選に出たとき）で選べる時間。13-15・15-17 は年に数回だけ */
export const SLOT_TIMES = [[540, 660], [660, 780], [780, 900], [900, 1020]];
export const slotKey = (date, s, e) => `${date.slice(0, 7)}:${date}|${s}|${e}`;
export const parseKey = (key) => { const [date, s, e] = key.slice(8).split('|'); return { date, s: +s, e: +e, key }; };
export const monthDates = (month) => { const [y, m] = month.split('-').map(Number); return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => month + '-' + String(i + 1).padStart(2, '0')); };
/** 自分のグループに割り振られた枠。rows: [{date, s, e, key, pair}]　groups: [[名前…]…] */
export function mySlots(rows, groups, me) {
  const g = groups.findIndex((x) => x.includes(me));
  return g < 0 ? [] : rows.filter((r) => r.pair.includes(g));
}

/** よどいこの抽選ページ（2026-12-26 本人「すぐに抽選ページへ行けるように」） */
export const LOTTERY_URL = 'https://www.yodoikopark.jp/login.html';
/** LINEの文。日にちの下に、時間枠ごとのグループ */
export const allotText = (month, rows, names) =>
  `${monthName(month)}の振り分けです。\nよろしくお願いします。\n\n` + datesOf(rows).map((d) => `${md(d)}（${wd(d)}）\n` + rows.filter((r) => r.date === d).map((r) => `${hm(r.s)}-${hm(r.e)}  ${[...new Set(r.pair)].map((i) => names[i]).join('・')}`).join('\n')).join('\n\n') + `\n\n抽選はこちらから\n${LOTTERY_URL}`;

/** 登録した人を、くじ引きで2人ずつのグループに分ける。1人あまったら、その人だけのグループを足す（2026-12-25 本人） */
export function makeGroups(names, rnd = Math.random) {
  const a = [...new Set(names)];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  const out = [];
  for (let i = 0; i < a.length; i += 2) out.push({ id: String.fromCharCode(65 + out.length), members: a.slice(i, i + 2) });
  return out;
}

// ---------- ②当選の報告を読む ----------
const half = (s) => String(s).replace(/[０-９Ａ-Ｚａ-ｚ：／]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, ' ');
const DASH = '[-－ー―‐–—〜~～]';
// 「1/17 9:00 - 11:00」「1/249:00-11:00」「1月31日(日) 11時〜13時」「1/16 11-13」
const SLOT = new RegExp(`(\\d{1,2})\\s*[/月]\\s*(\\d{1,2})日?\\s*(?:[(（][^)）]{1,3}[)）])?\\s*(1\\d|[6-9])(?:\\s*[:時]\\s*(\\d{2})?)?\\s*${DASH}\\s*(1\\d|2[01]|[7-9])(?:\\s*[:時]\\s*(\\d{2})?)?`, 'g');
const HEAD = new RegExp(`^(?:午前|午後)?\\s*\\d{1,2}:\\d{2}(?!\\s*${DASH})\\s+`);
const LOSE = /落選|ダメ|だめ|駄目|外れ|はずれ|ハズレ|残念|(当選|取れ|当たり)(しま|ま)?せん|取れなかった/;
const WIN = /当選|当たり|取れました|とれました/;

export const nameKey = (s) => String(s).replace(/(さん|コーチ|監督)$/, '').trim();

/** 文の中の係の人。1人に決まらない（「佐藤」だけ など）ときは '' */
export function findName(line, members) {
  const t = line.replace(/\s/g, '');
  const hits = members.filter((m) => nameKey(m) && t.includes(nameKey(m)));
  if (!hits.length) return '';
  const len = Math.max(...hits.map((m) => nameKey(m).length));
  const best = [...new Set(hits.filter((m) => nameKey(m).length === len))];
  return best.length === 1 ? best[0] : '';
}

/** LINEの文 → [{ m, d, s, e, name, result:'win'|'lose', sure }]（s,e は分） */
export function readReports(text, members) {
  const out = [];
  let cur = null;
  const fresh = () => ({ slots: [], sender: '', name: '', result: '', m: 0 });
  const flush = () => {
    if (cur && (cur.slots.length || cur.result === 'lose')) {
      const name = cur.name || cur.sender, result = cur.result || 'win', sure = !!cur.result;
      if (cur.slots.length) cur.slots.forEach((x) => out.push({ ...x, name, result, sure }));
      else out.push({ m: cur.m, d: 0, s: 0, e: 0, name, result, sure });
    }
    cur = fresh();
  };
  flush();
  for (const raw of half(text).split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    const isHead = HEAD.test(line);
    if (isHead) { flush(); line = line.replace(HEAD, ''); }
    const mon = line.match(/^(\d{1,2})月の抽選/);   // 枠のない落選の報告
    if (mon) { flush(); cur.m = +mon[1]; }
    const slots = [...line.matchAll(SLOT)].map((x) => ({ m: +x[1], d: +x[2], s: +x[3] * 60 + (+x[4] || 0), e: +x[5] * 60 + (+x[6] || 0) }))
      .filter((x) => x.m >= 1 && x.m <= 12 && x.d >= 1 && x.d <= 31 && x.e > x.s);
    // 時刻のない貼りつけ：前の人の報告が終わったあとに日にちが来たら、次の人
    if (slots.length && (cur.slots.length || cur.m) && (cur.result || cur.name)) flush();
    const hadSlots = cur.slots.length > 0 || slots.length > 0;
    cur.slots.push(...slots);
    const rest = line.replace(SLOT, ' ');
    if (LOSE.test(rest)) cur.result = 'lose'; else if (WIN.test(rest)) cur.result = 'win';
    const n = findName(rest, members);
    if (n) { if (isHead || !hadSlots) cur.sender = n; else cur.name = n; }
  }
  flush();
  return out;
}

/** 報告を表の枠に当てる → 1枠1行。status: ok / same(もう入っている) / other(ちがう人が入っている) / none(枠がない) / noname / dup */
export function matchReports(reports, slots, month) {
  const mo = +month.split('-')[1];
  const rows = [];
  for (const r of reports) {
    if (r.result !== 'win') continue;
    const date = month.slice(0, 5) + String(r.m).padStart(2, '0') + '-' + String(r.d).padStart(2, '0');
    const hit = r.m === mo ? slots.filter((s) => s.date === date && s.s >= r.s && s.e <= r.e) : [];
    if (!hit.length) { rows.push({ date, s: r.s, e: r.e, name: r.name, status: 'none', other: r.m !== mo }); continue; }
    for (const s of hit) rows.push({ date, s: s.s, e: s.e, name: r.name, key: s.key, had: s.name, sure: r.sure });
  }
  return rows.map((r, i) => (r.status ? r : { ...r, status: statusOf(r, rows.slice(0, i)) }));
}
export function statusOf(r, before) {
  if (!r.name) return 'noname';
  const twin = before.find((x) => x.key === r.key);
  if (twin) return nameKey(twin.name) === nameKey(r.name) ? 'same' : 'dup';
  if (!r.had) return 'ok';
  return nameKey(r.had) === nameKey(r.name) ? 'same' : 'other';
}

/** 落選の報告の文。枠は書かない（2026-12-25 本人「落選は枠を選ばせる必要ない」） */
export const loseText = (month, name) => `${monthName(month)}の抽選\n落選しました\n${name}`;
/** 当選の報告の文（係の人がLINEに書いていたのと同じ形。人ごとにまとめる） */
export function winText(list) {
  const by = new Map();
  for (const r of [...list].sort((a, b) => a.date.localeCompare(b.date) || a.s - b.s)) by.set(r.name, [...(by.get(r.name) || []), r]);
  return [...by].map(([name, a]) => a.map((r) => `${md(r.date)} ${hm(r.s)}-${hm(r.e)}`).join('\n') + `\n当選しました\n${name}`).join('\n\n');
}

// ---------- ③返金 ----------
/** 表に入っている名前から数える（手で入れた分も入る） */
export function countWins(slots) {
  const map = new Map();
  for (const s of [...slots].sort((a, b) => (a.date + a.s).localeCompare(b.date + b.s))) if (s.name) { const k = nameKey(s.name); if (!map.has(k)) map.set(k, { name: k, list: [] }); map.get(k).list.push(s); }
  return [...map.values()].sort((a, b) => b.list.length - a.list.length);
}
/** 毎月21日ごろ、会計担当へ：だれが何回当選したか（2026-12-26 本人。返金は半年に1回なので、ここではたのまない） */
export function monthText(month, counts) {
  return `${monthName(month)}分のよどいこの当選結果です。\n\n`
    + counts.map((c) => `${c.name}さん  ${c.list.length}回（${c.list.map((s) => `${md(s.date)} ${s.s / 60}-${s.e / 60}時`).join('、')}）`).join('\n')
    + `\n\n合計  ${counts.reduce((a, c) => a + c.list.length, 0)}回`;
}
/** 毎月16日ごろ、係のみなさんへ：結果の報告のお願い（2026-12-26 本人） */
export const askText = (month, url) => `${monthName(month)}分のよどいこの抽選の結果を、報告してください。\n当選も落選も、下のページ、もしくはアプリからお願いします。\n${url}`;
/** 返金は半年に1回（2026-12-26 本人）。3〜8月＝上半期、9〜2月＝下半期（会計の表の「上半期分(3月〜8月)」に合わせる）。その月が入る半年の、はじめの月 */
export function halfStart(month) { const m = +month.slice(5); return addMonth(month, -((m + 9) % 12 % 6)); }
export const halfMonths = (start) => Array.from({ length: 6 }, (_, i) => addMonth(start, i));
export const halfName = (start) => (start.endsWith('-03') ? '上半期（3月〜8月）' : '下半期（9月〜2月）');
export function refundText(start, counts, fee) {
  const n = counts.reduce((a, c) => a + c.list.length, 0);
  const yen = (x) => (x * fee).toLocaleString('ja-JP') + '円';
  return `${start.slice(0, 4)}年度 ${halfName(start)}分のよどいこの当選回数です。\n返金をお願いします。\n\n`
    + counts.map((c) => `${c.name}さん  ${c.list.length}回${fee ? '  ' + yen(c.list.length) : ''}`).join('\n')
    + `\n\n合計  ${n}回${fee ? '  ' + yen(n) : ''}`;
}
