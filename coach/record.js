// 選手ノートの画面：試合の一覧・試合の記録（①メンバー ②試合 ③ふりかえり）・選手（成長の記録）
// 2026-12-19 本人「トレーニングを記録することがあんまりない。選手ひとりひとりの成長の記録をとっていきたい」
// まねた考え方：SubTime（出場時間を自動で数える・あとからも直せる）、Coach Caddie（得点・アシスト・時間）、Touchline Studio（同じことばで成長を見る）、JFA（8人制は全員に出場の機会を）
// 結果（点数）は残すが、小さく出す。点とりの順位は作らない。名前はこのスマホの中だけ
import {
  GAME_KINDS, FORMS, SKILLS, gameDefaults, slotsOf, totalSec, clockSec, isRunning, periodOf, periodName, sorted,
  timeline, scoreOf, mins, playerRecord,
} from '../lib/record.js?v=20261219';
import { addDays, gradeHas, playerStats, staffPlan, myTheme, themeGradeOf } from '../lib/coach.js?v=20261206d';
import { IDEALS } from '../lib/training.js';
import { isMatchTitle, matchGrades, matchInfo } from '../lib/nittei.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const br = (s) => esc(s).replace(/\n/g, '<br>');
const GRADES = ['1', '2', '3', '4', '5', '6'];
const gradeName = (g) => (Number(g) > 6 ? '卒団' : `${g}年`);
const gameGrades = (g) => `${g.grades.join(',')}年`;
const clockText = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const CAL_KEY = 'sport-coach:cal';

export function initRecord({ getData, save, toast, go, today, md, uid, app, askHtml, api, hasPass }) {
  const D = () => { const d = getData(); d.games ||= []; return d; };
  const nameOf = (id) => D().players.find((p) => p.id === id)?.name || (id ? '（消した選手）' : 'あき');
  const gameOf = (id) => D().games.find((g) => g.id === id);
  let ui = {};          // { game, step, sel, goal, open, info } いま見ている試合の、画面だけのこと
  let ticker = 0;

  // ---------- 予定（Googleカレンダーの試合。合言葉を覚えているスマホだけ） ----------
  let cal = [];
  try { cal = JSON.parse(localStorage.getItem(CAL_KEY) || '[]') || []; } catch { /* なし */ }
  async function loadCal() {
    if (!hasPass()) return;
    const from = addDays(today(), -14), to = addDays(today(), 14);
    try {
      const seen = new Set(), list = [];
      for (const month of new Set([from.slice(0, 7), today().slice(0, 7), to.slice(0, 7)])) {
        const r = await api({ action: 'list', month });
        for (const e of [...(r.events || []), ...(r.live || [])]) {
          const key = e.date + e.title;
          if (seen.has(key) || !isMatchTitle(e.title) || /中止|TM可能/.test(e.title) || e.date < from || e.date > to) continue;
          seen.add(key);
          const i = matchInfo(e.title);
          const grades = matchGrades(e.title).map(String).filter((x) => GRADES.includes(x));
          list.push({ date: e.date, title: e.title, grades, kind: i.kind, opp: i.kind === 'tm' ? i.vs || '' : '', size: Number(String(e.title).normalize('NFKC').match(/([4-8])\s*人制/)?.[1]) || 0 });
        }
      }
      list.sort((a, b) => (a.date < b.date ? -1 : 1));
      if (JSON.stringify(list) === JSON.stringify(cal)) return;
      cal = list;
      try { localStorage.setItem(CAL_KEY, JSON.stringify(cal)); } catch { /* 入らなくてもよい */ }
      if (/^#?(games)?$/.test(location.hash)) drawGames();
    } catch { /* 電波がないときは前の分 */ }
  }
  // カレンダーが読めないときは、監督AIが書いた試合の日を使う
  const plans = () => (cal.length ? cal : Object.entries(staffPlan()?.matches || {}).map(([date, m]) => ({ date, title: `${m.grade}年 ${m.title}`, grades: [String(m.grade)], kind: /TM/.test(m.title) ? 'tm' : 'cup', opp: '', size: Number(m.title.match(/([4-8])人制/)?.[1]) || 0 })))
    .filter((p) => p.grades.length && p.date >= addDays(today(), -14) && p.date <= addDays(today(), 14));

  // ---------- 試合を作る ----------
  const newClock = () => ({ base: 0, at: 0, p: 0 });
  function newGame(o = {}) {
    const grades = o.grades?.length ? o.grades : [D().lastGameGrade || '4'];
    const def = gameDefaults(Math.max(...grades.map(Number)));
    if (o.size && FORMS[o.size] && o.size !== def.size) { def.size = o.size; def.form = FORMS[o.size][0]; }
    const g = {
      id: uid(), date: o.date || today(), kind: GAME_KINDS[o.kind] ? o.kind : 'tm', grades, opp: o.opp || '', ...def,
      squad: D().players.filter((p) => grades.includes(String(p.grade))).map((p) => p.id),
      start: [], events: [], clock: newClock(), done: false, mvp: '', notes: {}, memo: '',
    };
    D().games.push(g); save(true); go('game/' + g.id);
  }
  // 同じ日の次の試合：メンバー・並びをそのままもってくる
  function nextGame(g) {
    const n = { ...structuredClone(g), id: uid(), opp: g.kind === 'tm' ? g.opp : '', events: [], clock: newClock(), done: false, mvp: '', notes: {}, memo: '' };
    ui = { game: n.id, step: 1, info: true };
    D().games.push(n); save(true); go('game/' + n.id);
    toast('メンバーと並びをうつしました');
  }

  // ================= 試合の一覧（はじめの画面） =================
  const hasNote = (n) => !!n && !!(n.good?.length || n.next?.length || n.goodText || n.nextText);
  function gameRow(g) {
    const s = scoreOf(g);
    const played = Object.keys(timeline(g).sec).length;
    return `<a class="memo" href="#game/${g.id}">
      <div><b>${md(g.date)}</b> <small>${gameGrades(g)}・${GAME_KINDS[g.kind]}</small>${g.done ? '' : ' <span class="draft">とちゅう</span>'}</div>
      <p class="vs">vs ${esc(g.opp || '（相手の名前なし）')}<span class="res">${g.done ? `${s.us}-${s.them}` : ''}</span></p>
      <p class="sub-line">出た選手 ${played}人・ふりかえり ${g.squad.filter((id) => hasNote(g.notes[id])).length}／${g.squad.length}人</p></a>`;
  }
  function drawGames() {
    clearInterval(ticker);
    const d = D();
    const list = d.games.map((g, i) => [g, i]).sort(([a, i], [b, j]) => (a.date === b.date ? j - i : a.date < b.date ? 1 : -1)).map(([g]) => g);
    const open = list.filter((g) => !g.done), done = list.filter((g) => g.done);
    const todo = plans().filter((p) => !d.games.some((g) => g.date === p.date && g.grades.some((x) => p.grades.includes(x))));
    const months = {};
    for (const g of done) (months[g.date.slice(0, 7)] ||= []).push(g);
    app.innerHTML = `
    <section class="hero"><div class="eyebrow">MATCH NOTE</div><h1>試合の記録</h1>
      <button class="btn main wide" id="gnew">＋ 試合を記録する</button></section>
    ${d.players.length ? '' : '<a class="card ask" href="#players"><span class="eyebrow">はじめに</span><b>選手の名前を入れてください</b><small>名前をまとめて貼りつけられます →</small></a>'}
    ${open.length ? `<section class="card gold"><div class="eyebrow">IN PROGRESS</div><h2>とちゅうの試合</h2>${open.map(gameRow).join('')}</section>` : ''}
    ${todo.length ? `<section class="card"><div class="eyebrow">SCHEDULE</div><h2>予定から記録する <small>前後2週間</small></h2>
      ${todo.map((p, i) => `<button class="plan" data-i="${i}"><b>${md(p.date)}${p.date === today() ? ' <span class="draft">きょう</span>' : ''}</b><span>${esc(p.title)}</span></button>`).join('')}</section>` : ''}
    ${Object.entries(months).map(([m, gs]) => `<section class="card"><div class="eyebrow">${m.replace('-', '.')}</div><h2>${Number(m.slice(5))}月 <small>${gs.length}試合</small></h2>${gs.map(gameRow).join('')}</section>`).join('')}
    ${list.length ? '' : '<p class="hint">試合を記録すると、ここにならびます。試合中に使っても、あとから入れてもOKです。</p>'}
    ${askHtml()}`;
    $('#gnew').onclick = () => newGame();
    $$('.plan').forEach((b) => b.onclick = () => newGame(todo[b.dataset.i]));
  }

  // ================= 1試合 =================
  function drawGame(id) {
    clearInterval(ticker);
    const g = gameOf(id);
    if (!g) { app.innerHTML = '<section class="card"><p>試合が見つかりません。</p><a href="#games">試合の一覧へ</a></section>'; return; }
    if (ui.game !== id) ui = { game: id, step: g.done ? 3 : g.start.some(Boolean) ? 2 : 1 };
    const redraw = () => { const y = scrollY; drawGame(id); scrollTo(0, y); };
    const keep = () => { save(true); redraw(); };
    const step = (n) => { ui = { game: id, step: n }; drawGame(id); scrollTo(0, 0); };
    app.innerHTML = `
    <section class="hero game-head">
      <a href="#games" class="link">← 試合の一覧</a>
      <div class="eyebrow">${md(g.date)}・${gameGrades(g)}・${GAME_KINDS[g.kind]}</div>
      <h1>vs ${esc(g.opp || '相手')}</h1>
      <div class="seg" id="steps">${['メンバー', '試合', 'ふりかえり'].map((t, i) => `<button class="chip${ui.step === i + 1 ? ' on' : ''}" data-s="${i + 1}">${'①②③'[i]} ${t}</button>`).join('')}</div>
    </section><div id="gbody"></div>`;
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
    const focus = g.squad.map((id) => [id, playerRecord(id, d.games.filter((x) => x.id !== g.id && x.date <= g.date))]).filter(([, r]) => r.focus.length || r.focusText);
    const theme = [...new Set(g.grades.filter((x) => gradeHas('145', x)).map((x) => myTheme(d, g.date.slice(0, 7), themeGradeOf(x))).filter(Boolean))];
    const pchip = (p) => `<button class="tag${g.squad.includes(p.id) ? ' on' : ''}" data-p="${esc(p.id)}">${esc(p.name)}</button>`;
    const opt = (v, label, now) => `<option value="${v}"${String(v) === String(now) ? ' selected' : ''}>${label}</option>`;
    el.innerHTML = `
    <details class="card ways" id="ginfo"${ui.info ?? !g.opp ? ' open' : ''}><summary>試合のこと<span class="sum">${g.size}人制・${Array(g.periods).fill(g.per).join('-')}分・${g.form}</span></summary>
      <div class="form ginfo">
        <label>相手（書かなくてもOK）<input id="gopp" value="${esc(g.opp)}"></label>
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
    ${focus.length ? `<section class="card"><div class="eyebrow">WATCH</div><h2>きょう見てあげること <small>前の試合の課題</small></h2>${focus.map(([id, r]) => `<div class="watch"><b>${esc(nameOf(id))}</b><span>${[r.focus.map(esc).join('・'), esc(r.focusText)].filter(Boolean).join('<br>')}</span></div>`).join('')}</section>` : ''}
    <button class="btn main wide" id="tostep2">② 試合へ →</button>
    <button class="btn danger small del" id="gdel">この試合を消す</button>`;

    $('#ginfo').ontoggle = (e) => { ui.info = e.target.open; };
    $('#gopp').oninput = (e) => { g.opp = e.target.value.trim(); ui.info = true; save(); $('.game-head h1').textContent = `vs ${g.opp || '相手'}`; };
    $('#gdate').onchange = (e) => { if (e.target.value) { g.date = e.target.value; keep(); } };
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
      d.games = d.games.filter((x) => x.id !== g.id); save(true); go('games');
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
      const n = g.notes[id] || {};
      const goals = goalList.filter((e) => e.by === id).length, as = goalList.filter((e) => e.as === id).length;
      const pos = Object.entries(tl.pos[id] || {}).sort((a, b) => b[1] - a[1]).map(([l]) => l).join('・');
      const open = ui.open === id;
      const line = `${tl.starters.includes(id) ? 'スタメン' : tl.cameOn.has(id) ? '交代で出場' : '出場なし'}${tl.sec[id] ? `・${mins(tl.sec[id])}分・${pos}` : ''}${goals ? `・得点${goals}` : ''}${as ? `・アシスト${as}` : ''}${g.mvp === id ? '・MVP' : ''}`;
      const before = open ? playerRecord(id, earlier) : null;
      const row = (k, list) => `<div class="tags">${list.map((t) => `<button class="tag ${k}${n[k]?.includes(t) ? ' on' : ''}" data-k="${k}" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
      return `<div class="rv${open ? ' open' : ''}" data-id="${esc(id)}">
        <button class="rv-top"><span><b>${esc(nameOf(id))}</b><small>${line}</small></span><i>${hasNote(n) ? '✓ 書いた' : open ? '' : '書く ›'}</i></button>
        ${open ? `
        ${before.focus.length || before.focusText ? `<p class="prev"><em>前の課題</em>${[before.focus.map(esc).join('・'), esc(before.focusText)].filter(Boolean).join('／')}</p>` : ''}
        <div class="lab good">よかったところ</div>${row('good', SKILLS)}${row('good', IDEALS.map((i) => i.name))}
        <textarea rows="2" data-k="goodText" placeholder="よかったプレー（キーボードのマイクで話してもOK）">${esc(n.goodText)}</textarea>
        <div class="lab next">課題（次に見てあげること）</div>${row('next', SKILLS)}
        <textarea rows="2" data-k="nextText" placeholder="課題・次のチャレンジ">${esc(n.nextText)}</textarea>
        <button class="btn sub wide" data-nextp>${ids.at(-1) === id ? 'とじる' : '次の選手 →'}</button>` : ''}</div>`;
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
    <button class="btn main wide" id="again">同じ日の、次の試合を記録する</button>
    <p class="hint saved">このスマホに自動で残ります</p>`;
    $('#fin')?.addEventListener('click', () => {
      if (!g.start.some(Boolean)) { toast('先にスタメンをならべてください'); step(1); return; }
      finish(g); redraw();
    });
    const openP = (id) => {
      ui.open = id; redraw();
      const r = $('.rv.open');
      if (r) scrollTo(0, r.getBoundingClientRect().top + scrollY - 70);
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
    $$('[data-mvp]', el).forEach((b) => b.onclick = () => { g.mvp = g.mvp === b.dataset.mvp ? '' : b.dataset.mvp; keep(); });
    $('#gmemo').oninput = (e) => { g.memo = e.target.value; save(); };
    $('#back2').onclick = () => step(2);
    $('#again').onclick = () => nextGame(g);
  }

  // ================= 選手の一覧 =================
  const seasonFrom = () => { const [y, m] = today().split('-').map(Number); return `${m >= 4 ? y : y - 1}-04-01`; };
  function drawPlayers() {
    const d = D();
    const by = {};
    for (const p of d.players) (by[p.grade] ||= []).push(p);
    app.innerHTML = `
    <section class="hero"><div class="eyebrow">SQUAD</div><h1>選手</h1></section>
    ${Object.keys(by).sort().map((gr) => {
      const rows = by[gr].map((p) => [p, playerRecord(p.id, d.games, seasonFrom())]);
      const max = Math.max(1, ...rows.map(([, r]) => r.sec));
      return `<section class="card"><div class="eyebrow">${Number(gr) > 6 ? 'GRADUATES' : `GRADE ${gr}`}</div><h2>${gradeName(gr)} <small>${by[gr].length}人・この年度の出場時間</small></h2>
      ${rows.map(([p, r]) => `<a href="#player/${encodeURIComponent(p.id)}" class="prow"><span class="pn"><b>${esc(p.name)}</b><small>${r.games ? `${r.games}試合・${r.pos.slice(0, 2).map(([l]) => l).join('・')}` : 'まだ記録なし'}</small></span><span class="bt"><i style="width:${(r.sec / max) * 100}%"></i></span><em>${mins(r.sec)}<small>分</small></em></a>`).join('')}</section>`;
    }).join('')}
    <details class="card ways"${d.players.length ? '' : ' open'}><summary>選手を足す</summary>
      <div class="form ginfo"><label>学年<select id="pgrade">${GRADES.map((x) => `<option value="${x}"${x === (d.lastPlayerGrade || '4') ? ' selected' : ''}>${x}年</option>`).join('')}</select></label>
      <label>名前（1行に1人。まとめて貼りつけOK・よび名でOK）<textarea id="pnames" rows="5" placeholder="たろう&#10;じろう"></textarea></label>
      <button class="btn main" id="padd">足す</button></div>
      <p class="hint">名前も記録も、このスマホの中だけに残ります（どこにも送りません）。</p></details>
    ${d.players.length ? '<details class="card ways"><summary>新しい年度になったら</summary><p class="hint">4月に1回だけ。1年→2年のように全員を1つ上げます（6年は「卒団」に。記録は残ります）。</p><div class="btn-row under"><button class="btn sub small" id="gradeup">全員の学年を1つ上げる</button></div></details>' : ''}`;
    $('#padd').onclick = () => {
      const grade = $('#pgrade').value;
      const names = [...new Set($('#pnames').value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean))].filter((n) => !d.players.some((p) => p.name === n && String(p.grade) === grade));
      if (!names.length) { toast('新しい名前がありません'); return; }
      d.lastPlayerGrade = grade;
      names.forEach((name) => d.players.push({ id: uid(), name, grade }));
      save(true); drawPlayers(); toast(`${names.length}人 足しました`);
    };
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
    const r = playerRecord(id, d.games, from);
    const old = playerStats(id, d.days, from);      // 気づいたことのメモと、前のアプリで書いた「よかったところ」
    const ai = staffPlan()?.players?.[id];
    const gsum = Object.values(r.groups).reduce((a, b) => a + b, 0) || 1;
    const cnt = (t) => (r.good[t] || 0) + (r.next[t] || 0);
    const skills = [...SKILLS, ...IDEALS.map((i) => i.name)].filter(cnt).sort((a, b) => cnt(b) - cnt(a));
    const smax = Math.max(1, ...skills.map(cnt));
    const tile = (n, l, u = '') => `<div class="tile"><b>${n}<small>${u}</small></b><span>${l}</span></div>`;
    const hist = [...r.list.map((x) => ({ ...x, game: true })), ...old.notes].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const both = (tags, text) => [tags.map(esc).join('・'), br(text)].filter(Boolean).join('<br>');
    app.innerHTML = `
    <section class="hero"><a href="#players" class="link">← 選手の一覧</a><div class="eyebrow">PLAYER NOTE・${gradeName(p.grade)}</div><h1>${esc(p.name)}</h1>
      <div class="seg" id="range">${[['year', 'この年度'], ['3m', '3か月'], ['', 'ぜんぶ']].map(([k, v]) => `<button class="chip${k === range ? ' on' : ''}" data-r="${k}">${v}</button>`).join('')}</div></section>
    <section class="card gold"><div class="eyebrow">GROWTH</div><h2>成長</h2>
      ${r.grown.length ? `<div class="gr up"><em>のびた</em><p>${r.grown.map(esc).join('・')}<small>前は課題 → よかったところになった</small></p></div>` : ''}
      ${r.focus.length || r.focusText ? `<div class="gr"><em>いまの課題</em><p>${r.focus.map(esc).join('・')}${r.focusText ? `<small>${br(r.focusText)}</small>` : ''}</p></div>` : ''}
      ${skills.length ? `<div class="sk-legend"><span><i class="g"></i>よかった</span><span><i class="n"></i>課題</span></div>${skills.map((t) => `<div class="sk"><span>${esc(t)}</span><div><i class="g" style="width:${((r.good[t] || 0) / smax) * 100}%"></i><i class="n" style="width:${((r.next[t] || 0) / smax) * 100}%"></i></div><small>${r.good[t] ? `よかった ${r.good[t]}` : ''}${r.good[t] && r.next[t] ? '・' : ''}${r.next[t] ? `課題 ${r.next[t]}` : ''}</small></div>`).join('')}` : '<p class="hint">試合の「③ ふりかえり」を書くと、ここに成長が見えてきます。</p>'}
      ${ai ? `<div class="advice"><div class="eyebrow">監督AIから${ai.updated ? `（${md(ai.updated)}）` : ''}</div>${ai.good ? `<p><em>よくなったところ</em>${esc(ai.good)}</p>` : ''}${ai.next ? `<p><em>次に見てあげること</em>${esc(ai.next)}</p>` : ''}</div>` : ''}
    </section>
    <section class="card"><div class="eyebrow">PLAYING TIME</div><h2>出場</h2>
      <div class="tiles">${tile(r.games, '出た試合')}${tile(r.starts, 'スタメン')}${tile(r.subs, '交代で出場')}${tile(mins(r.sec), '出た時間', '分')}${tile(r.total ? Math.round((r.sec / r.total) * 100) : 0, '来た試合のうち', '%')}${tile(r.goals, '得点')}${tile(r.assists, 'アシスト')}${tile(r.mvps, 'MVP')}</div>
      ${r.sec ? `<h3>ポジション</h3><div class="posbar">${Object.entries(r.groups).filter(([, s]) => s).map(([k, s]) => `<i class="${k}" style="flex:${s}">${s / gsum > 0.12 ? k : ''}</i>`).join('')}</div><p class="sub-line">${r.pos.map(([l, s]) => `${l} ${mins(s)}分`).join('・')}</p>` : ''}
    </section>
    <section class="card"><div class="eyebrow">NOTE</div><h2>気づいたことを書く</h2><textarea id="qn" rows="2" placeholder="練習やふだんのことなど"></textarea><div class="btn-row under"><button class="btn sub small" id="qs">残す</button></div></section>
    <section class="card"><div class="eyebrow">HISTORY</div><h2>これまで</h2>
      ${hist.length ? hist.map((x) => (x.game ? `<a class="memo" href="#game/${x.id}"><div><b>${md(x.date)}</b> <small>vs ${esc(x.opp || '相手')}</small></div>
        <p class="sub-line">${x.started ? 'スタメン' : x.sub ? '交代で出場' : '出場なし'}${x.sec ? `・${mins(x.sec)}分・${x.pos.map(([l]) => l).join('・')}` : ''}${x.goals ? `・得点${x.goals}` : ''}${x.assists ? `・アシスト${x.assists}` : ''}${x.mvp ? '・<b class="mv">MVP</b>' : ''}</p>
        ${x.good.length || x.goodText ? `<p class="hg"><em>◎</em><span>${both(x.good, x.goodText)}</span></p>` : ''}
        ${x.next.length || x.nextText ? `<p class="hn"><em>課題</em><span>${both(x.next, x.nextText)}</span></p>` : ''}</a>`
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
      Object.keys(d.days).forEach(dropNote);
      save(true); go('players');
    };
  }

  return { drawGames, drawGame, drawPlayers, drawPlayer, loadCal, newGame };
}
