// 保護者へ連絡：キーワード → お知らせ（2026年12月16日 本人の希望「キーワード程度で入れたら文面をつくってほしい」）。
// AIもインターネットも使わない。読めなかった言葉は捨てずに「つけたすこと」へ入れて知らせる。
// こみ入ったものは claudePrompt の文を、本人が使っている Claude に貼ってもらう（お金はかからない）。
import { GRADES, TRIALS, TIMES, LASTS, GO_WHYS, WAIT_WHYS, newState, dateText, whenText } from './hogosha.js';

const G = '(?:年長|[1-6]年生)(?:[・,、と\\s]*(?:年長|[1-6]年生))*';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WD = '日月火水木金土';
const PLACE_WORDS = [
  [/(?:島本町立)?(?:第?二小(?:学校)?)(?:の)?(?:体育館)?/, '第二小学校 体育館'],
  [/(?:島本町立)?(?:第?一小(?:学校)?)(?:の)?(?:グラウンド)?/, '第一小学校'],
  [/(?:島本町立)?(?:第?三小(?:学校)?)(?:の)?(?:グラウンド)?/, '第三小学校'],
  [/(?:水無瀬)?緑地(?:公園)?/, '水無瀬緑地'],
  [/淀川(?:河川公園)?(?:島本地区)?|よどいこ(?:島本地区)?/, '淀川河川公園島本地区'],
];

/** 学年を「1年生・2年生」の形にそろえる（1-3年、1・2年、3年 など） */
function normGrades(s) {
  return s
    .replace(/(^|[^\d/:月])([1-6])年?生?\s*[-~〜]\s*([1-6])年生?/g, (m, p, a, b) => (+a < +b ? p + Array.from({ length: b - a + 1 }, (_, i) => `${+a + i}年生`).join('・') : m))
    .replace(/(^|[^\d/:月])([1-6](?:[・,、.][1-6])+)年生?/g, (m, p, list) => p + list.split(/[・,、.]/).map((x) => `${x}年生`).join('・'))
    .replace(/(^|[^\d])([1-6])年生?/g, '$1$2年生');
}
const gradeList = (s) => [...new Set((s.match(/年長|[1-6]年生/g) || []).map((x) => GRADES.indexOf(x)))].sort((a, b) => a - b);
const gradeText = (s) => gradeList(s).map((n) => GRADES[n]).join('・');

/** words: 入れた言葉 → { state, notes（気をつけること）, ok（文にできたか） } */
export function fromWords(words, now = new Date()) {
  const raw = String(words ?? '').trim();
  let s = ` ${normGrades(raw.normalize('NFKC').replace(/[｡。]/g, '\n'))} `;
  const S = newState(), notes = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const plus = (n) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
  const has = (re) => re.test(s);
  /** 見つけた言葉を取り出して、残りから消す */
  const take = (re) => { const m = s.match(re); if (m) s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`; return m; };

  // ----- 種類 -----
  let type = '';
  if (has(/中止/)) type = 'cancel';
  else if (has(/入団/)) type = 'join';
  else if (has(/体験/)) type = 'trial';
  else if (has(/前日/)) type = 'eve';
  else if (has(/変更/)) type = 'change';
  else if (has(/休み/)) type = 'rest';
  else if (has(/開催|運動会|イベント|懇親会|お楽しみ会|合宿/)) type = 'event';
  else if (has(/TM|トレマ|練習試合|試合|大会|カップ/i)) type = 'match';

  // ----- 中止のときの、学年ごとの例外（「5年は雨天決行の大会で予定通り」「4年は連絡待ち」） -----
  if (type === 'cancel') {
    const go = take(new RegExp(`(${G})([^\\d\\n]{0,20})(予定(?:通|どお)り|決行|実施)`));
    if (go) { S.go = gradeText(go[1]); const t = go[2] + go[3]; S.goWhy = /雨天|決行/.test(t) ? GO_WHYS[0] : /大会/.test(t) ? GO_WHYS[1] : /体育館/.test(t) ? GO_WHYS[2] : '書かない'; }
    const wait = take(new RegExp(`(${G})([^\\d\\n]{0,20})(連絡待ち|待ち|未定|様子見|かも(?:しれません)?)`));
    if (wait) { S.wait = gradeText(wait[1]); S.waitWhy = /午後/.test(wait[2]) ? WAIT_WHYS[0] : '書かない'; }
  }

  // ----- 日にち -----
  const D = [
    [/(?:(\d{4})年)?(\d{1,2})(?:\/|月)(\d{1,2})日?\s*(?:\(([日月火水木金土])[^)]*\))?/, (m) => {
      let y = m[1] ? +m[1] : today.getFullYear();
      let d = new Date(y, +m[2] - 1, +m[3]);
      if (d.getMonth() !== +m[2] - 1) return null;
      if (!m[1] && today - d > 60 * 86400000) d = new Date(++y, +m[2] - 1, +m[3]);   // 12月に「1/10」→ 来年
      if (m[4] && WD[d.getDay()] !== m[4]) notes.push(`${+m[2]}月${+m[3]}日は（${WD[d.getDay()]}）です。「（${m[4]}）」と入っていたので、確かめてください。`);
      return d;
    }],
    [/今日|本日/, () => today], [/明後日|あさって/, () => plus(2)], [/明日|あした|あす/, () => plus(1)],
    [/(今週|来週)?の?\s*([日月火水木金土])曜日?|(今週|来週)の?\s*([日月火水木金土])(?=[\s、,])|(?:^|\s)()([土日])(?=[\s、,])/, (m) => {
      const w = m[1] || m[3] || '', n = WD.indexOf(m[2] || m[4] || m[6]), t = today.getDay();
      if (!w) return plus((n - t + 7) % 7);
      return plus((n + 6) % 7 - (t + 6) % 7 + (w === '来週' ? 7 : 0));   // 週は月曜はじまり
    }],
    [/(\d{1,2})日(?!間)/, (m) => { const d = new Date(today.getFullYear(), today.getMonth() + (+m[1] < today.getDate() ? 1 : 0), +m[1]); return d.getDate() === +m[1] ? d : null; }],
  ];
  for (let i = 0; i < 2; i++) {   // 日にちは、その日と「○日まで」の2つまで
    const hit = D.map(([re, f]) => ({ m: s.match(re), f })).filter((x) => x.m).sort((a, b) => a.m.index - b.m.index)[0];
    if (!hit) break;
    const end = hit.m.index + hit.m[0].length;
    const until = s.slice(end).match(/^\s*(?:まで)に?\s*(?:に?(?:お?返事|出欠|回答|連絡))?/);
    if (until ? S.reply || !['match', 'event', 'rest', ''].includes(type) : S.date) break;   // もう入っている → 言葉のまま残す
    const d = hit.f(hit.m);
    if (!d) { notes.push(`「${hit.m[0].trim()}」という日にちはありません。`); break; }
    if (until) S.reply = ymd(d); else S.date = ymd(d);
    s = `${s.slice(0, hit.m.index)} ${s.slice(end + (until ? until[0].length : 0))}`;
  }

  // ----- 時間（「10時半」「午後1時」「10-12時」「8:30集合」） -----
  if (['change', 'match', 'event'].includes(type)) {
    s = s.replace(/(午前|午後|AM|PM)?\s*(\d{1,2})(?::(\d{2})|時(?:(半)|(\d{1,2})分)?)/gi, (m, ap, h, a, half, b) => {
      let x = +h; if ((/午後|PM/i.test(ap || '') && x < 12) || (!/午前|AM/i.test(ap || '') && x >= 1 && x < 5)) x += 12;   // 「1時」は昼の1時
      return `${x}:${a || (half ? '30' : pad(b || 0))}`;
    });
    const T = '(\\d{1,2}:\\d{2})';
    // くっついている方を先に見る（「9時 集合8時」は8時、「8:30集合 9:00-12:00」は8:30）
    const meet = take(new RegExp(`${T}に?集合`)) || take(new RegExp(`集合(?:時間)?[:は]?${T}`)) || take(new RegExp(`${T}\\s+に?集合`)) || take(new RegExp(`集合(?:時間)?[:は]?\\s+${T}`));
    if (meet) S.meet = meet[1];
    const r = take(new RegExp(`(\\d{1,2}(?::\\d{2})?)\\s*(?:-|~|〜|から)\\s*${T}`)) || take(/(?:^|\s)(\d{1,2})\s*[-~〜]\s*(\d{1,2})(?=[\s、,])/);
    if (r) {
      const full = (v) => (v.includes(':') ? v : `${v}:00`);
      S.from = full(r[1]); S.to = full(r[2]);
      if (parseInt(S.to, 10) < parseInt(S.from, 10)) S.to = `${parseInt(S.to, 10) + 12}${S.to.slice(S.to.indexOf(':'))}`;
    } else { const one = take(new RegExp(`${T}\\s*(?:から|開始|[-~〜])?`)); if (one) S.from = one[1]; }
    for (const [re, name] of PLACE_WORDS) if (take(re)) { S.place = name; break; }
    if (!S.place) { const p = take(/(?:場所|会場)\s*[:は]?\s*([^\s、,]+)/); if (p) S.place = p[1]; }
  }

  // ----- 学年 -----
  const gm = type && type !== 'eve' ? take(new RegExp(G)) : null;
  const gs = gm ? gradeList(gm[0]) : [];
  if (['cancel', 'change', 'match'].includes(type)) S.grades = gs;
  if (['trial', 'join'].includes(type)) {
    if (gs.length) S.joinGrade = GRADES[gs[0]]; else notes.push('学年が読めなかったので、確かめてください。');
    if (gs.length > 1) notes.push('学年は1つだけ入れました。');
  }

  // ----- 種類ごと -----
  if (['cancel', 'change', 'match'].includes(type)) {
    const w = take(/TM|トレマ|練習試合/i) ? 'TM（練習試合）' : take(/大会|カップ戦?/) ? '大会' : take(/試合/) ? '試合' : take(/イベント/) ? 'イベント' : take(/練習/) ? '練習' : '';
    S.what = w || '練習';
  }
  const RE = {
    cancel: [[/雨(?:天)?/, '雨のため'], [/警報/, '警報が出ているため'], [/暑さ?|猛暑|熱中症/, '暑さのため'], [/グラウンド\S*(?:不良|悪\S*|状態\S*)|ぬかる\S*/, 'グラウンドの状態がよくないため'], [/都合/, '都合により']],
  };
  if (type === 'cancel') { S.kind = 'cancel'; take(/中止/); S.reason = ''; for (const [re, t] of RE.cancel) if (take(re)) { S.reason = t; break; } }
  if (type === 'change') { S.kind = 'change'; take(/(?:時間|場所|会場)?の?変更/); }
  if (type === 'match') {
    S.kind = 'match';
    const b = take(/持ち物\s*[:は]?\s*([^\n]+)/); if (b) S.bring = b[1].trim().split(/[\s、,]+/).join('、');
  }
  if (type === 'trial') {
    S.kind = 'trial'; take(/体験/);
    const n = take(/([1-9])\s*(?:人|名)/); if (n) S.count = n[1];
    const t = take(/([1-3])回目/); if (t) S.times = TIMES[+t[1] - 1];
    const l = take(/先週|先日/); S.lastWhen = l ? l[0] : LASTS[1];
  }
  if (type === 'join') { S.kind = 'join'; S.trial = take(/体験/) ? TRIALS[0] : TRIALS[1]; take(/入団/); take(/先週|先日/); }
  if (type === 'eve') {
    S.kind = 'eve'; take(/前日/);
    const run = has(/マラソン|走/), ev = take(/[^\s、,]*(?:マラソン|大会|運動会|カップ|合宿)/);
    S.open = take(/(?:お?天気\s*)?もちそう|くもり|曇り?/) ? S.open : take(/晴れ?|お?天気(?:よさそう|いい|良い)?/) ? '明日はよいお天気になりそうですね☀️' : '';
    S.thanks = take(/準備(?:の?お礼)?/) ? `本日は${ev ? `${ev[0]}の` : ''}前日準備にご参加いただき、ありがとうございました。` : '';
    S.photo = take(/写真/) ? TRIALS[0] : TRIALS[1];
    if (!run) { S.scene = '活動しているところ'; S.cheer = `明日${ev ? `の${ev[0]}` : ''}は、子どもたちが元気いっぱい活動してくれることを楽しみにしています😊`; }
  }

  /** 残った言葉（かざりの言葉と助詞は取る） */
  const rest = () => s.replace(/よろしく|お願い(?:いた)?し?ます?|(?:の)?お知らせ|案内|について|です|ます(?=[\s、,])|(?:の)?ため|来られます|来ます/g, ' ')
    .split(/[\s、,]+/).map((t) => t.replace(/^[はがのにでをもと・:〜~-]+|(?:から|[はがのにでをもと・:〜~-])+$/g, '')).filter(Boolean);

  if (type === 'join') {
    s = s.replace(/(さん|くん|君|ちゃん)と/g, '$1 ');
    const names = rest(); S.names = names.filter((x) => x.length <= 10).join('、'); s = ` ${names.filter((x) => x.length > 10).join(' ')} `;
  }
  if (type === 'rest') {
    S.kind = 'free'; take(/お?休み/); take(/練習/);
    const g = gs.map((n) => GRADES[n]).join('、'), why = [];
    if (take(/コーチ\S*(?:少\S*|不足|いない)/)) why.push('コーチ担当が少ないこと');
    if (take(/参加\S*少\S*/)) why.push(`${g ? `${g}の` : ''}参加が少ないこと`);
    const r = why.length ? '' : [...RE.cancel].find(([re]) => take(re))?.[1] || '';
    const join = take(/(?:高学年\S*)?\s*参加\s*(?:OK|可能?|大丈夫)|高学年\S*/i), help = take(/サポーター\S*|手伝\S*|協力\S*/);
    const d = whenText(S.date, now);
    S.items = [`${d ? `${d}ですが、` : ''}${why.length ? `${d ? 'その日は' : ''}${why.join('と、')}から、` : r ? `${r}、` : ''}${g ? `${g}は` : ''}練習お休みにさせていただきます。`
      + (join ? 'ただし、参加予定だったお子さんにつきましては、高学年と一緒に練習することを拒むものではありません。参加してもらって大丈夫です。' : '')
      + (help ? '\n参加可能なサポーター方の協力あるとありがたいです！' : '')];
  }
  if (type === 'event') {
    S.kind = 'free';
    const label = take(/種目\s*[:は]?/) ? '種目' : '内容';
    const n = take(/[^\s、,]*(?:運動会|懇親会|お楽しみ会|合宿|イベント)/) || take(/([^\s、,]+?)を?(?=開催)/);
    take(/を?開催(?:します|する)?/);
    const more = rest(); s = ' ';
    const time = S.from ? ` ${S.from}${S.to ? `-${S.to}` : '〜'}` : '';
    const g = gs.map((x) => GRADES[x]).join('・');
    S.items = [[`${n ? (n[1] || n[0]).trim() : 'イベント'}を開催します！`, S.date || time ? `⚫️日時:${dateText(S.date)}${time.trim()}` : '', S.meet && `⚫️集合:${S.meet}`, S.place && `⚫️会場:${S.place}`, g && `⚫️対象:${g}`, more.length ? `⚫️${label}:${more.join('、')}` : ''].filter(Boolean).join('\n') + '\n\nぜひ皆さまご予定ください。'];
  }
  if (!type) {
    S.kind = 'free'; S.items = [raw];
    return { state: S, notes: ['どのお知らせか読めなかったので、言葉をそのまま入れました。「Claudeに書いてもらう」を使うと、文にできます。'], ok: false };
  }
  const left = rest();
  if (left.length) { S.memo = left.join('、'); notes.push(`文にできなかった言葉を「つけたすこと」に入れました：${left.join('、')}`); }
  return { state: S, notes, ok: true };
}

/** Claudeに貼る、たのむ文（見本は本人のふだんの書き方。人の名前は入れない） */
export function claudePrompt(words, now = new Date()) {
  return `少年サッカーチーム「SPORT FC」の代表として、保護者のLINEグループに送る文を作ってください。

【書くこと（キーワード）】
${String(words ?? '').trim()}

【きまり】
・今日は${now.getFullYear()}年${dateText(ymd(now))}です。「土曜」などは日にちを確かめて書いてください
・キーワードにないことは作らない。足りないところは「〇」にする
・LINEの文だけを返す。説明や前置きはいらない
・宛て先や「お世話になっております」は書かない。短く、やわらかく
・試合の結果や勝ち負けを主役にしない
・用件が2つ以上なら「お知らせです。」のあとに①②で分ける。日時や会場は「⚫️日時:」「⚫️会場:」の形
・結びは「よろしくお願いいたします🙇」（中止など大事な連絡は絵文字なし）

【ふだんの書き方の見本】
本日の練習については雨のため中止とします。
4年生の試合は午後からなのでやる方向かもしれません。中止の連絡が入るまでは実施の予定でお願いします。
何か連絡が来たら共有いたします。
よろしくお願いいたします。
---
先週体験に来た5年生2人が2回目の体験に土曜日来られます。
よろしくお願いいたします🙇
---
明日はなんとかお天気もちそうですね☀️
本日は前日準備にご参加いただき、ありがとうございました。
明日は子どもたちが元気いっぱい走ってくれることを楽しみにしています🏃‍♂️`;
}
