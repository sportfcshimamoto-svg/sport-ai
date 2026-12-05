// 俺専用トレーニングアプリ（app/coach/）のメニュー作り。AIもインターネットも使わない。
// 2026年12月5日 本人の希望：
//   ・金曜は体育館（lib/training.js の buildMenu をそのまま使う）、土日はグラウンド練習、試合の日もある
//   ・土日に見るのは 1年 か 4,5年。時間はいつものセット（1-3年 9:00-10:45、4,5年 10:30-12:45）
//   ・試合の日：その日のテーマと問いかけ・選手ひとりずつのメモ・試合のあとのメモ（結果は主役にしない）
//   ・練習の箱を自分で足す／使わない練習を外す・月のテーマを自分で決める
// グラウンドもエコロジカル・アプローチ（相手・味方・ゴールのあるゲームの形、条件を変える、問いかける）で作る。
import {
  D, G, ROPE, RUN, COORD, FEEL, THEMES, IDEALS, ABILITIES, WAYS, RULES,
  buildMenu, parse, ymd, weekNo, pick,
} from './training.js';

export { THEMES, IDEALS, ABILITIES, WAYS, ymd, parse };

// ---------- 日の種類 ----------
export const KINDS = { gym: '体育館', ground: 'グラウンド', match: '試合', off: '休み' };
export const GROUND_GRADES = { 1: '1年', 45: '4,5年' };
export const MATCH_GRADES = { 1: '1年', 4: '4年', 5: '5年' };
// 祝日（2026-12-06 本人「祝日は練習か試合が入るよ」→ 祝日はグラウンドの日。試合なら上のボタンで変える）
// 祝日法のきまりで計算する（ネットなし）：決まった日・ハッピーマンデー・春分/秋分・振替休日・国民の休日
const equinox = (y, base) => Math.floor(base + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
const nthMonday = (y, m, n) => { const w = new Date(y, m - 1, 1).getDay(); return 1 + ((8 - w) % 7) + (n - 1) * 7; };
const baseHoliday = (y, m, d) => {
  const fixed = { '1-1': 1, '2-11': 1, '2-23': 1, '4-29': 1, '5-3': 1, '5-4': 1, '5-5': 1, '8-11': 1, '11-3': 1, '11-23': 1 };
  if (fixed[`${m}-${d}`]) return true;
  if ((m === 1 && d === nthMonday(y, 1, 2)) || (m === 7 && d === nthMonday(y, 7, 3))
    || (m === 9 && d === nthMonday(y, 9, 3)) || (m === 10 && d === nthMonday(y, 10, 2))) return true;
  return (m === 3 && d === equinox(y, 20.8431)) || (m === 9 && d === equinox(y, 23.2488));
};
export const isHoliday = (date) => {
  const t = parse(date); const at = (n) => { const x = new Date(t); x.setDate(x.getDate() + n); return x; };
  const is = (x) => baseHoliday(x.getFullYear(), x.getMonth() + 1, x.getDate());
  if (is(t)) return true;
  if (t.getDay() !== 0 && is(at(-1)) && is(at(1))) return true; // 国民の休日（祝日にはさまれた日）
  for (let i = 1; t.getDay() !== 0; i++) { const x = at(-i); if (!is(x)) break; if (x.getDay() === 0) return true; } // 振替休日
  return false;
};
// ---------- AI社員（監督AI・トレーナーAI・コーチAI）のメニュー ----------
// 2026-12-06 本人「監督AI・ウォーミングアップをつくるトレーナーAI・トレーニングメニューを準備するコーチAIをつくりたい。
//   コーチAIは指導者ライセンスA級。プレイモデルはバルサアカデミーを参考に」
// AI社員（パソコンの Claude。まとめ役 Club Coordinator が動かす）が app/coach/staff/ に書いて公開する：
//   plan.json＝監督AI（プレイモデル・月のテーマ・試合の日の指示・選手ごとのアドバイス）
//   days.json＝トレーナーAI（ウォーミングアップ）とコーチAI（トレーニング）の日ごとのメニュー。キーは「日にち」か「日にち@学年」
// ファイルがない日・とどかないときは、今までのアプリのメニューが出る（自分で決めたテーマ・自分で変えた日の種類が先）
let STAFF = { plan: null, days: null };
export const setStaff = (s) => { STAFF = { plan: s?.plan || null, days: s?.days || null }; };
export const staffPlan = () => STAFF.plan;
export const BY = { director: '監督AI', trainer: 'トレーナーAI', coach: 'コーチAI' };
const staffMatch = (date) => STAFF.plan?.matches?.[date] || null;
const staffDay = (key) => STAFF.days?.days?.[key] || null;

export const autoKind = (date) => {
  if (staffMatch(date)) return 'match';   // カレンダーのTM・大会（監督AIが入れる）
  const w = parse(date).getDay();
  return w === 5 && !isHoliday(date) ? 'gym' : w === 0 || w === 6 || isHoliday(date) ? 'ground' : 'off';
};
export const wdOf = (date) => '日月火水木金土'[parse(date).getDay()];
export const addDays = (date, n) => { const d = parse(date); d.setDate(d.getDate() + n); return ymd(d); };
// 選手の学年が、その日の学年に入るか（4,5年の日は4年と5年）
export const gradeHas = (dayGrade, g) => String(dayGrade).split('').includes(String(g));

// ---------- 選手のよかったところ（めざす選手像＋今月の問題）。数を数えて「分析」にする ----------
export const TAGS = [...IDEALS.map((i) => i.name), '今月の問題でいいプレー', '新しいことにチャレンジ'];

// ---------- グラウンドのきまり ----------
export const GROUND_RULES = [
  '1人1球・待たない。コートを何面も作って、全員がたくさんさわる',
  'グラウンドは広いので、コートは体育館の1.5〜2倍に。遠くへけるのも、ゲームの中で必要ならOK',
  '水は15〜20分ごと。暑い日・寒い日は休けいを長めに',
];
export const MATCH_WAYS = [
  '結果より「今月の問題にどれだけチャレンジできたか」を見る',
  'ベンチからは答えを言わない。ハーフタイムに問いかける',
  'チャレンジして失敗したプレーをほめる',
];

// ---------- グラウンドのアップ（鬼ごっこ・ボールあり） ----------
const GW = (name, how, see, q, easy, hard, gear = 'ボール・マーカー・ビブス') => D(name, how, see, q, easy, hard, gear);
export const GROUND_WARM = [
  GW('ボールあり しっぽとり', '全員1球でドリブルしながら、しっぽ（ビブス）をとり合う。とられても続ける。エリアは25m四方くらい。', '顔を上げてまわりを見ているか', ['とられないために、どこを見ていた？'], 'エリアを広く・ボールは手で持ってもOK', 'エリアをせまく'),
  GW('こおり鬼ドリブル', '鬼（ボールなし）3〜4人にタッチされたら、ボールを頭にのせてこおる。仲間がまたの下にボールを通したら動ける。', '助けに行くか、にげるかを自分で決めているか', ['いつ助けに行った？'], '鬼を少なく', '鬼を多く・エリアをせまく'),
  GW('ゲート鬼', 'マーカー2つのゲートをたくさん置く。ドリブルでゲートを通ると1点。鬼（ボールなし）にボールをさわられたら0点からやり直し。', 'あいているゲートを見つけているか', ['どうやってあいているゲートを見つけた？'], 'ゲートを大きく', '同じゲートを2回続けて通れない'),
  GW('陣地とりあそび', '4すみに陣地（マーカーの四角）。全員ドリブル、笛で近くの陣地にボールごと入る。最後に入った人が鬼。', 'すばやく判断しているか', ['どの陣地に行くか、いつ決めた？'], '陣地を大きく', '陣地を1つへらす'),
  GW('ボール運びリレー鬼', '2チーム。まん中のボールの山から自分の陣地へドリブルで1球ずつ運ぶ。相手の陣地からとってきてもよい。', 'どこからとるのがとくかを考えているか', ['どこから運ぶのがよかった？'], '2分', '1人2球まで持てる'),
];

// ---------- グラウンドのゲーム（学年ごと） ----------
export const GROUND_GAMES = {
  1: [
    G('4対4 マーカーゴール', 'ゴールキーパーなし。マーカーゴール（3m）を2つずつ。15m×20mくらいのコートを2〜3面。', '夢中でボールを追っているか（だんごでもOK）', ['ゴールに近づくには、どうした？'], 'ボールを2球入れる', 'ゴールを1つにする'),
    G('3対3 ゴール4つ', 'どちらのチームも、ゴールが2つずつ（左右）。どちらに入れてもよい。', 'あいているゴールに気づいているか', ['どっちのゴールをねらった？なぜ？'], 'コートを小さく', 'ゴールを小さく'),
    G('5対5 ドリブル通過も1点', 'ゴールに入れたら1点、相手のゴールラインをドリブルで通っても1点。', 'ゴールへ向かう気持ちが出ているか', ['どうやって点をとった？'], 'ゴールを大きく', '通過は0点'),
  ],
  45: [
    G('8対8 今月の条件つきゲーム', '8人制のコート（ゴールがあれば使う）。今月の問題に合わせた条件を1つ入れる（例：うばってから10秒以内のゴールは2点）。', '今月の問題をゲームの中でといているか', ['今月の問題、どの場面でためせた？'], '人数を少なく（6対6・2面）', '条件を2つにする'),
    G('6対6 ゴール3つ', 'どちらのチームもゴールが3つ（左・まん中・右）。どこに入れてもよい。2面。', 'あいているゴールへ運べているか', ['どこがあいていた？どうやって気づいた？'], 'ゴールを大きく', 'まん中のゴールは2点'),
    G('7対7 フリーマン2人', '攻めている方の味方になるフリーマン（ビブスの色を変える）が2人。', '人数が多い所を使えているか', ['フリーマンをどう使った？'], 'フリーマン3人', 'フリーマンは2タッチまで'),
  ],
};

// ---------- 試合前のアップ ----------
export const MATCH_RONDO = [
  G('4対1 ボール回し', '6m四方の四角で4人が回し、1人がうばう。うばったら、とられた人と交代。', 'もらいやすい場所に動いているか', ['どこにいたらもらいやすかった？'], '四角を広く', '2タッチまで', 'ボール・マーカー'),
  G('5対2 ボール回し', '8m四方で5人が回し、2人がうばう。10本で1点。', 'こまったときにどうしているか', ['こまったときは、どうした？'], '四角を広く', '2タッチまで', 'ボール・マーカー'),
  G('3対3＋2 キープ', '3対3、フリーマン2人は持っている方の味方。5本で1点。', '体の向きを作ってもらっているか', ['前を向いてもらえたのはどんなとき？'], 'フリーマン3人', '3本パスしたら逆へ', 'ボール・マーカー・ビブス'),
];

// ---------- 自分で足した練習・使わない練習・自分で決めたテーマ ----------
// data = { drills: [{id, slot, ab?, theme?, name, how, see, q:[], easy, hard, gear}], hidden: [練習の名前], coachThemes: {'2027-01': {'1': {text, at}, '45': {…}}} }
//   （前の themes: {'2027-01': {base, title, problem}} は使わなくなった。2026-12-06）
export const SLOTS = {
  rope: 'なわとび（体育館）', run: 'ランニング（体育館）', coord: 'コーディネーション（体育館）',
  warm: 'アップ（グラウンド・試合）', feel: '1人1球のゲーム', rondo: 'ボール回し（試合前）',
  main: '問題をとくゲーム', game: 'ゲーム',
};
export const BUILTIN = {
  rope: ROPE, run: RUN, coord: COORD, warm: GROUND_WARM, feel: FEEL, rondo: MATCH_RONDO,
  main: Object.values(THEMES).flatMap((t) => t.steps), game: [...Object.values(THEMES).flatMap((t) => t.games), ...GROUND_GAMES[1], ...GROUND_GAMES[45]],
};
// ---------- 月のテーマ ----------
// 2026-12-06 本人「今月のテーマは学年ごとに代表である私が決める。テーマを短い文章で書いて、その意図を理解して監督には仕事をしてほしい」
//   代表がアプリで学年ごとに入れる（data.coachThemes。日程の Apps Script にも残して、監督AIが読む）
//   → 監督AIが意図を読みとって plan.json の months['2027-01']['1'] に { text（代表のことばそのまま）, problem, aim, keys, weeks } を書く
//   金曜の体育館（1〜6年いっしょ）は月のテーマなし。いつも「体つくりとボールフィーリング」
export const THEME_GRADES = { 1: '1年', 45: '4,5年' };
export const themeGradeOf = (g) => (String(g) === '1' ? '1' : '45');
export const FRIDAY = {
  title: '体つくりとボールフィーリング',
  problem: 'グラウンドでいいプレーをするために、体とボールの感覚をみがこう',
  aim: '金曜の体育館（1〜6年いっしょ）は、グラウンド練習で高いパフォーマンスを出すためのトレーニング。',
};
export const myTheme = (data, month, g) => String(data?.coachThemes?.[month]?.[g]?.text || '').trim();
// まだ決まっていない学年（その月）
export const missingThemes = (data, month) => Object.keys(THEME_GRADES).filter((g) => !myTheme(data, month, g));

export function themeOf(date, data = {}, grade = '') {
  const m = parse(date).getMonth() + 1;
  const key = date.slice(0, 7);
  const base = { ...THEMES[m], base: m };
  if (grade === 'gym') return { ...base, ...FRIDAY, steps: FEEL, friday: true };
  const g = themeGradeOf(grade);
  const mine = myTheme(data, key, g);
  if (!mine) return { ...base, grade: g, mine: '', missing: true };
  const ai = STAFF.plan?.months?.[key]?.[g];
  const read = !!(ai && String(ai.text || '').trim() === mine);   // 監督AIが今のことばで読みとったか
  return {
    ...base, grade: g, mine, title: mine,
    problem: (read && ai.problem) || mine, aim: read ? ai.aim || '' : '', keys: read ? ai.keys || [] : [], weeks: read ? ai.weeks || [] : [],
    ai: read, reading: !read,
  };
}
// 自分で足した練習を足し、使わない練習を外す（全部外れたら、もとのまま）
export function mixer(data = {}, theme = null) {
  const hidden = new Set(data.hidden || []);
  return (slot, pool) => {
    const mine = (data.drills || []).filter((x) => x.slot === slot && (!x.theme || !theme || Number(x.theme) === Number(theme.base)));
    const out = [...pool.filter((x) => !hidden.has(x.name)), ...mine];
    return out.length ? out : pool;
  };
}

const dayNo = (s) => Math.round((parse(s) - new Date(2026, 0, 3)) / 86400000);
const rest = (min) => D('水・休けい', `${min}分。水を飲む。「今のゲーム、どうだった？」を近くの子と話す。`, '', [], '', '', 'なし');
const meet = (theme, ideal) => D(`今月の問題「${theme.title}」`, `① 今日のゲームの問題を問いかける：「${theme.problem}」（答えは言わない。ゲームの中でさがす）\n② めざす選手像「${ideal.name}」：${ideal.talk}`, '子どもが自分の言葉で答えているか', ['どうやったらいいと思う？ためしてみよう'], '', '', 'なし');
const look = (theme, ideal) => D('みんなで話す', `① 今月の問題「${theme.problem}」→ どんなやり方を見つけた？（2〜3人に）\n② めざす選手像「${ideal.name}」：${ideal.ask}`, 'いろいろな答えが出ているか（正解を決めない）', ['ほかのやり方を見つけた人はいる？'], '', '', 'なし');
const wide = (dr) => ({ ...dr, how: dr.how + '\n（グラウンド：コートは体育館の1.5〜2倍に。ゴールがあれば使う）' });

// ---------- グラウンド（土日） ----------
export function buildGround(date, grade = '45', swap = {}, data = {}) {
  const d = parse(date);
  const theme = themeOf(date, data, grade);
  const mix = mixer(data, theme);
  const w = weekNo(date);
  const n = dayNo(date);
  const nth = Math.ceil(d.getDate() / 7);
  const step = Math.min(nth, 4);
  const ideal = pick(IDEALS, w);
  const s = (k) => swap[k] || 0;
  const warm = pick(mix('warm', GROUND_WARM), n + s('warm'));
  const steps = mix('main', theme.steps);
  const games = mix('game', [...GROUND_GAMES[grade === '1' ? 1 : 45], ...theme.games]);
  const it = (key, start, end, cat, block, drill) => ({ key, start, end, cat, block, drill });
  let items;
  if (grade === '1') {
    items = [
      it('meet', '9:00', '9:05', 'ミーティング', 'coord', meet(theme, ideal)),
      it('warm', '9:05', '9:20', 'アップ（鬼ごっこ）', 'coord', warm),
      it('feel', '9:20', '9:35', '1人1球のゲーム', 'ball', wide(pick(mix('feel', FEEL), n + s('feel')))),
      it('r1', '9:35', '9:40', '水', 'rest', rest(5)),
      it('main', '9:40', '10:00', `問題をとくゲーム（${theme.title}・${step}/4）`, 'ball', wide(pick(steps, step - 1 + s('main')))),
      it('r2', '10:00', '10:05', '水', 'rest', rest(5)),
      it('game', '10:05', '10:40', 'ゲーム', 'ball', pick(games, n + s('game'))),
      it('look', '10:40', '10:45', 'ふりかえり', 'ball', look(theme, ideal)),
    ];
  } else {
    items = [
      it('meet', '10:30', '10:35', 'ミーティング', 'coord', meet(theme, ideal)),
      it('warm', '10:35', '10:50', 'アップ（鬼ごっこ）', 'coord', warm),
      it('main', '10:50', '11:10', `問題をとくゲーム①（${theme.title}・${step}/4）`, 'ball', wide(pick(steps, step - 1 + s('main')))),
      it('r1', '11:10', '11:15', '水', 'rest', rest(5)),
      it('main2', '11:15', '11:35', '問題をとくゲーム②（むずかしく）', 'ball', wide(pick(steps, step + s('main2')))),
      it('r2', '11:35', '11:40', '水', 'rest', rest(5)),
      it('game', '11:40', '12:40', 'ゲーム（とちゅうで水）', 'ball', pick(games, n + s('game'))),
      it('look', '12:40', '12:45', 'ふりかえり', 'ball', look(theme, ideal)),
    ];
  }
  return {
    date, kind: 'ground', grade, place: `グラウンド・${GROUND_GRADES[grade]}`, theme, step, ideal, items,
    swappable: ['warm', 'feel', 'main', 'main2', 'game'], rules: GROUND_RULES, ways: WAYS,
  };
}

// ---------- 体育館（金曜） ----------
export function buildGym(date, swap = {}, data = {}) {
  const theme = themeOf(date, data, 'gym');
  const m = buildMenu(date, swap, { theme, mix: mixer(data, theme) });
  return { ...m, kind: 'gym', grade: '', place: '第二小 体育館・1〜6年生', rules: RULES, ways: WAYS };
}

// ---------- 試合の日 ----------
export function buildMatch(date, grade = '4', swap = {}, data = {}) {
  const d = parse(date);
  const theme = themeOf(date, data, grade);
  const mix = mixer(data, theme);
  const w = weekNo(date);
  const n = dayNo(date);
  const step = Math.min(Math.ceil(d.getDate() / 7), 4);
  const ideal = pick(IDEALS, w);
  const s = (k) => swap[k] || 0;
  const qs = [...new Set(theme.steps.concat(theme.games).flatMap((x) => x.q || []))];
  const halftime = [0, 1, 2].map((k) => pick(qs, n + k + s('half')));
  const it = (key, start, end, cat, block, drill) => ({ key, start, end, cat, block, drill });
  const items = [
    it('meet', '試合前', '', 'ミーティング', 'coord', D(`今月の問題「${theme.title}」`, `① 今日の試合でためすこと：「${theme.problem}」\n② めざす選手像「${ideal.name}」：${ideal.talk}\n③ 結果より、何回チャレンジできたかを見るよ`, '子どもが「今日ためすこと」を自分で言えているか', ['今日の試合で、何をためしてみる？'], '', '', 'なし')),
    it('warm', '5分', '', 'アップ（鬼ごっこ）', 'coord', pick(mix('warm', GROUND_WARM), n + s('warm'))),
    it('feel', '5分', '', '1人1球のゲーム', 'ball', pick(mix('feel', FEEL), n + s('feel'))),
    it('rondo', '5分', '', 'ボール回し', 'ball', pick(mix('rondo', MATCH_RONDO), n + s('rondo'))),
    it('main', '5分', '', `小さなゲーム（${theme.title}）`, 'ball', pick(mix('main', theme.steps), step - 1 + s('main'))),
    it('half', 'ハーフ', '', 'ハーフタイムの問いかけ', 'ball', D('答えは言わない。2〜3人に聞く', halftime.map((q) => `・「${q}」`).join('\n') + '\n・「後半、何をためしてみる？」', '子どもが自分で後半のやり方を決めているか', [], '', '', 'なし')),
    it('look', '試合のあと', '', 'ふりかえり', 'ball', look(theme, ideal)),
  ];
  return {
    date, kind: 'match', grade, place: `試合・${MATCH_GRADES[grade]}`, theme, step, ideal, items,
    swappable: ['warm', 'feel', 'rondo', 'main', 'half'], rules: MATCH_WAYS, ways: [],
  };
}

export function buildDay(date, day = {}, data = {}) {
  const kind = day.kind || autoKind(date);
  const mt = staffMatch(date);
  if (kind === 'gym') return withStaff(buildGym(date, day.swaps || {}, data));
  if (kind === 'ground') return withStaff(buildGround(date, day.grade && GROUND_GRADES[day.grade] ? day.grade : (data.lastGround || '45'), day.swaps || {}, data));
  if (kind === 'match') return withStaff(buildMatch(date, day.grade && MATCH_GRADES[day.grade] ? day.grade : (mt && MATCH_GRADES[mt.grade] ? String(mt.grade) : (data.lastMatch || '4')), day.swaps || {}, data));
  return { date, kind: 'off', grade: '', place: '', items: [], swappable: [], rules: [], ways: [], theme: themeOf(date, data, data.lastGround || '45'), ideal: pick(IDEALS, weekNo(date)), step: 0 };
}

// AI社員のメニューがあれば、その日の中身を入れかえる（入れかえボタンは出さない）
const fixDrill = (d = {}) => ({ name: '', how: '', see: '', q: [], easy: '', hard: '', gear: 'なし', ...d, q: Array.isArray(d.q) ? d.q : d.q ? [d.q] : [] });
function withStaff(m) {
  // グラウンド・試合は、代表が今入れているテーマで作ったメニューだけ使う（テーマが変わったら、古いメニューは出さない）
  const fresh = (x) => x && (m.kind === 'gym' || (m.theme.mine && String(x.theme || '').trim() === m.theme.mine));
  const sd0 = staffDay(m.kind === 'gym' ? m.date : `${m.date}@${m.grade}`);
  const sd = fresh(sd0) ? sd0 : null;
  const mt0 = m.kind === 'match' ? staffMatch(m.date) : null;
  const mt = fresh(mt0) ? mt0 : null;
  const useDay = sd && !sd.draft && sd.kind === m.kind && Array.isArray(sd.items) && sd.items.length;   // draft＝トレーナーAIだけ書いたとちゅう
  if (!useDay && !mt) return m;
  let items = useDay
    ? sd.items.map((x, i) => ({ key: 'ai' + i, start: '', end: '', cat: '', block: 'ball', ...x, drill: fixDrill(x.drill) }))
    : m.items;
  if (mt && !useDay) {   // メニューはまだ。監督AIの試合の指示（ミーティング・ハーフ・ふりかえり）だけ入れる
    const put = { meet: mt.meet, half: mt.half, look: mt.look };
    items = items.map((it) => (put[it.key] ? { ...it, by: 'director', drill: fixDrill(put[it.key]) } : it));
  }
  const pm = STAFF.plan?.playModel;
  return {
    ...m, items, ai: true, swappable: useDay ? [] : m.swappable.filter((k) => !(mt && ['meet', 'half', 'look'].includes(k))),
    note: [mt?.note, sd?.note].filter(Boolean).join('\n'),
    ways: pm?.principles?.length ? pm.principles : m.ways,
  };
}

// ---------- LINEで送る文 ----------
export function dayText(m, extra = {}) {
  const [, mo, da] = m.date.split('-').map(Number);
  const head = m.kind === 'gym' ? '金曜トレーニング' : m.kind === 'match' ? '試合の日' : 'グラウンド練習';
  const lines = [
    `【${head} ${mo}/${da}（${wdOf(m.date)}）${m.place}${extra.opp ? `・vs ${extra.opp}` : ''}】`,
    `今月の問題：${m.theme.title}（${m.step}/4）`,
    `「${m.theme.problem}」`,
    `めざす選手像：${m.ideal.name}`,
    '',
  ];
  for (const it of m.items) {
    if (it.block === 'rest') { lines.push(`${it.start}-${it.end} 水`); continue; }
    const t = it.end ? `${it.start}-${it.end}` : it.start;
    lines.push(`${t} ${it.cat}`, `　${it.drill.name}${it.drill.gear && it.drill.gear !== 'なし' ? `（${it.drill.gear}）` : ''}`);
    if (it.key === 'half') it.drill.how.split('\n').forEach((l) => lines.push('　' + l));
  }
  if (m.ways.length) lines.push('', 'コーチのやり方：', ...m.ways.map((r) => '・' + r));
  if (m.rules.length) lines.push('', m.kind === 'match' ? '試合の日のきまり：' : 'きまり：', ...m.rules.map((r) => '・' + r));
  return lines.join('\n');
}

// ---------- 選手の分析（よかったところの数・メモ） ----------
export function playerStats(pid, days, from = '') {
  const counts = Object.fromEntries(TAGS.map((t) => [t, 0]));
  const notes = [];
  let n = 0;
  for (const [date, day] of Object.entries(days || {}).sort(([a], [b]) => (a < b ? 1 : -1))) {
    if (from && date < from) continue;
    const p = day.players?.[pid];
    if (!p || (!p.tags?.length && !p.note)) continue;
    n++;
    for (const t of p.tags || []) if (t in counts) counts[t]++;
    notes.push({ date, kind: day.kind || autoKind(date), tags: p.tags || [], note: p.note || '' });
  }
  return { counts, notes, days: n };
}
