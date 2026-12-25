// SPORT AI事務局：大会（SPORT CUP）の書き出し
// AIもインターネットも使わない。要項の読み取り・計算・ファイル作りは、すべてこのブラウザの中で行う。
import { GRADES, FORMATS, FINALS_GAP } from './lib/schedule.js';
import { readYoukou, PLAYERS_RE } from './lib/youkou.js';
import { defaultsFor, defaultNotes, fromYoukou, prepare, slotOf, methodText, othersText, STD_FEE } from './lib/tournament.js';
import { buildCupPdfs, PDF_FILES, fileTag } from './lib/cup-pdf.js';
import { pdfData } from './lib/pdf-page.js';
import { writeZip } from './lib/zip.js';
import { normTime, timeField } from './lib/time-input.js';
import { teamField, refreshPickers, bindPickers, rememberTeam, cityOf, teamManager, bindTeamManager } from './lib/team-memory.js';

const KEY = 'sport-ai:v1';
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- 状態 ----------
let S = load() || newState('U12');
if (S.finalsGap == null) S.finalsGap = S.format === 'two3' ? FINALS_GAP : S.gap;   // 前に保存した内容には無い
if (S.fee == null) S.fee = STD_FEE;
// 読み込んだ要項から取った文（{ name, kind, sections, format }）。ファイルそのものは保存しない
let doc = loadDoc();

function newState(grade) {
  const d = defaultsFor(grade);
  const now = new Date();
  return { ...d, year: now.getFullYear(), month: null, day: null, teams: ['', '', '', '', '', ''].slice(0, d.format === 'two3' ? 6 : 4), cities: [], fee: STD_FEE, contactName: '', contactTel: '', others: null, ...notesOf(d) };
}
function notesOf(t) { const n = defaultNotes(t); return { exchange: n.exchange, notesAfter: n.after, useExchange: true }; }
function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
    if (doc) localStorage.setItem(KEY + ':doc', JSON.stringify(doc)); else localStorage.removeItem(KEY + ':doc');
  } catch { /* 保存できなくても使える */ }
}
function loadDoc() {
  try { return JSON.parse(localStorage.getItem(KEY + ':doc') || 'null'); } catch { return null; }
}
/** 前の版はWordのファイルそのものを保存していた → 文だけ取り出して入れかえる */
async function migrateOldYoukou() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY + ':youkou') || 'null');
    if (!v) return;
    localStorage.removeItem(KEY + ':youkou');
    if (doc) return;
    const y = await readYoukou(Uint8Array.from(atob(v.b64), (c) => c.charCodeAt(0)));
    doc = docOf(y, v.name);
    save();
    if ($('#f-youkou-docx')) render();
  } catch { /* なし */ }
}
const docOf = (y, name) => ({ name, kind: y.kind, sections: y.sections || {}, format: y.format || null });
/** 「要項のまま」の人数（読み込んだ要項、なければひな形） */
const basePlayers = () => (methodText({ ...S, players: '' }, doc)[0]?.match(PLAYERS_RE) || [''])[0];

// ---------- 画面 ----------
function render() {
  S.teams.forEach((t, i) => { if (t.trim()) rememberTeam(t, (S.cities[i] || '').trim() || undefined); });   // 前に入れていたチームも候補に
  $('#app').innerHTML = `
  <section class="card">
    <h2><span class="num">1</span>要項を読み込む</h2>
    ${doc ? `<div class="drop has">📄 ${esc(doc.name)}<br><small>この要項の文で作ります。別の要項にするときは、下のボタンから選び直してください</small></div>` : ''}
    <div class="pick2">
      <label class="drop">📝 Wordをえらぶ<br><small>要項の .docx</small><input type="file" id="f-youkou-docx" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></label>
      <label class="drop">📕 PDFをえらぶ<br><small>要項の .pdf</small><input type="file" id="f-youkou-pdf" accept=".pdf,application/pdf"></label>
    </div>
    <p class="hint"><b>要項がなくても大丈夫です。</b>いつもの「SPORTCUP ○○要項」（WordでもPDFでも）を選ぶと、日時・場所・学年・競技時間・リーグの形を読み取って、下に入れます。<br>
    要項がないときは、下にチーム名と市町などを入れるだけで、完成版の要項まで全部作れます（いつもの要項の文を使います）。</p>
    ${doc ? '<div class="btn-row"><button class="btn btn-sub btn-small" id="btn-unload">読み込んだ要項を外す（いつもの文にもどす）</button></div>' : ''}
    <div id="youkou-msg"></div>
  </section>

  <section class="card">
    <h2><span class="num">2</span>大会の内容</h2>
    <div class="grid">
      <div><label>学年</label><select id="f-grade">${GRADES.map((g) => `<option value="${g.id}" ${g.id === S.grade ? 'selected' : ''}>${g.label}（${g.target}）</option>`).join('')}</select></div>
      <div><label>大会名</label><input type="text" id="f-title" value="${esc(S.title)}"></div>
      <div><label>日にち</label><input type="date" id="f-date" value="${S.month ? `${S.year}-${String(S.month).padStart(2, '0')}-${String(S.day).padStart(2, '0')}` : ''}"></div>
      <div class="wide"><label>時間 <small>（要項の「日時」）</small></label><div class="inline"><input type="text" id="f-open" value="${esc(S.open)}">〜<input type="text" id="f-close" value="${esc(S.close)}"></div></div>
      <div class="wide"><label>場所</label><input type="text" id="f-place" value="${esc(S.place)}"></div>
      <div><label>対象</label><input type="text" id="f-target" value="${esc(S.target)}"></div>
      <div><label>参加費</label><input type="text" id="f-fee" value="${esc(S.fee)}"></div>
      <div><label>競技時間 <small>（前半-休けい-後半）</small></label><div class="inline"><input type="number" id="f-half" min="5" max="40" value="${S.half}">-<input type="number" id="f-brk" min="0" max="15" value="${S.brk}">-<span id="half2">${S.half}</span></div></div>
      <div><label>人数 <small>（要項の「競技方法」）</small></label><select id="f-players"><option value="" ${!S.players ? 'selected' : ''}>${doc ? '要項' : 'いつも'}のまま${basePlayers() ? `（${esc(basePlayers())}）` : ''}</option>${[5, 6, 7, 8].map((n) => `<option value="${n}" ${n == S.players ? 'selected' : ''}>${'５６７８'[n - 5]}人制</option>`).join('')}</select></div>
      <div><label>形式</label><select id="f-format">${Object.entries(FORMATS).map(([k, v]) => `<option value="${k}" ${k === S.format ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      ${S.format === 'two3'
        ? `<div><label>リーグの名前</label><div class="inline"><input type="text" id="f-lg1" value="${esc(S.leagues[0])}" style="width:50%">・<input type="text" id="f-lg2" value="${esc(S.leagues[1])}" style="width:50%"></div></div>`
        : `<div><label>コートの数</label><select id="f-courts"><option value="1" ${S.courts == 1 ? 'selected' : ''}>1コート</option><option value="2" ${S.courts == 2 ? 'selected' : ''}>2コート（A・B）</option></select></div>`}
      <div><label>1試合目の開始</label><input type="text" id="f-start" value="${esc(S.start)}"></div>
      <div><label>1試合の枠（分）</label><input type="number" id="f-match" min="10" max="90" value="${S.matchMin}"></div>
      <div><label>試合と試合のあいだ（分）</label><input type="number" id="f-gap" min="0" max="30" value="${S.gap}"></div>
      ${S.format === 'two3' ? `<div><label>予選リーグのあと、順位決定戦までのあいだ（分）</label><input type="number" id="f-fgap" min="0" max="90" value="${S.finalsGap}"></div>` : ''}
      ${S.format === 'two3' ? `
      <div class="wide"><label class="check"><input type="checkbox" id="f-ref" ${S.finalsRef ? 'checked' : ''}>順位決定戦の審判を、ほかのチームにお願いする（見本：「やま1位」「やま3位」「くす1位」）</label></div>
      <div class="wide"><label class="check"><input type="checkbox" id="f-ex" ${S.useExchange !== false ? 'checked' : ''}>Aコートの最後に交流戦の行を入れる</label><input type="text" id="f-exchange" value="${esc(S.exchange)}"></div>` : ''}
      <div class="wide"><label>タイムスケジュールの下に書くこと <small>（1行に1つ。Aコートの下）</small></label><textarea id="f-notes">${esc((S.notesAfter?.[0] || []).join('\n'))}</textarea></div>
      <div class="wide"><label>要項の「●その他」 <small>（1行に1つ。雨天の判断の時間・車の台数など）</small></label><textarea id="f-others" rows="5">${esc(othersText(S, doc).join('\n'))}</textarea></div>
      <div><label>連絡先の名前 <small>（例：山田 太郎）</small></label><input type="text" id="f-cname" value="${esc(S.contactName || '')}" placeholder="空なら「SPORT FC」だけ"></div>
      <div><label>連絡先の電話番号</label><input type="tel" id="f-ctel" value="${esc(S.contactTel || '')}" placeholder="090-0000-0000"></div>
      <p class="hint wide">連絡先は要項の2ページ目の下に「SPORT FC 代表 ○○　Tel …」と入ります。入れた名前と番号は、この端末の中にだけ保存されます。</p>
    </div>
  </section>

  <section class="card">
    <h2><span class="num">3</span>参加チーム</h2>
    <p class="hint">${S.format === 'two3' ? `上の3チームが「${esc(S.leagues[0])}」、下の3チームが「${esc(S.leagues[1])}」になります。` : '並び順で対戦の順番が決まります（これまでのSPORT CUPと同じ順番）。'}市町は要項の「参加チーム」に（ ）で入ります。空でもかまいません。</p>
    <p class="hint">「▼ 選ぶ」で、よく使うチームから選べます（選ぶと市町も入ります）。新しいチームは欄に打ちこむと、次から「▼ 選ぶ」に出ます。TMタブで入れた相手も出ます。</p>
    <table class="teams" id="teams"></table>
    <p class="teams-left" id="teams-left"></p>
    <div class="btn-row"><button class="btn btn-sub btn-small" id="btn-addteam">＋ チームを足す</button><button class="btn btn-sub btn-small" id="btn-clearteams">SPORT以外のチームを消す</button></div>
    <div class="share-box">
      <p class="hint">ほかのコーチに「あと何チームか」を知らせるときは、下のボタンで文を作って、LINEのグループに送ってください（入れた内容は、この端末の中にしか保存されないため）。</p>
      <div class="btn-row"><button class="btn btn-main btn-small" id="btn-shareteams">📤 LINEなどで送る</button><button class="btn btn-sub btn-small" id="btn-copyteams">📋 文をコピー</button></div>
    </div>
    <div id="teammgr">${teamManager()}</div>
  </section>

  <section class="card preview">
    <h2><span class="num">4</span>できあがりの確認</h2>
    <div id="preview"></div>
  </section>

  <section class="card">
    <h2><span class="num">5</span>書き出す</h2>
    <div id="files"></div>
  </section>`;
  renderTeams();
  update();
  bind();
}

function renderTeams() {
  const n = S.teams.length;
  $('#teams').innerHTML = S.teams.map((t, i) => `<tr>
    <td class="no">${i + 1}</td>
    ${S.format === 'two3' ? `<td class="lg">${i < 3 ? esc(S.leagues[0]) : i < 6 ? esc(S.leagues[1]) : '（使いません）'}</td>` : ''}
    <td class="tn">${teamField(`data-team="${i}"`, t, 'チーム名')}</td>
    <td class="city"><input type="text" data-city="${i}" value="${esc(S.cities[i] || '')}" placeholder="例：高槻市" aria-label="市町"></td>
    <td class="ops">
      <button class="btn btn-sub btn-small" data-up="${i}" ${i === 0 ? 'disabled' : ''} title="上へ">↑</button>
      <button class="btn btn-sub btn-small" data-down="${i}" ${i === n - 1 ? 'disabled' : ''} title="下へ">↓</button>
      <button class="btn btn-sub btn-small" data-del="${i}" title="消す">✕</button>
    </td></tr>`).join('');
}

/** 入力が変わったら、確認と書き出しの欄だけ描き直す */
const isUs = (t) => /SPORT/i.test(t);   // SPORT FC・SPORT FC X など（消さない）
/** 「決まっている ○チーム／あと ○チーム」（あと何チーム募集するかがわかるように） */
function showTeamsLeft() {
  const el = $('#teams-left'); if (!el) return;
  const filled = S.teams.filter((t) => t.trim()).length, empty = S.teams.length - filled;
  el.innerHTML = `決まっている：<b>${filled}チーム</b>（全部で${S.teams.length}チーム）　${empty ? `<span class="left">あと <b>${empty}チーム</b></span>` : '<span class="ok">全部そろっています</span>'}`;
}

/** ほかのコーチに送る文（2026年11月22日 本人の希望：あと何チームかを知らせる） */
const NL = String.fromCharCode(10);
function recruitText() {
  const wd = S.month && S.day ? '日月火水木金土'[new Date(S.year, S.month - 1, S.day).getDay()] : '';
  const head = [String(S.title || 'SPORT CUP').trim(), S.target ? `（${String(S.target).trim()}）` : ''].join('');
  const when = S.month && S.day ? `${S.month}月${S.day}日（${wd}）${S.open ? `　${S.open}〜${S.close || ''}` : ''}` : '日にち：未定';
  const filled = S.teams.map((t, i) => [t.trim(), (S.cities[i] || '').trim()]).filter(([t]) => t);
  const left = S.teams.length - filled.length;
  return [
    `【${head}】`,
    when,
    ...(S.place ? [`場所：${String(S.place).trim()}`] : []),
    '',
    `決まっている：${filled.length}チーム（全部で${S.teams.length}チーム）`,
    ...filled.map(([t, c]) => `・${t}${c ? `（${c}）` : ''}`),
    '',
    left ? `★あと${left}チーム募集中です` : '★全チームそろいました',
  ].join(NL).trim();
}
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = Object.assign(document.createElement('textarea'), { value: text });
    document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
  }
  toast(msg);
}

function update() {
  save();
  showTeamsLeft();
  const problems = check();
  const ready = !problems.length;
  let html = problems.length ? `<div class="notice">${problems.map(esc).join('<br>')}</div>` : '';
  if (ready) {
    const p = prepare(S);
    if (p.schedule.leagues.length > 1 || p.teams.length <= 8) {
      p.schedule.leagues.forEach((lg) => {
        html += `${lg.name ? `<h3>${esc(lg.name)}</h3>` : '<h3>リーグ表</h3>'}<div class="scroll"><table class="sched"><tr><th></th>${lg.teams.map((t) => `<th>${esc(t)}</th>`).join('')}</tr>`
          + lg.teams.map((t, i) => `<tr><th>${esc(t)}</th>${lg.teams.map((_, j) => `<td class="${i === j ? 'diag' : ''}"></td>`).join('')}</tr>`).join('') + '</table></div>';
      });
    }
    p.schedule.courts.forEach((c, ci) => {
      html += `<h3>${esc(c.name ? `${c.name}（${p.timeText}）` : `（${p.timeText}）`)}</h3><div class="scroll"><table class="sched"><tr><th></th><th>タイムスケジュール</th><th colspan="3">対戦表</th><th>審判</th></tr>`
        + c.matches.map((m) => (m.note ? `<tr><td>${'①②③④⑤⑥⑦⑧⑨⑩'[m.no - 1]}</td><td colspan="4" class="note">${esc(m.note)}</td><td></td></tr>`
          : `<tr><td>${'①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮'[m.no - 1] || m.no}</td><td class="t">${m.from}～${m.to}</td><td>${esc(m.home)}</td><td>－</td><td>${esc(m.away)}</td><td>${esc(m.ref)}</td></tr>`)).join('')
        + '</table></div>' + (S.notesAfter?.[ci] || []).map((n) => `<p class="hint">${esc(n)}</p>`).join('');
    });
    const last = Math.max(...p.matches.map((m) => toMin(m.to)));
    if (S.close && last > toMin(S.close)) html += `<div class="notice">最後の試合の終わり（${toHM(last)}）が、要項の終わりの時間（${esc(S.close)}）より後になっています。</div>`;
  }
  $('#preview').innerHTML = html || '<p class="hint">チームを入れると、ここに表が出ます。</p>';
  renderFiles(ready);
}
const toMin = (s) => { const m = String(s).match(/(\d+):(\d+)/); return m ? +m[1] * 60 + +m[2] : 0; };
const toHM = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;

function check() {
  const out = [];
  const teams = S.teams.map((s) => s.trim()).filter(Boolean);
  if (!S.month) out.push('「日にち」を入れてください。');
  if (S.format === 'two3' && teams.length !== 6) out.push(`この形式は6チームです（いまは${teams.length}チーム）。`);
  if (S.format === 'rr' && (teams.length < 2 || teams.length > 8)) out.push(`総当たりは2〜8チームで作れます（いまは${teams.length}チーム）。`);
  const dup = teams.filter((t, i) => teams.indexOf(t) !== i);
  if (dup.length) out.push(`同じチーム名があります：${[...new Set(dup)].join('、')}（①②などをつけて分けてください）`);
  if (!/^\d{1,2}:\d{2}$/.test(S.start)) out.push('「1試合目の開始」は 9:50 のように入れてください。');
  return out;
}

function renderFiles(ready) {
  if (!ready) { $('#files').innerHTML = '<p class="hint">上の「できあがりの確認」に表が出たら、ここから書き出せます。</p>'; return; }
  const tag = fileTag(prepare(S));
  $('#files').innerHTML = `<div class="files">${PDF_FILES.map((f) => `<div class="file"><span class="ic">${f.ic}</span><span class="nm"><b>${esc(f.title)}</b><small>${esc(f.name || `${tag}.pdf`)}　${esc(f.sub)}</small></span>
      <button class="btn btn-sub btn-small" data-dl="${f.key}">ダウンロード</button></div>`).join('')}</div>
  <div class="btn-row">
    <button class="btn btn-main btn-big" id="btn-all">⬇ 全部を1つのPDFにする</button>
    <button class="btn btn-sub" id="btn-zip">5つのPDFをまとめてダウンロード（ZIP）</button>
  </div>
  <p class="hint">すべてPDFです。スマホでもパソコンでも、同じ見た目で開けて、そのまま印刷できます。<br>
  PDFは文字を直せないので、直したいときは上の入力を直して、もう一度ダウンロードしてください。</p>`;
  $('#files').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const keys = b.dataset.dl ? [b.dataset.dl] : undefined;
    if (!keys && !['btn-all', 'btn-zip'].includes(b.id)) return;
    const files = await safeBuild(b, keys, { together: b.id === 'btn-all' }); if (!files) return;
    if (b.id === 'btn-zip') download(`${tag}.zip`, await writeZip(files));
    else { const [name, bytes] = Object.entries(files)[0]; download(name, bytes); }
  };
}

/** PDFを作る（数秒かかるので、ボタンに「作っています」と出す） */
async function safeBuild(btn, keys, opt) {
  const label = btn.textContent;
  document.querySelectorAll('#files button').forEach((x) => { x.disabled = true; });
  btn.textContent = '作っています…';
  try { return await buildCupPdfs(S, doc, keys, opt); } catch (err) { console.error(err); toast('作れませんでした：' + err.message); return null; } finally {
    btn.textContent = label;
    document.querySelectorAll('#files button').forEach((x) => { x.disabled = false; });
  }
}

function download(name, bytes) {
  const types = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', zip: 'application/zip', jpg: 'image/jpeg', pdf: 'application/pdf' };
  const url = URL.createObjectURL(new Blob([bytes], { type: types[name.split('.').pop()] }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast(`${name} をダウンロードしました`);
}

// ---------- 入力 ----------
function bind() {
  const pick = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    $('#youkou-msg').innerHTML = '<div class="notice">読み取っています…</div>';
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      // このアプリで作ったPDF → しまってある入れた内容をそのままもどす
      const saved = pdfData(bytes);
      if (saved && saved.app === 'sport-ai' && saved.kind === 'cup' && saved.state) {
        S = { ...newState(saved.state.grade || 'U12'), ...saved.state };
        doc = saved.doc || null;
        save();
        render();
        $('#youkou-msg').innerHTML = `<div class="notice"><span class="ok">このアプリで作ったPDFから、入れた内容をもどしました。</span>${esc(S.title || '')}${S.month ? `（${S.month}月${S.day}日）` : ''}<br>
          チーム名・日にち・連絡先などが、PDFを作ったときのままになっています。</div>`;
        e.target.value = '';
        return;
      }
      const y = await readYoukou(bytes);
      doc = docOf(y, f.name);
      const keepTeams = S.teams.some((t) => t.trim());
      const t = fromYoukou(y);
      const n = t.format === 'two3' ? 6 : (y.teamCount || 4);
      S = { ...S, ...t, year: S.year || new Date().getFullYear(), useExchange: true,
        teams: keepTeams ? S.teams : padTo(t.teams, n), cities: keepTeams ? S.cities : t.cities, players: '', others: null,
        fee: y.fee || S.fee || STD_FEE };
      // 連絡先は、まだ入れていないときだけ要項から入れる
      if (y.contact && !S.contactName && !S.contactTel) { S.contactName = y.contact.name; S.contactTel = y.contact.tel; }
      if (y.month) S.year = guessYear(y.month);
      render();
      const got = [y.grade && `学年 ${y.grade}`, y.month && `日にち ${y.month}月${y.day}日`, y.place && '場所', y.half && `競技時間 ${y.half}-${y.brk}-${y.half}`, y.format && FORMATS[y.format].split('（')[0]].filter(Boolean);
      $('#youkou-msg').innerHTML = `<div class="notice"><span class="ok">${y.kind === 'pdf' ? 'PDF' : 'Word'}の要項を読み取りました：</span>${esc(got.join('・')) || '（日時などは読み取れませんでした。下に入れてください）'}<br>
        日にちは要項の中身から入れています。<b>まちがっていないか確かめてください</b>（前の大会の要項を使い回したとき、日付が古いままのことがあります）。</div>`;
    } catch (err) {
      $('#youkou-msg').innerHTML = `<div class="notice err">読み取れませんでした：${esc(err.message)}</div>`;
    }
    e.target.value = '';
  };
  $('#f-youkou-docx').onchange = pick;
  $('#f-youkou-pdf').onchange = pick;
  $('#btn-unload')?.addEventListener('click', () => { doc = null; S.others = null; save(); render(); });

  $('#f-grade').onchange = (e) => {
    const d = defaultsFor(e.target.value);
    const teams = S.teams;
    S = { ...S, ...d, ...notesOf(d), teams: padTo(teams.filter((x) => x.trim()), d.format === 'two3' ? 6 : Math.max(4, teams.filter((x) => x.trim()).length)), cities: S.cities, place: S.place || d.place };
    render();
  };
  $('#f-format').onchange = (e) => {
    S.format = e.target.value;
    S.courts = S.format === 'two3' ? 2 : 1;
    S.gap = S.format === 'two3' ? 10 : 5;
    S.finalsGap = S.format === 'two3' ? FINALS_GAP : S.gap;
    S.start = S.format === 'two3' ? '9:50' : '9:40';
    Object.assign(S, notesOf(S));
    if (S.format === 'two3') S.teams = padTo(S.teams, 6);
    render();
  };
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener('input', (e) => { fn(e.target); update(); }); };
  on('#f-title', (el) => { S.title = el.value; });
  on('#f-date', (el) => { const m = el.value.match(/(\d+)-(\d+)-(\d+)/); if (m) { S.year = +m[1]; S.month = +m[2]; S.day = +m[3]; } else { S.month = null; } });
  on('#f-open', (el) => { S.open = normTime(el.value); });
  on('#f-close', (el) => { S.close = normTime(el.value); if (S.format === 'two3') { S.exchange = S.exchange.replace(/～[\d:]+$/, `～${S.close}`); const x = $('#f-exchange'); if (x) x.value = S.exchange; } });
  on('#f-place', (el) => { S.place = el.value; });
  on('#f-target', (el) => { S.target = el.value; });
  on('#f-fee', (el) => { S.fee = el.value; });
  on('#f-others', (el) => { S.others = el.value.split('\n').map((s) => s.trim()).filter(Boolean); });
  on('#f-cname', (el) => { S.contactName = el.value; });
  on('#f-ctel', (el) => { S.contactTel = el.value; });
  on('#f-half', (el) => { S.half = +el.value || 0; $('#half2').textContent = S.half; S.matchMin = slotOf(S.half, S.brk); $('#f-match').value = S.matchMin; });
  on('#f-brk', (el) => { S.brk = +el.value || 0; S.matchMin = slotOf(S.half, S.brk); $('#f-match').value = S.matchMin; });
  on('#f-courts', (el) => { S.courts = +el.value; });
  on('#f-lg1', (el) => { S.leagues = [el.value, S.leagues[1]]; renderTeams(); });
  on('#f-lg2', (el) => { S.leagues = [S.leagues[0], el.value]; renderTeams(); });
  on('#f-start', (el) => { S.start = normTime(el.value); });
  ['#f-open', '#f-close', '#f-start'].forEach((id) => timeField($(id)));
  on('#f-match', (el) => { S.matchMin = +el.value || 0; });
  on('#f-gap', (el) => { S.gap = +el.value || 0; });
  on('#f-fgap', (el) => { S.finalsGap = +el.value || 0; });
  on('#f-exchange', (el) => { S.exchange = el.value; });
  on('#f-notes', (el) => { S.notesAfter = [el.value.split('\n').map((s) => s.trim()).filter(Boolean), []]; });
  $('#f-players').addEventListener('change', (e) => { S.players = e.target.value ? Number(e.target.value) : ''; update(); });
  $('#f-ref')?.addEventListener('change', (e) => { S.finalsRef = e.target.checked; update(); });
  $('#f-ex')?.addEventListener('change', (e) => { S.useExchange = e.target.checked; update(); });

  $('#teams').addEventListener('input', (e) => {
    const t = e.target.dataset.team, c = e.target.dataset.city;
    if (t != null) S.teams[+t] = e.target.value;
    if (c != null) S.cities[+c] = e.target.value;
    update();
  });
  // 欄から出たとき（▼で選んだときも）：チームを覚える。市町が空なら、前に覚えた市町を入れる
  const showTeams = () => { refreshPickers($('#teams')); const open = $('#teammgr details')?.open; $('#teammgr').innerHTML = teamManager(); if (open) $('#teammgr details').open = true; };
  $('#teams').addEventListener('change', (e) => {
    const t = e.target.dataset.team, c = e.target.dataset.city;
    if (t != null) {
      const i = +t, name = S.teams[i].trim();
      if (name && !(S.cities[i] || '').trim() && cityOf(name)) {
        S.cities[i] = cityOf(name);
        const ce = $(`[data-city="${i}"]`); if (ce) ce.value = S.cities[i];
        update();
      }
      rememberTeam(name, (S.cities[i] || '').trim() || undefined, { use: true });
    }
    if (c != null && (S.teams[+c] || '').trim()) rememberTeam(S.teams[+c], S.cities[+c] || '');
    showTeams();
  });
  bindTeamManager($('#teammgr'), showTeams);
  bindPickers($('#teams'));
  $('#teams').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const swap = (i, j) => { [S.teams[i], S.teams[j]] = [S.teams[j], S.teams[i]]; [S.cities[i], S.cities[j]] = [S.cities[j], S.cities[i]]; };
    if (b.dataset.up) swap(+b.dataset.up, +b.dataset.up - 1);
    if (b.dataset.down) swap(+b.dataset.down, +b.dataset.down + 1);
    if (b.dataset.del) { S.teams.splice(+b.dataset.del, 1); S.cities.splice(+b.dataset.del, 1); }
    renderTeams(); update();
  });
  // SPORT以外のチームを消す（2026年11月22日 本人の希望）。並び・チームの数・SPORTの場所はそのまま。市町も消す
  $('#btn-clearteams').onclick = () => {
    const n = S.teams.filter((t) => t.trim() && !isUs(t)).length;
    if (!n) { toast('消すチームはありません'); return; }
    if (!confirm(`SPORT以外の ${n}チーム（名前と市町）を消します。よろしいですか？`)) return;
    S.teams.forEach((t, i) => { if (!isUs(t)) { S.teams[i] = ''; S.cities[i] = ''; } });
    renderTeams(); update();
    toast(`${n}チームを消しました。「▼ 選ぶ」から選びなおせます`);
  };
  // あと何チームかをLINEなどで送る（スマホは共有の画面、パソコンなど共有できないときはコピー）
  $('#btn-shareteams').onclick = async () => {
    const text = recruitText();
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    copyText(text, '文をコピーしました。LINEに貼りつけて送ってください');
  };
  $('#btn-copyteams').onclick = () => copyText(recruitText(), '文をコピーしました。LINEに貼りつけて送ってください');
  $('#btn-addteam').onclick = () => { S.teams.push(''); renderTeams(); update(); $(`[data-team="${S.teams.length - 1}"]`).focus(); };
}

const padTo = (arr, n) => { const a = arr.slice(0, Math.max(n, arr.length)); while (a.length < n) a.push(''); return a; };
/** 月だけわかるとき：今日から見て次に来るその月の年 */
function guessYear(month) {
  const now = new Date();
  return month < now.getMonth() + 1 - 1 ? now.getFullYear() + 1 : now.getFullYear();
}

let tt;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2500); }

// ---------- タブ ----------
async function showTab(name) {
  document.querySelectorAll('#tabs [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  { const n = $('#tabs'), b = n.querySelector('.active'); if (b) n.scrollLeft = b.offsetLeft - n.offsetLeft - (n.clientWidth - b.offsetWidth) / 2; }   // 選んだタブを、横の列の見える所に出す
  if (name !== 'home') { try { localStorage.setItem(KEY + ':tab', name); } catch { /* なし */ } }
  // 2026-12-18 スマホがページを読み直しても、いまのタブにもどれるように（10分以内なら）
  try { sessionStorage.setItem(KEY + ':now', JSON.stringify({ name, at: Date.now() })); } catch { /* なし */ }
  window.scrollTo(0, 0);
  document.body.classList.toggle('is-home', name === 'home');
  document.body.classList.toggle('is-yodoiko', name === 'yodoiko');
  // スマホの上の帯（時計のところ）の色：トップは空色、ほかは今までの紫
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#7cc8ff');
  try {
    if (name === 'tm') {
      const { renderTM } = await import('./tm.js');
      renderTM($('#app'), { toast, download });
    } else if (name === 'invite') {
      const { renderInvite } = await import('./invite.js');
      renderInvite($('#app'), { toast, download });
    } else if (name === 'insta') {
      const { renderInsta } = await import('./insta.js');
      renderInsta($('#app'), { toast, download });
    } else if (name === 'kaikei') {
      const { renderKaikei } = await import('./kaikei.js');
      renderKaikei($('#app'), { toast, download });
    } else if (name === 'nittei') {
      const { renderNittei } = await import('./nittei.js');
      renderNittei($('#app'), { toast, download });
    } else if (name === 'yodoiko') {
      renderYodoiko();
    } else if (name === 'home') {
      renderHome();
    } else {
      render();
    }
    try { sessionStorage.removeItem(KEY + ':retry'); } catch { /* なし */ }
  } catch (err) {
    tabFailed(name, err);
  }
}

/**
 * タブの画面を作れなかったとき。アプリを公開し直した直後は、スマホに残った古いファイルと新しいファイルが
 * 混ざって読み込めないことがある。自動で1回だけ読み直し、それでもだめなら白紙にせず案内を出す。
 */
function tabFailed(name, err) {
  console.error(err);
  let retried = true;   // 記録できない環境では、読み直しをくり返さないよう自動では読み直さない
  try {
    retried = sessionStorage.getItem(KEY + ':retry') === name;
    if (!retried) sessionStorage.setItem(KEY + ':retry', name);
  } catch { /* なし */ }
  if (!retried) { location.reload(); return; }
  $('#app').innerHTML = `<section class="card">
    <h2>この画面を開けませんでした</h2>
    <p>アプリを新しくした直後は、スマホに古いファイルが残っていて開けないことがあります。入力した内容は消えていません。</p>
    <p>少し待ってから「もう一度読み込む」を押してください。直らないときは、ブラウザのこのタブを閉じて開き直してください。</p>
    <div class="btn-row"><button class="btn btn-main btn-big" id="btn-retry">もう一度読み込む</button></div>
    <p class="hint">${esc(err?.message || err)}</p>
  </section>`;
  $('#btn-retry').addEventListener('click', () => location.reload());
}
/** よどいこ係（担当用）：yodoiko/ の画面を、タブの中にそのまま出す（2026-12-25 本人「事務局にタブを追加して」）。画面の残りの高さいっぱいに広げ、中だけが動く */
let ykOpen = '';   // トップの知らせからひらくときの、画面と月（?p=wins&m=2027-02）
function renderYodoiko() {
  $('#app').innerHTML = '<iframe class="yk-frame" src="yodoiko/index.html' + esc(ykOpen) + '" title="よどいこ係" allow="clipboard-write"></iframe>';
  ykOpen = '';
  const f = $('.yk-frame');
  const fit = () => { if (!f.isConnected) { removeEventListener('resize', fit); return; } f.style.height = Math.max(420, innerHeight - f.getBoundingClientRect().top - scrollY) + 'px'; };
  fit(); addEventListener('resize', fit);
}
// ---------- トップページ ----------
const ICONS = {
  cup: '<path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8"/>',
  tm: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5l3.6 2.6-1.4 4.2H9.8l-1.4-4.2z"/><path d="M12 3.5v4M15.6 10.1l4-1.3M14.2 14.3l2.4 3.4M9.8 14.3l-2.4 3.4M8.4 10.1l-4-1.3"/>',
  invite: '<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M7 10h10M7 13.5h6"/>',
  insta: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17" cy="7" r=".6" fill="currentColor"/>',
  kaikei: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/><path d="M16 3.5l-9 2.5"/>',
  nittei: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h2M12 14h2M16 14h.01M8 17h2M12 17h2"/>',
  yodoiko: '<path d="M3 19V6h18v13"/><path d="M3 10h18M3 14.5h18M7.5 6v13M12 6v13M16.5 6v13"/>',
};
const MENU = [
  { tab: 'cup', en: 'TOURNAMENT', name: '大会（SPORT CUP）', desc: '要項・リーグ表・タイムスケジュール・掲示用・優秀選手賞・審判カードを、まとめてPDFに。' },
  { tab: 'tm', en: 'TRAINING MATCH', name: 'TM（練習試合）', desc: '相手・日にち・会場を入れるだけで、TMのお知らせがPDFで完成。' },
  { tab: 'invite', en: 'INVITATION', name: 'お誘い（LINE）', desc: '大会・TMのお誘いの文を、日にちや学年を選ぶだけで。たくさんの相手にLINEで送る。' },
  { tab: 'insta', en: 'INSTAGRAM', name: 'Instagram', desc: 'AI社員が作るインスタの下書き。自分で1本作ることもできる。' },
  { tab: 'kaikei', en: 'ACCOUNTING', name: '会計', desc: '立替の入力と、返金の一覧・チェック。' },
  { tab: 'nittei', en: 'SCHEDULE', name: '日程', desc: '日にちを選んで「いつものセット」を押すだけで、Googleカレンダーに練習の予定が入る。' },
  { tab: 'yodoiko', en: 'GROUND', name: 'よどいこ係', desc: '抽選の振り分け、届いた当選をグラウンドの表へ、返金の回数まで。' },
];
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
function renderHome() {
  let last = '';
  try { last = localStorage.getItem(KEY + ':tab') || ''; } catch { /* なし */ }
  const lastItem = MENU.find((m) => m.tab === last);
  const now = new Date();
  const h = now.getHours();
  const hello = h < 5 ? 'おつかれさまです' : h < 11 ? 'おはようございます' : h < 18 ? 'こんにちは' : 'おつかれさまです';
  const dd = (n) => String(n).padStart(2, '0');
  const tick = ['SPORT FC', 'SHIMAMOTO', 'ENJOY FOOTBALL', 'SINCE 2015', 'OFFICE WORKS', 'PLAY TOGETHER'];
  const tickRow = tick.map((t) => `<span>${t}</span><i>✦</i>`).join('');
  $('#app').innerHTML = `
  <section class="hx">
    <svg class="hx-pitch" viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g fill="none" stroke="currentColor" stroke-width="2">
        <rect x="40" y="30" width="720" height="460"/>
        <line x1="400" y1="30" x2="400" y2="490"/>
        <circle cx="400" cy="260" r="78"/>
        <circle cx="400" cy="260" r="4" fill="currentColor"/>
        <rect x="40" y="150" width="110" height="220"/><rect x="40" y="205" width="40" height="110"/>
        <rect x="650" y="150" width="110" height="220"/><rect x="720" y="205" width="40" height="110"/>
        <path d="M150 215a50 50 0 0 1 0 90M650 215a50 50 0 0 0 0 90"/>
      </g>
    </svg>
    <div class="hx-sun"></div>
    <div class="hx-cloud c1"></div><div class="hx-cloud c2"></div><div class="hx-cloud c3"></div>
    <div class="hx-slash"></div>
    <div class="hx-turf"></div>
    <div class="wrap hx-inner">
      <div class="hx-copy">
        <div class="hx-meta"><span class="hx-chip">TODAY</span><span class="hx-date">${dd(now.getMonth() + 1)}.${dd(now.getDate())}</span><span class="hx-dow">${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][now.getDay()]}</span></div>
        <h2 class="hx-title"><span class="l1">KICK OFF</span><span class="l2">YOUR</span><span class="l3">OFFICE<b>.</b></span></h2>
        <p class="hx-lead">${hello}。<br>今日はなにをしますか？</p>
        ${lastItem
          ? `<button class="hx-cta" data-go="${lastItem.tab}"><small>CONTINUE</small><span>前回のつづき：${esc(lastItem.name)}</span><em>→</em></button>`
          : `<button class="hx-cta" data-go="cup"><small>START</small><span>大会の準備からはじめる</span><em>→</em></button>`}
      </div>
      <div class="hx-art">
        <div class="hx-ring"></div>
        <img src="img/sporton.png" alt="スポルトン">
      </div>
    </div>
  </section>

  <div class="tk" aria-hidden="true"><div class="tk-row">${tickRow}${tickRow}</div></div>

  <section class="wrap cs-wrap" id="cs" hidden></section>

  <section class="wrap mx-wrap">
    <div class="sec-head"><span class="sec-en">MENU</span><span class="sec-ja">きょうの仕事をえらぶ</span><span class="sec-line"></span></div>
    <div class="mx-grid">
      ${MENU.map((m, i) => `
      <button class="mx" data-go="${m.tab}" style="--d:${i * 70}ms">
        <span class="mx-no">0${i + 1}</span>
        <span class="mx-ic">${icon(m.tab)}</span>
        <span class="mx-en">${m.en}</span>
        <span class="mx-ja">${esc(m.name)}</span>
        <span class="mx-desc">${esc(m.desc)}</span>
        <span class="mx-go">OPEN<i></i></span>
      </button>`).join('')}
    </div>
  </section>

  <section class="wrap ab">
    <div class="sec-head"><span class="sec-en">ABOUT</span><span class="sec-ja">このアプリについて</span><span class="sec-line"></span></div>
    <div class="ab-grid">
      <div class="ab-item"><b>LOCAL</b><p>入力した内容は、この端末（このブラウザ）の中にだけ保存されます。</p></div>
      <div class="ab-item"><b>OFFLINE</b><p>大会・TM・Instagramは、インターネットに送らずにこの中で作ります。</p></div>
      <div class="ab-item"><b>HOME</b><p>上の「SPORT FC」のロゴを押すと、いつでもこのページにもどれます。</p></div>
    </div>
    <p class="ft">SPORT FC SHIMAMOTO ／ AI事務局</p>
  </section>`;
  $('#app').querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.go)));
  loadSecretary();
}

// ---------- Club Secretary（PCのAI社員）のお知らせ ----------
// 2026年11月28日 本人の希望：SPORT CUPの要項を体育協会へ出す2か月前までに、アプリのトップで知らせる。
// お知らせの置き場所はインスタの下書きと同じGoogleの側（gas/insta/Code.gs）。合言葉もInstagramタブで入れたものを使う。
async function loadSecretary(list) {
  const box = $('#cs');
  if (!box) return;
  let api;
  try { api = await import('./lib/insta-api.js'); } catch { return; }
  if (!api.savedPass()) return;   // 合言葉を入れていない端末（コーチなど）には出さない
  if (!list) {
    try { list = (await api.instaApi({ action: 'notices' })).notices || []; } catch { return; }
  }
  if (!$('#cs')) return;   // 待っているあいだに別のタブへ移った
  const open = list.filter((n) => !n.done);
  box.hidden = false;
  box.innerHTML = `
    <div class="sec-head"><span class="sec-en">CLUB SECRETARY</span><span class="sec-ja">今日やること</span><span class="sec-line"></span></div>
    ${open.length ? `<div class="cs-list">${open.map((n) => `
      <div class="cs-item cs-${esc(n.level || 'normal')}">
        <div class="cs-body">
          ${n.level === 'late' ? '<span class="cs-tag">しめきりすぎ</span>' : n.level === 'soon' ? '<span class="cs-tag">もうすぐ</span>' : ''}
          <b>${esc(n.title)}</b>
          <p>${esc(n.body)}</p>
        </div>
        ${String(n.id).startsWith('tm?') ? `<button class="btn btn-main cs-tm" data-id="${esc(n.id)}">TMタブで見る</button>` : ''}
        ${String(n.id).startsWith('yodoiko?') ? `<button class="btn btn-main cs-yk" data-id="${esc(n.id)}">よどいこ係をひらく</button>` : ''}
        ${n.button ? `<button class="btn ${/^(tm|yodoiko)\?/.test(n.id) ? 'btn-sub' : 'btn-main'} cs-done" data-id="${esc(n.id)}">${esc(n.button)}</button>` : ''}
      </div>`).join('')}</div>`
      : '<p class="cs-none">いま、やることはありません。</p>'}`;
  // TMのタイムスケジュール：お知らせの id（「tm?d=…&g=…&vs=…」）の中身を TMタブに入れてひらく（2026年11月28日 本人「確認作業だけをわたしが」）
  box.querySelectorAll('.cs-tm').forEach((b) => b.addEventListener('click', async () => {
    try {
      const { tmFromMatch } = await import('./lib/tm.js');
      const q = new URLSearchParams(b.dataset.id.slice(3));
      const KEY = 'sport-ai:tm:v1';
      let old = {};
      try { old = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* なし */ }
      const t = tmFromMatch({ date: q.get('d'), grade: q.get('g'), vs: q.get('vs'), open: q.get('a'), close: q.get('b'), start: q.get('s'), place: q.get('p'), players: q.get('n'), holiday: q.get('h') === '1' }, old);
      localStorage.setItem(KEY, JSON.stringify(t));
      showTab('tm');
      toast('AI社員が入れました。中身を確かめて、いちばん下の「ダウンロード」でPDFにしてください');
    } catch (err) {
      toast('ひらけませんでした：' + err.message);
    }
  }));
  // よどいこ：お知らせの id（「yodoiko?p=wins&m=2027-02」）の画面と月をひらく（2026年12月26日 本人）
  box.querySelectorAll('.cs-yk').forEach((b) => b.addEventListener('click', () => { ykOpen = b.dataset.id.slice(7); showTab('yodoiko'); }));
  box.querySelectorAll('.cs-done').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const out = await api.instaApi({ action: 'noticeDone', id: b.dataset.id });
      toast(/^(tm|yodoiko)\?/.test(b.dataset.id) ? 'おつかれさまです' : 'おつかれさまです。予定表に「済」と書いておきます');
      loadSecretary(out.notices || []);
    } catch (err) {
      b.disabled = false;
      toast(err.message);
    }
  }));
}

$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b && !b.disabled) showTab(b.dataset.tab); });
document.querySelector('.home-link').addEventListener('click', (e) => { e.preventDefault(); showTab('home'); });

migrateOldYoukou();
showTab((() => {
  try {
    const t = JSON.parse(sessionStorage.getItem(KEY + ':now') || 'null');
    return t && Date.now() - t.at < 600000 && document.querySelector(`#tabs [data-tab="${t.name}"]`) ? t.name : 'home';
  } catch { return 'home'; }
})());
