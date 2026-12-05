// 日程タブの「その日に入れる予定」の決まり。アプリ（日程タブ）とAI社員（tools/ai-staff/nittei-auto.mjs）で同じものを使う
// （2026年11月28日 本人「AI社員にグラウンドのスプレッドシートを自動で読み込ませて、ピンクのセルが見つかったら自動で日程表を更新」）
import { normPlace, withSundayKids, withU15, isKidsTitle, shortSlotItems, guessPreset, isShortYodoiko, dayInfo, cupOf, cupTimes, dropBusy, fitsItems, planTM, matchCounts, matchDays, splitItems, titleOf, ymd, parseYmd } from './nittei.js';

/** 枠のしるし（「2026-12-06|よどいこ島本地区|9:00|13:00」） */
export const slotKey = (s) => `${s.date}|${s.place}|${s.start}|${s.end}`;
// 何日もつづく予定（「5年大会」12/5〜12/6 など）は、毎日に数える（2026年11月23日）。end はGoogleの側が返す最後の日
const covers = (e, date) => e.date <= date && date <= (e.end || e.date);
/**
 * スプレッドシートの日付の年がずれているときに、読んだ月の年に合わせる（2026年12月5日 本人「1日と2日が消えた」）
 * 「R9年1月」のシートで、1/1〜1/3 の日付が 2026年 になっていた（前の年のまま）。月が同じなら年だけ直す
 */
export function fixSlotYears(slots, month) {
  const [y, m] = String(month).split('-');
  return (slots || []).map((s) => (s.date && s.date.slice(5, 7) === m && s.date.slice(0, 4) !== y ? { ...s, date: `${y}${s.date.slice(4)}` } : s))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
/** その予定が入っている日の一覧 */
export const daysOfEv = (e) => { const out = []; for (let d = parseYmd(e.date); d && ymd(d) <= (e.end || e.date) && out.length < 31; d.setDate(d.getDate() + 1)) out.push(ymd(d)); return out; };

/**
 * ctx（どれも「今の値」を返す関数。アプリは画面の状態、AI社員は読んだ値）
 * - events()：入れるカレンダーの予定 [{ date, end?, title, mine? }]。live()：テストのあいだの本物のカレンダー
 * - slots()：スプレッドシートで取れた枠 [{ date, place, start, end }]（読めていなければ null）
 * - info()：{ presets, cups }。month()：'2026-12'。tmPick()：手で変えたTMの学年 { 'slotKey|i': '4' }
 * - noTM：TMを割り振らない（AI社員は、TMは毎月22日に来月の分だけ。2026年11月28日 本人）
 */
export function makePlanner(ctx) {
  const allEvents = () => [...(ctx.events() || []), ...(ctx.live() || [])];
  const titlesOn = (date) => allEvents().filter((e) => covers(e, date)).map((e) => e.title);
  const cupsOn = (date) => (ctx.info()?.cups || []).filter((c) => c.date === date);
  /** その日の練習を変えること：抜く学年（スポルト杯・カップ戦・TMなど）とスポルト杯の時間（2026年11月23日 本人） */
  const dayOf = (date) => dayInfo(titlesOn(date), cupsOn(date));
  const presetItems = (p) => p.items.map((it) => ({ ...it, place: normPlace(it.place || p.place) }));
  /** スポルトカップの日（アプリの「スポルトカップ」で入れた日と、カレンダーに「SPORT杯」がある日） */
  const cupDays = () => new Set([...(ctx.info()?.cups || []).map((c) => c.date), ...allEvents().filter((e) => cupOf(e.title)).flatMap(daysOfEv)]);

  /**
   * TMの割り振り（その月の取れた枠ぜんぶ）。1か月で試合の回数がそろうように、同じなら上の学年。
   * 手でプルダウンを変えたところ（tmPick）はそのまま
   */
  function tmPlan() {
    const slots = ctx.slots(), info = ctx.info();
    if (ctx.noTM || !slots || !info) return new Map();
    const evs = allEvents();
    return planTM(slots, {
      titlesOn, keyOf: slotKey, picks: ctx.tmPick ? ctx.tmPick() : {},
      isCup: (d) => cupDays().has(d),
      counts: matchCounts(evs, ctx.month()),
      days: matchDays(evs, true),
    });
  }

  /**
   * KIDsを日曜から前の土曜に移す日（2026年11月23日 本人「KIDsは、できる限り1年生といっしょに練習したい」）
   * - 1年生がTM・大会・カップ戦・スポルト杯などの日曜（土曜も1年の試合なら移さない）。ほかの学年のスポルト杯の日曜は移さない（練習の時間に合わせる）
   * - ピンクの枠がない日曜
   * - カレンダーにKIDsがもう入っている日曜は、そのまま（2026年11月28日 12/27で本人）
   */
  function kidsMoveDays() {
    const out = new Set();
    const slots = ctx.slots();
    if (slots) {
      const has = new Set(slots.map((s) => s.date));
      const [y, m] = ctx.month().split('-').map(Number);
      for (let d = new Date(y, m - 1, 1); d.getMonth() === m - 1; d.setDate(d.getDate() + 1)) {
        if (d.getDay() === 0 && !has.has(ymd(d))) out.add(ymd(d));
      }
    }
    // 1年生がTM・大会など（カレンダーにあるものと、TMの割り振り）の日曜は、KIDsを前の土曜に。
    // ただし、その土曜にも1年生の試合があれば日曜のまま。土曜にピンクの枠がないときも日曜のまま（2026年11月23日 本人）
    const ones = new Set(matchDays(allEvents())['1']);
    for (const [k, list] of tmPlan()) if (list.some((x) => x.grade === '1')) ones.add(k.split('|')[0]);
    // スポルト杯：1年の杯の日と、学年のわからない杯の日
    (ctx.info()?.cups || []).forEach((c) => { if (!c.grade || String(c.grade) === '1') ones.add(c.date); });
    allEvents().forEach((e) => { const c = cupOf(e.title); if (c && !c.grades.length) daysOfEv(e).forEach((d) => ones.add(d)); });
    const kidsIn = new Set(allEvents().filter((e) => isKidsTitle(e.title)).flatMap(daysOfEv));
    kidsIn.forEach((d) => out.delete(d));
    const satSlots = slots ? new Set(slots.map((s) => s.date)) : null;
    for (const date of ones) {
      if (kidsIn.has(date)) continue;
      const d = parseYmd(date);
      if (!d || d.getDay() !== 0) continue;
      const sat = new Date(d); sat.setDate(d.getDate() - 1);
      if (!ones.has(ymd(sat)) && (!satSlots || satSlots.has(ymd(sat)))) out.add(date);
    }
    return out;
  }

  /**
   * その日にそのセットで入る予定。日曜は KIDs も。スポルト杯の日は時間を変える。
   * スポルト杯・TMなどがもう入っている学年は抜く。KIDs・U15 は1件ずつ
   * plan：tmPlan() の結果（何回も使うときに、先に1回だけ作って渡す）
   */
  function itemsFor(p, date, slot, plan) {
    const day = dayOf(date);
    // 割り振ったTM（2026年11月23日 本人）。その学年は練習から抜く
    const tm = slot ? ((plan || tmPlan()).get(slotKey(slot)) || []) : [];
    const busy = new Set([...day.busy, ...tm.map((x) => x.grade)]);
    // U15 は 4,5年と同じ時間（一小は入れない）。KIDs は日曜に、ほかの学年のはじめの1時間（2026年11月23日 本人）
    let items = withSundayKids(withU15(shortSlotItems(presetItems(p), slot)), date, slot, kidsMoveDays());
    if (day.cup) items = cupTimes(items, day.cup);
    const tmItems = tm.map((x) => ({ grades: [x.grade], start: x.start, end: x.end, place: normPlace(slot.place), tmPlan: true }));
    return splitItems([...dropBusy(items, busy), ...tmItems]);
  }
  /** その枠に、セットの予定が時間どおりに入るか */
  function fitsFor(s, p, plan) {
    if (!p) return false;
    const items = itemsFor(p, s.date, s, plan);
    if (!items.length) return false;
    if (isShortYodoiko(s) && !dayOf(s.date).cup) return true;   // 2時間枠は、時間をそろえて入れる（shortSlotItems）
    return fitsItems(s, items);
  }
  /** その枠のセットの予定が、もう全部カレンダーにあるか */
  function slotDone(s, p, plan) {
    if (!p || !ctx.events()) return false;
    const have = new Set(ctx.events().filter((e) => e.date === s.date).map((e) => e.title));
    const items = itemsFor(p, s.date, s, plan);
    return items.length > 0 && items.every((it) => have.has(titleOf(it)));
  }
  const presetIndex = (s) => guessPreset(s, ctx.info()?.presets);

  return { allEvents, titlesOn, dayOf, cupDays, tmPlan, kidsMoveDays, itemsFor, fitsFor, slotDone, presetItems, presetIndex };
}
