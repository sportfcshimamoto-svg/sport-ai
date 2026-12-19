// 選手ノートの画面：試合の一覧・試合の記録（①メンバー ②試合 ③ふりかえり）・選手（成長の記録）
// 2026-12-19 本人「トレーニングを記録することがあんまりない。選手ひとりひとりの成長の記録をとっていきたい」
// まねた考え方：SubTime（出場時間を自動で数える・あとからも直せる）、Coach Caddie（得点・アシスト・時間）、Touchline Studio（同じことばで成長を見る）、JFA（8人制は全員に出場の機会を）
// 結果（点数）は残すが、小さく出す。点とりの順位は作らない。名前はこのスマホの中だけ
import {
  GAME_KINDS, TRAIN_KINDS, FORMS, SKILLS, gameDefaults, slotsOf, totalSec, clockSec, isRunning, periodOf, periodName, sorted,
  timeline, scoreOf, mins, playerRecord,
} from '../lib/record.js?v=20261219b';
import { FRIDAY, autoKind, addDays, gradeHas, playerStats, staffPlan, myTheme, themeGradeOf } from '../lib/coach.js?v=20261206d';
import { IDEALS } from '../lib/training.js';
import { readEvent, readMonth, oppsOf } from '../lib/note-cal.js?v=20261219c';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const br = (s) => esc(s).replace(/\n/g, '<br>');
const GRADES = ['1', '2', '3', '4', '5', '6'];
const gradeName = (g) => (Number(g) > 6 ? '卒団' : `${g}年`);
const gameGrades = (g) => `${g.grades.join(',')}年`;
const clockText = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const CAL_KEY = 'sport-coach:cal2';
const scr = document.querySelector('#scroll');   // 画面の動くところ（index.html）

export function initRecord({ getData, save, toast, go, today, md, uid, app, askHtml, api, hasPass, setPass }) {
  const D = () => { const d = getData(); d.games ||= []; d.trains ||= []; return d; };
  const nameOf = (id) => D().players.find((p) => p.id === id)?.name || (id ? '（消した選手）' : 'あき');
  const gameOf = (id) => D().games.find((g) => g.id === id);
  let ui = {};          // { game, step, sel, goal, open, info } いま見ている試合の、画面だけのこと
  let ticker = 0;
  let noteGrade = '';   // ノートの一覧でえらんだ学年（'' はぜんぶ）
  const monthThemes = (g) => [...new Set(g.grades.filter((x) => gradeHas('145', x)).map((x) => myTheme(D(), g.date.slice(0, 7), themeGradeOf(x))).filter(Boolean))];

  // ---------- 予定（Googleカレンダーの練習と試合。合言葉を覚えているスマホだけ） ----------
  // 2026-12-19 本人「練習や試合の日程はカレンダーから読み取って、その日に入力できるようにして」
  let cal = {};         // { '2026-12': [{ date, title, type, grades, start, kind, opps, size }] } 読んだ月（電波がないときは前の分）
  try { cal = JSON.parse(localStorage.getItem(CAL_KEY) || '{}') || {}; localStorage.removeItem('sport-coach:cal'); } catch { /* なし */ }
  let cur = '';         // えらんでいる日
  let calNote = '';     // 「読んでいます」など
  let badPass = false;  // 覚えている合言葉がちがう（変えたとき）→ 入れる欄をもう一度出す
  const onHome = () => /^#?(games(\/.*)?)?$/.test(location.hash);
  const showNote = (t) => { calNote = t; const el = $('#calnote'); if (el) el.textContent = t; };
  async function loadMonth(month) {
    if (!hasPass()) return;
    const mine = () => onHome() && cur.slice(0, 7) === month;
    if (mine()) showNote('カレンダーを読んでいます…');
    try {
      const r = await api({ action: 'list', month });
      const list = readMonth([...(r.events || []), ...(r.live || [])], month);
      const same = JSON.stringify(list) === JSON.stringify(cal[month]);
      cal[month] = list; badPass = false;
      for (const k of Object.keys(cal).sort().slice(0, -12)) if (k !== month) delete cal[k];
      try { localStorage.setItem(CAL_KEY, JSON.stringify(cal)); } catch { /* 入らなくてもよい */ }
      if (mine()) { calNote = ''; if (same) showNote(''); else { const y = scr.scrollTop; drawGames(cur); scr.scrollTo(0, y); } }
    } catch (e) {
      if (e?.badPass) { badPass = true; calNote = ''; if (mine() && !$('#calpass')) { const y = scr.scrollTop; drawGames(cur); scr.scrollTo(0, y); } return; }
      if (mine()) showNote(`カレンダーを読めませんでした${cal[month] ? '（前に読んだ分を出しています）' : '。電波のよい所でひらきなおしてください'}`);
    }
  }
  const loadCal = () => Promise.all([...new Set([today().slice(0, 7), (onHome() && cur ? cur : today()).slice(0, 7)])].map(loadMonth));
  /** その日の予定。カレンダーを読めていない月は、監督AIが書いた試合の日を使う */
  function eventsOn(date) {
    const month = cal[date.slice(0, 7)];
    if (month) return month.filter((e) => e.date === date);
    const m = staffPlan()?.matches?.[date];
    const ev = m && readEvent(`${m.grade}年 ${m.title}`);
    return ev ? [{ date, ...ev }] : [];
  }
  // 記録と予定をむすぶ。rec.cal＝予定の件名（'-'＝予定にない試合・練習）。件名が変わった・前からある記録は、学年で合わせる
  const overlap = (a, b) => a.grades.some((x) => b.grades.includes(x));
  function owners(r) {
    if (r.cal === '-') return [];
    const type = isTrain(r) ? 'train' : 'game';
    const evs = eventsOn(r.date).filter((e) => e.type === type);
    const exact = evs.filter((e) => e.title === r.cal);
    if (exact.length) return exact;
    const hit = evs.filter((e) => overlap(e, r));
    return type === 'train' ? hit : hit.slice(0, 1);      // 1〜6年の体育館のノートは、1-3年と4,5年の両方の予定に入る
  }
  const recordsOf = (ev) => (ev.type === 'train' ? D().trains : D().games).filter((r) => r.date === ev.date && owners(r).some((e) => e.title === ev.title));
  /** 同じ日の、同じ予定（予定がなければ同じ学年）の試合。記録した順＝第1試合・第2試合… */
  function dayGames(g) {
    const ev = owners(g)[0];
    if (ev) return recordsOf(ev);
    return D().games.filter((x) => x.date === g.date && overlap(x, g) && !owners(x).length);
  }
  const gameNo = (g) => dayGames(g).indexOf(g) + 1;

  // ---------- 試合を作る ----------
  const newClock = () => ({ base: 0, at: 0, p: 0 });
  const evGame = (ev) => ({ date: ev.date, grades: ev.grades, kind: ev.kind, opp: ev.opps[0] || '', size: ev.size, cal: ev.title });
  function newGame(o = {}) {
    if (!o.cal && o.grades) {      // 「練習」タブの試合の日から：カレンダーの予定とむすぶ
      const ev = eventsOn(o.date).filter((e) => e.type === 'game' && overlap(e, o));
      if (ev.length === 1) o = { ...evGame(ev[0]), ...(o.opp ? { opp: o.opp } : {}) };
    }
    const grades = o.grades?.length ? o.grades : [D().lastGameGrade || '4'];
    const def = gameDefaults(Math.max(...grades.map(Number)));
    if (o.size && FORMS[o.size] && o.size !== def.size) { def.size = o.size; def.form = FORMS[o.size][0]; }
    const g = {
      id: uid(), date: o.date || today(), kind: GAME_KINDS[o.kind] ? o.kind : 'tm', grades, opp: o.opp || '', ...def,
      squad: inGrades(grades), cal: o.cal || '',
      start: [], events: [], clock: newClock(), done: false, mvp: '', notes: {}, memo: '',
    };
    D().games.push(g); save(true); go('game/' + g.id);
  }
  // 同じ日の次の試合：メンバー・並びをそのままもってくる
  function nextGame(g) {
    const opps = g.kind === 'tm' && g.cal ? oppsOf(g.cal) : [];      // 相手が2チームなら、かわりばんこに入れておく（ちがえば直す）
    const n = { ...structuredClone(g), id: uid(), opp: g.kind !== 'tm' ? '' : opps.length > 1 && opps.includes(g.opp) ? opps[(opps.indexOf(g.opp) + 1) % opps.length] : g.opp, events: [], clock: newClock(), done: false, mvp: '', notes: {}, memo: '' };
    ui = { game: n.id, step: 1, info: true };
    D().games.push(n); save(true); go('game/' + n.id);
    toast(`第${gameNo(n)}試合：メンバーと並びをうつしました`);
  }

  // ================= 試合の一覧（はじめの画面） =================
  const hasNote = (n) => !!n && !!(n.good?.length || n.next?.length || n.goodText || n.nextText);
  function gameRow(g) {
    const s = scoreOf(g);
    const played = Object.keys(timeline(g).sec).length;
    return `<a class="memo" href="#game/${g.id}">
      <div><b>${md(g.date)}</b> <small>${gameGrades(g)}・${GAME_KINDS[g.kind]}${dayGames(g).length > 1 ? `・第${gameNo(g)}試合` : ''}</small> <span class="tr-badge g">試合</span>${g.done ? '' : ' <span class="draft">とちゅう</span>'}</div>
      <p class="vs">vs ${esc(g.opp || '（相手の名前なし）')}<span class="res">${g.done ? `${s.us}-${s.them}` : ''}</span></p>
      <p class="sub-line">出た選手 ${played}人・ふりかえり ${g.squad.filter((id) => hasNote(g.notes[id])).length}／${g.squad.length}人</p></a>`;
  }
  // ---------- カレンダーと、えらんだ日の予定 ----------
  function calendar() {
    const [y, m] = cur.split('-').map(Number), key = cur.slice(0, 7);
    const lead = new Date(y, m - 1, 1).getDay(), n = new Date(y, m, 0).getDate();
    const cells = Array(lead).fill('<i></i>');
    for (let k = 1; k <= n; k++) {
      const date = `${key}-${String(k).padStart(2, '0')}`;
      const evs = eventsOn(date);
      const marks = [['game', 'g'], ['train', 't']].map(([type, c]) => {
        const recs = (type === 'game' ? D().games : D().trains).some((r) => r.date === date);
        return recs || evs.some((e) => e.type === type) ? `<u class="${c}${recs ? ' done' : ''}"></u>` : '';
      }).join('');
      const wd = (lead + k - 1) % 7;
      cells.push(`<button class="cd${date === cur ? ' on' : ''}${date === today() ? ' now' : ''}${wd === 0 ? ' sun' : wd === 6 ? ' sat' : ''}" data-d="${date}" aria-label="${m}月${k}日">${k}<span>${marks}</span></button>`);
    }
    return `<section class="card cal"><div class="cal-top"><button class="icon-btn" id="cprev" aria-label="前の月">‹</button><h2>${y}年${m}月</h2><button class="icon-btn" id="cnext" aria-label="次の月">›</button></div>
      <div class="cal-grid">${[...'日月火水木金土'].map((w) => `<em>${w}</em>`).join('')}${cells.join('')}</div>
      <p class="cal-key"><span><u class="g"></u>試合</span><span><u class="t"></u>練習</span><span><u class="g done"></u><u class="t done"></u>ノートあり</span></p>
      <p class="hint" id="calnote">${esc(calNote)}</p>
      ${hasPass() && !badPass ? '' : `<form class="cal-pass" id="calform"><p><b>${badPass ? '合言葉がちがうので、カレンダーを読めません。' : 'まだカレンダーを読めていないので、練習が出ません。'}</b><br>日程タブの合言葉を${badPass ? '入れなおしてください' : '1回だけ入れてください（Safariで入れていても、ホーム画面のアプリでは別にいります）'}。</p>
        <div class="form-row"><input id="calpass" type="password" autocomplete="current-password" placeholder="合言葉" aria-label="日程タブの合言葉"><button class="btn main" id="calgo">覚える</button></div></form>`}</section>`;
  }
  function gameLine(g, i) {
    const s = scoreOf(g);
    return `<a class="ev-r" href="#game/${g.id}"><b>第${i + 1}試合</b><span>vs ${esc(g.opp || '相手')}</span><small>${g.done ? `${s.us}-${s.them}` : 'とちゅう'} ›</small></a>`;
  }
  // 2試合からは、その日ぜんぶの出た時間（かたよりを見る）
  function dayTotal(games) {
    const done = games.filter((g) => g.done);
    if (done.length < 2) return '';
    const sum = {};
    for (const g of done) { const { sec } = timeline(g); g.squad.forEach((p) => { (sum[p] ||= { sec: 0, n: 0 }).sec += sec[p] || 0; if (sec[p]) sum[p].n += 1; }); }
    return `<details class="bin"><summary>この日の出た時間<small>${done.length}試合の合計</small></summary><div class="dt">${Object.entries(sum).sort((a, b) => b[1].sec - a[1].sec).map(([p, x]) => `<span><b>${esc(nameOf(p))}</b>${mins(x.sec)}分<small>${x.n}試合</small></span>`).join('')}</div></details>`;
  }
  const trainLine = (t) => `<a class="ev-r" href="#train/${t.id}"><b>ノート</b><span>${gameGrades(t)}・来た選手 ${t.squad.length}人</span><small>ひらく ›</small></a>`;
  function dayCard() {
    const evs = eventsOn(cur);
    const on = (r) => r.date === cur && !owners(r).length;
    const xg = D().games.filter(on), xt = D().trains.filter(on);
    // 予定にない試合は、学年ごとに第1試合・第2試合…
    const groups = [];
    for (const g of xg) { const hit = groups.find((x) => x.includes(g)); if (!hit) groups.push(dayGames(g).filter((x) => !groups.some((y) => y.includes(x)))); }
    const box = (type, title, body) => `<div class="ev ${type}"><div class="ev-h"><span class="tr-badge${type === 'game' ? ' g' : ''}">${type === 'game' ? '試合' : '練習'}</span><b>${esc(title)}</b></div>${body}</div>`;
    const gameBody = (list, btn) => `${list.map(gameLine).join('')}${btn}${dayTotal(list)}`;
    return `<section class="card gold" id="daycard"><div class="eyebrow">${cur === today() ? 'TODAY' : 'SCHEDULE'}</div><h2>${md(cur)}${cur === today() ? ' <span class="draft">きょう</span>' : ''}</h2>
      ${evs.map((e, i) => {
        const list = recordsOf(e);
        if (e.type === 'train') return box('train', e.title, list.length ? list.map(trainLine).join('') : `<button class="btn main small" data-ev="${i}">この練習をノートする</button>`);
        return box('game', e.title, gameBody(list, `<button class="btn ${list.length ? 'sub' : 'main'} small" data-ev="${i}">${list.length ? '＋ ' : ''}第${list.length + 1}試合を記録する</button>`));
      }).join('')}
      ${groups.map((list) => box('game', `${gameGrades(list[0])}（予定にない試合）`, gameBody(list, `<button class="btn sub small" data-next="${list.at(-1).id}">＋ 第${list.length + 1}試合を記録する</button>`))).join('')}
      ${xt.map((t) => box('train', `${gameGrades(t)} ${trainName(t)}（予定にない練習）`, trainLine(t))).join('')}
      ${evs.length || xg.length || xt.length ? '' : '<p class="hint">この日は、1〜6年の練習・試合の予定がありません。</p>'}
      <div class="btn-row ev-add"><button class="linkb" id="gnew">＋ 予定にない試合</button><button class="linkb" id="tnew">＋ 予定にない練習</button></div></section>`;
  }
  function bindDay() {
    const pick = (date) => {
      const other = date.slice(0, 7) !== cur.slice(0, 7), y = scr.scrollTop;
      if (other) calNote = '';
      history.replaceState(null, '', '#games/' + date);
      drawGames(date); scr.scrollTo(0, y);
      if (other) loadMonth(date.slice(0, 7));
    };
    const move = (n) => { const [y, m] = cur.split('-').map(Number), k = new Date(y, m - 1 + n, 1), key = `${k.getFullYear()}-${String(k.getMonth() + 1).padStart(2, '0')}`; pick(key === today().slice(0, 7) ? today() : `${key}-01`); };
    $('#cprev').onclick = () => move(-1);
    $('#cnext').onclick = () => move(1);
    $$('.cd').forEach((b) => b.onclick = () => pick(b.dataset.d));
    const evs = eventsOn(cur);
    $$('[data-ev]').forEach((b) => b.onclick = () => {
      const e = evs[b.dataset.ev];
      if (e.type === 'train') return newTrain({ date: e.date, kind: e.kind, grades: e.grades, cal: e.title });
      const last = recordsOf(e).at(-1);
      return last ? nextGame(last) : newGame(evGame(e));
    });
    $$('[data-next]').forEach((b) => b.onclick = () => nextGame(gameOf(b.dataset.next)));
    $('#gnew').onclick = () => newGame({ date: cur, cal: '-' });
    $('#tnew').onclick = () => newTrain({ date: cur, cal: '-' });
  }
  function drawGames(date = '') {
    clearInterval(ticker);
    const before = cur;
    cur = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today();
    if (before && before.slice(0, 7) !== cur.slice(0, 7) && !cal[cur.slice(0, 7)]) loadMonth(cur.slice(0, 7));
    const d = D();
    const list = [...d.games];
    const open = list.filter((g) => !g.done && g.date !== cur).sort((a, b) => (a.date < b.date ? 1 : -1));
    // おわった試合と練習を、日にちの新しい順に（同じ日は、あとで作ったものが上）
    const all = [...list.filter((g) => g.done), ...d.trains].sort((a, b) => (a.date === b.date ? (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1));
    const used = GRADES.filter((x) => all.some((r) => r.grades.includes(x)));
    if (!used.includes(noteGrade)) noteGrade = '';
    const months = {};
    for (const r of all) if (!noteGrade || r.grades.includes(noteGrade)) (months[r.date.slice(0, 7)] ||= []).push(r);
    const count = (rs) => { const t = rs.filter(isTrain).length; return [rs.length - t ? `${rs.length - t}試合` : '', t ? `練習${t}回` : ''].filter(Boolean).join('・'); };
    app.innerHTML = `
    ${d.players.length ? '' : '<a class="card ask" href="#players"><span class="eyebrow">はじめに</span><b>選手の名前を入れてください</b><small>学年ごとに、名前をまとめて貼りつけられます →</small></a>'}
    ${calendar()}
    ${dayCard()}
    ${open.length ? `<section class="card"><div class="eyebrow">IN PROGRESS</div><h2>とちゅうの試合</h2>${open.map(gameRow).join('')}</section>` : ''}
    ${used.length > 1 ? `<div class="seg tight" id="ngrades">${['', ...used].map((x) => `<button class="chip${x === noteGrade ? ' on' : ''}" data-g="${x}">${x ? `${x}年` : 'ぜんぶ'}</button>`).join('')}</div>` : ''}
    ${Object.entries(months).map(([m, rs]) => `<section class="card"><div class="eyebrow">${m.replace('-', '.')}</div><h2>${Number(m.slice(5))}月 <small>${count(rs)}</small></h2>${rs.map((r) => (isTrain(r) ? trainRow(r) : gameRow(r))).join('')}</section>`).join('')}
    ${list.length || d.trains.length ? '' : '<p class="hint">カレンダーの日にちをタップして、その日の練習・試合をノートします。その場で書いても、あとから書いてもOKです。</p>'}
    ${askHtml()}`;
    bindDay();
    $('#calform')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = $('#calpass').value.trim(), b = $('#calgo');
      if (!v || b.disabled) return;
      b.disabled = true;
      const ok = await setPass(v);
      b.disabled = false;
      if (!ok) return;
      badPass = false;
      if (onHome()) drawGames(cur);
      loadCal();
    });
    $$('#ngrades .chip').forEach((b) => b.onclick = () => { const y = scr.scrollTop; noteGrade = b.dataset.g; drawGames(cur); scr.scrollTo(0, y); });
  }

  // ================= 練習のノート =================
  // 2026-12-19 本人「練習もノートできるようにして」。試合と同じことばで書くので、成長のグラフに合わせて入る
  const isTrain = (r) => !('events' in r);
  const gradeOfP = (id) => String(Math.min(7, Number(D().players.find((p) => p.id === id)?.grade) || 0));
  const trainName = (t) => `${t.kind === 'other' ? '' : TRAIN_KINDS[t.kind] || ''}練習`;
  const inGrades = (grades) => D().players.filter((p) => grades.includes(String(p.grade))).map((p) => p.id);
  function trainRow(t) {
    const n = t.squad.filter((id) => hasNote(t.notes[id])).length;
    return `<a class="memo" href="#train/${t.id}">
      <div><b>${md(t.date)}</b> <small>${gameGrades(t)}</small> <span class="tr-badge">練習</span></div>
      <p class="vs">${trainName(t)}</p>
      ${t.memo ? `<p class="clip">${esc(t.memo)}</p>` : ''}
      <p class="sub-line">来た選手 ${t.squad.length}人・書いた選手 ${n}人</p></a>`;
  }
  /** 練習のノートを作る。「練習」の画面からは日にち・場所・学年つき（同じ日・同じ学年のノートがあれば、それをひらく） */
  function newTrain(o = {}) {
    const d = D(), date = o.date || today();
    const same = d.trains.filter((t) => t.date === date);
    const hit = (gs) => same.find((t) => t.grades.some((x) => gs.includes(x)));
    if (o.grades && !o.cal) {      // 「練習」タブから：カレンダーの予定とむすぶ。予定が2つ（1-3年と4,5年の体育館）なら、えらぶ画面へ
      const evs = eventsOn(date).filter((e) => e.type === 'train' && overlap(e, o));
      if (evs.length > 1) return go('games/' + date);
      if (evs.length) { const e = evs[0], r = recordsOf(e)[0]; if (r) return go('train/' + r.id); o = { ...o, kind: e.kind, grades: e.grades, cal: e.title }; }
      else if (hit(o.grades)) return go('train/' + hit(o.grades).id);
    }
    const kind = o.kind || (autoKind(date) === 'gym' ? 'gym' : 'ground');
    const last = d.lastTrainGrades?.length ? d.lastTrainGrades : ['4', '5'];
    const grades = o.grades || (kind === 'gym' ? GRADES : [last, ['4', '5'], ['1']].find((gs) => !hit(gs)) || last);
    const t = { id: uid(), date, kind, grades: [...grades], squad: inGrades(grades), cal: o.cal || '', notes: {}, memo: '' };
    d.trains.push(t); save(true); return go('train/' + t.id);
  }
  const calLine = (r) => (r.cal && r.cal !== '-' ? `<p class="cal-line">${esc(r.cal)}</p>` : '');
  function drawTrain(id) {
    clearInterval(ticker);
    const d = D();
    const t = d.trains.find((x) => x.id === id);
    if (!t) { app.innerHTML = '<section class="card"><p>練習のノートが見つかりません。</p><a href="#games">ノートの一覧へ</a></section>'; return; }
    if (ui.game !== id) ui = { game: id, grade: '' };
    const redraw = () => { const y = scr.scrollTop; drawTrain(id); scr.scrollTo(0, y); };
    const keep = () => { save(true); redraw(); };
    const order = new Map(d.players.map((p, i) => [p.id, i]));
    const byGrade = (ids) => [...ids].sort((a, b) => gradeOfP(a) - gradeOfP(b) || (order.get(a) ?? 0) - (order.get(b) ?? 0));
    // 前の年度のノートには、今その学年にいる（べつの）子を出さない
    const mine = byGrade(new Set([...(t.date >= seasonFrom() ? inGrades(t.grades) : []), ...t.squad]));
    const others = d.players.filter((p) => !mine.includes(p.id) && Number(p.grade) <= 6);
    const tabs = [...new Set(mine.map(gradeOfP))];
    if (!tabs.includes(ui.grade)) ui.grade = '';
    const show = (ids) => ids.filter((x) => !ui.grade || gradeOfP(x) === ui.grade);
    const ids = show(byGrade(t.squad));
    // 学年が2つ以上あるときは、学年の見出しをはさむ
    const grouped = (list, html, wrap = (x) => x) => [...new Set(list.map(gradeOfP))].map((g) => `${tabs.length > 1 ? `<h3 class="gh">${gradeName(g)}</h3>` : ''}${wrap(list.filter((x) => gradeOfP(x) === g).map(html).join(''))}`).join('');
    const ti = d.trains.indexOf(t);
    const pastG = d.games.filter((g) => g.date < t.date), pastT = d.trains.filter((x, i) => x.date < t.date || (x.date === t.date && i < ti));
    const before = new Map(ids.map((x) => [x, playerRecord(x, pastG, '', pastT)]));
    const watch = ids.map((x) => [x, before.get(x)]).filter(([, r]) => r.focus.length || r.focusText);
    const theme = t.kind === 'gym' ? [FRIDAY.title] : monthThemes(t);
    const line = (x) => {
      const n = t.notes[x] || {};
      const one = (label, tags, text) => { const s = [...(tags || []), text].filter(Boolean).join('・'); return s ? `${label} ${esc(s)}` : ''; };
      return [one('◎', n.good, n.goodText), one('課題', n.next, n.nextText)].filter(Boolean).join('<br>');
    };
    const chip = (x) => `<button class="tag${t.squad.includes(x) ? ' on' : ''}" data-p="${esc(x)}">${esc(nameOf(x))}</button>`;
    const wrote = () => `${ids.filter((x) => hasNote(t.notes[x])).length}人 書いた`;
    app.innerHTML = `
    <section class="hero game-head">
      <a href="#games/${t.date}" class="link">← ${md(t.date)}の予定</a>
      <div class="eyebrow">${md(t.date)}・${gameGrades(t)}</div>
      <h1>${trainName(t)}</h1>
      ${calLine(t)}
      ${tabs.length > 1 ? `<div class="seg tight" id="tgr">${['', ...tabs].map((g) => `<button class="chip${g === ui.grade ? ' on' : ''}" data-v="${g}">${g ? gradeName(g) : 'ぜんぶ'}</button>`).join('')}</div>` : ''}
    </section>
    <details class="card ways" id="tinfo"${ui.info ? ' open' : ''}><summary>日にち・場所・学年<span class="sum">ちがうときだけ直す</span></summary>
      <div class="form ginfo"><div class="two"><label>日にち<input id="tdate" type="date" value="${t.date}"></label>
        <label>場所<select id="tkind">${Object.entries(TRAIN_KINDS).map(([k, v]) => `<option value="${k}"${k === t.kind ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>
        <div><span class="lab">学年</span><div class="tags">${GRADES.map((x) => `<button class="tag${t.grades.includes(x) ? ' on' : ''}" data-g="${x}">${x}年</button>`).join('')}</div></div></div></details>
    ${theme.length ? `<section class="card"><div class="eyebrow">THEME</div><h2>${t.kind === 'gym' ? '体育館のねらい' : '今月のテーマ'}</h2>${theme.map((x) => `<p class="theme-q">${esc(x)}</p>`).join('')}</section>` : ''}
    <section class="card"><div class="eyebrow">SQUAD</div><h2>来た選手 <small>${ids.length}人</small></h2>
      ${mine.length ? `<p class="hint">休みの子をタップして外す</p>${grouped(show(mine), chip, (x) => `<div class="tags">${x}</div>`)}` : '<p class="hint">この学年の選手がまだいません。<a href="#players">「選手」</a>で名前を入れてください。</p>'}
      ${others.length ? `<details class="bin" id="oth"${ui.oth ? ' open' : ''}><summary>ほかの学年から足す</summary><div class="tags">${others.map((p) => chip(p.id)).join('')}</div></details>` : ''}
    </section>
    ${watch.length ? `<details class="card ways" id="wt"${ui.wt ? ' open' : ''}><summary>見てあげること<span class="sum">前の課題・${watch.length}人</span></summary>${watch.map(([x, r]) => `<div class="watch"><b>${esc(nameOf(x))}</b><span>${[r.focus.map(esc).join('・'), esc(r.focusText)].filter(Boolean).join('<br>')}</span></div>`).join('')}</details>` : ''}
    <section class="card"><div class="eyebrow">TEAM</div><h2>練習のこと</h2>
      <textarea id="tmemo" rows="4" placeholder="よかったこと・次の練習でやること（キーボードのマイクで話してもOK）">${esc(t.memo)}</textarea></section>
    <section class="card"><div class="eyebrow">PLAYERS</div><h2>選手ひとりずつ <small>${wrote()}</small></h2>
      <p class="hint">気づいた子だけでOK。名前をタップして書く</p>
      ${grouped(ids, (x) => noteCard(t, x, line(x), before.get(x), ids.at(-1) === x))}</section>
    <p class="hint saved">このスマホに自動で残ります</p>
    <button class="btn danger small del" id="tdel">この練習のノートを消す</button>`;
    $$('#tgr .chip').forEach((b) => b.onclick = () => { ui.grade = b.dataset.v; ui.open = ''; redraw(); });
    $('#tinfo').ontoggle = (e) => { ui.info = e.target.open; };
    $('#oth')?.addEventListener('toggle', (e) => { ui.oth = e.target.open; });
    $('#wt')?.addEventListener('toggle', (e) => { ui.wt = e.target.open; });
    $('#tdate').onchange = (e) => { if (e.target.value) { t.date = e.target.value; t.cal = ''; keep(); } };
    $('#tkind').onchange = (e) => { t.kind = e.target.value; keep(); };
    $$('#tinfo [data-g]').forEach((b) => b.onclick = () => {
      const x = b.dataset.g, has = t.grades.includes(x);
      if (has && t.grades.length === 1) return toast('先に、正しい学年をえらんでください');
      const gids = inGrades([x]);
      t.grades = has ? t.grades.filter((v) => v !== x) : [...t.grades, x].sort();
      t.squad = has ? t.squad.filter((p) => !gids.includes(p) || hasNote(t.notes[p])) : [...new Set([...t.squad, ...gids])];
      if (t.kind !== 'gym') d.lastTrainGrades = [...t.grades];
      ui.info = true; return keep();
    });
    $$('[data-p]', app).forEach((b) => b.onclick = () => {
      const p = b.dataset.p;
      if (!t.squad.includes(p)) t.squad.push(p);
      else if (hasNote(t.notes[p])) return toast('この子のことを書いてあるので、外せません');
      else { t.squad = t.squad.filter((x) => x !== p); delete t.notes[p]; }
      return keep();
    });
    $('#tmemo').oninput = (e) => { t.memo = e.target.value; save(); };
    bindNotes(app, t, ids, redraw);
    $('#tdel').onclick = () => {
      if (!confirm('この練習のノートを全部消しますか？（もどせません）')) return;
      d.trains = d.trains.filter((x) => x.id !== t.id); save(true); go('games/' + t.date);
    };
  }

  // ---------- 選手ひとりのノート（試合のふりかえりと、練習で同じ） ----------
  function noteCard(g, id, line, before, isLast) {
    const n = g.notes[id] || {};
    const open = ui.open === id;
    const row = (k, list) => `<div class="tags">${list.map((t) => `<button class="tag ${k}${n[k]?.includes(t) ? ' on' : ''}" data-k="${k}" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
    return `<div class="rv${open ? ' open' : ''}" data-id="${esc(id)}">
        <button class="rv-top"><span><b>${esc(nameOf(id))}</b><small>${line}</small></span><i>${hasNote(n) ? '✓ 書いた' : open ? '' : '書く ›'}</i></button>
        ${open ? `
        ${before.focus.length || before.focusText ? `<p class="prev"><em>前の課題</em>${[before.focus.map(esc).join('・'), esc(before.focusText)].filter(Boolean).join('／')}</p>` : ''}
        <div class="lab good">よかったところ</div>${row('good', SKILLS)}${row('good', IDEALS.map((i) => i.name))}
        <textarea rows="2" data-k="goodText" placeholder="よかったプレー（キーボードのマイクで話してもOK）">${esc(n.goodText)}</textarea>
        <div class="lab next">課題（次に見てあげること）</div>${row('next', SKILLS)}
        <textarea rows="2" data-k="nextText" placeholder="課題・次のチャレンジ">${esc(n.nextText)}</textarea>
        <button class="btn sub wide" data-nextp>${isLast ? 'とじる' : '次の選手 →'}</button>` : ''}</div>`;
  }
  function bindNotes(el, g, ids, redraw) {
    const openP = (id) => {
      ui.open = id; redraw();
      const r = $('.rv.open');
      if (r) scr.scrollTo(0, r.getBoundingClientRect().top - scr.getBoundingClientRect().top + scr.scrollTop - 8);
    };
    $$('.rv', el).forEach((r) => {
      const id = r.dataset.id;
      const note = () => (g.notes[id] ||= { good: [], next: [], goodText: '', nextText: '' });
      $('.rv-top', r).onclick = () => openP(ui.open === id ? '' : id);
      $$('.tag', r).forEach((b) => b.onclick = () => {
        const n = note(), k = b.dataset.k, v = b.dataset.v, o = k === 'good' ? 'next' : 'good';
        if (n[k].includes(v)) n[k] = n[k].filter((x) => x !== v);
        else { n[k].push(v); n[o] = n[o].filter((x) => x !== v); }     // 同じことばは、よかった か 課題 のどちらか1つ
        save(true);
        $$('.tag', r).forEach((x) => x.classList.toggle('on', n[x.dataset.k].includes(x.dataset.v)));
      });
      $$('textarea', r).forEach((t) => t.oninput = () => { note()[t.dataset.k] = t.value.trim(); save(); });
      $('[data-nextp]', r)?.addEventListener('click', () => openP(ids[ids.indexOf(id) + 1] || ''));
    });
  }

  // ================= 1試合 =================
  function drawGame(id) {
    clearInterval(ticker);
    const g = gameOf(id);
    if (!g) { app.innerHTML = '<section class="card"><p>試合が見つかりません。</p><a href="#games">ノートの一覧へ</a></section>'; return; }
    if (ui.game !== id) ui = { game: id, step: g.done ? 3 : g.start.some(Boolean) ? 2 : 1 };
    const redraw = () => { const y = scr.scrollTop; drawGame(id); scr.scrollTo(0, y); };
    const keep = () => { save(true); redraw(); };
    const step = (n) => { ui = { game: id, step: n }; drawGame(id); scr.scrollTo(0, 0); };
    const sibs = dayGames(g);      // 同じ日の試合（1日に何試合もする）
    app.innerHTML = `
    <section class="hero game-head">
      <a href="#games/${g.date}" class="link">← ${md(g.date)}の予定</a>
      <div class="eyebrow">${md(g.date)}・${gameGrades(g)}・${GAME_KINDS[g.kind]}</div>
      <h1>vs ${esc(g.opp || '相手')}</h1>
      ${calLine(g)}
      <div class="gnos">${sibs.map((x, i) => `<a class="gno${x === g ? ' on' : ''}" href="#game/${x.id}">第${i + 1}試合</a>`).join('')}<button class="gno add" id="gadd">＋ 次の試合</button></div>
      <div class="seg" id="steps">${['メンバー', '試合', 'ふりかえり'].map((t, i) => `<button class="chip${ui.step === i + 1 ? ' on' : ''}" data-s="${i + 1}">${'①②③'[i]} ${t}</button>`).join('')}</div>
    </section><div id="gbody"></div>`;
    $('#gadd').onclick = () => nextGame(sibs.at(-1));
    $$('#steps .chip').forEach((b) => b.onclick = () => step(Number(b.dataset.s)));
    const draw = ui.step === 1 ? stepMembers : ui.step === 2 ? stepPlay : stepReview;
    draw(g, $('#gbody'), { redraw, keep, step });
  }

  // ---------- ピッチとベンチ（①と②で同じ） ----------
  // 選手をタップ → もう1人をタップ。ベンチの選手なら交代、ピッチの選手なら場所の入れかえ
  const dayMins = (g, pid) => D().games.filter((x) => x.date === g.date && x.id !== g.id && x.done).reduce((a, x) => a + (timeline(x).sec[pid] || 0), 0);
  function board(g, on, sec) {
    const bench = g.squad.filter((p) => !on.includes(p));
    const t = (p) => `<small data-min="${esc(p)}">${mins((sec?.[p] || 0) + dayMins(g, p))}分</small>`;
    return `<div class="pitch"><i class="circle"></i><i class="box"></i>
      ${slotsOf(g.form).map((s, i) => `<button class="spot${on[i] ? '' : ' empty'}${ui.sel === 's' + i ? ' sel' : ''}" style="left:${s.x}%;top:${s.y}%" data-sel="s${i}"><em>${s.label}</em><b>${on[i] ? esc(nameOf(on[i])) : '＋'}</b>${on[i] ? t(on[i]) : ''}</button>`).join('')}</div>
      <div class="bench"><div class="eyebrow">BENCH</div><div class="bench-in">${bench.length ? bench.map((p) => `<button class="bp${ui.sel === 'b' + p ? ' sel' : ''}" data-sel="b${esc(p)}"><b>${esc(nameOf(p))}</b>${t(p)}</button>`).join('') : '<span class="hint">ベンチはいません</span>'}</div></div>`;
  }
  function bindBoard(el, on, { redraw, sub, swap }) {
    $$('[data-sel]', el).forEach((b) => b.onclick = () => {
      const a = ui.sel, z = b.dataset.sel;
      ui.sel = '';
      if (!a || a === z) { ui.sel = a === z ? '' : z; return redraw(); }
      const sa = a[0] === 's', sz = z[0] === 's';
      if (sa && sz) {
        const i = Number(a.slice(1)), j = Number(z.slice(1));
        if (on[i] || on[j]) return swap(i, j);
        ui.sel = z; return redraw();
      }
      if (!sa && !sz) { ui.sel = z; return redraw(); }
      return sub(Number((sa ? a : z).slice(1)), (sa ? z : a).slice(1));
    });
  }
  const selHint = (on) => {
    const s = ui.sel || '';
    if (!s) return '選手（または ＋）をタップ → 次に、かわる選手をタップ';
    if (s[0] === 'b') return `「${esc(nameOf(s.slice(1)))}」→ 入る場所をタップ`;
    const p = on[Number(s.slice(1))];
    return p ? `「${esc(nameOf(p))}」→ ベンチの選手で交代・ピッチの選手で場所の入れかえ` : 'あいている所 → 入る選手をタップ';
  };

  // ---------- ① メンバー ----------
  function stepMembers(g, el, { redraw, keep, step }) {
    const d = D();
    const on = slotsOf(g.form).map((_, i) => g.start[i] || '');
    const mine = d.players.filter((p) => g.grades.includes(String(p.grade)) || g.squad.includes(p.id));
    const others = d.players.filter((p) => !mine.includes(p) && Number(p.grade) <= 6);
    const prev = d.games.filter((x) => x.id !== g.id && x.size === g.size && x.date <= g.date && x.start.some(Boolean) && x.grades.some((v) => g.grades.includes(v)))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).at(-1);
    const focus = g.squad.map((id) => [id, playerRecord(id, d.games.filter((x) => x.id !== g.id && x.date <= g.date), '', d.trains.filter((x) => x.date <= g.date))]).filter(([, r]) => r.focus.length || r.focusText);
    const opps = [...new Set([...(g.cal ? oppsOf(g.cal) : []), ...dayGames(g).map((x) => x.opp)])].filter(Boolean);   // この日の相手
    const theme = monthThemes(g);
    const pchip = (p) => `<button class="tag${g.squad.includes(p.id) ? ' on' : ''}" data-p="${esc(p.id)}">${esc(p.name)}</button>`;
    const opt = (v, label, now) => `<option value="${v}"${String(v) === String(now) ? ' selected' : ''}>${label}</option>`;
    el.innerHTML = `
    <details class="card ways" id="ginfo"${ui.info ?? !g.opp ? ' open' : ''}><summary>試合のこと<span class="sum">${g.size}人制・${Array(g.periods).fill(g.per).join('-')}分・${g.form}</span></summary>
      <div class="form ginfo">
        <label>相手（書かなくてもOK）<input id="gopp" value="${esc(g.opp)}"></label>
        ${opps.length > 1 ? `<div class="tags">${opps.map((x) => `<button class="tag${x === g.opp ? ' on' : ''}" data-opp="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
        <div class="two"><label>日にち<input id="gdate" type="date" value="${g.date}"></label>
        <label>種類<select id="gkind">${Object.entries(GAME_KINDS).map(([k, v]) => opt(k, v, g.kind)).join('')}</select></label></div>
        <div><span class="lab">学年</span><div class="tags">${GRADES.map((x) => `<button class="tag${g.grades.includes(x) ? ' on' : ''}" data-g="${x}">${x}年</button>`).join('')}</div></div>
        <div class="two"><label>人数<select id="gsize">${Object.keys(FORMS).map((n) => opt(n, `${n}人制`, g.size)).join('')}</select></label>
        <label>並び（後ろから）<select id="gform">${FORMS[g.size].map((f) => opt(f, f, g.form)).join('')}</select></label></div>
        <div class="two"><label>1本の時間（分）<input id="gper" type="number" inputmode="numeric" min="1" max="45" value="${g.per}"></label>
        <label>本数<select id="gperiods">${[1, 2, 3, 4].map((n) => opt(n, n === 2 ? '前半・後半' : `${n}本`, g.periods)).join('')}</select></label></div>
      </div></details>
    <section class="card"><div class="eyebrow">SQUAD</div><h2>きょう来た選手 <small>${g.squad.length}人</small></h2>
      ${mine.length ? `<p class="hint">休みの子をタップして外す</p><div class="tags">${mine.map(pchip).join('')}</div>` : '<p class="hint">この学年の選手がまだいません。<a href="#players">「選手」</a>で名前を入れてください。</p>'}
      ${others.length ? `<details class="bin"><summary>ほかの学年から足す</summary><div class="tags">${others.map(pchip).join('')}</div></details>` : ''}
    </section>
    <section class="card"><div class="eyebrow">STARTING ${g.size}</div><h2>スタメン <small>${on.filter(Boolean).length}／${g.size}人</small></h2>
      <p class="tip">${selHint(on)}</p>
      ${board(g, on)}
      <div class="btn-row under">${ui.sel?.[0] === 's' && on[Number(ui.sel.slice(1))] ? '<button class="btn sub small" id="off">ベンチにもどす</button>' : ''}
      ${prev && !g.events.length ? `<button class="btn sub small" id="same">前の試合と同じ並び（${md(prev.date)}）</button>` : ''}</div>
      <p class="hint">「分」は、きょうのほかの試合に出た時間です。</p>
    </section>
    ${theme.length ? `<section class="card"><div class="eyebrow">THEME</div><h2>今月のテーマ</h2>${theme.map((t) => `<p class="theme-q">${esc(t)}</p>`).join('')}</section>` : ''}
    ${focus.length ? `<section class="card"><div class="eyebrow">WATCH</div><h2>きょう見てあげること <small>前の試合・練習の課題</small></h2>${focus.map(([id, r]) => `<div class="watch"><b>${esc(nameOf(id))}</b><span>${[r.focus.map(esc).join('・'), esc(r.focusText)].filter(Boolean).join('<br>')}</span></div>`).join('')}</section>` : ''}
    <button class="btn main wide" id="tostep2">② 試合へ →</button>
    <button class="btn danger small del" id="gdel">この試合を消す</button>`;

    $('#ginfo').ontoggle = (e) => { ui.info = e.target.open; };
    $('#gopp').oninput = (e) => { g.opp = e.target.value.trim(); ui.info = true; save(); $('.game-head h1').textContent = `vs ${g.opp || '相手'}`; };
    $$('[data-opp]', el).forEach((b) => b.onclick = () => { g.opp = b.dataset.opp; ui.info = true; save(true); const y = scr.scrollTop; drawGame(g.id); scr.scrollTo(0, y); });
    $('#gdate').onchange = (e) => { if (e.target.value) { g.date = e.target.value; g.cal = ''; keep(); } };
    $('#gkind').onchange = (e) => { g.kind = e.target.value; keep(); };
    $('#gform').onchange = (e) => { g.form = e.target.value; keep(); };
    const moves = () => g.events.some((e) => e.type === 'sub' || e.type === 'swap');
    const setSize = (def) => {
      if (def.size !== g.size) { g.start = g.start.slice(0, def.size); g.events = g.events.filter((e) => e.type === 'goal' || e.type === 'opp'); }
      Object.assign(g, def);
    };
    $('#gsize').onchange = (e) => {
      const size = Number(e.target.value);
      if (moves() && !confirm('人数を変えると、交代の記録が消えます。変えますか？')) return redraw();
      setSize({ size, form: FORMS[size][0] }); return keep();
    };
    const setTime = (o) => {
      const t = clockSec(g);
      Object.assign(g, o);
      const base = Math.min(t, totalSec(g));
      g.clock = { base, at: 0, p: periodOf(g, base) };
      g.events.forEach((x) => { x.t = Math.min(x.t, totalSec(g)); });
      keep();
    };
    $('#gper').onchange = (e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 45) setTime({ per: v }); else redraw(); };
    $('#gperiods').onchange = (e) => setTime({ periods: Number(e.target.value) });
    $$('[data-g]', el).forEach((b) => b.onclick = () => {
      const x = b.dataset.g, has = g.grades.includes(x);
      if (has && g.grades.length === 1) return toast('先に、正しい学年をえらんでください');
      const ids = d.players.filter((p) => String(p.grade) === x).map((p) => p.id);
      const used = new Set([...g.start, ...g.events.flatMap((e) => [e.in, e.by, e.as])]);
      g.grades = has ? g.grades.filter((v) => v !== x) : [...g.grades, x].sort();
      g.squad = has ? g.squad.filter((p) => !ids.includes(p) || used.has(p)) : [...new Set([...g.squad, ...ids])];
      // まだならべていなければ、いつもの人数・時間も学年に合わせる
      if (!g.start.some(Boolean) && !g.events.length) setSize(gameDefaults(Math.max(...g.grades.map(Number))));
      d.lastGameGrade = g.grades.at(-1); ui.info = true; return keep();
    });
    $$('[data-p]', el).forEach((b) => b.onclick = () => {
      const p = b.dataset.p;
      if (!g.squad.includes(p)) g.squad.push(p);
      else {
        if (g.events.some((e) => e.in === p || e.by === p || e.as === p) || (moves() && g.start.includes(p)) || hasNote(g.notes[p])) return toast('この試合に記録があるので、外せません');
        g.squad = g.squad.filter((x) => x !== p); g.start = g.start.map((x) => (x === p ? '' : x));
        if (g.mvp === p) g.mvp = '';
        delete g.notes[p];
      }
      ui.sel = ''; return keep();
    });
    bindBoard(el, on, {
      redraw,
      sub: (i, p) => { on[i] = p; g.start = on; keep(); },
      swap: (i, j) => { [on[i], on[j]] = [on[j], on[i]]; g.start = on; keep(); },
    });
    $('#off')?.addEventListener('click', () => { on[Number(ui.sel.slice(1))] = ''; ui.sel = ''; g.start = on; keep(); });
    $('#same')?.addEventListener('click', () => { g.form = prev.form; g.start = prev.start.map((p) => (g.squad.includes(p) ? p : '')); ui.sel = ''; keep(); });
    $('#tostep2').onclick = () => step(2);
    $('#gdel').onclick = () => {
      if (!confirm('この試合の記録を全部消しますか？（もどせません）')) return;
      d.games = d.games.filter((x) => x.id !== g.id); save(true); go('games/' + g.date);
    };
  }

  // ---------- ② 試合（時計・交代・得点） ----------
  // 「おわり」：出た時間は、決まった試合の長さいっぱいまで数える
  function finish(g) { g.clock = { base: clockSec(g), at: 0, p: g.clock.p || 0 }; g.done = true; save(true); }
  function stepPlay(g, el, { redraw, keep, step }) {
    const at = clockSec(g);
    const total = totalSec(g);
    const tl = timeline(g, at), full = timeline(g, total);
    const on = tl.on;
    const s = scoreOf(g);
    const run = isRunning(g);
    const p = g.clock.p || 0;
    const atEnd = at >= (p + 1) * g.per * 60;
    const last = p >= g.periods - 1;
    const selSlot = ui.sel?.[0] === 's' ? Number(ui.sel.slice(1)) : -1;
    const selP = selSlot >= 0 ? on[selSlot] : '';
    const goal = ui.goal && g.events.find((e) => e.id === ui.goal);
    const text = (e) => {
      if (e.type === 'goal') return `<b>得点</b> ${e.by ? esc(nameOf(e.by)) : 'だれか'}${e.as ? `（アシスト ${esc(nameOf(e.as))}）` : ''}`;
      if (e.type === 'opp') return '<b>相手の得点</b>';
      if (full.bad.has(e.id)) return '<b class="warn">この交代は合いません</b>（前の交代を直したため。消してください）';
      const o = full.outOf[e.id];
      if (e.type === 'swap') return `<b>入れかえ</b> ${esc(nameOf(o[0]))} ⇄ ${esc(nameOf(o[1]))}`;
      return `<b>交代</b> ${o ? `${esc(nameOf(o))} → ` : ''}${e.in ? esc(nameOf(e.in)) : 'なし'} <small>${full.slots[e.slot]?.label || ''}</small>`;
    };
    el.innerHTML = `
    <section class="card gold clock">
      <div class="ck-top"><span class="ck-p">${periodName(g, p)}</span><b id="ck">${clockText(at)}</b><span class="ck-s">${s.us} - ${s.them}</span></div>
      <div class="ck-btns"><button class="btn sub small" data-d="-1">−1分</button>
        <button class="btn main" id="play">${run ? '一時停止' : atEnd ? (last ? '時間です' : `${periodName(g, p + 1)}をはじめる`) : at ? 'つづける' : 'キックオフ'}</button>
        <button class="btn sub small" data-d="1">＋1分</button></div>
      <input type="range" id="seek" min="0" max="${total / 60}" step="1" value="${Math.round(at / 60)}" aria-label="時間を合わせる">
      <p class="hint">あとから入れるとき：バーで時間を合わせて、交代・得点を入れる。出た時間は自動で数えます。</p>
    </section>
    <section class="card">
      ${goal ? `<div class="asist"><b>${esc(goal.by ? nameOf(goal.by) : 'だれか')} の得点！ アシストは？</b><div class="tags">${on.filter((x) => x && x !== goal.by).map((x) => `<button class="tag" data-as="${esc(x)}">${esc(nameOf(x))}</button>`).join('')}<button class="tag" data-as="">なし</button></div></div>`
        : `<p class="tip">${selHint(on)}</p>
      ${selP ? `<div class="btn-row act"><button class="btn main" id="goal">⚽ ${esc(nameOf(selP))} が得点</button><button class="btn sub small" id="out">外に出る（交代なし）</button></div>` : ''}`}
      ${board(g, on, tl.sec)}
      <div class="btn-row under"><button class="btn sub small" id="anon">得点（だれか分からない）</button><button class="btn sub small" id="opp">相手の得点</button></div>
      ${on.some(Boolean) ? '' : '<p class="hint">スタメンがまだです。<button class="linkb" id="back1">① メンバー</button>でならべてください。</p>'}
    </section>
    <section class="card"><div class="eyebrow">LOG</div><h2>この試合でしたこと</h2>
      ${g.events.length ? sorted(g.events).map((e) => `<div class="log"><label><input type="number" inputmode="numeric" min="0" max="${total / 60}" value="${Math.floor(e.t / 60)}" data-t="${e.id}">分</label><span>${text(e)}</span><button class="x" data-x="${e.id}" aria-label="消す">×</button></div>`).join('') : '<p class="hint">交代・得点を入れると、ここにならびます。時間はここで直せます（試合のはじめから数えた分）。</p>'}
    </section>
    <button class="btn main wide" id="end">${g.done ? '③ ふりかえりへ →' : '試合おわり → ふりかえりへ'}</button>`;

    $('#play').onclick = () => {
      if (run) g.clock = { ...g.clock, base: clockSec(g), at: 0 };
      else if (atEnd && last) return toast('下の「試合おわり」をおしてください');
      else {
        if (!on.some(Boolean)) { toast('先にスタメンをならべてください'); return step(1); }
        g.clock = { base: at, at: Date.now(), p: p + (atEnd ? 1 : 0) };
        navigator.wakeLock?.request('screen').catch(() => {});   // 試合中に画面が消えないように（できるスマホだけ）
      }
      return keep();
    };
    const setClock = (v, running) => { const t = Math.max(0, Math.min(total, v)); g.clock = { base: t, at: running ? Date.now() : 0, p: periodOf(g, t) }; ui.sel = ''; keep(); };
    $$('[data-d]', el).forEach((b) => b.onclick = () => setClock(clockSec(g) + b.dataset.d * 60, isRunning(g)));
    const seek = $('#seek');
    seek.oninput = () => { clearInterval(ticker); $('#ck').textContent = clockText(seek.value * 60); };
    seek.onchange = () => setClock(seek.value * 60, false);
    const add = (e) => { const x = { id: uid(), t: Math.round(clockSec(g)), ...e }; g.events.push(x); ui.sel = ''; return x; };
    // まだキックオフしていないときは、交代ではなくスタメンを直す
    const before = () => clockSec(g) === 0 && !g.events.some((e) => e.type === 'sub' || e.type === 'swap');
    bindBoard(el, on, {
      redraw,
      sub: (slot, x) => {
        if (before()) { on[slot] = x; g.start = on; toast('スタメンを直しました'); } else { add({ type: 'sub', slot, in: x }); toast(`${nameOf(x)} が入りました`); }
        keep();
      },
      swap: (a, b) => {
        if (before()) { [on[a], on[b]] = [on[b], on[a]]; g.start = on; toast('スタメンを直しました'); } else { add({ type: 'swap', a, b }); toast('場所を入れかえました'); }
        keep();
      },
    });
    $('#goal')?.addEventListener('click', () => { ui.goal = add({ type: 'goal', by: selP, as: '' }).id; keep(); });
    $('#out')?.addEventListener('click', () => { add({ type: 'sub', slot: selSlot, in: '' }); keep(); });
    $$('[data-as]', el).forEach((b) => b.onclick = () => { goal.as = b.dataset.as; ui.goal = ''; toast('残しました'); keep(); });
    $('#anon').onclick = () => { add({ type: 'goal', by: '', as: '' }); keep(); };
    $('#opp').onclick = () => { add({ type: 'opp' }); keep(); };
    $('#back1')?.addEventListener('click', () => step(1));
    $$('[data-t]', el).forEach((i) => i.onchange = () => {
      const e = g.events.find((x) => x.id === i.dataset.t);
      if (i.value !== '') e.t = Math.max(0, Math.min(total, Math.round(Number(i.value)) * 60));
      keep();
    });
    $$('[data-x]', el).forEach((b) => b.onclick = () => { g.events = g.events.filter((x) => x.id !== b.dataset.x); if (ui.goal === b.dataset.x) ui.goal = ''; keep(); });
    $('#end').onclick = () => {
      if (!g.done) {
        if (!g.start.some(Boolean)) { toast('先にスタメンをならべてください'); return step(1); }
        if (isRunning(g) && !confirm(`時計はまだ ${clockText(clockSec(g))} です。試合をおわりにしますか？\n（出た時間は、${total / 60}分まであったとして数えます）`)) return undefined;
        finish(g);
      }
      return step(3);
    };
    if (run) ticker = setInterval(() => {
      const ck = $('#ck');
      if (!ck || !ck.isConnected || ui.step !== 2) { clearInterval(ticker); return; }
      const t = clockSec(g);
      ck.textContent = clockText(t);
      if (!isRunning(g)) {   // ハーフのおわり：自動で止まる
        clearInterval(ticker); navigator.vibrate?.(400);
        g.clock = { base: t, at: 0, p }; keep(); return;
      }
      const now = timeline(g, t).sec;
      $$('[data-min]', el).forEach((m) => { m.textContent = `${mins((now[m.dataset.min] || 0) + dayMins(g, m.dataset.min))}分`; });
    }, 1000);
  }

  // ---------- ③ ふりかえり ----------
  function stepReview(g, el, { redraw, keep, step }) {
    const tl = timeline(g);
    const d = D();
    const ids = [...g.squad].sort((a, b) => (tl.sec[b] || 0) - (tl.sec[a] || 0));
    const gi = d.games.indexOf(g);
    const earlier = d.games.filter((x, i) => x.date < g.date || (x.date === g.date && i < gi));
    const s = scoreOf(g);
    const goalList = sorted(g.events).filter((e) => e.type === 'goal');
    const card = (id) => {
      const goals = goalList.filter((e) => e.by === id).length, as = goalList.filter((e) => e.as === id).length;
      const pos = Object.entries(tl.pos[id] || {}).sort((a, b) => b[1] - a[1]).map(([l]) => l).join('・');
      const line = `${tl.starters.includes(id) ? 'スタメン' : tl.cameOn.has(id) ? '交代で出場' : '出場なし'}${tl.sec[id] ? `・${mins(tl.sec[id])}分・${pos}` : ''}${goals ? `・得点${goals}` : ''}${as ? `・アシスト${as}` : ''}${g.mvp === id ? '・MVP' : ''}`;
      return noteCard(g, id, line, ui.open === id ? playerRecord(id, earlier, '', d.trains.filter((x) => x.date <= g.date)) : null, ids.at(-1) === id);
    };
    el.innerHTML = `
    ${g.done ? '' : '<section class="card ask"><b>まだ「試合おわり」になっていません</b><small>おわりにすると、出た時間が選手の記録に入ります。</small><div class="btn-row under"><button class="btn main small" id="fin">試合おわりにする</button></div></section>'}
    <section class="card"><div class="eyebrow">PLAYERS</div><h2>選手ひとりずつ <small>${ids.filter((id) => hasNote(g.notes[id])).length}／${ids.length}人 書いた</small></h2>
      ${ids.map(card).join('') || '<p class="hint">来た選手がいません</p>'}</section>
    <section class="card"><div class="eyebrow">MVP</div><h2>この試合のMVP</h2>
      <div class="tags">${ids.filter((id) => tl.sec[id]).map((id) => `<button class="tag${g.mvp === id ? ' on' : ''}" data-mvp="${esc(id)}">${esc(nameOf(id))}</button>`).join('')}</div></section>
    <section class="card"><div class="eyebrow">TEAM</div><h2>チームのこと</h2>
      <textarea id="gmemo" rows="4" placeholder="よかったこと・次の練習でやること">${esc(g.memo)}</textarea>
      <p class="sub-line under">結果 ${s.us} - ${s.them}${goalList.length ? `・得点 ${goalList.map((e) => esc(`${e.by ? nameOf(e.by) : 'だれか'}${e.as ? `（アシスト ${nameOf(e.as)}）` : ''}`)).join('、')}` : ''}<button class="linkb" id="back2">直す</button></p>
    </section>
    <button class="btn main wide" id="again">同じ日の、第${dayGames(g).length + 1}試合を記録する</button>
    <p class="hint saved">このスマホに自動で残ります</p>`;
    $('#fin')?.addEventListener('click', () => {
      if (!g.start.some(Boolean)) { toast('先にスタメンをならべてください'); step(1); return; }
      finish(g); redraw();
    });
    bindNotes(el, g, ids, redraw);
    $$('[data-mvp]', el).forEach((b) => b.onclick = () => { g.mvp = g.mvp === b.dataset.mvp ? '' : b.dataset.mvp; keep(); });
    $('#gmemo').oninput = (e) => { g.memo = e.target.value; save(); };
    $('#back2').onclick = () => step(2);
    $('#again').onclick = () => nextGame(dayGames(g).at(-1));
  }

  // ================= 選手の一覧 =================
  const seasonFrom = () => { const [y, m] = today().split('-').map(Number); return `${m >= 4 ? y : y - 1}-04-01`; };
  // 2026-12-19 本人「選手を学年ごとに管理できるようにして」→ 学年をえらんで、その学年だけを見る・足す・うつす
  function drawPlayers() {
    const d = D();
    const inGrade = (g) => d.players.filter((p) => gradeOfP(p.id) === g);
    const tabs = [...GRADES, ...(inGrade('7').length ? ['7'] : [])];
    if (!tabs.includes(d.playerGrade)) d.playerGrade = GRADES.find((g) => inGrade(g).length) || '4';
    const gr = d.playerGrade, mine = inGrade(gr);
    const rows = mine.map((p) => [p, playerRecord(p.id, d.games, seasonFrom(), d.trains)]);
    const max = Math.max(1, ...rows.map(([, r]) => r.sec));
    const small = (r) => [r.games ? `試合${r.games}` : '', r.trains.length ? `練習${r.trains.length}` : '', r.pos.slice(0, 2).map(([l]) => l).join('・')].filter(Boolean).join('・') || 'まだ記録なし';
    app.innerHTML = `
    <section class="hero"><div class="eyebrow">SQUAD</div><h1>選手</h1>
      <div class="seg gtabs" id="gtabs">${tabs.map((g) => `<button class="chip${g === gr ? ' on' : ''}" data-g="${g}">${gradeName(g)}<small>${inGrade(g).length}人</small></button>`).join('')}</div></section>
    <section class="card"><div class="eyebrow">${gr === '7' ? 'GRADUATES' : `GRADE ${gr}`}</div><h2>${gradeName(gr)} <small>${mine.length}人・この年度の出場時間</small></h2>
      ${rows.map(([p, r]) => `<a href="#player/${encodeURIComponent(p.id)}" class="prow"><span class="pn"><b>${esc(p.name)}</b><small>${small(r)}</small></span><span class="bt"><i style="width:${(r.sec / max) * 100}%"></i></span><em>${mins(r.sec)}<small>分</small></em></a>`).join('') || `<p class="hint">${gradeName(gr)}の選手は、まだいません。下で名前を足してください。</p>`}</section>
    ${gr === '7' ? '' : `<details class="card ways"${mine.length ? '' : ' open'}><summary>${gradeName(gr)}に選手を足す</summary>
      <div class="form ginfo"><label>名前（1行に1人。まとめて貼りつけOK・よび名でOK）<textarea id="pnames" rows="5" placeholder="たろう&#10;じろう"></textarea></label>
      <button class="btn main" id="padd">${gradeName(gr)}に足す</button></div>
      <p class="hint">名前も記録も、このスマホの中だけに残ります（どこにも送りません）。</p></details>`}
    ${mine.length ? `<details class="card ways"><summary>まとめて、ほかの学年にうつす</summary>
      <p class="hint">うつす選手をタップ → 学年をえらぶ。やめた子は「卒団」に（記録は残ります）。</p>
      <div class="tags" id="mpick">${mine.map((p) => `<button class="tag" data-m="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>
      <div class="form-row ginfo mv-row"><select id="mto" aria-label="うつす先の学年">${[...GRADES, '7'].filter((g) => g !== gr).map((g) => `<option value="${g}">${gradeName(g)}</option>`).join('')}</select><button class="btn sub" id="mgo">うつす</button></div></details>` : ''}
    ${d.players.length ? '<details class="card ways"><summary>新しい年度になったら</summary><p class="hint">4月に1回だけ。1年→2年のように、全部の学年を1つ上げます（6年は「卒団」に。記録は残ります）。</p><div class="btn-row under"><button class="btn sub small" id="gradeup">全員の学年を1つ上げる</button></div></details>' : ''}`;
    $$('#gtabs .chip').forEach((b) => b.onclick = () => { d.playerGrade = b.dataset.g; save(); drawPlayers(); });
    $('#padd')?.addEventListener('click', () => {
      const names = [...new Set($('#pnames').value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean))].filter((n) => !mine.some((p) => p.name === n));
      if (!names.length) { toast('新しい名前がありません'); return; }
      names.forEach((name) => d.players.push({ id: uid(), name, grade: gr }));
      save(true); drawPlayers(); toast(`${gradeName(gr)}に ${names.length}人 足しました`);
    });
    $$('#mpick .tag').forEach((b) => b.onclick = () => b.classList.toggle('on'));
    $('#mgo')?.addEventListener('click', () => {
      const ids = $$('#mpick .tag.on').map((b) => b.dataset.m), to = $('#mto').value;
      if (!ids.length) { toast('うつす選手をタップしてください'); return; }
      d.players.forEach((p) => { if (ids.includes(p.id)) p.grade = to; });
      save(true); drawPlayers(); toast(`${ids.length}人を ${gradeName(to)}に うつしました`);
    });
    $('#gradeup')?.addEventListener('click', () => {
      if (!confirm('全員の学年を1つ上げますか？')) return;
      d.players.forEach((p) => { p.grade = String(Math.min(7, Number(p.grade) + 1)); });
      save(true); drawPlayers(); toast('学年を上げました');
    });
  }

  // ================= 選手1人（成長の記録） =================
  let range = 'year';
  function drawPlayer(id) {
    const d = D();
    const p = d.players.find((x) => x.id === id);
    if (!p) { app.innerHTML = '<section class="card"><p>選手が見つかりません。</p><a href="#players">選手の一覧へ</a></section>'; return; }
    const from = range === 'year' ? seasonFrom() : range === '3m' ? addDays(today(), -92) : '';
    d.playerGrade = gradeOfP(id);   // 一覧にもどると、この子の学年が出る
    const r = playerRecord(id, d.games, from, d.trains);
    const old = playerStats(id, d.days, from);      // 気づいたことのメモと、前のアプリで書いた「よかったところ」
    const ai = staffPlan()?.players?.[id];
    const gsum = Object.values(r.groups).reduce((a, b) => a + b, 0) || 1;
    const cnt = (t) => (r.good[t] || 0) + (r.next[t] || 0);
    const skills = [...SKILLS, ...IDEALS.map((i) => i.name)].filter(cnt).sort((a, b) => cnt(b) - cnt(a));
    const smax = Math.max(1, ...skills.map(cnt));
    const tile = (n, l, u = '') => `<div class="tile"><b>${n}<small>${u}</small></b><span>${l}</span></div>`;
    const hist = [...r.list.map((x) => ({ ...x, game: true })), ...r.trains.filter(hasNote).map((x) => ({ ...x, train: true })), ...old.notes].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const both = (tags, text) => [tags.map(esc).join('・'), br(text)].filter(Boolean).join('<br>');
    const gn = (x) => `${x.good.length || x.goodText ? `<p class="hg"><em>◎</em><span>${both(x.good, x.goodText)}</span></p>` : ''}${x.next.length || x.nextText ? `<p class="hn"><em>課題</em><span>${both(x.next, x.nextText)}</span></p>` : ''}`;
    app.innerHTML = `
    <section class="hero"><a href="#players" class="link">← 選手の一覧</a><div class="eyebrow">PLAYER NOTE・${gradeName(p.grade)}</div><h1>${esc(p.name)}</h1>
      <div class="seg" id="range">${[['year', 'この年度'], ['3m', '3か月'], ['', 'ぜんぶ']].map(([k, v]) => `<button class="chip${k === range ? ' on' : ''}" data-r="${k}">${v}</button>`).join('')}</div></section>
    <section class="card gold"><div class="eyebrow">GROWTH</div><h2>成長</h2>
      ${r.grown.length ? `<div class="gr up"><em>のびた</em><p>${r.grown.map(esc).join('・')}<small>前は課題 → よかったところになった</small></p></div>` : ''}
      ${r.focus.length || r.focusText ? `<div class="gr"><em>いまの課題</em><p>${r.focus.map(esc).join('・')}${r.focusText ? `<small>${br(r.focusText)}</small>` : ''}</p></div>` : ''}
      ${skills.length ? `<div class="sk-legend"><span><i class="g"></i>よかった</span><span><i class="n"></i>課題</span></div>${skills.map((t) => `<div class="sk"><span>${esc(t)}</span><div><i class="g" style="width:${((r.good[t] || 0) / smax) * 100}%"></i><i class="n" style="width:${((r.next[t] || 0) / smax) * 100}%"></i></div><small>${r.good[t] ? `よかった ${r.good[t]}` : ''}${r.good[t] && r.next[t] ? '・' : ''}${r.next[t] ? `課題 ${r.next[t]}` : ''}</small></div>`).join('')}` : '<p class="hint">試合の「③ ふりかえり」や練習のノートを書くと、ここに成長が見えてきます。</p>'}
      ${ai ? `<div class="advice"><div class="eyebrow">監督AIから${ai.updated ? `（${md(ai.updated)}）` : ''}</div>${ai.good ? `<p><em>よくなったところ</em>${esc(ai.good)}</p>` : ''}${ai.next ? `<p><em>次に見てあげること</em>${esc(ai.next)}</p>` : ''}</div>` : ''}
    </section>
    <section class="card"><div class="eyebrow">PLAYING TIME</div><h2>出場</h2>
      <div class="tiles">${tile(r.games, '出た試合')}${tile(r.starts, 'スタメン')}${tile(r.subs, '交代で出場')}${tile(mins(r.sec), '出た時間', '分')}${tile(r.total ? Math.round((r.sec / r.total) * 100) : 0, '来た試合のうち', '%')}${tile(r.goals, '得点')}${tile(r.assists, 'アシスト')}${tile(r.mvps, 'MVP')}</div>
      ${r.sec ? `<h3>ポジション</h3><div class="posbar">${Object.entries(r.groups).filter(([, s]) => s).map(([k, s]) => `<i class="${k}" style="flex:${s}">${s / gsum > 0.12 ? k : ''}</i>`).join('')}</div><p class="sub-line">${r.pos.map(([l, s]) => `${l} ${mins(s)}分`).join('・')}</p>` : ''}
    </section>
    <section class="card"><div class="eyebrow">NOTE</div><h2>気づいたことを書く</h2><textarea id="qn" rows="2" placeholder="ふだんのことなど"></textarea><div class="btn-row under"><button class="btn sub small" id="qs">残す</button></div></section>
    <section class="card"><div class="eyebrow">HISTORY</div><h2>これまで <small>来た試合 ${r.came}・来た練習 ${r.trains.length}</small></h2>
      ${hist.length ? hist.map((x) => (x.train ? `<a class="memo" href="#train/${x.id}"><div><b>${md(x.date)}</b> <small>${trainName(x)}</small></div>${gn(x)}</a>` : x.game ? `<a class="memo" href="#game/${x.id}"><div><b>${md(x.date)}</b> <small>vs ${esc(x.opp || '相手')}${dayGames(gameOf(x.id)).length > 1 ? `・第${gameNo(gameOf(x.id))}試合` : ''}</small></div>
        <p class="sub-line">${x.started ? 'スタメン' : x.sub ? '交代で出場' : '出場なし'}${x.sec ? `・${mins(x.sec)}分・${x.pos.map(([l]) => l).join('・')}` : ''}${x.goals ? `・得点${x.goals}` : ''}${x.assists ? `・アシスト${x.assists}` : ''}${x.mvp ? '・<b class="mv">MVP</b>' : ''}</p>
        ${gn(x)}</a>`
      : `<div class="memo"><button class="x" data-dn="${x.date}" aria-label="消す">×</button><div><b>${md(x.date)}</b> <small>メモ</small></div>${x.tags.length ? `<p class="sub-line">${x.tags.map(esc).join('・')}</p>` : ''}${x.note ? `<p>${br(x.note)}</p>` : ''}</div>`)).join('') : '<p class="hint">まだありません</p>'}
    </section>
    <details class="card ways"><summary>名前・学年を直す</summary><div class="form-row ginfo"><input id="ename" value="${esc(p.name)}"><select id="egrade">${[...GRADES, '7'].map((x) => `<option value="${x}"${x === String(p.grade) ? ' selected' : ''}>${gradeName(x)}</option>`).join('')}</select><button class="btn sub" id="esave">直す</button></div>
      <p class="hint">やめた子・卒団した子は「卒団」にすると、記録を残したまま試合のメンバーに出なくなります。</p><div class="btn-row under"><button class="btn danger small" id="edel">この選手を消す</button></div></details>`;
    $$('#range .chip').forEach((b) => b.onclick = () => { range = b.dataset.r; drawPlayer(id); });
    const dropNote = (date) => {
      const day = d.days[date];
      if (!day?.players?.[id]) return;
      delete day.players[id];
      if (!Object.keys(day.players).length) delete day.players;
      if (!Object.keys(day).length) delete d.days[date];
    };
    $('#qs').onclick = () => {
      const t = $('#qn').value.trim();
      if (!t) return;
      const e = (((d.days[today()] ||= {}).players ||= {})[id] ||= { tags: [], note: '' });
      e.note = [e.note, t].filter(Boolean).join('\n');
      save(true); drawPlayer(id); toast('残しました');
    };
    $$('[data-dn]').forEach((b) => b.onclick = () => {
      if (!confirm('このメモを消しますか？（もどせません）')) return;
      dropNote(b.dataset.dn); save(true); drawPlayer(id);
    });
    $('#esave').onclick = () => { p.name = $('#ename').value.trim() || p.name; p.grade = $('#egrade').value; save(true); drawPlayer(id); toast('直しました'); };
    $('#edel').onclick = () => {
      if (!confirm(`${p.name} を消しますか？この選手のふりかえりも消えます（もどせません）。\n記録を残したいときは、学年を「卒団」にしてください。`)) return;
      d.players = d.players.filter((x) => x.id !== id);
      for (const g of d.games) { delete g.notes[id]; if (g.mvp === id) g.mvp = ''; }
      for (const t of d.trains) { delete t.notes[id]; t.squad = t.squad.filter((x) => x !== id); }
      Object.keys(d.days).forEach(dropNote);
      save(true); go('players');
    };
  }

  return { drawGames, drawGame, drawTrain, drawPlayers, drawPlayer, loadCal, newGame, newTrain, trainName };
}
