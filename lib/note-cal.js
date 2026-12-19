// 選手ノート：Googleカレンダーの件名から、その日の練習・試合を読む（画面は app/coach/record.js）
// 2026-12-19 本人「練習や試合の日程はカレンダーから読み取って、その日に入力できるようにして。試合は一日複数試合するから、それにも対応させて」
import { isMatchTitle, matchGrades, matchInfo } from './nittei.js';

const GRADES = ['1', '2', '3', '4', '5', '6'];
const norm = (s) => String(s || '').normalize('NFKC');
// 練習でも試合でもない予定
const SKIP = /中止|TM可能|会議|マラソン|申請|説明会|総会|懇親/;
const PLACE_END = /(小学校|中学校|高校|大学|河川敷G?|河川敷グラウンド|グラウンド|グランド|公園|体育館|コート)$/;

/** TMの相手。「1年 TM RESC A  RESC B ５人制 …」（間が空白2つ）は2チーム → ['RESC A','RESC B'] */
export function oppsOf(title) {
  const out = norm(title).split(/\s{2,}/)
    .map((part) => matchInfo(part).vs.split(' ').filter((w) => w && !PLACE_END.test(w)).join(' '))
    .filter((x) => x && !/^[\d\s年,.・-]+$/.test(x));
  return [...new Set(out)];
}

/** 予定1つ → { title, type:'game'|'train', grades, start, kind, opps, size }。1〜6年の練習・試合でなければ null */
export function readEvent(title) {
  if (SKIP.test(norm(title))) return null;
  const grades = [...new Set(matchGrades(title).map(String))].filter((g) => GRADES.includes(g)).sort();
  if (!grades.length) return null;
  const t = norm(title);
  const m = t.match(/(\d{1,2}):(\d{2})/);
  const start = m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
  if (!isMatchTitle(title)) return { title, type: 'train', grades, start, kind: /体育館|二小/.test(t) ? 'gym' : 'ground' };
  const tm = matchInfo(title).kind === 'tm';
  return {
    title, type: 'game', grades, start, kind: tm ? 'tm' : /カップ|杯|大会|リーグ|公式戦/.test(t) ? 'cup' : 'other',
    opps: tm && !/TM予定/.test(t) ? oppsOf(title) : [], size: Number(t.match(/([4-8])\s*人制/)?.[1]) || 0,
  };
}

const pad = (n) => String(n).padStart(2, '0');
const nextDay = (s) => { const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d + 1); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };

/** その月の予定 [{ date, end?, title }] → 日にち・時間の順。何日もつづく大会は、毎日に出す。同じ日の同じ件名は1つ */
export function readMonth(events, month) {
  const seen = new Set(), out = [];
  for (const e of events || []) {
    const ev = readEvent(e.title);
    if (!ev) continue;
    const last = e.end && e.end > e.date ? e.end : e.date;
    for (let d = e.date, n = 0; d <= last && n < 31; d = nextDay(d), n++) {
      const key = d + '|' + e.title;
      if (!d.startsWith(month) || seen.has(key)) continue;
      seen.add(key);
      out.push({ date: d, ...ev });
    }
  }
  return out.sort((a, b) => (a.date + (a.start || '99') + a.grades[0] < b.date + (b.start || '99') + b.grades[0] ? -1 : 1));
}
