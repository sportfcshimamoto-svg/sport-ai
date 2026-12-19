// 選手ノート（SPORT FC 代表用）。事務局アプリとは別のページ・別のアイコン。
// 2026-12-19 本人「トレーニングを記録することがあんまりない。選手ひとりひとりの成長の記録をとっていきたい」
//   → 試合と選手の記録（record.js）を主役に作り直し。練習メニューは「練習」タブに残した
// 2026年12月5日 本人「trainingについては、タブじゃなくて俺専用のアプリをつくりたい」
//   ・金曜＝体育館、土日＝グラウンド（1年 か 4,5年）、試合の日（テーマと問いかけ・選手ひとりずつ・試合のあとのメモ）
//   ・練習のあとのメモ・練習の箱を自分で足す・月のテーマを学年ごとに自分で決める（監督AIが読む）
// 入れたものは全部このスマホの中（localStorage）にだけ残る。機種変更にそなえて「控え」でファイルにできる。
import {
  KINDS, GROUND_GRADES, MATCH_GRADES, SLOTS, BUILTIN, THEMES, ABILITIES,
  setStaff, staffPlan, BY, THEME_GRADES, FRIDAY, myTheme, missingThemes,
  autoKind, isHoliday, wdOf, addDays, buildDay, dayText, ymd, parse,
} from '../lib/coach.js?v=20261206d';
import { figureHtml } from '../lib/figure.js';
import { api as nitteiApi } from '../lib/nittei.js';
import { initRecord } from './record.js?v=20261219e';

const KEY = 'sport-coach:v1';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const scr = $('#scroll');   // 動くのはこの中だけ。上のバーと下のタブは動かない
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const br = (s) => esc(s).replace(/\n/g, '<br>');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => ymd(new Date());
const md = (date) => { const [, m, d] = date.split('-').map(Number); return `${m}/${d}（${wdOf(date)}）`; };

// ---------- 保存 ----------
const EMPTY = () => ({ v: 1, games: [], trains: [], days: {}, players: [], drills: [], hidden: [], themes: {}, coachThemes: {}, lastGround: '45', lastMatch: '4', backupAt: '' });
function load() {
  try { return { ...EMPTY(), ...(JSON.parse(localStorage.getItem(KEY) || 'null') || {}) }; } catch { return EMPTY(); }
}
let data = load();

// ---------- AI社員のメニュー（app/coach/staff/。パソコンのAI社員が公開する） ----------
// スマホに前の分を残しておき、開くたびに新しいのをとりにいく（電波がなくても前の分は出る）
const STAFF_KEY = 'sport-coach:staff';
try { setStaff(JSON.parse(localStorage.getItem(STAFF_KEY) || 'null')); } catch { /* なければ今までのメニュー */ }
async function loadStaff() {
  const get = (f) => fetch(`staff/${f}?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [plan, days] = await Promise.all([get('plan.json'), get('days.json')]);
  let old = {};
  try { old = JSON.parse(localStorage.getItem(STAFF_KEY) || '{}') || {}; } catch { /* こわれていたら上書き */ }
  const s = { plan: plan || old.plan || null, days: days || old.days || null };
  const text = JSON.stringify(s);
  if (text === JSON.stringify({ plan: old.plan || null, days: old.days || null })) return;
  try { localStorage.setItem(STAFF_KEY, text); } catch { /* 入らなくても今回は出す */ }
  setStaff(s);
  // 書いているとちゅうなら、かき直さない（次に開いたときに出る）
  if (!document.activeElement?.matches?.('input, textarea, select')) { const y = scr.scrollTop; route(); scr.scrollTo(0, y); }
}
let saveTimer = 0;
function save(now = false) {
  clearTimeout(saveTimer);
  const go = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { toast('保存できませんでした（スマホの空きを確かめてください）'); } };
  if (now) go(); else saveTimer = setTimeout(go, 300);
}
window.addEventListener('pagehide', () => save(true));

// ---------- 月のテーマ（学年ごと）を Google に残す ----------
// 2026-12-06 本人「アプリで入れるようにして。毎月入れるタイミングになったら監督から私に聞くようにして」
// 日程タブと同じ Apps Script・同じ合言葉（このスマホに覚える）。監督AI（パソコン）がそこから読む
const NKEY = 'sport-ai:nittei:v1:pass';
const npass = () => { try { return localStorage.getItem(NKEY) || sessionStorage.getItem(NKEY) || ''; } catch { return ''; } };
const forgetPass = () => { try { localStorage.removeItem(NKEY); } catch { /* なし */ } };
const themeApi = (req) => nitteiApi({ ...req, pass: npass() });
/** 合言葉を確かめて、このスマホに覚える（「テーマ」とカレンダーの両方から）。だめなら知らせて false */
async function setPass(v) {
  try { localStorage.setItem(NKEY, v); } catch { /* なし */ }
  try {
    const r = await themeApi({ action: 'coachThemes' });
    data.coachThemes = r.themes || {}; save(true); toast('覚えました'); return true;
  } catch (e) { forgetPass(); toast(e.badPass ? '合言葉がちがいます' : e.message); return false; }
}
async function loadThemes() {
  if (!npass()) return;
  try {
    const r = await themeApi({ action: 'coachThemes' });
    const t = r.themes || {};
    if (JSON.stringify(t) === JSON.stringify(data.coachThemes || {})) return;
    data.coachThemes = t; save(true);
    if (!document.activeElement?.matches?.('input, textarea, select')) { const y = scr.scrollTop; route(); scr.scrollTo(0, y); }
  } catch { /* 電波がないときは前の分 */ }
}
const monthAdd = (key, n) => { const [y, m] = key.split('-').map(Number); return ymd(new Date(y, m - 1 + n, 1)).slice(0, 7); };
const mLabel = (key) => `${Number(key.slice(5, 7))}月`;
// 監督AIから代表に聞く：今月のテーマがない学年／20日からは来月のテーマがない学年
function themeAsks() {
  const t = today();
  const asks = [];
  const cur = t.slice(0, 7);
  const miss = missingThemes(data, cur);
  if (miss.length) asks.push({ key: cur, grades: miss });
  if (Number(t.slice(8, 10)) >= 20) {
    const nx = monthAdd(cur, 1);
    const m2 = missingThemes(data, nx);
    if (m2.length) asks.push({ key: nx, grades: m2 });
  }
  return asks;
}
const askHtml = () => themeAsks().map((a) => `<a class="card ask" href="#themes"><span class="eyebrow">監督AIより</span><b>${mLabel(a.key)}のテーマを教えてください（${a.grades.map((g) => THEME_GRADES[g]).join('・')}）</b><small>短い文章でOK。その意図を読みとって、メニューを作ります →</small></a>`).join('');
// スマホが勝手に消さないようにたのむ（できる端末だけ）
navigator.storage?.persist?.().catch(() => {});

const day = (date) => (data.days[date] ||= {});
// 空になった日は消す（控えを小さく）
function tidy(date) {
  const d = data.days[date];
  if (!d) return;
  for (const [k, p] of Object.entries(d.players || {})) if (!p.tags?.length && !p.note) delete d.players[k];
  if (d.players && !Object.keys(d.players).length) delete d.players;
  if (d.swaps && !Object.keys(d.swaps).length) delete d.swaps;
  if (!d.memo) delete d.memo;
  if (!d.opp) delete d.opp;
  if (!Object.keys(d).length) delete data.days[date];
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}
async function copy(text, msg = 'コピーしました') {
  try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('コピーできませんでした'); }
}
async function share(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (err) { if (err?.name === 'AbortError') return; }
  }
  copy(text, 'コピーしました。LINEに貼りつけてください');
}

// ---------- 画面の切りかえ（#day/2026-12-12 など） ----------
const app = $('#app');
function route() {
  const [name, arg] = (location.hash.slice(1) || 'games').split('/');
  $$('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.p === (({ player: 'players', game: 'games', train: 'games', drills: 'day', memos: 'day' })[name] || name)));
  scr.scrollTo(0, 0);
  if (name === 'games') return rec.drawGames(arg);
  if (name === 'game') return rec.drawGame(decodeURIComponent(arg || ''));
  if (name === 'train') return rec.drawTrain(decodeURIComponent(arg || ''));
  if (name === 'players') return rec.drawPlayers();
  if (name === 'player') return rec.drawPlayer(decodeURIComponent(arg || ''));
  if (name === 'drills') return drawDrills();
  if (name === 'themes') return drawThemes();
  if (name === 'backup') return drawBackup();
  if (name === 'memos') return drawMemos();
  return drawDay(arg && /^\d{4}-\d{2}-\d{2}$/.test(arg) ? arg : today());
}
window.addEventListener('hashchange', route);
// 左上のスポルトン：どの画面からでもトップ（ノートの、きょう）にもどる
$('#home').onclick = (e) => { e.preventDefault(); go('games'); };
const rec = initRecord({ getData: () => data, save, toast, go: (h) => go(h), today, md, uid, app, askHtml, api: themeApi, hasPass: () => !!npass(), setPass });
const go = (h) => { if (location.hash === '#' + h) route(); else location.hash = h; };

// ================= きょう（1日の画面） =================
function drawDay(date) {
  const d = data.days[date] || {};
  const m = buildDay(date, d, data);
  const kind = m.kind;
  const grades = kind === 'ground' ? GROUND_GRADES : kind === 'match' ? MATCH_GRADES : null;

  const row = (it, n) => {
    if (it.block === 'rest') return `<div class="item rest"><div class="time">${it.start}</div><div class="body">水・休けい（${it.end}まで）</div></div>`;
    const dr = it.drill;
    return `
    <div class="item ${it.block}">
      <div class="time"><span class="no">${String(n).padStart(2, '0')}</span>${esc(it.start)}${it.end ? `<small>〜${esc(it.end)}</small>` : ''}</div>
      <div class="body">
        <div class="cat">${esc(it.cat)}${it.by ? ` <span class="by">${esc(BY[it.by] || it.by)}</span>` : ''}</div>
        <b class="name">${esc(dr.name)}${dr.id ? ' <span class="mine-badge">自分</span>' : ''}</b>
      </div>
      ${figureHtml(dr)}
      <div class="body">
        <p class="how">${br(dr.how)}</p>
        ${dr.see ? `<div class="see"><em>見るところ</em>${esc(dr.see)}</div>` : ''}
        ${dr.q?.length ? `<div class="q"><em>問いかけ</em>${dr.q.map((p) => `「${esc(p)}」`).join('')}</div>` : ''}
        ${dr.easy || dr.hard ? `<div class="adj">${dr.easy ? `<span><em>やさしく</em>${esc(dr.easy)}</span>` : ''}${dr.hard ? `<span><em>むずかしく</em>${esc(dr.hard)}</span>` : ''}</div>` : ''}
        ${dr.gear && dr.gear !== 'なし' ? `<div class="gear">道具：${esc(dr.gear)}</div>` : ''}
        ${m.swappable.includes(it.key) ? `<button class="swap" data-k="${it.key}">入れかえ</button>` : ''}
      </div>
    </div>`;
  };

  const time = (k) => m.items.filter((i) => (k === 'a' ? i.block === 'coord' : i.block !== 'coord'));
  let no = 0;
  const rows = (list) => list.map((it) => row(it, it.block === 'rest' ? 0 : ++no)).join('');
  const sec = (en, ja, list) => `<section class="card menu"><div class="eyebrow">${en}</div><h2>${ja}</h2>${rows(list)}</section>`;
  const aiMenu = m.items.some((i) => String(i.key).startsWith('ai'));   // AI社員のメニューは時間の順に1つで出す
  const span = m.items.filter((i) => /^\d/.test(i.start));
  const sections = aiMenu
    ? sec(kind === 'match' ? 'MATCH DAY' : 'TODAY\'S MENU', kind === 'match' ? 'アップと問いかけ' : `${span[0]?.start || ''}〜${span.at(-1)?.end || ''}　メニュー`, m.items)
    : kind === 'gym'
    ? sec('COORDINATION', '18:15〜19:00　コーディネーション', time('a')) + sec('BALL TRAINING', '19:00〜19:45　ボール', time('b'))
    : kind === 'off' ? ''
    : kind === 'match' ? sec('MATCH DAY', 'アップと問いかけ', m.items)
    : sec('TODAY\'S MENU', `${m.items[0].start}〜${m.items.at(-1).end}　メニュー`, m.items);
  const [, mo, da] = date.split('-');
  const EN = { gym: 'GYM TRAINING', ground: 'GROUND TRAINING', match: 'MATCH DAY', off: 'OFF DAY' };
  const WD = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][parse(date).getDay()];

  app.innerHTML = `
  ${date.slice(0, 7) >= today().slice(0, 7) ? askHtml() : ''}
  <section class="hero">
    <div class="eyebrow">${EN[kind]}${m.place ? ` · ${esc(m.place)}` : ''}</div>
    <div class="datebar">
      <button class="icon-btn" id="prev" aria-label="前の日">‹</button>
      <label class="date"><span class="d-num">${mo}.${da}</span><span class="d-wd">${WD}<small>${wdOf(date)}曜日${isHoliday(date) ? "・祝日" : ""}</small></span><input type="date" id="date" value="${date}"></label>
      <button class="icon-btn" id="next" aria-label="次の日">›</button>
    </div>
    ${date !== today() ? '<button class="today-btn" id="today">きょうにもどる</button>' : ''}
    <div class="seg" id="kinds">${Object.entries(KINDS).map(([k, v]) => `<button class="chip${k === kind ? ' on' : ''}" data-k="${k}">${v}</button>`).join('')}</div>
    ${grades ? `<div class="seg sub" id="grades">${Object.entries(grades).map(([k, v]) => `<button class="chip${k === m.grade ? ' on' : ''}" data-g="${k}">${v}</button>`).join('')}</div>` : ''}
    ${kind === 'match' ? `<input id="opp" class="opp" placeholder="対戦相手（書かなくてもOK）" value="${esc(d.opp || '')}">` : ''}
  </section>

  ${kind === 'match' ? '<button class="btn main wide" id="rec">この試合を記録する</button>' : kind === 'off' ? '' : '<button class="btn main wide" id="trec">この練習をノートする</button>'}
  ${kind !== 'off' ? `
  ${themeCard(m, date)}
  <details class="card ways">
    <summary><span class="eyebrow">${m.ai && staffPlan()?.playModel ? 'PLAY MODEL' : 'COACHING WAY'}</span>${m.ai && staffPlan()?.playModel ? `プレイモデル「${esc(staffPlan().playModel.name || '')}」・きまり` : 'コーチのやり方・きまり'}</summary>
    ${m.ways.length ? `<ol>${m.ways.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>` : ''}
    <ul class="rules">${m.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
  </details>` : '<section class="card"><p class="hint">練習なしの日。メモは書けます。ちがう日なら上で「体育館・グラウンド・試合」をえらんでください。</p></section>'}

  ${m.note ? `<section class="card note"><div class="eyebrow">STAFF NOTE</div><p>${br(m.note)}</p></section>` : ''}
  ${m.ai ? '<p class="hint staff-line">このメニューは AI社員（監督AI・トレーナーAI・コーチAI）が作りました。</p>' : ''}
  ${sections}

  ${kind !== 'off' ? `
  <div class="actions">
    <button class="btn main" id="share">LINEで送る</button>
    <button class="btn sub" id="copy">コピー</button>
    ${d.swaps ? '<button class="btn sub" id="reset">入れかえをもどす</button>' : ''}
  </div>` : ''}

  <details class="card ways"${d.memo ? ' open' : ''}>
    <summary>メモを書く（書かなくてもOK）</summary>
    <textarea id="memo" class="under" rows="4" placeholder="子どもの様子・次にいかすこと">${esc(d.memo || '')}</textarea>
    <p class="hint saved" id="saved">このスマホに自動で残ります</p>
  </details>
  <div class="btn-row"><a class="btn sub small" href="#drills">練習の箱</a><a class="btn sub small" href="#memos">メモ一覧</a></div>`;

  // --- 動き ---
  $('#prev').onclick = () => go('day/' + addDays(date, -1));
  $('#next').onclick = () => go('day/' + addDays(date, 1));
  $('#today')?.addEventListener('click', () => go('day/' + today()));
  $('#date').onchange = (e) => e.target.value && go('day/' + e.target.value);
  $$('#kinds .chip').forEach((b) => b.onclick = () => {
    const x = day(date);
    if (b.dataset.k === autoKind(date)) delete x.kind; else x.kind = b.dataset.k;
    if (x.kind !== d.kind) delete x.swaps;
    delete x.grade;
    tidy(date); save(); drawDay(date);
  });
  $$('#grades .chip').forEach((b) => b.onclick = () => {
    const x = day(date);
    x.grade = b.dataset.g;
    if (kind === 'ground') data.lastGround = x.grade; else data.lastMatch = x.grade;
    delete x.swaps;
    save(); drawDay(date);
  });
  $('#opp')?.addEventListener('input', (e) => { day(date).opp = e.target.value.trim(); tidy(date); save(); });
  $$('.swap').forEach((b) => b.onclick = () => {
    const x = day(date);
    x.swaps ||= {};
    x.swaps[b.dataset.k] = (x.swaps[b.dataset.k] || 0) + 1;
    if (kind !== 'gym' && !x.grade) x.grade = m.grade;
    save(); drawDay(date);
  });
  $('#reset')?.addEventListener('click', () => { delete day(date).swaps; tidy(date); save(); drawDay(date); });
  const text = () => dayText(m, { opp: data.days[date]?.opp });
  $('#share')?.addEventListener('click', () => share(text()));
  $('#copy')?.addEventListener('click', () => copy(text()));
  $('#memo').oninput = (e) => {
    const x = day(date);
    x.memo = e.target.value;
    if (kind !== 'gym' && kind !== 'off' && !x.grade) x.grade = m.grade;
    tidy(date); save();
    $('#saved').textContent = '残しました';
  };
  $('#trec')?.addEventListener('click', () => rec.newTrain({ date, kind, grades: kind === 'gym' ? ['1', '2', '3', '4', '5', '6'] : m.grade.split('') }));
  $('#rec')?.addEventListener('click', () => {
    const g = data.games.find((x) => x.date === date && x.grades.includes(m.grade));
    if (g) go('game/' + g.id); else rec.newGame({ date, grades: [m.grade], opp: d.opp || '' });
  });
}

// ================= メモの一覧 =================
function drawMemos() {
  const list = [
    ...Object.entries(data.days).filter(([, d]) => d.memo).map(([date, d]) => ({ date, memo: d.memo, href: `day/${date}`, sub: `${KINDS[d.kind || autoKind(date)]}${d.grade ? '・' + (GROUND_GRADES[d.grade] || MATCH_GRADES[d.grade] || '') : ''}${d.opp ? '・vs ' + d.opp : ''}` })),
    ...data.trains.filter((t) => t.memo).map((t) => ({ date: t.date, memo: t.memo, href: `train/${t.id}`, sub: `${rec.trainName(t)}・${t.grades.join(',')}年` })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  app.innerHTML = `
  <section class="card">
    <div class="eyebrow">NOTES</div><h2>メモの一覧</h2>
    ${list.length ? list.map((x) => `
      <a class="memo" href="#${x.href}">
        <div><b>${md(x.date)}</b> <small>${esc(x.sub)}</small></div>
        <p>${br(x.memo)}</p>      </a>`).join('') : '<p class="hint">まだメモがありません。「きょう」の下でメモを書くと、ここに日にち順にならびます。</p>'}
  </section>`;
}

// ================= 練習の箱 =================
const themeName = (k) => (k ? `${k}月「${THEMES[k].title}」` : 'どのテーマでも');
function drawDrills(edit = null) {
  const mine = data.drills;
  const hidden = new Set(data.hidden);
  const e = edit || {};
  app.innerHTML = `
  <section class="card">
    <div class="eyebrow">DRILL BUILDER</div><h2>${edit?.id ? '自分の練習を直す' : '自分の練習を足す'}</h2>
    <div class="form">
      <label>どこで使う<select id="dslot">${Object.entries(SLOTS).map(([k, v]) => `<option value="${k}"${k === (e.slot || 'main') ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label id="dab-w">力（コーディネーション）<select id="dab">${ABILITIES.map((a) => `<option${a === e.ab ? ' selected' : ''}>${a}</option>`).join('')}</select></label>
      <label id="dth-w">テーマ<select id="dtheme"><option value="">どのテーマでも</option>${Object.keys(THEMES).map((k) => `<option value="${k}"${String(k) === String(e.theme || '') ? ' selected' : ''}>${themeName(k)}</option>`).join('')}</select></label>
      <label>名前<input id="dname" value="${esc(e.name || '')}" placeholder="例：3対3 ゴール2つ"></label>
      <label>やり方<textarea id="dhow" rows="3" placeholder="コートの広さ・人数・点の入り方など">${esc(e.how || '')}</textarea></label>
      <label>見るところ<input id="dsee" value="${esc(e.see || '')}"></label>
      <label>問いかけ（1行に1つ）<textarea id="dq" rows="2">${esc((e.q || []).join('\n'))}</textarea></label>
      <div class="two"><label>やさしく<input id="deasy" value="${esc(e.easy || '')}"></label><label>むずかしく<input id="dhard" value="${esc(e.hard || '')}"></label></div>
      <label>道具<input id="dgear" value="${esc(e.gear || 'ボール・マーカー・ビブス')}"></label>
      <div class="btn-row"><button class="btn main" id="dsave">${edit?.id ? '直す' : '練習の箱に足す'}</button>${edit?.id ? '<button class="btn sub" id="dcancel">やめる</button>' : ''}</div>
    </div>
    <p class="hint">足した練習は、メニューに順番に出てきます（「入れかえ」でも出ます）。「問題をとくゲーム」「ゲーム」はテーマをえらぶと、その月だけに出ます。</p>
  </section>

  <section class="card">
    <div class="eyebrow">MY DRILLS</div><h2>自分の練習 <small>${mine.length}こ</small></h2>
    ${mine.length ? mine.map((d) => `
      <div class="drow"><div><b>${esc(d.name)}</b><small>${SLOTS[d.slot]}${d.ab ? '・' + d.ab : ''}${d.theme ? '・' + themeName(d.theme) : ''}</small></div>
      <div class="btn-row"><button class="btn sub small" data-edit="${d.id}">直す</button><button class="btn danger small" data-del="${d.id}">消す</button></div></div>`).join('') : '<p class="hint">まだありません</p>'}
  </section>

  <section class="card">
    <div class="eyebrow">LIBRARY</div><h2>はじめから入っている練習</h2>
    <p class="hint">使わない練習は「外す」。外した練習はメニューに出ません（いつでももどせます）。</p>
    ${Object.entries(SLOTS).map(([k, v]) => {
      const names = [...new Set(BUILTIN[k].map((x) => x.name))];
      const off = names.filter((n) => hidden.has(n)).length;
      return `<details class="bin"><summary>${v} <small>${names.length}こ${off ? `・外した ${off}` : ''}</small></summary>
        ${names.map((n) => `<div class="drow${hidden.has(n) ? ' off' : ''}"><span>${esc(n)}</span><button class="btn ${hidden.has(n) ? 'main' : 'sub'} small" data-hide="${esc(n)}">${hidden.has(n) ? 'もどす' : '外す'}</button></div>`).join('')}
      </details>`;
    }).join('')}
  </section>`;

  const sync = () => {
    const s = $('#dslot').value;
    $('#dab-w').hidden = s !== 'coord';
    $('#dth-w').hidden = !['main', 'game'].includes(s);
  };
  $('#dslot').onchange = sync; sync();
  $('#dsave').onclick = () => {
    const name = $('#dname').value.trim();
    if (!name) { $('#dname').focus(); toast('名前を入れてください'); return; }
    const slot = $('#dslot').value;
    const d = {
      id: edit?.id || uid(), slot, name,
      how: $('#dhow').value.trim(), see: $('#dsee').value.trim(),
      q: $('#dq').value.split('\n').map((x) => x.trim()).filter(Boolean),
      easy: $('#deasy').value.trim(), hard: $('#dhard').value.trim(), gear: $('#dgear').value.trim() || 'なし',
    };
    if (slot === 'coord') d.ab = $('#dab').value;
    if (['main', 'game'].includes(slot) && $('#dtheme').value) d.theme = Number($('#dtheme').value);
    if (edit?.id) data.drills = data.drills.map((x) => (x.id === d.id ? d : x)); else data.drills.push(d);
    save(); toast(edit?.id ? '直しました' : '練習の箱に足しました'); drawDrills();
  };
  $('#dcancel')?.addEventListener('click', () => drawDrills());
  $$('[data-edit]').forEach((b) => b.onclick = () => { drawDrills(data.drills.find((x) => x.id === b.dataset.edit)); scr.scrollTo(0, 0); });
  $$('[data-del]').forEach((b) => b.onclick = () => {
    const d = data.drills.find((x) => x.id === b.dataset.del);
    if (!confirm(`「${d.name}」を消しますか？（もどせません）`)) return;
    data.drills = data.drills.filter((x) => x.id !== d.id);
    save(); drawDrills();
  });
  $$('[data-hide]').forEach((b) => b.onclick = () => {
    const n = b.dataset.hide;
    data.hidden = hidden.has(n) ? data.hidden.filter((x) => x !== n) : [...data.hidden, n];
    const open = b.closest('details');
    const idx = $$('details.bin').indexOf(open);
    save(); drawDrills();
    $$('details.bin')[idx]?.setAttribute('open', '');
  });
}

// ================= 月のテーマ =================
// その日のテーマのカード（金曜＝体つくりとボールフィーリング／グラウンド・試合＝代表が学年ごとに決めたテーマ＋監督AIの読みとり）
function themeCard(m, date) {
  const th = m.theme;
  const ideal = `<div class="ideal"><span class="eyebrow">PLAYER IDEAL</span><b>${esc(m.ideal.name)}</b></div>`;
  if (th.friday) return `
  <section class="card gold theme">
    <div class="eyebrow">FRIDAY GYM · 1〜6年</div>
    <h2 class="theme-title">${esc(th.title)}</h2>
    <p class="theme-q">${esc(th.aim)}</p>
    ${ideal}
  </section>`;
  const g = THEME_GRADES[th.grade];
  if (th.missing) return `
  <section class="card gold theme">
    <div class="eyebrow">THEME OF THE MONTH · ${g}</div>
    <h2 class="theme-title">まだ決まっていません</h2>
    <p class="theme-q">${g}の${mLabel(date.slice(0, 7))}のテーマを入れてください。監督AIがその意図を読みとって、メニューを作ります。</p>
    ${ideal}
    <a href="#themes" class="more">テーマを入れる →</a>
  </section>`;
  const week = th.weeks?.[m.step - 1];
  return `
  <section class="card gold theme">
    <div class="eyebrow">THEME OF THE MONTH · ${g} <span class="step">${m.step}/4</span> <span class="mine-badge">代表</span></div>
    <h2 class="theme-title">${esc(th.title)}</h2>
    ${th.ai ? `<div class="theme-read"><span class="by">監督AIの読みとり</span>
      <p class="theme-q">「${esc(th.problem)}」</p>
      ${th.aim ? `<p class="theme-aim">${esc(th.aim)}</p>` : ''}
      ${week ? `<p class="theme-aim"><b>今週：</b>${esc(week)}</p>` : ''}</div>`
    : '<p class="theme-aim">監督AIが、このテーマの意図を読みとっています（パソコンが開いていれば3時間くらいで、メニューもこのテーマになります）。</p>'}
    ${ideal}
    <a href="#themes" class="more">テーマを変える →</a>
  </section>`;
}

function drawThemes() {
  const cur = today().slice(0, 7);
  const months = [0, 1, 2].map((i) => monthAdd(cur, i));
  const pm = staffPlan()?.playModel;
  const hasPass = !!npass();
  app.innerHTML = `
  ${askHtml()}
  <section class="card">
    <div class="eyebrow">SEASON PLAN</div><h2>月のテーマ（学年ごと）</h2>
    <p class="hint">テーマは代表が決めます。短い文章で書いてください（例：「取られてもすぐ取り返す。あきらめない」）。監督AIがその意図を読みとって、子どもへの問いかけ・週ごとの進め方・メニューを作ります。</p>
    ${hasPass ? '' : `<div class="form">
      <label>はじめに1回だけ：日程タブの合言葉（テーマを Google に残して、パソコンの監督AIに届けるため）<input id="npass" type="password" autocomplete="current-password"></label>
      <div class="btn-row"><button class="btn main" id="npsave">覚える</button></div>
    </div>`}
  </section>
  ${months.map((key) => {
    const [y, mo] = key.split('-').map(Number);
    return `<section class="card tmonth" data-month="${key}">
      <h2>${y}年${mo}月</h2>
      <div class="form">
      ${Object.entries(THEME_GRADES).map(([g, label]) => {
        const mine = myTheme(data, key, g);
        const ai = staffPlan()?.months?.[key]?.[g];
        const read = mine && ai && String(ai.text || '').trim() === mine;
        return `<label>${label}<textarea rows="2" data-g="${g}" placeholder="${label}の${mo}月のテーマ（短い文章で）">${esc(mine)}</textarea></label>
        ${read ? `<div class="theme-read"><span class="by">監督AIの読みとり</span><p class="theme-q">「${esc(ai.problem || '')}」</p>${ai.aim ? `<p class="theme-aim">${esc(ai.aim)}</p>` : ''}</div>`
          : mine ? '<p class="hint">監督AIが読みとっています</p>' : ''}`;
      }).join('')}
        <div class="btn-row"><button class="btn main" data-save="${key}">${mo}月のテーマを決める</button></div>
      </div>
    </section>`;
  }).join('')}
  <section class="card gold">
    <div class="eyebrow">FRIDAY GYM · 1〜6年</div>
    <h2>${esc(FRIDAY.title)}</h2>
    <p class="theme-q">${esc(FRIDAY.aim)}金曜は月のテーマではなく、いつもこれです。</p>
  </section>
  ${pm ? `<section class="card gold">
    <div class="eyebrow">PLAY MODEL <span class="by">監督AI</span></div>
    <h2>${esc(pm.name || 'プレイモデル')}</h2>
    ${pm.summary ? `<p class="theme-q">${esc(pm.summary)}</p>` : ''}
    ${pm.principles?.length ? `<ul class="rules">${pm.principles.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
    ${pm.phases?.length ? `<div class="phases">${pm.phases.map((f) => `<div><b>${esc(f.name)}</b><span>${esc(f.aim)}</span></div>`).join('')}</div>` : ''}
  </section>` : ''}`;
  $('#npsave')?.addEventListener('click', async () => {
    const v = $('#npass').value.trim();
    if (!v) return;
    if (!await setPass(v)) return;
    rec.loadCal(); drawThemes();
  });
  $$('[data-save]').forEach((b) => b.onclick = async () => {
    const key = b.dataset.save;
    if (!npass()) { toast('先に、上で日程タブの合言葉を入れてください'); $('#npass')?.focus(); return; }
    const box = b.closest('.tmonth');
    const changes = $$('textarea', box).map((t) => ({ g: t.dataset.g, text: t.value.trim().replace(/\s+/g, ' ') })).filter((c) => c.text !== myTheme(data, key, c.g));
    if (!changes.length) { toast('変わったところはありません'); return; }
    b.disabled = true; b.textContent = '残しています…';
    try {
      let r;
      for (const c of changes) r = await themeApi({ action: 'saveCoachTheme', month: key, grade: c.g, text: c.text });
      data.coachThemes = r.themes || {}; save(true);
      toast('決めました。監督AIに届きます'); drawThemes();
    } catch (e) {
      toast(e.badPass ? '合言葉がちがいます' : e.message);
      if (e.badPass) { forgetPass(); drawThemes(); return; }
      b.disabled = false; b.textContent = `${Number(key.slice(5, 7))}月のテーマを決める`;
    }
  });
}

// ================= 控え =================
function drawBackup() {
  const n = Object.keys(data.days).length;
  const ago = data.backupAt ? Math.floor((new Date(today()) - new Date(data.backupAt)) / 86400000) : null;
  app.innerHTML = `
  <section class="card">
    <div class="eyebrow">BACKUP</div><h2>控え（機種変更・消えたとき用）</h2>
    <p>入れたもの（試合 ${data.games.length}つ・練習 ${data.trains.length}回・選手 ${data.players.length}人・自分の練習 ${data.drills.length}こ・テーマ ${Object.keys(data.coachThemes || {}).length}か月）は、<b>このスマホの中だけ</b>に残っています。</p>
    <p class="hint">${data.backupAt ? `最後に控えをとった日：${md(data.backupAt)}（${ago}日前）` : 'まだ控えをとっていません。'} 月に1回くらい、とっておくと安心です。</p>
    <div class="btn-row">
      <button class="btn main" id="bsave">控えをとる（ファイル）</button>
      <label class="btn sub">控えから戻す<input type="file" id="bload" accept=".json,application/json" hidden></label>
    </div>
    <p class="hint">「控えをとる」で、ファイル（.json）ができます。iPhoneなら「ファイル」→ OneDrive の「SPORTトレーニングの控え」に保存してください。監督AIがそれを読んで、選手ごとのアドバイスを返します（選手の名前は公開されません）。</p>
  </section>
  <section class="card">
    <div class="eyebrow">INSTALL</div><h2>ホーム画面に置く</h2>
    <p class="hint">iPhone：Safariでこのページを開く → 下の「共有」（□に↑） → 「ホーム画面に追加」。<br>Android：Chromeの右上「︙」→「ホーム画面に追加」。<br><b>いつもホーム画面のアイコンから開いてください</b>（Safariで開いたときとは、残る場所が別になります）。</p>
  </section>
  <section class="card">
    <div class="eyebrow">RESET</div><h2>はじめからにする</h2>
    <button class="btn danger small" id="bclear">このスマホの中身を全部消す</button>
  </section>`;
  $('#bsave').onclick = async () => {
    data.backupAt = today();
    save(true);
    const name = `SPORT選手ノート_控え_${today()}.json`;
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); drawBackup(); return; } catch (err) { if (err?.name === 'AbortError') { drawBackup(); return; } }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    drawBackup();
  };
  $('#bload').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const v = JSON.parse(await f.text());
      if (!v || typeof v !== 'object' || !v.days || !Array.isArray(v.players)) throw new Error('form');
      if (!confirm(`控え（試合${(v.games || []).length}つ・練習${(v.trains || []).length}回・選手${v.players.length}人）に入れかえますか？今このスマホに入っているものは、控えの中身になります。`)) return;
      data = { ...EMPTY(), ...v };
      save(true); toast('控えから戻しました'); drawBackup();
    } catch { toast('このファイルは読めませんでした'); }
  };
  $('#bclear').onclick = () => {
    if (!confirm('試合・練習・メモ・選手・自分の練習・テーマを全部消しますか？もどせません。先に控えをとってください。')) return;
    if (!confirm('本当に全部消しますか？')) return;
    data = EMPTY(); save(true); toast('消しました'); drawBackup();
  };
  void n;
}

// 控えが30日以上ないとき、下にそっと出す
function backupNudge() {
  const has = data.games.length || data.trains.length || data.players.length || Object.keys(data.days).length || data.drills.length;
  const old = !data.backupAt || (new Date(today()) - new Date(data.backupAt)) / 86400000 > 30;
  const here = /^#(backup|game\/|train\/)/.test(location.hash);   // 試合の記録中はじゃまをしない
  $('#nudge').hidden = !(has && old && !here);
}
window.addEventListener('hashchange', backupNudge);
// iPhoneは、文字を入れてキーボードを閉じたあと、画面ごと上にずれたままになることがある → もとにもどす（下のタブが消えないように）
const settle = () => setTimeout(() => { if (!document.activeElement?.matches?.('input, textarea, select')) window.scrollTo(0, 0); }, 120);
document.addEventListener('focusout', settle);
window.addEventListener('hashchange', settle);
document.addEventListener('visibilitychange', settle);

route();
backupNudge();
loadStaff();
loadThemes();
rec.loadCal();
// ホーム画面からもどってきたときも、新しいメニューがないか見る
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { loadStaff(); loadThemes(); rec.loadCal(); } });
