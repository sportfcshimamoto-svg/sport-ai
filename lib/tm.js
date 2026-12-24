// TM（トレーニングマッチ）のお知らせ（Word）。
// 見本：デスクトップ\スポルト関係\タイムスケジュール\TM U○【相手】日付.docx（2024〜2025年度、19件とも同じ形）
//  ・A4縦。上に「SPORT FC」（紫、Rだけ黄色）
//  ・●対象／●日時／●会場／●参加チーム／（15-5-15）
//  ・表：番号・タイムテーブル・対戦表（ホーム－アウェイ）・審判（前半／後半）
//  ・1本目は SPORT FC が左、2本目は相手が左…と交互。審判は 前半＝左のチーム、後半＝右のチーム
//  ・下に「※」の注意書きと「以上不明な点がございましたら…」
import { para, table, buildDocx, inlinePic } from './docx.js';
import { toMin, toHM } from './schedule.js';
import { weekday } from './tournament.js';
import { RID_SPORTON } from './outputs.js';

export const MINCHO = '游明朝';                 // 見本の本文の字（Wordのはじめの字）
export const TITLE_FONT = 'HGP創英角ｺﾞｼｯｸUB';  // 見本の「SPORT FC」の字
const PURPLE = '7030A0', YELLOW = 'FFFF00';

/**
 * 学年ごとのはじめの値（見本から。U7だけ 10-5-10・9:30開始）
 * 2026年11月28日 本人：U8は12-5-12。人数は U7＝５人制、U8＝６人制、ほかは８人制。
 * 変えるときはここの数字を直す（TMタブの「人数」「競技時間」でその回だけ変えることもできる）
 */
export const TM_GRADES = [
  { id: 'U6', target: 'U-6', half: 10, brk: 5, start: '9:30', players: 5 },   // 年長。はじめの値はU7と同じ（2026年12月25日 本人「U6も選べるように」）
  { id: 'U7', target: 'U-7', half: 10, brk: 5, start: '9:30', players: 5 },
  { id: 'U8', target: 'U-8', half: 12, brk: 5, start: '9:40', players: 6 },
  { id: 'U9', target: 'U-9', half: 15, brk: 5, start: '9:40', players: 8 },
  { id: 'U10', target: 'U-10', half: 15, brk: 5, start: '9:40', players: 8 },
  { id: 'U11', target: 'U-11', half: 15, brk: 5, start: '9:40', players: 8 },
  { id: 'U12', target: 'U-12', half: 15, brk: 5, start: '9:40', players: 8 },
];
/** 「○人制」で選べる人数（空＝書かない） */
export const PLAYERS = [5, 6, 7, 8];
const FW = (n) => String(n).replace(/\d/g, (c) => '０１２３４５６７８９'[c]);   // 見本は「５人制」と全角
export const playersText = (n) => (n ? `${FW(n)}人制` : '');

/**
 * チームの組み合わせ（2026年12月2日 本人「スポルトと相手1チームだけやけど、あと2パターン選択して作れるように」）
 *  1v1：スポルト＋相手1チーム（これまでの形）
 *  1v2：スポルト＋相手2チーム。1面で1試合ずつ、3チームがじゅんばんに（休むチームが1つ）
 *  2v2：スポルト2チーム＋相手2チーム。2面で同じ時間に2試合
 *  審判はどれも 前半＝左のチーム、後半＝右のチーム（これまでと同じ）
 */
export const PATTERNS = [
  { id: '1v1', label: 'スポルト＋相手1チーム', courts: 1 },
  { id: '1v2', label: 'スポルト＋相手2チーム', courts: 1 },
  { id: '2v2', label: 'スポルト2チーム＋相手2チーム（2面）', courts: 2 },
];
export const patternOf = (id) => PATTERNS.find((p) => p.id === id) || PATTERNS[0];
/** 試合に出るチームの名前 { us:[…], op:[…] } */
export function tmTeams(t) {
  const pat = patternOf(t.pattern), us = (t.us || 'SPORT FC').trim();
  const op1 = (t.opponent || '').trim() || (pat.id === '1v1' ? '相手チーム' : '相手チーム1');
  const op2 = (t.opponent2 || '').trim() || '相手チーム2';
  if (pat.id === '1v2') return { us: [us], op: [op1, op2] };
  if (pat.id === '2v2') return { us: [(t.usA || '').trim() || `${us} A`, (t.usB || '').trim() || `${us} B`], op: [op1, op2] };
  return { us: [us], op: [op1] };
}

export const tmGradeOf = (id) => TM_GRADES.find((g) => g.id === id) || TM_GRADES.find((g) => g.id === 'U8');

/**
 * 会場（3か所）と、その会場の車の乗り入れの文（過去のTM 19件で、会場ごとにいつも同じ文だった）
 */
export const VENUES = [
  { name: '淀川河川公園島本地区グラウンド', car: '会場への車の乗り入れに、特に制限はありません。併設の無料駐車場をご利用ください。' },
  { name: '水無瀬川緑地公園グラウンド', car: '会場への車の乗り入れは、４台程度でお願いいたします。' },
  { name: '島本町立第三小学校グラウンド', car: '会場への車の乗り入れは、４台程度でお願いいたします。' },
];
export const venueOf = (name) => VENUES.find((v) => v.name === name) || VENUES[0];
/** カレンダーの場所の書き方 → TMの会場（よそのグラウンドなら null。そのときは相手チームがお知らせを作る） */
export function venueFromPlace(s) {
  const t = String(s || '');
  if (/よどいこ|淀川河川/.test(t)) return VENUES[0];
  if (/緑地/.test(t)) return VENUES[1];
  if (/三小|第三小/.test(t)) return VENUES[2];
  return null;
}
/** カレンダーの学年（'1'〜'6'）→ TMの学年（U7〜U12） */
/**
 * カレンダーの件名の相手の部分 → 相手チームの名前のならび（2026年12月2日 本人「日程表にTM〇○　〇○や〇○ 〇○となっていたら３チームまわし」）
 * 「上牧FC 如是」「上牧FC　如是」「上牧FC・如是」「太子橋FC、高槻桜台FC」→ 2チーム。「玉島如是」のようにあいだがないものは1チームと読む
 * 件名にまじる、チームでないもの（コーチの名前・（宮下→四小）・U-7・vs・現地・会場の書きのこし…）はのぞく
 * 「FC 茨木 ESB ボーイズ」「高槻桜台 FC」「京都 神明JSC」のように、名前の中にあきがあるものは1つにつなぐ
 */
export const NOT_TEAM_NAMES = ['鈴木', '宮下'];   // 件名に書くコーチの名前（チームとまちがえないように）。ふえたら足す
const PREFIX = /^(FC|京都)$/i;                                   // 次とつなぐ
// 「RESC A  RESC B」のように同じチームが2チームで出るときの A・B（スポルトFC紫・黄 のようなもの）も前とつなぐ（2026年12月2日 本人）
const SUFFIX = /^(FC|SC|SS|SSS|JSC|JFC|ESB|ボーイズ|ジュニア|Jr\.?|[A-D]|[Ａ-Ｄ]|紫|黄|白|黒|赤|青|緑)$/i;   // 前とつなぐ
export function splitOpponents(vs) {
  const parts = String(vs || '')
    // （宮下→四小）（上牧FC合同）のようなメモはのぞく。（KSC,池の里）のように相手を書いたかっこは、中身を使う
    .replace(/[（(]([^）)]*)[）)]?/g, (_, x) => (/→|合同|メモ/.test(x) || NOT_TEAM_NAMES.some((n) => x.includes(n)) ? ' ' : ` ${x} `))
    .split(/[\s・·,、，]+/)
    .map((w) => w.replace(/^vs\.?/i, '').replace(/他$/, '').trim())
    .filter((w) => w && !NOT_TEAM_NAMES.includes(w)
      && !/^(U-?\d+|\d+|AM|PM|午前|午後|終日|Kids)$/i.test(w)
      && !/年|現地|集合|\d+[時:;]|緑地|グラウンド|地区|島本|無瀬|水瀬|小学校/i.test(w));
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    if (PREFIX.test(w) && i + 1 < parts.length && !SUFFIX.test(parts[i + 1])) { parts[i + 1] = `${w} ${parts[i + 1]}`; continue; }
    if (SUFFIX.test(w) && out.length) { out[out.length - 1] += ` ${w}`; continue; }
    out.push(w);
  }
  return out;
}

export const tmGradeFromYear = (g) => (/^[1-6]$/.test(String(g)) ? `U${Number(g) + 6}` : null);

/** 学年を選んだときの、はじめの値 */
export function tmDefaults(gradeId) {
  const g = tmGradeOf(gradeId);
  return {
    grade: g.id, target: g.target, half: g.half, brk: g.brk, players: g.players, extra: '',
    pattern: '1v1', short: false, shortMin: 10, us: 'SPORT FC', opponent: '', opponent2: '', usA: '', usB: '',
    year: null, month: null, day: null,
    open: '', close: '',            // 「9:00～12:00 ごろ」。空なら書かない
    arrive: '9:00',                 // 「※9時00分以降にお越しください。」
    place: VENUES[0].name,
    start: g.start, matchMin: Math.ceil((g.half * 2 + g.brk) / 5) * 5, gap: 10, count: 3,
    car: VENUES[0].car,             // 会場を選ぶと、その会場の文に入れかわる
    rain: '7:30',
    contact: '',   // 公開するので個人名は入れておかない（入力した名前はその端末に保存される）
    extraNotes: '',
  };
}

/** 9:00 → 9時00分 */
const addMin = (hm, n) => toHM(toMin(hm) + n);

/**
 * カレンダーのTMの予定から、TMタブの中身をうめる（2026年11月28日 本人「相手が決まったら、AI社員がタイムスケジュールを作って、わたしは確認だけ」）
 * m：{ date:'2026-12-06', grade:'U10', vs, open, close, start?, place, players? }
 *   open/close：件名の時間（「9:00-12:00」）。start：説明の【時間】の始まり（あれば1本目の開始）
 * 決まり：1本目は 来てもらう時間の40分後（U7は30分後）。8:40 のように「集合」の時間なら、次のちょうどの時間に来てもらう。
 *        本数は終わりの時間までに入るだけ（6本まで）。雨天の判断は 1本目が10時まで→7:30、12時まで→9:30、そのあと→11:00（過去のTMから）
 */
export function tmFromMatch(m, base = {}) {
  const g = tmGradeOf(m.grade || 'U8'), v = venueFromPlace(m.place) || VENUES[0];
  const t = { ...tmDefaults(g.id), us: base.us || 'SPORT FC', contact: base.contact || '' };
  const [y, mo, d] = String(m.date || '').split('-').map(Number);
  Object.assign(t, { year: y || null, month: mo || null, day: d || null, opponent: m.vs || '', place: v.name, car: v.car });
  // 件名に相手が2つあれば3チームまわし（スポルト＋相手2チーム）。
  // ただし1年生（U7）は人数が多くスポルトが2チーム出せるので、4チームまわし（2面）（2026年12月2日 本人）
  const ops = splitOpponents(m.vs);
  if (ops.length === 1) t.opponent = ops[0];
  if (ops.length === 2) {
    Object.assign(t, { pattern: g.id === 'U7' ? '2v2' : '1v2', opponent: ops[0], opponent2: ops[1], usA: base.usA || '', usB: base.usB || '' });
  }
  if (m.players) t.players = Number(m.players);
  if (m.holiday) t.holiday = true;
  const lead = g.id === 'U6' || g.id === 'U7' ? 30 : 40;
  const ok = (s) => /^\d{1,2}:\d{2}$/.test(s || '');
  let arrive = ok(m.open) ? m.open : '';
  if (arrive && toMin(arrive) % 60 !== 0 && toMin(arrive) % 60 >= 30) arrive = toHM(Math.ceil(toMin(arrive) / 60) * 60);   // 8:40（集合・コート作り）→ 9:00
  if (ok(m.start)) { t.start = m.start; if (!arrive || toMin(arrive) >= toMin(m.start)) arrive = addMin(m.start, -lead); }
  else if (arrive) t.start = addMin(arrive, lead);
  if (arrive) { t.arrive = arrive; t.open = arrive; }
  if (ok(m.close)) {
    t.close = m.close;
    const slot = Number(t.matchMin), step = slot + Number(t.gap);
    t.count = Math.max(1, Math.min(6, Math.floor((toMin(m.close) - toMin(t.start) - slot) / step) + 1));
  }
  const s0 = toMin(t.start);
  t.rain = s0 <= 600 ? '7:30' : s0 <= 720 ? '9:30' : '11:00';
  return t;
}

const jpTime = (s) => { const m = String(s || '').replace('：', ':').match(/(\d{1,2}):(\d{2})/); return m ? `${Number(m[1])}時${m[2]}分` : String(s || ''); };

/**
 * 1本ずつの時間と対戦。2面のときは、同じ時間（同じ no）に court 'A面'・'B面' の2試合
 *  1v1：S－相手、相手－S … と交互
 *  1v2：S－相手1、相手1－相手2、相手2－S、（左右を入れかえて）相手1－S、相手2－相手1、S－相手2 …
 *  2v2：A面 SA－相手1・B面 SB－相手2 → A面 相手2－SA・B面 相手1－SB … と交互（スポルトどうし・相手どうしはしない）
 */
export function tmMatches(t) {
  const slot = Number(t.matchMin), gap = Number(t.gap);
  const { us, op } = tmTeams(t), pat = patternOf(t.pattern);
  // スポルト＋相手2チームで「④⑤⑥は10分1本でもうひと回り」（2026年12月2日 本人）：①〜③はいつもの枠、④〜⑥は shortMin 分の1本
  const short = pat.id === '1v2' && !!t.short, shortMin = Number(t.shortMin) || 10;
  const n = short ? 6 : Math.max(1, Math.min(8, Number(t.count) || 3));
  const len = (i) => (short && i >= 3 ? shortMin : slot);
  const begin = (i) => toMin(t.start) + [...Array(i)].reduce((a, _, j) => a + len(j) + gap, 0);
  const time = (i) => ({ no: i + 1, from: toHM(begin(i)), to: toHM(begin(i) + len(i)) });
  // 1本だけの試合は前半・後半がないので、審判は左のチームが1人（表は前半・後半のマスを1つにまとめる）
  const game = (i, home, away, court = '') => (short && i >= 3
    ? { ...time(i), court, home, away, ref1: home, ref2: '', refOne: true }
    : { ...time(i), court, home, away, ref1: home, ref2: away });
  if (pat.id === '2v2') {
    return [...Array(n)].flatMap((_, i) => (i % 2
      ? [game(i, op[1], us[0], 'A面'), game(i, op[0], us[1], 'B面')]
      : [game(i, us[0], op[0], 'A面'), game(i, us[1], op[1], 'B面')]));
  }
  if (pat.id === '1v2') {
    const order = [[us[0], op[0]], [op[0], op[1]], [op[1], us[0]]];
    return [...Array(n)].map((_, i) => {
      const [a, b] = order[i % 3];
      return Math.floor(i / 3) % 2 ? game(i, b, a) : game(i, a, b);
    });
  }
  return [...Array(n)].map((_, i) => (i % 2 ? game(i, op[0], us[0]) : game(i, us[0], op[0])));
}

/** 画面と書き出しで使う文をそろえる */
export function tmPrepare(t) {
  const wd = t.year && t.month && t.day ? weekday(t.year, t.month, t.day) : '';
  const date = t.month && t.day ? `${t.month}月${t.day}日（${wd}${t.holiday ? '・祝' : ''}）` : '';
  const hours = t.open && t.close ? `${t.open}～${t.close} ごろ` : t.open ? `${t.open}～` : '';
  const arrive = t.arrive ? `※${jpTime(t.arrive)}以降にお越しください。` : '';
  const shortText = patternOf(t.pattern).id === '1v2' && t.short ? `④～⑥は${Number(t.shortMin) || 10}分1本` : '';
  const timeText = [`${t.half}-${t.brk}-${t.half}`, playersText(t.players), shortText, t.extra].filter(Boolean).join('　');
  const notes = [
    '審判は上記の通りお願いいたします。一人審判でお願いいたします。',
    '試合終了後のベンチ挨拶は、時間短縮のため割愛致します。',
    t.car,
    t.rain ? `雨天中止の判断は、当日${jpTime(t.rain)}に判断します。` : '',
    ...String(t.extraNotes || '').split('\n'),
  ].map((s) => String(s || '').trim()).filter(Boolean);
  const dots = t.year && t.month && t.day ? `${t.year}.${t.month}.${t.day}` : '';
  const { us, op } = tmTeams(t), pat = patternOf(t.pattern);
  const opNames = pat.id === '1v1' ? [(t.opponent || '相手').trim()] : [t.opponent, t.opponent2].map((s) => (s || '').trim()).filter(Boolean);
  const fileName = `TM ${t.grade}【${opNames.join('・') || '相手'}】${dots}.docx`.replace(/[\\/:*?"<>|]/g, '');
  return {
    lines: {
      target: `●対象　${t.target}`,
      date: `●日時　${date}${hours}　${arrive}`.replace(/　+$/, ''),
      place: `●会場　${t.place}`,
      teams: '　' + [...op, ...us].map((s) => `＊${s}`).join('　　'),
      time: `（${timeText}）`,
    },
    matches: tmMatches(t), notes, courts: pat.courts,
    closing: `以上不明な点がございましたら、${t.us || 'SPORT FC'} ${t.contact || ''}までご連絡ください。`.replace(/ までご/, 'までご'),
    fileName,
  };
}

const CIRCLED = '①②③④⑤⑥⑦⑧';

/** TM.docx を作る（img は loadImages() の結果。なければ絵なし） */
export async function tmDocx(t, img) {
  const p = tmPrepare(t);
  const F = { font: MINCHO, size: 12 };
  // スポルトン：「SPORT FC」のすぐ右（2026年11月8日 本人の指定）。
  // 浮かせて置くとスマホのアプリで位置がずれたので、文字と同じ行に並べる
  const pic = img?.sporton ? inlinePic(img.sporton, RID_SPORTON, { height: 2.0 }) : '';
  let x = para([
    { text: 'SPO', color: PURPLE }, { text: 'R', color: YELLOW }, { text: 'T FC', color: PURPLE }, { text: pic ? ' ' : '' },
  ], { font: TITLE_FONT, size: 24, bold: true, align: 'center', after: 10, post: pic });
  const gap = { ...F };   // 見本は 段落のあきなし（Wordの行の目盛りで1行ずつあく）
  x += para(p.lines.target, gap);
  x += para(p.lines.date, gap);
  x += para(p.lines.place, gap);
  x += para('●参加チーム', gap);
  x += para(p.lines.teams, gap);
  x += para(p.lines.time, { ...F });

  // 表（列の幅は見本のまま。単位 cm）。2面のときは「コート」の列を足し、番号と時間は2行をまとめる
  const two = p.courts === 2;
  const cols = two ? [0.74, 3.1, 1.2, 2.8, 0.9, 2.8, 2.78, 2.78] : [0.74, 3.49, 3.0, 1.05, 2.94, 3.0, 2.92];
  const B = 12, b = 6;
  const c = (content, borders, extra = {}) => ({ content, borders, ...F, ...extra });
  const courtHead = (bd, vm) => (two ? [c(vm === 'restart' ? 'コート' : '', bd, { vmerge: vm })] : []);
  const head1 = { height: 0.99, cells: [
    c('', { top: B, bottom: B, right: B, left: B }, { vmerge: 'restart' }),
    c('タイムテーブル', { top: B, left: B, right: B }, { vmerge: 'restart' }),
    ...courtHead({ top: B, left: B, right: B }, 'restart'),
    c('対戦表', { top: B, left: B, bottom: B, right: B }, { span: 3, vmerge: 'restart' }),
    c('審判', { top: B, left: B, bottom: b, right: B }, { span: 2 }),
  ] };
  const head2 = { height: 1.15, cells: [
    c('', { bottom: B, right: B, left: B }, { vmerge: 'continue' }),
    c('', { left: B, bottom: B, right: B }, { vmerge: 'continue' }),
    ...courtHead({ left: B, bottom: B, right: B }, 'continue'),
    c('', { left: B, bottom: B, right: B }, { span: 3, vmerge: 'continue' }),
    c('前半', { top: b, left: B, bottom: B, right: b }),
    c('後半', { top: b, left: b, bottom: B, right: B }),
  ] };
  const rows = p.matches.map((m, i) => {
    const last = i === p.matches.length - 1 ? B : b;
    const first = !two || m.court === 'A面';            // 2面のとき、番号と時間は A面の行に書いて B面の行とまとめる
    const vm = two ? { vmerge: first ? 'restart' : 'continue' } : {};
    return { height: two ? 0.9 : 1.13, cells: [
      c(first ? (CIRCLED[m.no - 1] || String(m.no)) : '', { top: B, left: B, bottom: last, right: B }, vm),
      c(first ? `${m.from} ～ ${m.to}` : '', { left: B, bottom: last, right: B }, vm),
      ...(two ? [c(m.court, { left: B, bottom: last, right: B })] : []),
      c(m.home, { left: B, bottom: last, right: b }),
      c('－', { left: b, bottom: last, right: b }),
      c(m.away, { left: b, bottom: last, right: B }),
      ...(m.refOne ? [c(m.ref1, { left: B, bottom: last, right: B }, { span: 2 })]
        : [c(m.ref1, { left: B, bottom: last, right: b }), c(m.ref2, { left: b, bottom: last, right: B })]),
    ] };
  });
  x += table(cols, [head1, head2, ...rows], { border: B, inner: b });

  x += para('', { font: MINCHO, size: 6 });
  p.notes.forEach((n) => { x += para(`※　${n}`, { ...F, lineExact: 16 }); });
  x += para(p.closing, { ...F, before: 6 });

  const media = img?.sporton ? [{ rid: RID_SPORTON, ...img.sporton }] : [];
  // 余白：見本と同じ 上下2.54cm・左右1.9cm
  return buildDocx(x, { landscape: false, margins: [2.54, 1.9, 2.54, 1.9], media });
}
