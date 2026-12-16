// 保護者へのLINEの文づくり（2026年12月16日 本人の希望。代表だけが見るタブ）。
// 送るのは本人（LINEで相手を選ぶ）。このファイルは公開されるので、人の名前・電話番号は書かない。

/** 宛て先の学年 */
export const GRADES = ['年長', '1年生', '2年生', '3年生', '4年生', '5年生', '6年生'];
export const PLACES = ['水無瀬緑地', '淀川河川公園島本地区', '第一小学校', '第二小学校 体育館', '第三小学校'];
export const DEFAULT_GREET = '';
export const DEFAULT_CLOSE = 'よろしくお願いいたします🙇';

/** お知らせの種類と、使う欄 */
export const KINDS = [
  { id: 'cancel', label: '☔ 中止', fields: ['what', 'date', 'reason', 'go', 'goWhy', 'wait', 'waitWhy'] },
  { id: 'change', label: '🔁 変更', fields: ['what', 'date', 'time', 'place'] },
  { id: 'match', label: '⚽ 試合・TMの案内', fields: ['what', 'date', 'meet', 'time', 'place', 'bring', 'reply'] },
  { id: 'trial', label: '👟 体験', fields: ['joinGrade', 'count', 'times', 'lastWhen', 'date'], plain: true },
  // 入団は本人の見本（2026年12月16日）のとおり、宛て先・あいさつなしの短い文。plain＝宛て先・あいさつを書かない
  { id: 'join', label: '🎉 入団', fields: ['names', 'joinGrade', 'date', 'trial'], plain: true },
  // 行事の前日も本人の見本のとおり（しめは「楽しみにしています」。結びの行は書かない）
  { id: 'eve', label: '📣 行事の前日', fields: ['open', 'thanks', 'photo', 'scene', 'cheer'], plain: true },
  { id: 'free', label: '📋 お知らせ（いくつでも）', fields: ['items', 'reply'] },
];
export const WHATS = ['練習', 'TM（練習試合）', '試合', '大会', 'イベント'];
export const REASONS = ['雨のため', 'グラウンドの状態がよくないため', '暑さのため', '警報が出ているため', '都合により'];

export const TRIALS = ['書く', '書かない'];
/** お知らせの型（本人の見本 2026年12月16日）。〇のところを書きかえて使う */
export const TEMPLATES = [
  { id: 'blank', label: '＋ 白紙', body: '' },
  { id: 'rest', label: '＋ 一部の学年がお休み', body: '〇月〇日（〇）ですが、その日はコーチ担当が少ないことと、〇年生の参加が少ないことから、〇年生は練習お休みにさせていただきます。ただし、参加予定だったお子さんにつきましては、高学年と一緒に練習することを拒むものではありません。参加してもらって大丈夫です。\n参加可能なサポーター方の協力あるとありがたいです！' },
  { id: 'event', label: '＋ イベントの案内', body: '〇〇を開催します！\n⚫️日時:〇月〇日（〇）〇:〇〇-〇:〇〇\n⚫️会場:〇〇\n⚫️種目\n〇〇、など…現在企画中です。基本的に保護者の方も一緒に競技します！\n\nぜひ皆さまご予定ください。' },
];
export const GO_WHYS = ['雨天決行の大会ですので', '大会ですので', '体育館での練習ですので', '書かない'];
export const WAIT_WHYS = ['午後からなのでやる方向かもしれません', '書かない'];
export const TIMES = ['1回目', '2回目', '3回目'];
export const LASTS = ['先週', '先日'];

export const newState = () => ({
  kind: 'cancel', grades: [], what: WHATS[0], date: '', reason: REASONS[0], meet: '', from: '', to: '', place: '',
  about: '',   // 「ごろ」（キーワードから。おわりの時間につける）
  open: '明日はなんとかお天気もちそうですね☀️', thanks: '本日は前日準備にご参加いただき、ありがとうございました。',
  photo: TRIALS[0], scene: '走っているところ', cheer: '明日は子どもたちが元気いっぱい走ってくれることを楽しみにしています🏃‍♂️',
  go: '', goWhy: GO_WHYS[0], wait: '', waitWhy: WAIT_WHYS[0],
  count: '1', times: TIMES[0], lastWhen: LASTS[0],
  names: '', joinGrade: GRADES[1], trial: TRIALS[0], bring: '', items: [''], reply: '', memo: '',
});

const clean = (s) => String(s ?? '').trim();
/** 2026-12-19 → 「12月19日（土）」 */
export function dateText(v) {
  const m = clean(v).match(/^(\d+)-(\d+)-(\d+)$/);
  return m ? `${+m[2]}月${+m[3]}日（${'日月火水木金土'[new Date(+m[1], +m[2] - 1, +m[3]).getDay()]}）` : '';
}
/** 日にちが今日より前か（前に送ったときの日にちが残っていないか） */
export function isPast(v, now = new Date()) {
  const m = clean(v).match(/^(\d+)-(\d+)-(\d+)$/);
  return !!m && new Date(+m[1], +m[2] - 1, +m[3]) < new Date(now.getFullYear(), now.getMonth(), now.getDate());
}
/** 今日なら「本日」、あすなら「明日」、ほかは「12月26日（土）」 */
export function whenText(v, now = new Date()) {
  const at = (n) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); return dateText(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`); };
  const t = dateText(v);
  return !t || isPast(v, now) ? t : t === at(0) ? '本日' : t === at(1) ? '明日' : t;
}
/** 1週間以内なら「土曜日」（本人の見本）、それより先は「12月26日（土）に」 */
export function dayText(v, now = new Date()) {
  const m = clean(v).match(/^(\d+)-(\d+)-(\d+)$/);
  if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  const left = Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  return left >= 1 && left <= 6 ? `${'日月火水木金土'[d.getDay()]}曜日` : `${dateText(v)}に`;
}
/** 宛て先。選んでいなければ書かない（本人の見本に宛て先がない）。全部選んだら全員。3つ以上つづいていれば「1年生〜3年生」 */
export function toText(grades) {
  const ns = [...new Set(grades || [])].filter((n) => GRADES[n]).sort((a, b) => a - b);
  if (!ns.length) return '';
  if (ns.length === GRADES.length) return '保護者の皆さま';
  const run = ns.length >= 3 && ns.every((n, i) => !i || n === ns[i - 1] + 1);
  return `${run ? `${GRADES[ns[0]]}〜${GRADES[ns[ns.length - 1]]}` : ns.map((n) => GRADES[n]).join('・')}の保護者の皆さま`;
}
/** 「山田、鈴木」→「山田さんと鈴木さん」。3人からは「、」でつなぐ。さん・くん・ちゃんが付いていれば、そのまま */
export function namesText(v) {
  const ns = clean(v).split(/[、,，・\n]+/).map(clean).filter(Boolean).map((n) => (/(さん|くん|君|ちゃん)$/.test(n) ? n : `${n}さん`));
  return ns.join(ns.length === 2 ? 'と' : '、');
}
const row = (name, v) => (clean(v) ? `⚫️${name}:${clean(v)}` : '');
const lines = (...a) => a.filter(Boolean).join('\n');
const timeText = (S) => (S.from ? `${S.from}${S.to ? `〜${S.to}${S.about || ''}` : `${S.about || ''}〜`}` : '');

/** お知らせの中身（種類ごと） */
function mainText(S, now) {
  const d = dateText(S.date);
  const what = clean(S.what) || '練習';
  const when = whenText(S.date, now);
  if (S.kind === 'cancel') {   // 本人の見本（2026年12月16日）：中止 → 予定どおりの学年 → 連絡待ちの学年
    const go = clean(S.go), wait = clean(S.wait);
    const has = (v) => (v && v !== '書かない' ? v : '');
    return lines(
      `${when ? `${when}の` : ''}${what}については${clean(S.reason)}中止とします。`,
      go && `${go}は${has(S.goWhy) ? `${S.goWhy}、` : ''}学年LINEの予定通りお願いいたします。`,
      wait && `${wait}の試合は${has(S.waitWhy) ? `${S.waitWhy}。` : ''}中止の連絡が入るまでは実施の予定でお願いします。`,
      (go || wait) && `${go && wait ? 'どちらも' : ''}何か連絡が来たら共有いたします。`,
    );
  }
  if (S.kind === 'change') return lines(`${when ? `${when}の` : ''}${what}に変更があります。`, row('時間', timeText(S)), row('場所', S.place));
  if (S.kind === 'match') return lines(`${what}のお知らせです。`, row('日にち', d), row('集合', S.meet), row('時間', timeText(S)), row('場所', S.place), row('持ち物', S.bring));
  if (S.kind === 'trial') {
    const who = `${S.joinGrade}${clean(S.count) ? `${clean(S.count)}人` : ''}`;
    return `${S.times === TIMES[0] ? `${who}が` : `${S.lastWhen}体験に来た${who}が${S.times}の`}体験に${dayText(S.date, now)}来られます。`;
  }
  if (S.kind === 'join') {
    const who = namesText(S.names) || '〇〇さん';
    const from = d ? `${d.replace(/（.*$/, '')}から` : '';   // 見本に合わせて曜日は書かない
    return lines('入団です。', `${S.trial === TRIALS[0] ? `先日${S.joinGrade}で体験に来てくれた` : `${S.joinGrade}の`}${who}が${from}入団されます。`);
  }
  const items = (S.items || []).map(clean).filter(Boolean);
  // 1つだけで「〜のお知らせです。」から始まるときは、「お知らせです。」を重ねない
  return lines(items.length === 1 && /^.{0,20}お知らせです/.test(items[0]) ? '' : 'お知らせです。', items.map((t, i) => `${items.length > 1 ? '①②③④⑤⑥⑦⑧⑨⑩'[i] || `(${i + 1})` : ''}${t}`).join('\n\n'));
}

/** 写真のお願い（本人の見本 2026年12月16日） */
const photoText = (scene) => `明日、もし子どもたちの写真を撮っていただけるなら、①${clean(scene) || '活動しているところ'}②始まる前や終わった後に子どもたちが集まって笑顔でいるところや笑っているところなどを撮っていただけるとありがたいです。Instagramで使用させていただきたいと思います。`;

/** LINEで送る文 */
export function messageText(S, now = new Date()) {
  const kind = KINDS.find((k) => k.id === S.kind);
  const uses = kind?.fields || [];
  // 中止は、行をあけず、結びの絵文字もつけない（本人の見本）
  if (S.kind === 'cancel') return lines(toText(S.grades), clean(S.greet), mainText(S, now), clean(S.memo), clean(S.close).replace(/🙇$/u, '。'));
  if (S.kind === 'eve') return [lines(clean(S.open), clean(S.thanks), S.photo === TRIALS[0] ? photoText(S.scene) : '', clean(S.memo)), clean(S.cheer)].filter(Boolean).join('\n\n');
  if (kind?.plain) return lines(mainText(S, now), clean(S.memo), clean(S.close));
  const reply = uses.includes('reply') && dateText(S.reply);
  return [
    lines(toText(S.grades), clean(S.greet)),
    mainText(S, now),
    clean(S.memo),
    reply ? `${reply}までにお返事をお願いいたします。` : '',
    clean(S.close),
  ].filter(Boolean).join('\n\n');
}

/** 送る前に足りないもの・気をつけること */
export function problems(S, now = new Date()) {
  const uses = KINDS.find((k) => k.id === S.kind)?.fields || [];
  const out = [];
  if (uses.includes('date') && !S.date) out.push('日にちが入っていません。');
  if (S.kind === 'change' && !S.from && !clean(S.place)) out.push('変わったあとの時間か場所を入れてください。');
  if (S.kind === 'join' && !clean(S.names)) out.push('入団する人の名前が入っていません。');
  if (S.kind === 'free' && !(S.items || []).some(clean)) out.push('お知らせの中身が入っていません。');
  if (S.kind === 'free' && (S.items || []).some((t) => /〇/.test(t))) out.push('「〇」のままのところがあります。書きかえてください。');
  for (const [f, name] of [['date', '日にち'], ['reply', '返事のしめきり']]) {
    if (uses.includes(f) && isPast(S[f], now)) out.push(`${name}が、もう過ぎた日です。`);
  }
  return out;
}
