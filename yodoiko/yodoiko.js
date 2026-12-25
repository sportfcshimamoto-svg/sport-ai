// よどいこ係アプリの画面（2026年12月25日 見本）
// 名前はこのファイルに書かない。見本の名前は tests/yodoiko-sample.json（公開しない）を tools/yodoiko-mock.mjs が渡す
import * as Y from '../lib/yodoiko.js';
import { API_URL } from '../lib/nittei.js';   // Google側は日程タブと同じ所（gas/nittei。合言葉は別）

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'sport.yodoiko.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const st = { fee: 0, me: '', ...load(), plans: {}, old: null, groups: null };   // groups（係の人）・plans（振り分け）・old（グループ分けの前の組）はみんなで同じものを使うので、スマホには覚えない
let joined = [];       // もう自分で登録した人
let done = false, total = 22, online = false;   // done：グループ分けがすんだ　total：登録する人数　online：1回つながった
let waiting = [];      // 登録したけれど、グループがまだの人
let joining = false;   // 各利用者用：名前の登録の画面を出す
// 各利用者用（リンクの終わりが #report）：報告の画面だけ。当選でも落選でも報告する（2026-12-25 本人「どちらにしても報告がほしい」）。名前はこのスマホに覚える（2026-12-25 本人「当選した人が押す」）
const REPORT_PAGE = /report\.html$/.test(location.pathname);   // 各利用者に配るページ。担当用から「見てみる」ときは #report
const forUser = () => REPORT_PAGE || location.hash === '#report';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ fee: st.fee, me: st.me })); } catch { /* 覚えられなくても使える */ } };

let sheet = {};        // 月 → 枠 [{ date, s, e, name, key }]（見本では写し。本物の表にはさわらない）
let places = {};       // 月 → 日にち → よどいこのほかに時間が書いてある場所 ['緑地'…]（2026-12-26 本人）
let plus = { d: '', t: 0 };   // 振り分け：足す日と時間
let sample = null;
let page = 'allot';
let mAllot, mWins, mHalf, half = false, jn = { v: '', t: '' }, rows = [], loses = [];   // rows：これから表に入れる分（自分で選んだ分と、届いた報告）
let result = '', picks = new Set(), ex = { open: false, d: '', t: '' };   // 各利用者用：'win'（当選）か 'lose'（落選）と、選んだ枠（いくつでも）　ex：追加枠
let sel = { d: '', k: '', n: '' };   // sel：プルダウンで選んでいる日・枠・名前

/** 各利用者の報告を受け取る箱（2026-12-25 本人「報告を私が受け取って、ボタン一つで今のシートに入力」）。見本では見本のサーバーが持つ */
// 本物（公開したサイト）は Google側とやりとりする。見本（sample.json があるとき）は見本のサーバー
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const GAS = (LOCAL && new URLSearchParams(location.search).get('yapi')) || API_URL;   // ?yapi=：パソコンの中での試し用
const PASS = KEY + (REPORT_PAGE ? ':pass:user' : ':pass:admin');
let pass = (() => { try { return localStorage.getItem(PASS) || ''; } catch { return ''; } })();
let trouble = '', setup = false, real = false, anchor = null;   // trouble：合言葉の画面に出す文　real：本物の表に入れている（false は写し）
// 事務局アプリのタブの中（2026-12-25 本人）。日程タブで合言葉を覚えていれば、入れなくてもひらく
const TAB = window !== window.parent;
document.body.classList.toggle('tab', TAB);
if (!pass && !REPORT_PAGE) { try { const k = 'sport-ai:nittei:v1:pass', p = localStorage.getItem(k) || sessionStorage.getItem(k); if (p) pass = p + '#yodoiko'; } catch { /* なし */ } }
function setPass(p) { pass = p; try { if (p) localStorage.setItem(PASS, p); else localStorage.removeItem(PASS); } catch { /* 覚えられなくても使える */ } }
// 担当用は、日程タブと同じ合言葉でひらく（2026-12-25 本人「覚えられへん」）。Google側は別の合言葉として覚えるので、うしろにしるしを足して送る
const adminPass = (p) => p + '#yodoiko';
async function gas(req) {
  let x;
  try { const r = await fetch(GAS, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ app: 'yodoiko', ...req }) }); x = await r.json(); } catch { throw new Error('つながりませんでした。電波のよい所で、もう一度押してください'); }
  if (!x.ok) {
    const e = new Error(x.error || 'うまくいきませんでした'); e.said = true;
    if (/^合言葉がちがいます|^はじめての設定がまだ/.test(e.message)) { setPass(''); online = false; trouble = e.message; draw(); }
    throw e;
  }
  return x;
}
async function call(op, list = []) {
  if (!sample) return gas({ op, list, pass, role: REPORT_PAGE ? 'user' : 'admin' });
  const r = await fetch('api', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, list }) });
  if (!r.ok) throw new Error('つながりません');
  return r.json();
}
let ops = 0, going = 0, seen = '';   // ops：自分が書きこんだ回数　going：書きこみのとちゅう　seen：さいごに画面に出した中身
let line = Promise.resolve();   // 書きこみは、押した順に1つずつ送る
async function api(op, list = []) {
  if (op === 'list') return apply(await call(op));
  ops++; going++; list = structuredClone(list);
  if (!sample && !QUIET.includes(op)) busy(1);
  try {
    const p = line.then(() => call(op, list)); line = p.catch(() => {});
    const x = await p;
    return going > 1 ? x.box : apply(x);   // まだ送っている分があれば、さいごの返事だけを使う（直しているとちゅうの形にもどさない）
  } finally { going--; if (!sample && !QUIET.includes(op)) busy(-1); }
}
/** Googleとのやりとりは数秒かかる。そのあいだは「少し待ってください」を出して、二重に押せないようにする */
const QUIET = ['plan', 'member'];
let waits = 0;
function busy(n) { waits += n; document.body.classList.toggle('busy', waits > 0); }
const why = (e, t) => toast(e?.said ? e.message : t);
let results = [];   // 表に入れた結果（ok / same / other / none）
function apply(x) {
  if (x.months) { sheet = sheetOf(x); places = x.places || {}; real = x.real; anchor = x.anchor; results = x.results || []; trouble = ''; }
  st.groups = x.groups; waiting = x.waiting; joined = x.joined; done = x.done; total = x.total; st.plans = x.plans; st.old = x.old; online = true; cleanPlans();
  return x.box;
}
/** 届いた報告を rows に入れなおす（自分で選んでいる途中の分は残す） */
function takeBox(box) {
  rows = rows.filter((r) => !r.box); loses = loses.filter((r) => !r.box);
  for (const b of box) {
    if (b.result === 'lose') { loses.push({ ...b, m: +b.month.slice(5), d: 0, box: b.id }); continue; }
    const x = slotOf(b.key); rows.push({ date: b.date, s: b.s, e: b.e, name: b.name, key: b.key, had: x?.name || '', box: b.id, status: '', fresh: !x }); }   // fresh：表にない枠（追加枠）。入れるときに足す
  restatus();
}
const readSample = async () => { const r = await fetch('sample.json'); return r.ok ? r.json() : null; };
const sheetOf = (x) => Object.fromEntries(Object.entries(x.months).map(([m, list]) => [m, list.map((s) => ({ ...s, key: Y.slotKey(s.date, s.s, s.e) }))]));
/** 入力や選ぶとちゅうは、画面をかえない */
const typing = () => !!document.activeElement?.closest('#app input, #app select, #app textarea');
/** ほかの人の登録や報告を取りにいく。auto：ひらいたままのときの自動（変わったときだけ画面をかえる）。自分の書きこみと重なったら、次の回にまわす */
async function refresh(auto = false) {
  if (!sample && !pass) return;
  if (going || (auto && typing())) return;
  const at = ops;
  try {
    const x = await call('list'), now = JSON.stringify(x);
    if (auto && now === seen) return;
    const s = sample && await readSample();   // 担当が表に入れた分も新しくする
    if (at !== ops || (auto && typing())) return;
    if (s) { sheet = sheetOf(s); places = s.places || {}; }
    takeBox(apply(x)); seen = now; draw();
  } catch (e) { if (!sample && !online && pass) { trouble = e.message; draw(); } /* 1回つながったあとは、今のまま */ }
}
const dropRows = async (list) => { const box = list.filter((r) => r.box); if (box.length) await api('drop', box.map((r) => ({ id: r.box }))); rows = rows.filter((r) => !list.includes(r)); restatus(); };

const ids = () => st.groups.map((g) => g.id);
const members = () => [...new Set([...st.groups.flatMap((g) => g.members), ...waiting, ...joined])].filter(Boolean);
const myGroup = () => (done ? st.groups.find((g) => g.members.includes(st.me)) : null);
/** なくなったグループを指している振り分けの手直しは、自動にもどす */
function cleanPlans() { for (const [m, p] of Object.entries(st.plans)) { const n = groupsOf(m).length; if (p.start >= n) delete p.start; for (const d in p.pairs || {}) if (p.pairs[d].some((i) => i >= n)) delete p.pairs[d]; } }
/** その月の組。グループ分けの前に伝えてある月は、前の組のまま */
const groupsOf = (month) => (st.old && month <= st.old.until ? st.old.groups : st.groups);
const savePlan = (month) => api('plan', [{ month, plan: st.plans[month] }]).catch(() => toast('覚えられませんでした。もう一度直してください'));
/** LINEで伝えた割り振りを残す。みんなの画面には、これが出る */
async function markSent(month) {
  const was = JSON.stringify(groupsOf(month));
  try { takeBox(await api('list')); } catch { return toast('覚えられませんでした。もう一度押してください'); }
  if (was !== JSON.stringify(groupsOf(month))) { draw(); return toast('グループが変わっていました。文を作り直したので、もう一度送ってください'); }
  const p = edit(month); p.sent = { rows: planOf(month).rows, groups: groupsOf(month).map((g) => [...g.members]) }; delete p.changed; savePlan(month); draw();
}
/** 自分に割り振られた枠 */
function allotted(month) {
  const s = st.plans[month]?.sent;
  if (!s) return Y.mySlots(planOf(month).rows, groupsOf(month).map((g) => g.members), st.me);
  const k = st.groups.findIndex((g) => g.members.includes(st.me));   // 伝えたあとでグループに入った人は、そのグループの枠に出る
  const same = k >= 0 && s.groups[k]?.some((x) => x && st.groups[k].members.includes(x));
  const gs = same && !s.groups.some((g) => g.includes(st.me)) ? s.groups.map((g, i) => (i === k ? [...g, st.me] : g)) : s.groups;
  return Y.mySlots(s.rows, gs, st.me);
}
const slotsOf = (m) => sheet[m] || [];
let tm;
const toast = (t) => { $('#toast').textContent = t; $('#toast').classList.add('on'); clearTimeout(tm); tm = setTimeout(() => $('#toast').classList.remove('on'), 2600); };

// ---------- 振り分け ----------
/** その月のはじまりの組：自分で選んだもの → 前の月の続き → はじめの設定 */
function startOf(month, depth = 0) {
  const p = st.plans[month];
  if (p?.start >= 0) return p.start;
  if (anchor?.month === month) return anchor.g;
  if (depth > 14) return 0;
  const prev = Y.addMonth(month, -1);
  return slotsOf(prev).length || st.plans[prev] ? planOf(prev, depth + 1).end : 0;
}
function planOf(month, depth = 0) {
  const p = st.plans[month] || {};
  const base = Y.withPlaces(slotsOf(month).filter((s) => !s.added), places[month]);   // あとから足した追加枠は、割り振りに数えない（順番がずれるため）
  const all = [...base];
  for (const r of [...(p.sent?.rows || []), ...(p.extra || []).map(Y.parseKey)]) if (!all.some((s) => s.key === r.key)) all.push(r);   // extra：担当が足した日
  all.sort(byTime);
  const told = p.sent && (depth || !p.changed);   // LINEで伝えた分。あとから直していなければ、そのまま出す
  const usual = Y.usualSlots(all, places[month]);
  const on = told ? p.sent.rows : all.filter((s) => p.slots?.[s.key] ?? usual.has(s.key));
  const { rows: r, end } = Y.allot(on, startOf(month, depth), active(month));
  if (told) return { all, rows: p.sent.rows.map((x) => ({ ...x })), end };
  r.forEach((x) => { if (p.pairs?.[x.key]) x.pair = p.pairs[x.key]; });
  return { all, rows: r, end };
}
/** 人がいるグループの番号 */
const active = (month) => { const g = groupsOf(month), a = g.map((_, i) => i).filter((i) => g[i].members.some(Boolean)); return a.length ? a : g.map((_, i) => i); };
/** 直す。もうLINEで伝えた月は、伝えた分から直しはじめる */
function change(month) { const p = edit(month); if (p.sent && !p.changed) { p.pairs = Object.fromEntries(p.sent.rows.map((r) => [r.key, [...r.pair]])); p.slots = Object.fromEntries(planOf(month).all.map((s) => [s.key, !!p.pairs[s.key]])); } p.changed = true; return p; }
const edit = (month) => (st.plans[month] ||= {});

const monthBar = (m) => `<div class="month"><button data-mv="-1" aria-label="前の月">◀</button><h1><small>${m.slice(0, 4)}年</small>${Y.monthName(m)}</h1><button data-mv="1" aria-label="次の月">▶</button></div>`;
const noSlots = '<div class="card"><p>この月は、グラウンドの表によどいこの枠がまだありません。</p></div>';

/** 日にちを足す所（2026-12-26 本人「追加で日程を増やせるように」）。表にない日も、平日も足せる */
const PLUS = [Y.SLOT_TIMES.slice(0, 2), Y.SLOT_TIMES.slice(2)];
const placeOf = (d) => (places[d.slice(0, 7)]?.[d] || []).join('・');
function plusCard(m, all) {
  const free = Y.monthDates(m).filter((d) => !all.some((s) => s.date === d)), off = free.filter(Y.usualDay);
  const op = (d) => `<option value="${d}"${d === plus.d ? ' selected' : ''}>${Y.md(d)}（${Y.wd(d)}）${placeOf(d) ? ' ' + esc(placeOf(d)) + 'あり' : ''}</option>`;
  return `<div class="plus"><h3>日にちを足す</h3><div class="sels">
    <label class="wide">日にち<select id="pd"><option value="">選ぶ</option><optgroup label="土日祝">${off.map(op).join('')}</optgroup><optgroup label="ほかの日">${free.filter((d) => !off.includes(d)).map(op).join('')}</optgroup></select></label>
    <label class="wide">時間<select id="pt">${PLUS.map((x, i) => `<option value="${i}"${i === plus.t ? ' selected' : ''}>${Y.hm(x[0][0])}-${Y.hm(x[1][1])}</option>`).join('')}</select></label></div>
    <div class="btns"><button class="btn" id="plus"${plus.d ? '' : ' disabled'}>この日を足す</button></div></div>`;
}
function viewAllot() {
  const m = mAllot, { all, rows: r } = planOf(m), n = groupsOf(m).map((g) => g.id);
  if (!all.length) return monthBar(m) + noSlots + `<div class="card">${plusCard(m, all)}</div>`;
  const by = Object.fromEntries(r.map((x) => [x.key, x.pair]));
  const opt = (sel) => n.map((x, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const p = st.plans[m] || {}, short = Y.notFull(r, active(m));
  const check = r.length < Y.MAX_SLOTS ? `抽選する枠が${r.length}つしかないので、4枠になりません。` : short.length ? short.map((x) => `${n[x.g]}は${x.n}枠`).join('、') + 'です。' : '';
  return monthBar(m) + `
  <div class="card full4${check ? ' bad' : ''}"><h2>${check ? '4枠でないグループがあります' : '全員が4枠ずつ出せます'}</h2><p>${check ? esc(check) : '日にちと時間枠ごとに、抽選するグループを決めています。'}</p>
    ${p.changed || p.sent ? `<p class="note">${p.changed && p.sent ? '直した分は、まだLINEで伝えていません。' : p.sent ? 'LINEで伝えた割り振りです。' : ''}</p>` : ''}
    ${check || p.changed ? '<div class="btns"><button class="btn" id="again">全員4枠で組み直す</button></div>' : ''}</div>
  <div class="card"><h2>抽選する枠</h2>
    ${Y.datesOf(all).map((d) => `<div class="day"><h3><label><input type="checkbox" data-date="${d}"${all.some((s) => s.date === d && by[s.key]) ? ' checked' : ''}>${Y.md(d)}（${Y.wd(d)}）</label>${placeOf(d) ? `<small>${esc(placeOf(d))}あり</small>` : ''}</h3>${all.filter((s) => s.date === d).map((s) => { const g = by[s.key]; return `<div class="slot${g ? '' : ' off'}"><label><input type="checkbox" data-day="${s.key}"${g ? ' checked' : ''}>${Y.hm(s.s)}-${Y.hm(s.e)}</label>${g ? `<span class="gs">${g.map((x, i) => `<select data-pair="${s.key}" data-i="${i}" aria-label="${label(s)}の${i + 1}つ目のグループ">${opt(x)}</select>`).join('')}</span>` : '<small>抽選なし</small>'}</div>`; }).join('')}</div>`).join('')}
    <p class="note">緑地か三小に時間がある日は、はじめから外してあります。日にちのチェックを外すと、その日は抽選しません。変えると、全員が4枠になるように組み直します。</p>
    ${plusCard(m, all)}</div>
  <div class="card"><h2>LINEの文</h2><pre><span id="msg">${esc(Y.allotText(m, r, n))}</span></pre>
    <div class="btns"><button class="btn line" data-line="msg">LINEで送る</button><button class="btn" data-copy="msg">文をコピー</button></div>
    <p class="note">LINEがひらくので、「よどいこ申請」を選んで送ります。送ると、みんなの報告の画面にも、この割り振りが出ます。</p></div>`;
}

// ---------- 報告（当選・落選） ----------
// 2026-12-25 本人「文字の入力を極力さけたい」「日程と時間をプルダウンで選びたい」
// → 日にち・時間・名前をプルダウンで選ぶ（表の空いた枠を押すと、日にちと時間が入る）。打つ所はなし。「LINEから読む」は外した（2026-12-25 本人「外して」）
const HINT = { same: 'もう表に入っています', dup: '同じ枠に2人います。どちらか消してください', none: '表にこの枠がありません', noname: 'だれか分かりません。選んでください' };
function restatus() { rows.forEach((r, i) => { if (r.status !== 'none') r.status = Y.statusOf(r, rows.slice(0, i)); }); }
const slotOf = (key) => slotsOf(key.slice(0, 7)).find((s) => s.key === key);
const label = (r) => `${Y.md(r.date)}（${Y.wd(r.date)}） ${Y.hm(r.s)}-${Y.hm(r.e)}`;
/** その日の当番の人を先に出す */
function whoFor(date) {
  const p = [...new Set(planOf(date.slice(0, 7)).rows.filter((r) => r.date === date).flatMap((r) => r.pair))].sort((a, b) => a - b);
  const first = p.length ? p.flatMap((i) => groupsOf(date.slice(0, 7))[i].members).filter(Boolean) : [];
  return { first, rest: members().filter((x) => !first.includes(x)), names: p.length ? p.map((i) => groupsOf(date.slice(0, 7))[i].id).join('・') : '' };
}
/** LINEで報告する分：「もう1枠」でためた分と、いま選んでいる分 */
function reportList() {
  const list = rows.filter((r) => r.own && r.status === 'ok' && r.date.startsWith(mWins) && r.key !== sel.k);
  if (sel.k && sel.n) { const x = slotOf(sel.k) || Y.parseKey(sel.k); list.push({ date: x.date, s: x.s, e: x.e, name: sel.n, key: x.key }); }
  return list;
}
/** この人の、この月の報告（表に入った分も） */
const myReports = () => [...slotsOf(mWins).filter((s) => s.name === st.me).map((s) => ({ ...s, result: 'win', put: true })),
  ...rows.filter((r) => r.box && r.name === st.me && r.date.startsWith(mWins)).map((r) => ({ ...r, result: 'win' })),
  ...loses.filter((r) => r.box && r.name === st.me && r.month === mWins)].sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.s - b.s);
const byTime = (a, b) => a.date.localeCompare(b.date) || a.s - b.s;
const myPicks = () => [...picks].filter((k) => k.startsWith(mWins)).map((k) => ({ ...Y.parseKey(k), name: st.me, result: 'win' })).sort(byTime);
const loseLabel = (r) => (r.date ? label(r) : r.d ? `${r.m}/${r.d} ${Y.hm(r.s)}-${Y.hm(r.e)}` : r.m ? `${r.m}月` : '');
/** 枠を選ぶ。1か月4枠まで。もう名前の入っている枠は選ばせない */
function pick(key) {
  if (picks.delete(key)) return;
  if (slotOf(key)?.name) return toast('その枠には、もう名前が入っています。担当に伝えてください');
  if (myPicks().length + myReports().filter((r) => r.result === 'win').length >= Y.MAX_SLOTS) return toast(`1か月に選べるのは${Y.MAX_SLOTS}枠までです`);
  picks.add(key);
}
/** 当選した枠を選ぶ所：自分に割り振られた枠だけ。割り振り以外で出たときだけ、追加枠で日にちと時間を選ぶ（2026-12-25 本人） */
function winPicker() {
  const own = allotted(mWins), sent = new Set(myReports().map((r) => r.key));
  const more = myPicks().filter((p) => !own.some((s) => s.key === p.key));
  const btn = (s) => { const on = picks.has(s.key), did = sent.has(s.key); return `<button data-pick="${s.key}" aria-pressed="${on}" aria-label="${label(s)}${did ? ' 報告ずみ' : ''}"${did ? ' disabled' : ''}><span class="d"><b>${Y.md(s.date)}</b>${Y.wd(s.date)}</span><span class="t">${Y.hm(s.s)}-${Y.hm(s.e)}</span><span class="ok">${did ? '報告ずみ' : on ? '当選' : '選ぶ'}</span></button>`; };
  const op = (v, t, on) => `<option value="${v}"${on ? ' selected' : ''}>${t}</option>`;
  return (own.length ? `<p>あなたに割り振られた${own.length}枠です。当選した枠を押してください。</p><div class="slots">${own.map(btn).join('')}</div>`
    : '<p>この月は、あなたへの割り振りがありません。</p>')
    + more.map((p) => `<div class="win"><b>${label(p)}<em class="tag">追加枠</em></b><button class="x" data-pick="${p.key}">やめる</button></div>`).join('')
    + (ex.open ? `<div class="extra"><b>追加枠</b><p>割り振り以外で当選した枠を選んでください。</p><div class="sels">
      <label>日にち<select id="xd">${op('', '選ぶ', !ex.d)}${Y.monthDates(mWins).map((d) => op(d, `${Y.md(d)}（${Y.wd(d)}）`, d === ex.d)).join('')}</select></label>
      <label>時間<select id="xt">${op('', '選ぶ', !ex.t)}${Y.SLOT_TIMES.map(([s, e]) => op(s + '-' + e, `${Y.hm(s)}-${Y.hm(e)}`, s + '-' + e === ex.t)).join('')}</select></label></div></div>`
      : '<button class="more" id="xopen">割り振り以外の枠が当選したとき（追加枠）</button>');
}
/** 各利用者用：当選か落選を押す → 当選なら、枠をいくつでも押す（2026-12-25 本人「当選した枠を複数選べるように」「落選は枠を選ばせる必要ない」） */
function userCard() {
  const my = myReports(), won = my.some((r) => r.result === 'win'), lost = my.some((r) => r.result === 'lose');
  const list = myPicks(), text = result === 'win' && list.length ? Y.winText(list) : result === 'lose' && !lost && !won ? Y.loseText(mWins, st.me) : '';
  return `<div class="card" id="pickcard"><h2>${Y.monthName(mWins)}の抽選の結果を報告する</h2>
    <div class="pick2" role="group" aria-label="結果"><button data-r="win" aria-pressed="${result === 'win'}">当選</button><button data-r="lose" aria-pressed="${result === 'lose'}">落選</button></div>
    ${result === 'win' ? winPicker() : ''}
    ${result === 'lose' && (won || lost) ? `<p>${lost ? '落選は、もう報告ずみです。' : '当選の報告があります。まちがいのときは、下で取り消すか、担当に伝えてください。'}</p>` : ''}
    ${text ? `<pre class="say"><span id="msg">${esc(text)}</span></pre>` : ''}
    <div class="btns"><button class="btn line" id="ureport"${text ? '' : ' disabled'}>LINEで報告する</button></div>
    <p class="note">当選でも落選でも、報告してください。押すとLINEがひらき、担当にも届きます。</p></div>`;
}
/** 担当用：日にち・時間・名前のプルダウン。まだ名前の入っていない枠だけ */
function pickCard(slots) {
  const open = slots.filter((s) => !s.name);
  if (!open.length) return '<div class="card"><p>この月の枠は、全部うまっています。</p></div>';
  if (!open.some((s) => s.date === sel.d)) sel = { d: '', k: '', n: '' };
  const times = open.filter((s) => s.date === sel.d);
  if (!times.some((s) => s.key === sel.k)) sel.k = times.length === 1 ? times[0].key : '';
  const w = sel.d ? whoFor(sel.d) : { first: [], rest: members(), names: '' };
  const op = (v, t, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(t)}</option>`;
  const ppl = (a) => a.map((x) => op(x, x, x === sel.n)).join('');
  const now = rows.find((r) => sel.k && r.key === sel.k), list = reportList();
  return `<div class="card" id="pickcard"><h2>当選を選ぶ</h2><div class="sels">
    <label>日にち<select id="sd">${op('', '選ぶ', !sel.d)}${Y.datesOf(open).map((d) => op(d, `${Y.md(d)}（${Y.wd(d)}）`, d === sel.d)).join('')}</select></label>
    <label>時間<select id="sk"${sel.d ? '' : ' disabled'}>${op('', '選ぶ', !sel.k)}${times.map((s) => op(s.key, `${Y.hm(s.s)}-${Y.hm(s.e)}`, s.key === sel.k)).join('')}</select></label>
    <label class="wide">当選した人<select id="sn">${op('', '選ぶ', !sel.n)}${w.first.length ? `<optgroup label="${esc(w.names)} の人">${ppl(w.first)}</optgroup><optgroup label="ほかの人">${ppl(w.rest)}</optgroup>` : ppl(w.rest)}</select></label></div>
    ${list.length ? `<pre class="say"><span id="msg">${esc(Y.winText(list))}</span></pre>` : ''}
    <div class="btns two"><button class="btn" id="add"${sel.k && sel.n ? '' : ' disabled'}>${now ? 'この人に変える' : 'もう1枠えらぶ'}</button>${now ? '<button class="btn" id="unpick">取り消す</button>' : ''}</div>
    <div class="btns"><button class="btn line" id="report"${list.length ? '' : ' disabled'}>LINEで報告する</button></div>
    <p class="note">押すとLINEがひらき、「届いた報告」にも入ります。</p></div>`;
}
/** 各利用者用：はじめに1回だけ、名前を登録する（2026-12-25 本人「登録したら、私用のアプリに自動で足されるように」「名前を選ぶはいらない。全員最初に登録してもらう」） */
/** 「はい」「いいえ」で聞く。「はい」のときだけ true（閉じたときは「いいえ」と同じ） */
function askYes(title, text) {
  return new Promise((ok) => {
    const d = document.createElement('dialog');
    d.className = 'ask'; d.setAttribute('aria-labelledby', 'askt');
    d.innerHTML = `<form method="dialog"><h2 id="askt">${esc(title)}</h2><p>${esc(text)}</p><div class="btns two"><button class="btn" value="no">いいえ</button><button class="btn main" value="yes">はい</button></div></form>`;
    d.addEventListener('close', () => { d.remove(); ok(d.returnValue === 'yes'); });
    document.body.append(d); d.showModal();
  });
}
// 2026-12-26 本人「名前を選ぶタブを残しといたらよかった」：一覧から選ぶ。一覧にない人だけ、名前を入れる
const NEW = '*';
function viewJoin() {
  const list = members();
  if (jn.v && jn.v !== NEW && !list.includes(jn.v)) jn.v = '';
  const typing = jn.v === NEW || !list.length;
  return `<div class="month"><h1>はじめに名前を登録</h1></div>
  <div class="card"><div class="sels">
    ${list.length ? `<label class="wide">自分の名前<select id="js"><option value="">選ぶ</option>${list.map((x) => `<option value="${esc(x)}"${x === jn.v ? ' selected' : ''}>${esc(x)}${joined.includes(x) ? '（登録ずみ）' : ''}</option>`).join('')}<option value="${NEW}"${jn.v === NEW ? ' selected' : ''}>一覧に名前がない</option></select></label>` : ''}
    ${typing ? `<label class="wide">名字を入れてください<input type="text" id="jt" maxlength="12" autocomplete="off" value="${esc(jn.t)}"></label>` : ''}
    </div>
    ${jn.no ? '<p class="notyet" role="alert"><b>まだ登録していません。</b><br>よどいこの登録がすんでいないと、抽選に参加できません。すませてから、もう一度登録してください。</p>' : ''}
    <div class="btns"><button class="btn main" id="join">この名前で登録する</button></div>
    <p class="note">登録は、はじめの1回だけです。${done ? '登録すると、あなたのグループが出ます。' : '全員の登録がそろうと、グループがこの画面に出ます。'}</p>${typing ? '<p class="note">同じ名字の人がいるときは、「山田た」のように下の名前の1文字を足してください。</p>' : ''}</div>`;
}
function viewWins() {
  if (forUser() && !online) return '<div class="card"><p>読みこんでいます。このまま変わらないときは、ひらき直してください。</p></div>';
  if (forUser() && (joining || !joined.includes(st.me))) return viewJoin();
  const m = mWins, slots = slotsOf(m), mine = rows.filter((r) => r.date.startsWith(m)), ready = readyRows(), n = ready.length;
  const plan = Object.fromEntries(mine.filter((r) => r.status === 'ok').map((r) => [r.key, r.name]));
  const bad = rows.filter((r) => r.status !== 'ok'), lost = loses.filter((r) => !r.m || r.m === +m.slice(5)).sort((a, b) => a.m - b.m || a.d - b.d || a.s - b.s);
  const cols = [...new Set(slots.map((s) => s.s + '-' + s.e))].sort((a, b) => parseInt(a) - parseInt(b));
  const cell = (s) => {
    if (!s) return '<td></td>';
    if (s.name && s.mine) return `<td class="got tap"><button data-undo="${s.key}" aria-label="${label(s)} ${esc(s.name)} 取り消す"><b>${esc(s.name)}</b><span>取り消す</span></button></td>`;
    if (s.name) return `<td class="got"><b>${esc(s.name)}</b></td>`;
    const p = plan[s.key];
    return `<td class="tap${p ? ' plan' : ''}"><button data-slot="${s.key}" aria-label="${label(s)} ${p ? esc(p) : '名前を選ぶ'}">${p ? `<b>${esc(p)}</b><span>これから</span>` : 'まだ'}</button></td>`;
  };
  const inbox = `<div class="card"><h2>届いた報告（当選）</h2>${n ? ready.map((r) => `<div class="win"><b>${label(r)} ${esc(r.name)}</b><button class="x" data-del="${rows.indexOf(r)}">消す</button>${r.fresh ? '<small>表にない枠です。新しく足して入れます。</small>' : ''}</div>`).join('') + `<div class="btns"><button class="btn main" id="put">${n}件を表に入れてピンクにする</button></div>` : '<p>まだ表に入れていない当選はありません。</p>'}</div>
  <div class="card"><h2>届いた報告（落選）</h2>${lost.length ? lost.map((r) => `<div class="win"><b>${loseLabel(r)} ${esc(r.name || '名前なし')}</b><button class="x" data-lose="${loses.indexOf(r)}">消す</button></div>`).join('') + '<p class="note">落選は、表には入りません。</p>' : '<p>この月の落選の報告はありません。</p>'}</div>`;
  const my = forUser() ? myReports() : [];
  const mineCard = my.length ? `<div class="card"><h2>自分の報告</h2>${my.map((r) => `<div class="win"><b>${r.result === 'lose' ? loseLabel(r) + '<em class="tag lose">落選</em>' : label(r) + '<em class="tag">当選</em>'}</b>${r.put ? '<span>表に入りました</span>' : `<button class="x" data-back="${r.box}">取り消す</button>`}</div>`).join('')}</div>` : '';
  const mine_ = myGroup(), mates = mine_ ? mine_.members.filter((x) => x && x !== st.me) : [];
  // 自分のカード：グループの文字を、ユニフォームの背番号にする
  const shirt = `<svg class="shirt" viewBox="0 0 100 100" role="img" aria-label="${mine_ ? esc(mine_.id) + 'グループ' : 'グループはまだ'}"><path d="M34 8 8 22 2 46l17 5 3-9v50h56V42l3 9 17-5-6-24L66 8c-4 9-28 9-32 0z" fill="#6a35b0"/><path d="M34 8c4 9 28 9 32 0l6 3c-7 14-37 14-44 0z" fill="#ffd93b"/><path d="M2 46l17 5 2-6L4 40zM98 46l-17 5-2-6 17-5z" fill="#ffd93b"/><text x="50" y="74" text-anchor="middle" font-size="42" font-weight="900" fill="#fff">${mine_ ? esc(mine_.id) : '?'}</text></svg>`;
  const me = forUser() ? `<div class="card me">${shirt}<div><strong>${esc(st.me)}さん</strong>
    <p>${mine_ ? `<b>${esc(mine_.id)}グループ</b>${mates.length ? `<br>いっしょの人：${mates.map((x) => esc(x) + 'さん').join('、')}` : ''}` : done ? 'グループは、担当が決めるとここに出ます。' : 'グループは、全員の登録がそろうとここに出ます。'}</p>
    <button class="more" id="rename">名前を変える</button>${sample ? '<br><button class="more" id="other">別の人で試す（見本だけ）</button>' : ''}</div></div>` : '';
  const table = `<table class="sheet"><thead><tr><th>日にち</th>${cols.map((c) => `<th>${c.split('-').map((x) => x / 60).join('-')}時</th>`).join('')}</tr></thead><tbody>
    ${Y.datesOf(slots).map((d) => `<tr><td>${Y.md(d)}（${Y.wd(d)}）</td>${cols.map((c) => cell(slots.find((x) => x.date === d && x.s + '-' + x.e === c))).join('')}</tr>`).join('')}
    </tbody></table>`;
  // 割り振りが伝えられたら、抽選する枠をいつでも見られる（「当選」を選んでいる間は、同じ枠が下に出るので隠す）
  const go = forUser() && result !== 'win' ? allotted(m) : [];
  const todo = !forUser() || result === 'win' ? '' : `<div class="card"><h2>${Y.monthName(m)}に、あなたが抽選する枠</h2>${!st.plans[m]?.sent ? '<p>まだ決まっていません。担当が伝えると、ここに出ます。</p>' : go.length ? `<ul class="todo">${Y.datesOf(go).map((d) => `<li><b>${Y.md(d)}<small>（${Y.wd(d)}）</small></b><span>${go.filter((s) => s.date === d).map((s) => `<i>${Y.hm(s.s)}-${Y.hm(s.e)}</i>`).join('')}</span></li>`).join('')}</ul><div class="btns"><a class="btn main" href="${Y.LOTTERY_URL}" target="_blank" rel="noopener">抽選ページをひらく</a></div>` : '<p>この月は、あなたへの割り振りがありません。</p>'}</div>`;
  if (forUser()) return monthBar(m) + me + todo + userCard() + mineCard;
  const ask = `<div class="card"><h2>報告をお願いするLINE</h2><pre><span id="ask">${esc(Y.askText(m, REPORT_URL()))}</span></pre>
    <div class="btns"><button class="btn line" data-line="ask">LINEで送る</button><button class="btn" data-copy="ask">文をコピー</button></div></div>`;
  return monthBar(m) + inbox + ask + (slots.length ? pickCard([...slots, ...planOf(m).rows.filter((r) => !slotOf(r.key))].sort(byTime)) + `
  <div class="card"><h2>グラウンドの表（よどいこ）</h2>${table}${sample ? '<p class="note">見本なので、本物の表は変わりません。</p>' : ''}</div>` : noSlots) + `
  ${bad.length ? `<div class="card"><h2>確かめるもの</h2>${bad.map((r) => { const i = rows.indexOf(r); return `<div class="win"><b>${label(r)} ${esc(r.name)}</b><button class="x" data-del="${i}">消す</button>
      <small class="bad">${r.status === 'other' ? `表には「${esc(r.had)}」さんが入っています。上書きしません` : HINT[r.status]}</small>${r.status === 'noname' ? `<button class="btn full" data-slot="${r.key}">名前を選ぶ</button>` : ''}${r.status === 'none' && r.name && Y.SLOT_TIMES.some(([s, e]) => s === r.s && e === r.e) ? `<button class="btn full" data-fresh="${i}">新しい枠として足す</button>` : ''}</div>`; }).join('')}</div>` : ''}`;
}

/** ボタンで表に入れる分（届いた報告。ほかの月の分も） */
const readyRows = () => rows.filter((r) => r.status === 'ok' && !r.own).sort((a, b) => a.date.localeCompare(b.date) || a.s - b.s);
/** 表に入れてピンクにする（見本では写しだけ） */
function putIn(list) {
  const keys = list.map((r) => r.key);
  list.forEach((r) => { if (!slotOf(r.key)) (sheet[r.key.slice(0, 7)] ||= []).push({ ...Y.parseKey(r.key), added: true }); Object.assign(slotOf(r.key), { name: r.name, mine: true }); });
  rows = rows.filter((r) => !(keys.includes(r.key) && r.status === 'ok'));
  rows.forEach((r) => { if (r.key) { const x = slotOf(r.key); r.had = x?.name || ''; r.fresh = !x; } });
  restatus();
}
/** LINEをひらく（この画面は残す） */
function openLine(t) { const u = Y.lineUrl(t); if (!window.open(u, '_blank')) window.top.location.href = u; }

// ---------- 返金 ----------
const SPANS = () => `<div class="btns two spans"><button class="btn${half ? '' : ' main'}" data-span="" aria-pressed="${!half}">月ごとの報告</button><button class="btn${half ? ' main' : ''}" data-span="1" aria-pressed="${half}">半年の返金</button></div>`;
/** 会計担当へ、毎月の結果（2026-12-26 本人「21日に会計へ報告」） */
function viewMonth() {
  const m = mWins, c = Y.countWins(slotsOf(m)), wait = readyRows().filter((r) => r.date.startsWith(m)).length;
  return SPANS() + monthBar(m) + (wait ? `<div class="card"><h2>まだ表に入れていない当選が${wait}件あります</h2><p>「報告」で表に入れると、下の文にも入ります。</p></div>` : '')
    + (c.length ? `<div class="card"><h2>会計担当へのLINE</h2><pre><span id="msg">${esc(Y.monthText(m, c))}</span></pre>
    <div class="btns"><button class="btn line" data-line="msg">LINEで送る</button><button class="btn" data-copy="msg">文をコピー</button></div></div>` : '<div class="card"><p>この月は、まだ当選した人がいません。</p></div>');
}
function viewRefund() {
  if (!half) return viewMonth();
  // 2026-12-26 本人「返金は半年に一回、年2回」。半年分をまとめて数える
  const m = mHalf, ms = Y.halfMonths(m), c = Y.countWins(ms.flatMap(slotsOf)), n = c.reduce((a, x) => a + x.list.length, 0), now = thisMonth();
  const lost = ms.filter((x) => x <= now && !sheet[x]).map(Y.monthName), open = ms[5] >= now;
  const bar = SPANS() + `<div class="month"><button data-hv="-6" aria-label="前の半年">◀</button><h1 class="half"><small>${m.slice(0, 4)}年度　${m.endsWith('-03') ? '3月〜8月' : '9月〜2月'}</small>${m.endsWith('-03') ? '上半期' : '下半期'}</h1><button data-hv="6" aria-label="次の半年">▶</button></div>`
    + (lost.length ? `<div class="card"><h2>数えていない月があります</h2><p>${lost.join('・')}の表を読めていません。下の回数には入っていません。</p></div>` : '')
    + (open ? `<p class="note">この半年はまだとちゅうです。${Y.monthName(ms[5])}分の当選がそろってから、会計担当に送ってください。</p>` : '');
  if (!c.length) return bar + '<div class="card"><p>この半年は、まだ当選した人がいません。</p></div>';
  const yen = (k) => (st.fee ? ` ${(k * st.fee).toLocaleString('ja-JP')}円` : '');
  return bar + `
  <div class="card"><h2>当選した回数</h2>
    ${c.map((x) => `<div class="count"><div>${esc(x.name)}さん<small>${x.list.map((s) => `${Y.md(s.date)} ${s.s / 60}-${s.e / 60}時`).join('、')}</small></div><b>${x.list.length}回${yen(x.list.length)}</b></div>`).join('')}
    <div class="count sum"><div>合計</div><b>${n}回${yen(n)}</b></div></div>
  <div class="card"><h2>1回分の返金額</h2><div class="fee"><input type="number" id="fee" inputmode="numeric" min="0" step="10" value="${st.fee || ''}" aria-label="1回分の返金額">円</div>
    <p class="note">空のままなら、回数だけの文になります。</p></div>
  <div class="card"><h2>会計担当へのLINE</h2><pre><span id="msg">${esc(Y.refundText(m, c, st.fee))}</span></pre>
    <div class="btns"><button class="btn line" data-line="msg">LINEで送る</button><button class="btn" data-copy="msg">文をコピー</button></div></div>`;
}

// ---------- 係の人 ----------
const REPORT_URL = () => new URL('report.html', location.href.split(/[?#]/)[0]).href;
const INVITE = () => 'よどいこの抽選の報告は、このページからお願いします。\nはじめに合言葉を入れて、自分の名前を選んで登録してください。\nよどいこの登録がまだの人は、先にそちらをすませてください。\n' + REPORT_URL();
function viewPeople() {
  const seats = st.groups.map((g, i) => { const m = g.members.filter(Boolean); return { v: i, n: m.length, t: `${g.id}（${m.length ? m.join('・') : 'だれもいません'}）` }; }).sort((a, b) => (a.n < 2 ? 0 : 1) - (b.n < 2 ? 0 : 1) || a.v - b.v);
  const opts = (list) => list.map((x) => `<option value="${x.v}">${esc(x.t)}</option>`).join('');
  const free = seats.filter((x) => x.n < 2), full = seats.filter((x) => x.n >= 2);
  const nums = Array.from({ length: 49 }, (_, i) => i + 4).filter((n) => n >= joined.length);
  // 2026-12-26 本人：LINEで決まっている組を今年度はそのまま使う。だれが登録したかだけ見る
  const all = members(), yet = all.filter((x) => !joined.includes(x));
  const reg = done ? `<div class="card"><h2>登録した人　${joined.length}／${all.length}人</h2>
    ${joined.length ? `<div class="names">${joined.map((x) => `<button data-unjoin="${esc(x)}" aria-label="${esc(x)}さんの登録を消す">${esc(x)} ✕</button>`).join('')}</div>` : '<p>まだだれも登録していません。</p>'}
    ${yet.length ? `<p class="note">まだの人：${yet.map(esc).join('、')}</p>` : '<p class="note">全員の登録がすみました。</p>'}</div>`
    : `<div class="card"><h2>登録した人　${joined.length}／${total}人</h2>
    ${joined.length ? `<div class="names">${joined.map((x) => `<button data-unjoin="${esc(x)}" aria-label="${esc(x)}さんの登録を消す">${esc(x)} ✕</button>`).join('')}</div>` : '<p>まだだれも登録していません。</p>'}
    <div class="sels"><label class="wide">全員の人数<select id="total">${nums.map((n) => `<option value="${n}"${n === total ? ' selected' : ''}>${n}人</option>`).join('')}</select></label></div>
    <p class="note">この人数がそろうと、くじ引きで2人ずつのグループに自動で分かれます。奇数のときは、1人のグループができます。</p>
    <div class="btns"><button class="btn" id="split"${joined.length < 4 ? ' disabled' : ''}>そろっていないけど、今の${joined.length}人で分ける</button></div></div>`;
  const wait = done && waiting.length ? `<div class="card"><h2>グループがまだの人</h2>${waiting.map((x) => `<div class="win"><b>${esc(x)}</b><button class="x" data-unwait="${esc(x)}">消す</button>
      <select class="full" data-seat="${esc(x)}" aria-label="${esc(x)}さんのグループ"><option value="">どのグループに入れますか</option>${free.length ? `<optgroup label="空きがあるグループ">${opts(free)}</optgroup>` : ''}${st.groups.length < 26 ? '<option value="new">新しいグループを作る</option>' : ''}<optgroup label="3人にする">${opts(full)}</optgroup></select></div>`).join('')}
    <div class="btns"><button class="btn" id="autoseat">おまかせで入れる</button></div><p class="note">おまかせは、空いている所に入れます。空きがなければ、新しいグループを作ります。</p></div>` : '';
  return `<div class="month"><h1>係の人</h1></div>${reg}${wait}<div class="card"><h2>${done ? 'グループ' : '今までのグループ'}</h2>
    ${st.groups.map((g, i) => `<div class="grp"><b>${esc(g.id)}</b>${g.members.concat('', '').slice(0, Math.max(2, g.members.length)).map((_, k) => `<input type="text" data-g="${i}" data-k="${k}" value="${esc(g.members[k] || '')}" aria-label="${esc(g.id)}の${k + 1}人目">`).join('')}</div>`).join('')}
    <div class="btns"><button class="btn" id="addg">グループをふやす</button><button class="btn" id="delg"${st.groups.length > 2 ? '' : ' disabled'}>さいごのグループをへらす</button></div>
    <p class="note">${done ? '一覧にない人が登録すると、グループを足して自動で入ります。やめた人は、ここの名前を消してください。' : 'グループ分けがすむと、新しいグループに入れかわります。'}</p>${done ? '<button class="more" id="split">くじ引きで組を作り直す（年度がかわるときなど）</button>' : ''}</div>
  <div class="card"><h2>各利用者用の画面</h2><p>係のみなさんに配るのは、この画面です。名前の登録と、当選・落選の報告ができます。</p><a class="btn" href="#report">見てみる</a>
    ${!sample && real ? `<pre class="say"><span id="msg">${esc(INVITE())}</span></pre><div class="btns"><button class="btn line" data-line="msg">LINEで送る</button><button class="btn" data-copy="msg">文をコピー</button></div><p class="note">合言葉は、この文には入っていません。別に伝えてください。</p>` : ''}</div>
  ${!sample && !real ? '<div class="card"><h2>今は、表の写しで試しています</h2><p>名前は、Googleドライブの「【試し】よどいこ係 グラウンド予約の写し」に入ります。本物の表は変わりません。</p><div class="btns"><button class="btn" id="real">本物の表に切りかえる</button></div></div>' : ''}`;
}

/** 合言葉の画面。担当用だけ「はじめての設定」もある（合言葉を変えるときも同じ） */
function viewPass() {
  if (pass) return `<div class="card"><p>${trouble ? esc(trouble) : '読みこんでいます。'}</p>${trouble ? '<div class="btns"><button class="btn main" id="retry">もう一度つなぐ</button></div>' : ''}</div>`;
  if (setup) return `<div class="month"><h1>はじめての設定</h1></div><form class="card" id="setform"><div class="sels">
    <label class="wide">日程タブの合言葉<input type="password" id="p0" autocomplete="off" required></label>
    <label class="wide">新しく決める：各利用者用の合言葉<input type="text" id="p1" minlength="6" autocomplete="off" autocapitalize="off" required></label></div>
    <div class="btns"><button class="btn main">この合言葉にする</button><button class="btn" type="button" id="setback">もどる</button></div>
    <p class="note">各利用者用は、係のみなさんに伝える合言葉です。6文字以上で、日程タブとはちがう言葉にしてください。この画面（担当用）は、次からも日程タブと同じ合言葉でひらきます。</p></form>`;
  return `<div class="month"><h1>合言葉を入れてください</h1></div><form class="card" id="passform"><div class="sels"><label class="wide">${REPORT_PAGE ? '合言葉' : '日程タブと同じ合言葉'}<input type="password" id="pw" autocomplete="current-password" required></label></div>
    ${trouble ? `<p class="bad">${esc(trouble)}</p>` : ''}<div class="btns"><button class="btn main">ひらく</button></div>
    <p class="note">入れるのは、はじめの1回だけです。</p>${REPORT_PAGE ? '' : '<button class="more" type="button" id="setopen">はじめての設定・合言葉を変える</button>'}</form>`;
}
$('#app').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id === 'passform') { trouble = ''; const p = $('#pw').value.trim(); setPass(REPORT_PAGE ? p : adminPass(p)); draw(); await refresh(); return; }
  if (e.target.id !== 'setform') return;
  const own = $('#p0').value.trim(), user = $('#p1').value.trim(), admin = adminPass(own);
  if (own === user) return toast('各利用者用は、日程タブとちがう合言葉にしてください');
  busy(1);
  try { await gas({ op: 'setup', pass: own, user, admin }); setup = false; trouble = ''; setPass(admin); draw(); await refresh(); toast('設定できました'); }
  catch (err) { toast(err.message); } finally { busy(-1); }
});

function draw() {
  if (!sample && !online) { $('.top').hidden = TAB; $('#nav').hidden = true; $('#title').textContent = forUser() ? 'よどいこ 抽選の報告' : 'よどいこ係'; $('#app').innerHTML = viewPass(); return; }
  $('#sample').hidden = !sample && (real || forUser()); if (!sample) $('#sample').textContent = '写しで試し中';
  $('#nav').hidden = forUser(); $('#nav [data-p=wins]').textContent = '報告' + (readyRows().length ? `（${readyRows().length}）` : ''); $('#nav [data-p=people]').textContent = '係の人' + (done && waiting.length ? `（${waiting.length}）` : ''); $('#title').textContent = forUser() ? 'よどいこ 抽選の報告' : 'よどいこ係';
  if (forUser()) page = 'wins';
  if (TAB) { $('#title').textContent = forUser() ? '← 担当用にもどる' : ''; $('.top').hidden = !forUser() && $('#sample').hidden; }
  document.querySelectorAll('#nav button').forEach((b) => { const on = b.dataset.p === page; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#app').innerHTML = { allot: viewAllot, wins: viewWins, refund: viewRefund, people: viewPeople }[page]();
}
const thisMonth = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };

/** はじめに出す月：報告は来月、振り分けは再来月（10日までは来月） */
function firstMonths() { mHalf = Y.halfStart(Y.addMonth(thisMonth(), -1)); mWins = Y.addMonth(thisMonth(), 1); mAllot = Y.addMonth(thisMonth(), new Date().getDate() <= 10 ? 1 : 2); }   // 1月分は12月8日に送っていた → 12月後半に見るのは2月分
const clearPick = () => { joining = false; jn = { v: '', t: '' }; result = ''; picks.clear(); ex = { open: false, d: '', t: '' }; sel = { d: '', k: '', n: '' }; };
/** スポルトンを押すと、このアプリのはじめの画面へ（2026-12-25 本人）。各利用者は各利用者用のまま。担当が「見てみる」で来たときは担当用へ */
let peek = false;
$('#home').addEventListener('click', () => {
  if (!st.groups) return;
  clearPick(); firstMonths(); page = 'allot'; scrollTo(0, 0);
  if (peek) { peek = false; location.hash = ''; } else { draw(); refresh(); }
});
$('#nav').addEventListener('click', (e) => { const p = e.target.dataset.p; if (p) { page = p; draw(); scrollTo(0, 0); refresh(); } });
$('#app').addEventListener('click', async (e) => {
  if (e.target.closest('a[href="#report"]')) peek = true;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'setopen' || b.id === 'setback') { setup = b.id === 'setopen'; trouble = ''; draw(); return; }
  if (b.id === 'retry') { trouble = ''; draw(); refresh(); return; }
  if (b.id === 'real') {
    if (!confirm('本物のグラウンドの表に切りかえますか？\n\n・これからは、本物の表に名前が入ります\n・試しに入れた登録・グループ・報告は消えて、はじめからになります\n・切りかえる前に、表の控えを1つ作ります')) return;
    try { takeBox(await api('real')); } catch (err) { return why(err, '切りかえられませんでした'); }
    draw(); scrollTo(0, 0); toast('本物の表に切りかえました'); return;
  }
  if (b.dataset.span !== undefined) { half = !!b.dataset.span; draw(); }
  else if (b.dataset.hv) { mHalf = Y.addMonth(mHalf, +b.dataset.hv); draw(); }
  else if (b.dataset.mv) {
    const n = +b.dataset.mv;
    if (page === 'allot') { mAllot = Y.addMonth(mAllot, n); plus = { d: '', t: 0 }; } else { mWins = Y.addMonth(mWins, n); ex = { open: false, d: '', t: '' }; }
    draw();
  } else if (b.dataset.line) { openLine($('#' + b.dataset.line).textContent); if (page === 'allot') markSent(mAllot); }
  else if (b.dataset.copy) {
    try { await navigator.clipboard.writeText($('#' + b.dataset.copy).textContent); toast('コピーしました'); if (page === 'allot') markSent(mAllot); } catch { toast('コピーできませんでした。文を長押ししてください'); }
  } else if (b.id === 'again') { const p = change(mAllot); delete p.pairs; savePlan(mAllot); draw(); toast('組み直しました'); }
  else if (b.id === 'plus') {
    const p = change(mAllot), d = plus.d;
    for (const s of Y.makeSlots(d, PLUS[plus.t])) { (p.extra ||= []).push(s.key); (p.slots ||= {})[s.key] = true; }
    delete p.pairs; plus = { d: '', t: 0 }; savePlan(mAllot); draw(); toast(`${Y.md(d)}を足しました`);
  }
  else if (b.id === 'other') { clearPick(); st.me = ''; save(); draw(); scrollTo(0, 0); }
  else if (b.id === 'rename') { joining = true; draw(); scrollTo(0, 0); }
  else if (b.id === 'join') {
    const chosen = $('#js')?.value || '', listed = chosen && chosen !== NEW;
    let name = listed ? chosen : ($('#jt')?.value || '').replace(/[\s　]/g, '');
    if (!name) return toast($('#jt') ? '名前を入れてください' : '名前を選んでください');
    // はじめから一覧にいる人は、その名前につなぐ（「○○」→「○○コーチ」、「○○太郎」→「○○」）。二重に足さない
    try { takeBox(await api('list')); } catch { return toast('登録できませんでした。もう一度押してください'); }
    const all = members().filter((x) => !(joining && x === st.me)), key = Y.nameKey(name), same = all.find((x) => Y.nameKey(x) === key), near = all.filter((x) => key.startsWith(Y.nameKey(x)));
    if (listed) { /* 選んだ名前のまま */ }
    else if (same) name = same;
    else if (all.some((x) => x.startsWith(key))) return toast('同じ名字の人がいます。下の名前の1文字を足してください');
    else if (near.length === 1 && confirm(`一覧の「${near[0]}」さんですか？\n（ちがう人なら「キャンセル」）`)) name = near[0];
    if (name !== st.me && joined.includes(name) && !confirm(`「${name}」さんは、もう登録されています。\nご本人なら「OK」を押してください。\n（ちがう人なら「キャンセル」を押して、${listed ? '自分の名前を選び直してください' : '下の名前の1文字を足してください'}）`)) return;
    // 2026-12-26 本人：よどいこの登録がまだの人は抽選に参加できず、割り振れないので、登録しない
    if (!await askYes('よどいこの登録は済んでいますか？', `${name}さんの名前で登録します。`)) { jn = { v: listed ? name : NEW, t: listed ? '' : name, no: true }; draw(); return; }
    try { takeBox(await api('join', [{ name, was: joining ? st.me : '' }])); } catch (err) { return why(err, '登録できませんでした。もう一度押してください'); }
    st.me = name; joining = false; jn = { v: '', t: '' }; save(); draw(); scrollTo(0, 0); toast(done && myGroup() ? `登録しました。${myGroup().id}グループです` : '登録しました');
  } else if (b.dataset.unjoin) {
    if (!confirm(`${b.dataset.unjoin}さんの登録を消しますか？`)) return;
    try { await api('unjoin', [{ name: b.dataset.unjoin }]); } catch { return toast('消せませんでした'); }
    draw();
  } else if (b.id === 'split') {
    const left = done ? [] : st.groups.flatMap((g) => g.members).filter((x) => x && !joined.includes(x));
    if (!confirm(done ? 'くじ引きで組を作り直しますか？\nLINEで決めた今のグループはなくなり、みんなの組が変わります。' : `今の${joined.length}人で分けますか？` + (left.length ? `\n\nまだ登録していない人（グループに入りません）：\n${left.join('、')}` : ''))) return;
    try { await api('split'); } catch { return toast('分けられませんでした'); }
    cleanPlans(); save(); draw(); scrollTo(0, 0); toast('グループに分けました');
  } else if (b.id === 'autoseat') {
    try { await api('seat', waiting.map((name) => ({ name, g: 'auto' }))); } catch { return toast('入れられませんでした'); }
    draw(); toast('グループに入れました');
  } else if (b.dataset.unwait) {
    if (!confirm(`${b.dataset.unwait}さんを消しますか？`)) return;
    try { await api('unwait', [{ name: b.dataset.unwait }]); } catch { return toast('消せませんでした'); }
    draw();
  } else if (b.dataset.slot) {   // 表の枠を押すと、上のプルダウンに入る
    const x = slotOf(b.dataset.slot);
    sel = { d: x.date, k: x.key, n: rows.find((r) => r.key === x.key)?.name || '' };
    draw(); $('#pickcard').scrollIntoView({ block: 'center' });
  } else if (b.dataset.r) { result = b.dataset.r; draw(); }
  else if (b.dataset.pick) { const k = b.dataset.pick; pick(k); draw(); $(`[data-pick="${k}"]`)?.focus({ preventScroll: true }); }
  else if (b.id === 'xopen') { ex.open = true; draw(); $('#xd').focus({ preventScroll: true }); }
  else if (b.dataset.fresh) { const r = rows[+b.dataset.fresh]; Object.assign(r, { key: Y.slotKey(r.date, r.s, r.e), had: '', status: '', fresh: true }); restatus(); draw(); }
  else if (b.id === 'ureport') {
    const list = result === 'win' ? myPicks() : [{ month: mWins, name: st.me, result: 'lose' }];
    openLine($('#msg').textContent);
    try {
      let box = await api('add', list);
      // 落選と報告したあとで当選を報告したら、落選のほうは消す
      if (result === 'win') { const old = box.filter((x) => x.result === 'lose' && x.name === st.me && x.month === mWins); if (old.length) box = await api('drop', old.map((x) => ({ id: x.id }))); }
      picks.clear(); result = ''; ex = { open: false, d: '', t: '' }; takeBox(box); draw(); toast('報告しました');
    } catch (err) {
      await refresh();
      const got = myReports(), there = list.every((x) => got.some((r) => (x.key ? r.key === x.key : r.result === 'lose')));
      if (there) { picks.clear(); result = ''; draw(); toast('報告しました'); } else why(err, 'アプリには届きませんでした。もう一度押してください');
    }
  }
  else if (b.dataset.lose || b.dataset.back) {
    const r = b.dataset.lose ? loses[+b.dataset.lose] : myReports().find((x) => String(x.box) === b.dataset.back);
    if (!confirm(`${r.result === 'lose' ? loseLabel(r) : label(r)} ${r.name}さんの${r.result === 'lose' ? '落選' : '当選'}の報告を消しますか？\n（送ったLINEは消えません）`)) return;
    try { if (r.box) takeBox(await api('drop', [{ id: r.box }])); else loses.splice(+b.dataset.lose, 1); } catch { return toast('消せませんでした'); }
    draw();
  } else if (b.id === 'unpick') { await dropRows(rows.filter((r) => r.key === sel.k)); sel = { d: '', k: '', n: '' }; restatus(); draw(); }
  else if (b.id === 'add') {
    const x = slotOf(sel.k) || Y.parseKey(sel.k);
    await dropRows(rows.filter((r) => r.key === sel.k));
    rows.push({ date: x.date, s: x.s, e: x.e, name: sel.n, key: x.key, had: x.name, own: true });
    toast(`${label(x)} を足しました。次の枠を選べます`);
    sel = { d: '', k: '', n: '' }; restatus(); draw();
  } else if (b.id === 'report') {
    const list = reportList(), t = Y.winText(list);
    openLine(t);
    const keys = list.map((r) => r.key);
    try {
      await dropRows(rows.filter((r) => r.box && keys.includes(r.key)));
      const box = await api('add', list.map(({ date, s, e, name, key }) => ({ date, s, e, name, key, result: 'win' })));
      rows = rows.filter((r) => !(r.own && keys.includes(r.key))); sel = { d: '', k: '', n: '' }; takeBox(box); draw();
      toast(`${list.length}件を報告しました`);
    } catch { toast('アプリには届きませんでした。もう一度押してください'); }
  } else if (b.dataset.undo) {
    const x = slotOf(b.dataset.undo);
    if (!confirm(`${label(x)} ${x.name}さんを、表から取り消しますか？\n（送ったLINEは消えません）`)) return;
    try { const box = await api('clear', [{ key: x.key }]); if (!sample) { takeBox(box); draw(); return toast('表から取り消しました'); } } catch (err) { return why(err, '取り消せませんでした'); }
    if (x.added) sheet[x.key.slice(0, 7)] = slotsOf(x.key.slice(0, 7)).filter((y) => y !== x); else { x.name = ''; x.mine = false; }
    rows.forEach((r) => { if (r.key === x.key) { r.had = ''; r.fresh = !!x.added; } }); restatus(); draw();
  } else if (b.dataset.del) {
    const r = rows[+b.dataset.del];
    if (r.box && !confirm(`${label(r)} ${r.name}さんの報告を消しますか？`)) return;
    await dropRows([r]); draw();
  }
  else if (b.id === 'put') {
    const ok = readyRows();
    b.disabled = true;
    let box;
    try { box = await api('put', ok.map((r) => ({ id: r.box, key: r.key, name: r.name }))); } catch (err) { b.disabled = false; return why(err, '入れられませんでした。もう一度押してください'); }
    if (!sample) {
      const n = results.filter((r) => r === 'ok' || r === 'same').length, left = results.filter((r) => r === 'none').length;
      takeBox(box); draw();
      if (left) alert(`${left}件は、表にその日の行がないか、よどいこの列があいていないので入れられませんでした。\n表に手で書いてから、報告を消してください。`);
      return toast(n ? `${n}件を表に入れました` : '表に入れられませんでした');
    }
    putIn(ok); draw(); toast(`${ok.length}件を表に入れました${sample ? '（見本）' : ''}`);
  } else if (b.id === 'addg') { try { await api('addg'); } catch { return toast('ふやせませんでした'); } draw(); }
  else if (b.id === 'delg') {
    const g = st.groups[st.groups.length - 1];
    if (g.members.some(Boolean) && !confirm(`${g.id}（${g.members.filter(Boolean).join('・')}）を消しますか？`)) return;
    try { await api('delg', [{ id: g.id }]); } catch { return toast('へらせませんでした'); }
    cleanPlans(); save(); draw();
  }
});
$('#app').addEventListener('change', async (e) => {
  const t = e.target, d = t.dataset;
  if (t.id === 'jt') { jn.t = t.value; return; }
  if (t.id === 'js') { jn.v = t.value; jn.no = false; draw(); $(jn.v === NEW ? '#jt' : '#js')?.focus({ preventScroll: true }); return; }
  if (t.id === 'total') {
    const n = +t.value;
    if (n <= joined.length && !confirm(`もう${joined.length}人登録しているので、すぐにグループに分かれます。いいですか？`)) return draw();
    try { await api('total', [{ n }]); } catch { toast('変えられませんでした'); }
    cleanPlans(); save(); draw(); return;
  }
  if (d.seat) { if (!t.value) return; try { await api('seat', [{ name: d.seat, g: t.value === 'new' ? 'new' : +t.value }]); toast(`${d.seat}さんを${st.groups.find((g) => g.members.includes(d.seat)).id}グループに入れました`); } catch { toast('入れられませんでした'); } draw(); return; }
  if (['sd', 'sk', 'sn'].includes(t.id)) { sel[{ sd: 'd', sk: 'k', sn: 'n' }[t.id]] = t.value; if (t.id === 'sd') sel.k = ''; draw(); $('#' + t.id).focus({ preventScroll: true }); return; }
  if (t.id === 'xd' || t.id === 'xt') {   // 日にちと時間がそろったら、そのまま選んだ枠に入る
    ex[t.id === 'xd' ? 'd' : 't'] = t.value;
    if (ex.d && ex.t) {
      const key = Y.slotKey(ex.d, ...ex.t.split('-').map(Number));
      ex = { open: false, d: '', t: '' };
      if (myReports().some((r) => r.key === key)) toast('その枠は、もう報告ずみです');
      else if (!picks.has(key)) pick(key);
      draw(); return;
    }
    draw(); $('#' + t.id).focus({ preventScroll: true }); return;
  }
  if (t.id === 'pd' || t.id === 'pt') { if (t.id === 'pd') plus.d = t.value; else plus.t = +t.value; draw(); $('#' + t.id).focus({ preventScroll: true }); return; }
  if (d.date) {   // 日にちごと外す・もどす。足した日を外したら、一覧からも消す
    const own = planOf(mAllot).all.filter((s) => s.date === d.date), two = own.filter((s) => s.s < 780), p = change(mAllot);
    own.forEach((s) => { (p.slots ||= {})[s.key] = t.checked && (two.length ? two.includes(s) : true); });
    if (!t.checked && p.extra) p.extra = p.extra.filter((k) => Y.parseKey(k).date !== d.date);
    delete p.pairs;
  } else if (d.day) { const p = change(mAllot); (p.slots ||= {})[d.day] = t.checked; delete p.pairs; }
  else if (d.pair) { const p = [...planOf(mAllot).rows.find((r) => r.key === d.pair).pair]; p[+d.i] = +t.value; (change(mAllot).pairs ||= {})[d.pair] = p; }
  else if (t.id === 'fee') st.fee = Math.max(0, +t.value || 0);
  else if (d.g) { try { await api('member', [{ g: +d.g, k: +d.k, name: t.value.trim() }]); } catch { toast('直せませんでした。もう一度入れてください'); } return; }
  else return;
  if (t.id === 'fee') save(); else savePlan(mAllot);
  draw();
});

addEventListener('hashchange', () => { clearPick(); if (!forUser()) peek = false; scrollTo(0, 0); if (st.groups) { draw(); refresh(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && st.groups) refresh(); });   // ひらき直したら、届いた報告を見る

(async () => {
  try { sample = await readSample(); } catch { /* 見本なし */ }
  if (sample) { sheet = sheetOf(sample); places = sample.places || {}; anchor = sample.anchor; $('#sample').hidden = false; }
  st.groups ||= sample?.groups || 'ABCDEFGHIJK'.split('').map((id) => ({ id, members: ['', ''] }));
  firstMonths();
  // 事務局アプリのトップの知らせから来たとき：その画面と月をひらく（?p=wins&m=2027-02）
  const q = new URLSearchParams(location.search), qm = q.get('m') || '';
  if (['allot', 'wins', 'refund'].includes(q.get('p'))) { page = q.get('p'); if (/^\d{4}-(0[1-9]|1[0-2])$/.test(qm)) { if (page === 'allot') mAllot = qm; else mWins = qm; } }
  draw(); refresh();
  setInterval(() => { if (!document.hidden) refresh(true); }, sample ? 5000 : 20000);   // ひらいたままでも、登録や報告が出るように（2026-12-25 本人「担当用に反映されない」）
})();
