// 保護者へ連絡：キーワード → お知らせ（2026年12月16日 本人の希望「キーワード程度で入れたら文面をつくってほしい」）。
// AIもインターネットも使わない。読めなかった言葉は捨てずに「つけたすこと」へ入れて知らせる。
// こみ入ったものは claudePrompt の文を、本人が使っている Claude に貼ってもらう（お金はかからない）。
import { GRADES, TRIALS, TIMES, LASTS, GO_WHYS, WAIT_WHYS, newState, dateText, whenText, toText, messageText } from './hogosha.js';

const G = '(?:年長|[1-6]年生)(?:[・,、と\\s]*(?:年長|[1-6]年生))*';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WD = '日月火水木金土';
const PLACE_WORDS = [
  [/(?:島本町立)?(?:第?二小(?:学校)?)(?:の)?(?:体育館)?/, '第二小学校 体育館'],
  [/(?:島本町立)?第?一小(?:学校)?の?体育館/, '第一小学校 体育館'],
  [/(?:島本町立)?第?三小(?:学校)?の?体育館/, '第三小学校 体育館'],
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

// ----- ふつうのお知らせ（決まった形のないもの）を文にする決まり -----
/** 「Xの提出をお願いいたします」の形にする言葉 / 「Xを募集します」の形にする言葉 */
const ASK = '提出|注文|申し?込み?|購入|支払い?|振込|記入|確認|登録|準備|参加|協力|連絡|返信|返却|回答|用意|掃除|片付け|見守り|当番|送迎|配車';
const DO = '募集|配布|開催|実施|再開|終了|延期|開始|発表|販売|回収|交換|更新|撮影|集金';
const END = /(?:です|ます|ません|ました|ください|下さい|でしょう|ましょう|[!！?？])$/;
/** [見つける言葉, 文にする（x＝その前の言葉、w＝見つけた言葉）] */
const ACTIONS = [
  [/^(?:忘れ物|落とし物)(?:あり|がありました)?$/, (x, w) => `${x ? `${x}の` : ''}${w.slice(0, w.indexOf('物') + 1)}がありました。お心当たりの方はご連絡ください。`],
  [/^(?:持ってくる|持ってきて|持って来る|持参)$/, (x) => `${x ? `${x}を` : ''}持ってきてください。`],
  [/^(?:返す|返して)$/, (x) => `${x ? `${x}を` : ''}返してください。`],
  [/^(?:出す|出して)$/, (x) => `${x ? `${x}を` : ''}出してください。`],
  [/^(?:着る|着てくる|着用)$/, (x) => `${x ? `${x}を` : ''}着てきてください。`],
  [/^(?:洗う|洗濯)$/, (x) => `${x ? `${x}を` : ''}洗ってください。`],
  [/^(?:配る|渡す|渡します)$/, (x, w) => `${x ? `${x}を` : ''}${w === '配る' ? '配ります' : 'お渡しします'}。`],
  [/^(?:禁止|NG|だめ|ダメ|ご?遠慮|控える)$/i, (x) => `${x ? `${x}は` : ''}ご遠慮ください。`],
  [/^(?:注意|気をつける|気をつけて)$/, (x) => `${x ? `${x}に` : ''}気をつけてください。`],
  [/^(?:手伝い|お手伝い|手伝って)$/, (x) => `${x ? `${x}の` : ''}お手伝いをお願いいたします。`],
  [/^(?:出欠|出欠確認)$/, (x) => `${x ? `${x}の` : ''}出欠をお知らせください。`],
  [/^(?:あり|有り|ある)$/, (x) => `${x ? `${x}が` : ''}あります。`],
  [/^(?:なし|無し|ない)$/, (x) => `${x ? `${x}は` : ''}ありません。`],
  [/^(?:決定|決まり|決まる)$/, (x) => `${x ? `${x}に` : ''}決まりました。`],
  [/^(?:届く|届いた|到着)$/, (x) => `${x ? `${x}が` : ''}届きました。`],
  [/^(?:遅れる|遅れ)$/, (x) => `${x ? `${x}が` : ''}遅れます。`],
  [new RegExp(`^(?:${ASK})$`), (x, w) => `${x ? `${x}の` : ''}${w === '協力' || w === '参加' ? 'ご' : ''}${w}をお願いいたします。`],
  [new RegExp(`^(?:${DO})$`), (x, w) => `${x ? `${x}を` : ''}${w}します。`],
];
const ACTION_WORD = new RegExp(`提出|返却|返す|返して|返信|募集|注文|申し?込|購入|振込|配布|配る|渡す|忘れ物|落とし物|持ってくる|持参|禁止|出欠|回収|手伝|当番|集金|延期|販売|届`);
/** くっついた言葉を分ける（「写真提出」→「写真 提出」、「ビブスを返す」→「ビブスを 返す」） */
const splitAction = (t) => {
  if (END.test(t)) return [t];
  const m = t.match(new RegExp(`^(.+?)(忘れ物|落とし物|持ってくる|持ってきて|持参|返す|返して|出す|着てくる|着用|配る|渡す|禁止|注意|気をつける|気をつけて|お手伝い|手伝い|出欠|届いた|届く|遅れる|${ASK}|${DO})$`));
  return m ? [m[1], m[2]] : [t];
};
/** 言葉のならび → 文。w = { when, until, time, place, grade }。文にできなければ text は空 */
function sentences(tokens, w) {
  const out = []; let pre = [], used = false;
  const head = (ban) => {
    if (used) return '';
    used = true;
    const g = w.grade ? `${w.grade}は、` : '';
    const when = [w.when, w.time].filter(Boolean).join('');
    return `${g}${when ? `${when}${w.time && !w.timeTo ? 'から' : 'に'}、` : ''}${w.until ? `${w.until}までに、` : ''}${w.place ? `${w.place}${ban ? 'では' : 'で'}、` : ''}`;
  };
  const bare = (t) => t.replace(/[をはがのにで]$/, '');
  const join = (list) => list.reduce((a, t) => {
    if (!a) return t;
    if (/^[\d,]+円$/.test(t)) return `${a}（${t}）`;
    if (/[てで]$/.test(t) && t.length > 1 && !/[をはがに]$/.test(a)) return `${a}を${t}`;   // ビブス 洗って
    return /[をはがのにでてと]$/.test(a) ? a + t : `${a}、${t}`;
  }, '');
  for (const t of tokens.flatMap(splitAction)) {
    const act = ACTIONS.find(([re]) => re.test(t));
    if (act) {
      let x = join(pre);
      if (/[てで]$/.test(x) && x.length > 2 && !/[ァ-ヶー]で$/.test(x)) {   // 「洗って」＋「返す」は、そのままつなぐ
        out.push(head() + x + act[1]('', t));
      } else out.push(head(/禁止|NG|だめ|ダメ|遠慮|控え/i.test(t)) + act[1](bare(x), t));
      pre = [];
    } else if (END.test(t)) { out.push(`${head()}${join([...pre, t])}${/[!！?？]$/.test(t) ? '' : '。'}`); pre = []; }
    else pre.push(t);
  }
  return { text: out.join('\n'), left: pre };
}

/** 種類を見分ける。どれでもなければ '' */
function typeOf(s) {
  const has = (re) => re.test(s);
  if (has(/中止/)) return 'cancel';
  if (has(/入団/)) return 'join';
  if (has(/体験/)) return 'trial';
  if (has(/前日/)) return 'eve';
  if (has(/変更/)) return 'change';
  if (has(/(?:^|[^夏冬春昼])休み/)) return 'rest';
  if (ACTION_WORD.test(s)) return '';   // 「大会参加費 提出」「運動会の手伝い」などは、ふつうのお知らせ
  if (has(/開催|運動会|イベント|合宿|懇親会|お楽しみ会|忘年会|新年会|クリスマス会|交流会|保護者会|説明会|総会|卒団式|祭/)) return 'event';
  if (has(/TM|トレマ|練習試合|試合|大会|カップ/i)) return 'match';
  if (has(/練習/) && !has(/です|ます|ください/)) return 'match';
  return '';
}

/** いくつかのお知らせに分ける。①②や「・」があればそこで、なければ行ごと（つづきの行は前にくっつける） */
function splitNotices(raw) {
  const marked = raw.split(/\s*(?:[①-⑳]|(?:^|\n)\s*(?:・|\d{1,2}[.)）](?!\d)))\s*/).map((x) => x.trim()).filter(Boolean);
  if (/[①-⑳]|(?:^|\n)\s*(?:・|\d{1,2}[.)）](?!\d))/.test(raw)) return marked.filter((x) => !/^お知らせ(?:です)?。?$/.test(x));
  const out = [];
  for (const line of raw.split(/\n+/).map((x) => x.trim()).filter(Boolean)) {
    const prev = out[out.length - 1];
    if (prev == null) { out.push(line); continue; }
    const a = typeOf(prev.normalize('NFKC')), n = line.normalize('NFKC'), t = typeOf(n);
    const own = (x, ty) => !!ty || ACTION_WORD.test(x) || END.test(x);
    const more = !own(n, t) || !own(prev, a) || (t && t === a) || (a === 'join' && t === 'trial') || (a === 'cancel' && /予定(?:通|どお)り|決行|待ち/.test(n));
    if (more) out[out.length - 1] = `${prev} ${line}`; else out.push(line);
  }
  return out;
}
/** 読んだ結果1つ → まとめてお知らせの1件ぶんの文 */
function itemTextOf(S, now) {
  if (S.kind === 'free') return [...S.items, S.memo].filter(Boolean).join('\n');
  const g = S.grades.length ? toText(S.grades).replace(/の保護者の皆さま$|^保護者の皆さま$/, '') : '';
  return messageText({ ...S, grades: [], greet: '', close: '', what: g ? `${g}の${S.what}` : S.what }, now);
}
/** 入れた言葉（いくつでも） → お知らせの文のならび */
export function itemsFromWords(words, now = new Date()) {
  const rs = splitNotices(String(words ?? '').trim()).map((x) => fromOne(x, now));
  return { items: rs.map((x) => itemTextOf(x.state, now)), notes: [...new Set(rs.flatMap((x) => x.notes))], ok: rs.every((x) => x.ok), reply: rs.map((x) => (x.state.kind === 'free' ? x.state.reply : '')).find(Boolean) || '' };
}
/** 入れた言葉 → お知らせ。2つ以上あれば①②にまとめる */
export function fromWords(words, now = new Date()) {
  const list = splitNotices(String(words ?? '').trim());
  if (list.length < 2) return fromOne(list[0] || '', now);
  const r = itemsFromWords(words, now);
  return { state: { ...newState(), kind: 'free', items: r.items, reply: r.reply }, notes: r.notes, ok: r.ok };
}

/** words: 入れた言葉 → { state, notes（気をつけること）, ok（文にできたか） } */
function fromOne(words, now = new Date()) {
  const raw = String(words ?? '').trim();
  let s = ` ${normGrades(raw.normalize('NFKC').replace(/[｡。]/g, '\n'))} `;
  const S = newState(), notes = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const plus = (n) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
  const has = (re) => re.test(s);
  /** 見つけた言葉を取り出して、残りから消す */
  const take = (re) => { const m = s.match(re); if (m) s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`; return m; };

  // ----- 種類 -----
  const type = typeOf(s);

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
    const range = type === 'rest' && S.date && !S.reply;   // お休みの「12/28から1/4」
    if (!range && (until ? S.reply || !['match', 'event', 'rest', ''].includes(type) : S.date)) break;   // もう入っている → 言葉のまま残す
    const d = hit.f(hit.m);
    if (!d) { notes.push(`「${hit.m[0].trim()}」という日にちはありません。`); break; }
    if (until || range) S.reply = ymd(d); else S.date = ymd(d);
    s = `${s.slice(0, hit.m.index)} ${s.slice(end + (until ? until[0].length : 0))}`;
  }

  // ----- 時間（「10時半」「午後1時」「10-12時」「8:30集合」） -----
  if (['change', 'match', 'event', ''].includes(type)) {
    s = s.replace(/(午前|午後|AM|PM)?\s*(\d{1,2})(?::(\d{2})|時(?:(半)|(\d{1,2})分)?)/gi, (m, ap, h, a, half, b) => {
      let x = +h; if ((/午後|PM/i.test(ap || '') && x < 12) || (!/午前|AM/i.test(ap || '') && x >= 1 && x < 5)) x += 12;   // 「1時」は昼の1時
      return `${x}:${a || (half ? '30' : pad(b || 0))}`;
    });
    const T = '(\\d{1,2}:\\d{2})';
    // くっついている方を先に見る（「9時 集合8時」は8時、「8:30集合 9:00-12:00」は8:30）
    const meet = take(new RegExp(`${T}に?集合`)) || take(new RegExp(`集合(?:時間)?[:は]?${T}`)) || take(new RegExp(`${T}\\s+に?集合`)) || take(new RegExp(`集合(?:時間)?[:は]?\\s+${T}`));
    if (meet) S.meet = meet[1];
    const r = take(new RegExp(`(\\d{1,2}(?::\\d{2})?)\\s*(?:-|~|〜|から)+\\s*${T}\\s*(ごろ|頃|くらい|ぐらい)?(?:まで)?`)) || take(/(?:^|\s)(\d{1,2})\s*[-~〜]\s*(\d{1,2})()(?=[\s、,])/);
    if (r?.[3]) S.about = 'ごろ';
    if (r) {
      const full = (v) => (v.includes(':') ? v : `${v}:00`);
      S.from = full(r[1]); S.to = full(r[2]);
      if (parseInt(S.to, 10) < parseInt(S.from, 10)) S.to = `${parseInt(S.to, 10) + 12}${S.to.slice(S.to.indexOf(':'))}`;
    } else { const one = take(new RegExp(`${T}\\s*(ごろ|頃|くらい|ぐらい)?(?:から|開始|[-~〜])?`)); if (one) { S.from = one[1]; if (one[2]) S.about = 'ごろ'; } }
    for (const [re, name] of PLACE_WORDS) if (take(re)) { S.place = name; break; }
    if (!S.place) { const p = take(/(?:場所|会場)\s*[:は]?\s*([^\s、,]+)/); if (p) S.place = p[1]; }
    if (!S.place) { const p = take(/(?:^|\s)([^\s、,]*[^\s、,の](?:センター|公園|会館|ホール|体育館|グラウンド|コート))(?=[\s、,])/); if (p) S.place = p[1]; }
  }

  if (['event', ''].includes(type)) {
    const b = take(/持ち物\s*[:は]?\s*([^\n]+?)(?=\s*(?:種目|会費|参加費|対象|\n|$))/); if (b && b[1].trim()) S.bring = b[1].trim().split(/[\s、,]+/).join('、');
  }
  // ----- 学年 -----
  const gm = type !== 'eve' ? take(new RegExp(G)) : null;
  const gs = gm ? gradeList(gm[0]) : [];
  if (['cancel', 'change', 'match'].includes(type)) S.grades = gs;
  if (['trial', 'join'].includes(type)) {
    if (gs.length) S.joinGrade = GRADES[gs[0]]; else notes.push('学年が読めなかったので、確かめてください。');
    if (gs.length > 1) notes.push('学年は1つだけ入れました。');
  }

  // ----- 種類ごと -----
  if (['cancel', 'change', 'match'].includes(type)) {
    const w = take(/TM|トレマ|練習試合/i) ? 'TM（練習試合）' : take(/大会|カップ戦?/) ? '大会' : take(/試合/) ? '試合' : take(/イベント/) ? 'イベント' : take(/練習(?:\s*あり(?:ます)?)?/) ? '練習' : '';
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
    .split(/[\s、,]+/).map((t) => t.replace(/^[はがのにでをもと・:〜~-]+|(?:から|まで|[はがのにでをもと・:〜~-])+$/g, '')).filter(Boolean);

  if (type === 'join') {
    s = s.replace(/(さん|くん|君|ちゃん)と/g, '$1 ');
    const names = rest(); S.names = names.filter((x) => x.length <= 10).join('、'); s = ` ${names.filter((x) => x.length > 10).join(' ')} `;
  }
  if (type === 'rest') {
    S.kind = 'free'; const season = take(/年末年始|お盆|ゴールデンウィーク|GW|夏休み中?|冬休み中?|春休み中?/); take(/お?休み/); take(/練習/);
    const g = gs.map((n) => GRADES[n]).join('、'), why = [];
    if (take(/コーチ\S*(?:少\S*|不足|いない)/)) why.push('コーチ担当が少ないこと');
    if (take(/参加\S*少\S*/)) why.push(`${g ? `${g}の` : ''}参加が少ないこと`);
    const r = why.length ? '' : [...RE.cancel].find(([re]) => take(re))?.[1] || '';
    const join = take(/(?:高学年\S*)?\s*参加\s*(?:OK|可能?|大丈夫)|高学年\S*/i), help = take(/サポーター\S*|手伝\S*|協力\S*/);
    const till = dateText(S.reply), d = till ? `${dateText(S.date)}${S.date ? 'から' : ''}${till}まで` : whenText(S.date, now); S.reply = '';
    S.items = [`${season ? `${season[0]}${d ? '（' + d + '）' : ''}は、` : d ? (why.length ? `${d}ですが、` : `${d}は、`) : ''}${why.length ? `${d ? 'その日は' : ''}${why.join('と、')}から、` : r ? `${r}、` : ''}${g ? `${g}は` : ''}練習お休みにさせていただきます。`
      + (join ? 'ただし、参加予定だったお子さんにつきましては、高学年と一緒に練習することを拒むものではありません。参加してもらって大丈夫です。' : '')
      + (help ? '\n参加可能なサポーター方の協力あるとありがたいです！' : '')];
  }
  if (type === 'event') {
    S.kind = 'free';
    const label = take(/種目\s*[:は]?/) ? '種目' : '内容';
    const n = take(/[^\s、,]*(?:運動会|懇親会|お楽しみ会|忘年会|新年会|クリスマス会|交流会|保護者会|説明会|総会|卒団式|祭り?|合宿|イベント)/) || take(/([^\s、,]+?)を?(?=開催)/);
    take(/を?開催(?:します|する)?/);
    const more = rest(); s = ' ';
    const time = S.from ? `${S.from}${S.to ? `-${S.to}${S.about}` : `${S.about}〜`}` : '';
    const g = gs.map((x) => GRADES[x]).join('・');
    S.items = [[`${n ? (n[1] || n[0]).trim() : 'イベント'}を開催します！`, S.date || time ? `⚫️日時:${dateText(S.date)}${time}` : '', S.meet && `⚫️集合:${S.meet}`, S.place && `⚫️会場:${S.place}`, g && `⚫️対象:${g}`, more.length ? `⚫️${label}:${more.join('、')}` : '', S.bring && `⚫️持ち物:${S.bring}`].filter(Boolean).join('\n') + '\n\nぜひ皆さまご予定ください。'];
  }
  if (!type) {
    S.kind = 'free';
    const g = gs.map((x) => GRADES[x]).join('・'), when = whenText(S.date, now), until = dateText(S.reply);
    const time = S.from ? `${S.from}${S.to ? `〜${S.to}${S.about}` : S.about}` : '';
    // もう文になっているものは、そのまま（「。」だけ足す）
    if (/[をはがにで].*(?:です|ます|ません|ました|ください|下さい)[。｡]?$/.test(raw) && raw.length > 8) { S.date = ''; S.reply = ''; S.items = [raw.replace(/[。｡]?$/, '。')]; return { state: S, notes, ok: true }; }
    s = s.replace(/よろしく\S*|(?:の)?お知らせ|(?:を)?お願い(?:いた)?し?ます?|お願い/g, ' ');
    const tokens = s.split(/[\s、,]+/).map((t) => t.replace(/^[・:〜~-]+|[・:〜~-]+$/g, '')).filter((t) => t && !/^(?:まで|に|で|は|が|の|から|と|を|も|ごろ|頃)$/.test(t));
    const own = tokens.indexOf('各自'); if (own >= 0) tokens.splice(own, 1);
    const r = sentences(tokens, { when, until, time, timeTo: S.to, place: S.place, grade: g });
    if (r.text) {
      if (own >= 0) r.text = r.text.replace(/を(?=(?:持ってき|返し|出し|着てき|洗っ)てください)/, 'を各自で').replace(/のご?(確認|用意|準備|登録|記入|購入|注文|提出)をお願い/, 'は各自で$1をお願い');
      S.items = [[r.text, r.left.length ? `⚫️${r.left.join('、')}` : '', S.bring && `⚫️持ち物:${S.bring}`].filter(Boolean).join('\n')];
    } else {
      // 動きの言葉がない → 題と、⚫️の行にならべる
      const [title, ...more] = tokens;
      // 日にちと、時間か場所がある → 行事の案内（本人の例「1月3日 新春ドリームサッカー 9:00-12:00ごろまで よどいこで」）
      if (title && S.date && (S.from || S.place) && !until) {
        const span = S.from ? `${S.from}${S.to ? `-${S.to}${S.about}` : `${S.about}〜`}` : '';
        S.items = [[`${title.replace(/[をはがのにで]$/, '')}を開催します！`, `⚫️日時:${dateText(S.date)}${span}`, S.meet && `⚫️集合:${S.meet}`, S.place && `⚫️会場:${S.place}`, g && `⚫️対象:${g}`, more.length ? `⚫️内容:${more.join('、')}` : '', S.bring && `⚫️持ち物:${S.bring}`].filter(Boolean).join('\n') + '\n\nぜひ皆さまご予定ください。'];
        return { state: S, notes, ok: true };
      }
      S.items = [[title ? `${title.replace(/[をはがのにで]$/, '')}のお知らせです。` : '', g && `⚫️対象:${g}`, when || time ? `⚫️日時:${dateText(S.date)}${time}` : '', S.place && `⚫️場所:${S.place}`, S.meet && `⚫️集合:${S.meet}`, until && `⚫️しめきり:${until}`, more.length ? `⚫️内容:${more.join('、')}` : '', S.bring && `⚫️持ち物:${S.bring}`].filter(Boolean).join('\n')];
    }
    S.reply = '';   // しめきりは文の中に書いた
    return { state: S, notes: ['かんたんな文にしました。ちがうところは「お知らせ」の欄で直せます。もっと自然な文にしたいときは「Claudeに書いてもらう」を使ってください。'], ok: false };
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
