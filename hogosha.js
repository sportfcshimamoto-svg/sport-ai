// SPORT AI事務局：保護者へ連絡（LINE）タブ（2026年12月16日 本人の希望「代表だけが見れるように」）
// タブを出すのは、Instagramタブの合言葉が入っている端末だけ（app.js の canSee）。
// 入力はこの端末の中にだけ保存する。送るのは本人がLINEで。
import { GRADES, PLACES, KINDS, WHATS, REASONS, TRIALS, TIMES, LASTS, GO_WHYS, WAIT_WHYS, TEMPLATES, DEFAULT_GREET, DEFAULT_CLOSE, newState, messageText, problems } from './lib/hogosha.js';
import { fromWords, itemsFromWords, claudePrompt } from './lib/hogosha-words.js';
import { timeField } from './lib/time-input.js';

const KEY = 'sport-ai:hogosha:v1';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };

async function copyText(text, ui, msg = '文をコピーしました。LINEに貼りつけて送ってください') {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = Object.assign(document.createElement('textarea'), { value: text });
    document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
  }
  ui.toast(msg);
}

/** root: 描く場所, ui: { toast } */
export function renderHogosha(root, ui) {
  const S = { ...newState(), greet: DEFAULT_GREET, close: DEFAULT_CLOSE, ...(readJSON(KEY) || {}) };
  if (!KINDS.some((k) => k.id === S.kind)) S.kind = KINDS[0].id;
  const $ = (s) => root.querySelector(s);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* 保存できなくても使える */ } };

  const text = (f, label, ph = '', list = '') => `<div><label for="hg-${f}">${label}</label><input type="text" id="hg-${f}" data-f="${f}" value="${esc(S[f])}" placeholder="${esc(ph)}"${list ? ` list="${list}"` : ''}></div>`;
  const date = (f, label) => `<div><label for="hg-${f}">${label}</label><input type="date" id="hg-${f}" data-f="${f}" value="${esc(S[f])}"></div>`;
  const select = (f, label, items, blank) => `<div><label for="hg-${f}">${label}</label><select id="hg-${f}" data-f="${f}">${blank ? `<option value="">${blank}</option>` : ''}${items.map((x) => `<option${x === S[f] ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`;
  const optional = '<small>（空なら書かない）</small>';
  const FIELD = {
    what: () => select('what', 'なにの', WHATS),
    date: () => date('date', S.kind === 'join' ? 'いつから' : '日にち'),
    names: () => text('names', '入団する人 <small>（「、」で区切る。「さん」は自動でつきます）</small>', '例：山田、鈴木'),
    joinGrade: () => select('joinGrade', '学年', GRADES),
    open: () => `<div class="wide">${text('open', `はじめのひとこと ${optional}`).slice(5)}`,
    thanks: () => `<div class="wide"><label for="hg-thanks">お礼 ${optional}</label><textarea id="hg-thanks" data-f="thanks" rows="3">${esc(S.thanks)}</textarea></div>`,
    photo: () => select('photo', '写真のお願い（Instagram用）', TRIALS),
    scene: () => text('scene', '撮ってほしいところ', '例：プレーしているところ'),
    cheer: () => `<div class="wide"><label for="hg-cheer">しめのひとこと ${optional}</label><textarea id="hg-cheer" data-f="cheer" rows="2">${esc(S.cheer)}</textarea></div>`,
    go: () => text('go', `予定どおりの学年 ${optional}`, '例：5年生'),
    goWhy: () => select('goWhy', '予定どおりのわけ', GO_WHYS),
    wait: () => text('wait', `連絡待ちの試合の学年 ${optional}`, '例：4年生'),
    waitWhy: () => select('waitWhy', '連絡待ちのひとこと', WAIT_WHYS),
    count: () => select('count', '人数', ['1', '2', '3', '4', '5', '6']),
    times: () => select('times', '何回目', TIMES),
    lastWhen: () => (S.times === TIMES[0] ? '' : select('lastWhen', '前に来たのは', LASTS)),
    trial: () => select('trial', '「先日〜体験に来てくれた」', TRIALS),
    reason: () => select('reason', 'わけ', REASONS, '書かない'),
    meet: () => `<div><label>集合 ${optional}</label><input type="text" data-f="meet" data-tf value="${esc(S.meet)}"></div>`,
    time: () => `<div class="wide"><label>${S.kind === 'change' ? '変わったあとの時間' : '時間'} ${optional}</label><div class="inline"><input type="text" data-f="from" data-tf value="${esc(S.from)}">〜<input type="text" data-f="to" data-tf value="${esc(S.to)}"></div></div>`,
    place: () => text('place', `${S.kind === 'change' ? '変わったあとの場所' : '場所'} ${optional}`, '選ぶか、入力', 'hg-places'),
    bring: () => text('bring', `持ち物 ${optional}`, '例：ユニフォーム、飲み物'),
    reply: () => date('reply', `返事のしめきり ${optional}`),
    items: () => `<div class="wide">${S.items.map((t, i) => `<div class="hg-item"><label for="hg-item-${i}">お知らせ ${i + 1}</label>${S.items.length > 1 ? `<button type="button" class="btn btn-sub btn-small" data-delitem="${i}">✕ 消す</button>` : ''}<textarea id="hg-item-${i}" data-item="${i}" rows="7" placeholder="キーワードでも、文でも。例：ビブス 返却 日曜まで">${esc(t)}</textarea><button type="button" class="btn btn-sub btn-small" data-makeitem="${i}">✨ キーワードを文にする</button></div>`).join('')}
      <p class="hint">2つ以上あれば、①②…と番号がつきます。型の「〇」は書きかえてください。</p>
      <div class="btn-row">${TEMPLATES.map((t) => `<button type="button" class="btn btn-sub btn-small" data-additem="${t.id}">${t.label}</button>`).join('')}</div></div>`,
  };

  root.innerHTML = `<div class="hg">
  <section class="card">
    <h2><span class="num">✨</span>キーワードでつくる</h2>
    <p class="hint">🔒 このタブは、Instagramタブの合言葉を入れた端末にだけ出ています。</p>
    <textarea id="hg-words" rows="3" aria-label="キーワード" placeholder="例：今日 雨 中止 5年は大会で予定通り"></textarea>
    <div class="btn-row"><button class="btn btn-main btn-big" id="hg-make">✨ 文をつくる</button></div>
    <details><summary>入れ方の例</summary>
      <ul class="hint">
        <li>土曜 体験 5年 2人 2回目</li>
        <li>入団 5年 山田、鈴木 12/26から 体験</li>
        <li>日曜 3年 TM 8時半集合 9-12時 緑地 持ち物 水筒</li>
        <li>明日 練習 場所変更 三小 10-12時</li>
        <li>土曜 1年 休み コーチ少ない サポーター協力</li>
        <li>ビブス 洗って返す 日曜まで</li>
        <li>2つ以上は、行をかえて入れると①②になります</li>
      </ul></details>
    <details id="hg-ai"><summary>こみ入ったお知らせは、Claudeに書いてもらう</summary>
      <p class="hint">上にキーワードを入れて押すと、たのむ文がコピーされて Claude がひらきます。貼りつけて送ると文ができるので、それをLINEへ。パソコンは動いていなくて大丈夫です。</p>
      <div class="btn-row"><a class="btn btn-sub" id="hg-claude" href="https://claude.ai/new" target="_blank" rel="noopener">🤖 コピーして Claude をひらく</a></div></details>
  </section>
  <section class="card">
    <h2><span class="num">1</span>なにのお知らせですか</h2>
    <div class="kk-views" id="hg-kinds"></div>
    <div id="hg-to"><label>だれに <small>（選ばなければ書かない）</small></label>
    <div class="kk-views" id="hg-grades"></div></div>
  </section>
  <section class="card">
    <h2><span class="num">2</span>中身</h2>
    <div class="grid" id="hg-fields"></div>
    <datalist id="hg-places">${PLACES.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
    <label for="hg-memo">つけたすこと <small>（なくてよい）</small></label>
    <textarea id="hg-memo" data-f="memo" rows="3">${esc(S.memo)}</textarea>
    <details><summary>あいさつ・結びを変える</summary>
      <label for="hg-greet">はじめのあいさつ <small>（空なら書かない）</small></label><input type="text" id="hg-greet" data-f="greet" value="${esc(S.greet)}">
      <label for="hg-close">結び</label><input type="text" id="hg-close" data-f="close" value="${esc(S.close)}">
    </details>
    <div class="btn-row"><button class="btn btn-sub btn-small" id="hg-clear">入力を消して1から</button></div>
  </section>
  <section class="card" id="hg-done">
    <h2><span class="num">3</span>できあがり</h2>
    <pre class="inv-out" id="hg-out"></pre>
    <div class="notice" id="hg-note" hidden></div>
    <div class="notice" id="hg-warn" hidden></div>
    <div class="btn-row"><button class="btn btn-main btn-big" id="hg-share">📤 LINEなどで送る</button><button class="btn btn-sub" id="hg-copy">📋 文をコピー</button></div>
    <p class="hint">スマホでは「LINEなどで送る」でLINEを選び、送りたいグループを選んでください。パソコンでは「文をコピー」してLINEに貼りつけてください。</p>
  </section></div>`;

  function update() {
    save();
    $('#hg-out').textContent = messageText(S);
    const p = problems(S);
    $('#hg-warn').hidden = !p.length;
    $('#hg-warn').textContent = p.join(' ');
  }
  function drawButtons() {
    $('#hg-to').hidden = !!KINDS.find((k) => k.id === S.kind).plain;   // 宛て先を書かないお知らせ
    $('#hg-kinds').innerHTML = KINDS.map((k) => `<button type="button" data-kind="${k.id}" class="${k.id === S.kind ? 'active' : ''}" aria-pressed="${k.id === S.kind}">${k.label}</button>`).join('');
    $('#hg-grades').innerHTML = GRADES.map((g, i) => `<button type="button" data-grade="${i}" class="${S.grades.includes(i) ? 'active' : ''}" aria-pressed="${S.grades.includes(i)}">${g}</button>`).join('');
  }
  function drawFields() {
    $('#hg-fields').innerHTML = KINDS.find((k) => k.id === S.kind).fields.map((f) => FIELD[f]()).join('');
    $('#hg-fields').querySelectorAll('[data-tf]').forEach((el) => timeField(el, { blank: true }));
  }

  const box = root.firstElementChild;   // root はほかのタブと共用なので、受け口はこのタブの箱につける
  const onInput = (e) => {
    const i = e.target.dataset?.item;
    if (i != null) { S.items[+i] = e.target.value; update(); return; }
    const f = e.target.dataset?.f; if (!f) return; S[f] = e.target.value; if (f === 'from' || f === 'to') S.about = ''; if (f === 'times' && e.type === 'change') drawFields(); update();
  };
  box.addEventListener('input', onInput);
  box.addEventListener('change', onInput);
  box.addEventListener('click', (e) => {
    const k = e.target.closest('[data-kind]'), g = e.target.closest('[data-grade]');
    if (k) { S.kind = k.dataset.kind; drawFields(); }
    else if (g) { const n = +g.dataset.grade; S.grades = S.grades.includes(n) ? S.grades.filter((x) => x !== n) : [...S.grades, n]; }
    else if (e.target.closest('[data-additem]')) {
      const body = TEMPLATES.find((t) => t.id === e.target.closest('[data-additem]').dataset.additem).body;
      const last = S.items.length - 1;
      if (body && !S.items[last].trim()) S.items[last] = body; else S.items.push(body);   // 空の欄があれば、そこに入れる
      drawFields();
    } else if (e.target.closest('[data-makeitem]')) {
      const i = +e.target.closest('[data-makeitem]').dataset.makeitem;
      if (!S.items[i].trim()) { ui.toast('キーワードを入れてください'); return; }
      if (/⚫|[。！]\s*(?:\n|$)/.test(S.items[i])) { ui.toast('もう文になっています'); return; }   // できた文を読み直すとくずれる
      const r = itemsFromWords(S.items[i]);
      S.items.splice(i, 1, ...r.items);
      if (r.reply) S.reply = r.reply;
      drawFields(); note(r.notes); ui.toast('文にしました。下の「できあがり」を見てください');
    } else if (e.target.closest('[data-delitem]')) {
      const i = +e.target.closest('[data-delitem]').dataset.delitem;
      if (S.items[i].trim() && !confirm(`お知らせ ${i + 1} を消します。よろしいですか？`)) return;
      S.items.splice(i, 1); drawFields();
    } else return;
    drawButtons(); update();
  });
  const note = (list) => { $('#hg-note').hidden = !list.length; $('#hg-note').textContent = list.join(' '); };
  $('#hg-make').onclick = () => {
    const w = $('#hg-words').value.trim();
    if (!w) { ui.toast('キーワードを入れてください'); return; }
    const r = fromWords(w);
    Object.assign(S, r.state);   // あいさつ・結びはそのまま
    $('#hg-memo').value = S.memo;
    drawButtons(); drawFields(); update(); note(r.notes);
    if (!r.ok) $('#hg-ai').open = true;
    $('#hg-done').scrollIntoView({ behavior: 'smooth' });
  };
  $('#hg-claude').onclick = (e) => {
    const w = $('#hg-words').value.trim();
    if (!w) { e.preventDefault(); ui.toast('先に、上にキーワードを入れてください'); return; }
    copyText(claudePrompt(w), ui, 'コピーしました。Claudeに貼りつけて送ってください');
  };
  $('#hg-clear').onclick = () => {
    if (!confirm('入力を消して、1から入れなおします。よろしいですか？（あいさつ・結びはそのまま）')) return;
    Object.assign(S, newState(), { kind: S.kind });
    $('#hg-memo').value = ''; $('#hg-words').value = ''; note([]);
    drawButtons(); drawFields(); update();
  };
  $('#hg-copy').onclick = () => copyText(messageText(S), ui);
  $('#hg-share').onclick = async () => {
    const t = messageText(S);
    if (navigator.share) {
      try { await navigator.share({ text: t }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    copyText(t, ui);
  };

  drawButtons(); drawFields(); update();
}
