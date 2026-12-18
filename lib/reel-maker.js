// SPORT AI事務局：スマホのブラウザの中だけでリール（縦1080×1920）を作る（2026年12月18日）
// 本人「自分で一本作るのときも動画を入れたらすぐにリールつくって」「キーワードを入れたらおしゃれな文字」「前に作ったリールを参考にして」
// 字のデザインは 2026年12月15日に代表が「これでいい」と決めたもの（tools/insta-render/reel.py・output/リール見本/字を作る_2.py と同じ）：
//   箱なし・明朝の白い字・左そろえ・小さい字＋大きい字・下の床の上・下をうすく暗く・行ごとにすっと出る・チーム名2行（SPORT FC 60／島本町の… 46。小さくしない）
// 動画はどこにも送らない。このブラウザの中だけで作る（無料）。
export const W = 1080, H = 1920;
const FPS = 30, X = 84, BASE = 1330, BIG = 124, SMALL = 56, MAXW = 900;
const INK = '20,16,30';
const SERIF = '"Noto Serif JP","Hiragino Mincho ProN","Yu Mincho","YuMincho",serif';
const SANS = '"Noto Sans JP","Hiragino Sans","Yu Gothic","YuGothic",sans-serif';
const KANA = new Set('ぁぃぅぇぉっゃゅょァィゥェォッャュョ');
const TAG = [['SPORT FC', 60, 900, 6, 40], ['島本町の少年サッカーチーム', 46, 700, 2, 112]];

// ---------- 字体（Googleの無料の字体。読めなければスマホの明朝を使う） ----------
let fontsReady;
export function loadFonts(text = '') {
  if (!document.getElementById('reel-fonts')) {
    const l = Object.assign(document.createElement('link'), { id: 'reel-fonts', rel: 'stylesheet',
      href: 'https://fonts.googleapis.com/css2?family=Noto+Serif+JP:wght@600;800&family=Noto+Sans+JP:wght@700;900&display=swap' });
    document.head.appendChild(l);
    fontsReady = new Promise((res) => { l.onload = res; l.onerror = res; setTimeout(res, 4000); });
  }
  const tag = TAG.map((t) => t[0]).join('');
  return fontsReady.then(() => Promise.race([
    Promise.all([
      document.fonts.load(`800 ${BIG}px "Noto Serif JP"`, text || 'あ'),
      document.fonts.load(`600 ${SMALL}px "Noto Serif JP"`, text || 'あ'),
      document.fonts.load(`900 60px "Noto Sans JP"`, tag),
      document.fonts.load(`700 46px "Noto Sans JP"`, tag),
    ]).catch(() => {}),
    new Promise((r) => setTimeout(r, 4000)),
  ]));
}

// ---------- キーワード → 場面ごとの字 ----------
/** 1行が1場面。「、」までは小さい字、そのあとが大きい字（前のリール「時間になったら、／だれが集める？」と同じ形）。
 *  「*」で始めると大きい字、「/」で行を分けることもできる */
export function cardsOf(text) {
  return String(text || '').split(/\n/).map((l) => l.trim()).filter(Boolean).slice(0, 8).map((l) => {
    if (l.includes('/') || l.includes('／')) return l.split(/[\/／]/).map((s) => s.trim()).filter(Boolean).map((s) => ({ text: s.replace(/^\*/, ''), big: s.startsWith('*') || undefined }))
      .map((it, i, a) => ({ text: it.text, big: it.big ?? (a.length === 1 || i === a.length - 1) }));
    const m = l.replace(/^\*/, '').match(/^(.{1,14}?[、，,])\s*(.+)$/);
    return m ? [{ text: m[1].replace(/[，,]$/, '、'), big: false }, { text: m[2], big: true }] : [{ text: l.replace(/^\*/, ''), big: true }];
  });
}

function layoutLine(ctx, text, big) {
  let size = big ? BIG : SMALL;
  for (;;) {
    ctx.font = `${big ? 800 : 600} ${size}px ${SERIF}`;
    const track = size * (big ? -0.03 : 0.06), pos = [];
    let x = 0;
    for (const ch of text) { pos.push([ch, x]); x += ctx.measureText(ch).width * (big && KANA.has(ch) ? 0.88 : 1) + track; }
    const ink = x - (/[。、]$/.test(text) ? size * 0.5 : 0);
    if (ink <= MAXW || size <= (big ? 60 : 34)) return { text, big, size, pos, h: Math.round(size * 1.4) };
    size -= 2;
  }
}
function layoutCard(ctx, lines) {
  const items = lines.map((l) => layoutLine(ctx, l.text, l.big));
  let y = BASE - items.reduce((s, it) => s + it.h, 0);
  for (const it of items) { it.y = y; y += it.h; }
  return items;
}
const ease = (v) => { v = Math.max(0, Math.min(1, v)); return 1 - (1 - v) ** 4; };

// ---------- 1コマを描く ----------
let blurCv;
function drawMedia(ctx, m) {
  const el = m.el, sw = m.w, sh = m.h;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (!sw || !sh) return;
  if (sw / sh <= 0.8) {   // 縦：全面（はみ出すところは切る）
    const k = Math.max(W / sw, H / sh), dw = sw * k, dh = sh * k;
    ctx.drawImage(el, (W - dw) / 2, (H - dh) / 2, dw, dh);
    return;
  }
  // 横：まん中に全部見せて、上下はぼかした同じ映像（reel.py と同じ）
  blurCv = blurCv || Object.assign(document.createElement('canvas'), { width: 27, height: 48 });
  const b = blurCv.getContext('2d'), k = Math.max(27 / sw, 48 / sh);
  b.drawImage(el, (27 - sw * k) / 2, (48 - sh * k) / 2, sw * k, sh * k);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(blurCv, 0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(0, 0, W, H);
  const dh = sh * (W / sw);
  ctx.drawImage(el, 0, Math.min(380, H - dh), W, dh);
}
let shadeGrad;
function drawText(ctx, card, t, s, e, total) {
  // 下をうすく暗く（y 750→1230、なめらかに。いちばん濃くて 135/255）
  if (!shadeGrad) {
    shadeGrad = ctx.createLinearGradient(0, 750, 0, 1230);
    for (let i = 0; i <= 10; i++) { const a = i / 10; shadeGrad.addColorStop(a, `rgba(${INK},${(135 / 255) * a * a * (3 - 2 * a)})`); }
  }
  ctx.fillStyle = shadeGrad; ctx.fillRect(0, 750, W, H - 750);
  ctx.save();
  ctx.shadowColor = `rgba(${INK},.55)`; ctx.shadowBlur = 36; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
  if (card) card.forEach((it, i) => {
    const p = s === 0 ? 1 : ease((t - s - 0.12 * i) / 0.55);   // はじめの字は動かさない（表紙になるため）
    const q = e >= total ? 1 : Math.max(0, Math.min(1, (e - t) / 0.18));
    const dy = (1 - p) * it.h;   // 行の下から、すっと上がって出る
    if (dy >= it.h || p * q <= 0) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, it.y - 40, W, it.h + 40); ctx.clip();
    ctx.globalAlpha = p * q;
    ctx.font = `${it.big ? 800 : 600} ${it.size}px ${SERIF}`;
    for (const [ch, px] of it.pos) ctx.fillText(ch, X + px, it.y + it.h / 2 + dy);
    ctx.restore();
  });
  for (const [text, size, wt, gap, y] of TAG) {
    ctx.font = `${wt} ${size}px ${SANS}`;
    let x = X;
    for (const ch of text) { ctx.fillText(ch, x, BASE + 32 + y); x += ctx.measureText(ch).width + gap; }
  }
  ctx.restore();
}

// ---------- 素材を読む ----------
let holderEl;
const holder = () => holderEl || (holderEl = Object.assign(document.body.appendChild(document.createElement('div')), { id: 'reel-holder', ariaHidden: 'true' }),
  holderEl.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none;z-index:-1', holderEl);
/** 使わなくなった動画を片づける（メモリを空ける） */
export function releaseMedia(m) { if (m?.kind === 'video') { m.el.pause(); m.el.removeAttribute('src'); m.el.load(); m.el.remove(); } if (m?.url) URL.revokeObjectURL(m.url); }
/** file → { kind, el, w, h, dur, url }。動画は先に読んでおく（スマホは「作る」を押したその場で再生を始める必要があるため） */
export function loadMedia(file) {
  const url = URL.createObjectURL(file);
  if (!/^video\//.test(file.type) && !/\.(mov|mp4|m4v|webm)$/i.test(file.name)) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res({ kind: 'image', el: i, w: i.naturalWidth, h: i.naturalHeight, dur: 2, url }); i.onerror = () => rej(new Error(`${file.name} は読み込めませんでした`)); i.src = url; });
  }
  // 2026-12-18（3回目）iPhoneは、動画の絵を出すのを待ったまま先に進まないことがある（それで止まった）。
  // 待つのは数秒まで。絵がまだでも先に進み、絵が来たらあとで見本を描き直す（onupdate）。
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    Object.assign(v, { playsInline: true, preload: 'auto', muted: true });
    v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    holder().appendChild(v);   // iPhoneは、画面の中にない動画を読まないことがある
    const m = { kind: 'video', el: v, w: 0, h: 0, dur: 0, url, thumb: '', file };
    let done = false;
    const finish = () => { if (done) return; done = true; m.w = m.w || v.videoWidth || 1080; m.h = m.h || v.videoHeight || 1920; m.dur = m.dur || (isFinite(v.duration) ? v.duration : 0) || 10; res(m); };
    const grab = () => {
      if (!v.videoWidth) return;
      m.w = v.videoWidth; m.h = v.videoHeight; m.dur = isFinite(v.duration) ? v.duration : m.dur;
      // 小さな見本は静止画にする（見本のために動画をもう1つ開かない）
      try { const c = document.createElement('canvas'), k = 168 / Math.max(m.w, m.h); c.width = Math.round(m.w * k); c.height = Math.round(m.h * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); m.thumb = c.toDataURL('image/jpeg', 0.7); } catch { /* なし */ }
      m.ready = true;
      if (done) m.onupdate?.(); else finish();
    };
    v.addEventListener('loadedmetadata', () => { m.w = v.videoWidth; m.h = v.videoHeight; m.dur = v.duration; try { v.currentTime = Math.min(0.1, (v.duration || 1) / 2); } catch { /* なし */ } }, { once: true });
    v.addEventListener('seeked', grab, { once: true });
    v.addEventListener('loadeddata', () => setTimeout(() => { if (!m.ready) grab(); }, 300), { once: true });
    v.onerror = () => { if (!done) { done = true; v.remove(); rej(new Error(`${file.name} は読み込めませんでした（この端末で再生できない形かもしれません）`)); } };
    setTimeout(finish, 4000);
    v.src = url; v.load();
  });
}

/** 1本ずつの長さ・はやさ（reel.py と同じ考え：ぜんぶで約14秒）。1本だけで長い動画は早送り（前のリールは2.5倍） */
// 2026-12-18 本人「なんでこんな短いリールしか作れない？」「10秒くらいの動画を5本いれたい」→ 長さをえらべるようにした
//   auto：約14秒（前のリールと同じ）／ 30・60：その長さに入るよう、1本ずつまん中を使う（早送りしない）／ full：動画をぜんぶそのまま
export const MAX_SEC = 180;
export function planOf(media, mode = 'auto') {
  let t = 0;
  if (mode !== 'auto') {
    const target = Number(mode) || Infinity, imgs = media.filter((m) => m.kind === 'image').length, vids = media.length - imgs;
    const each = vids ? Math.max(1, (target - imgs * 2) / vids) : 0;
    const segs = media.map((m) => {
      const len = m.kind === 'image' ? (media.length === 1 ? 6 : 2) : Math.min(m.dur, each);
      const s = { m, start: m.kind === 'image' ? 0 : Math.max(0, (m.dur - len) / 2), len: Math.max(0.5, len), speed: 1, t0: t };
      t += s.len;
      return s;
    });
    return { segs, total: t };
  }
  const auto = Math.max(1.8, Math.min(4.0, 14 / media.length));
  const segs = media.map((m) => {
    let len, start = 0, speed = 1;
    if (m.kind === 'image') len = media.length === 1 ? 6 : 2;
    else if (media.length === 1) {
      if (m.dur <= 16) len = m.dur;
      else { speed = Math.min(2.5, m.dur / 14); len = Math.min(m.dur / speed, 16); start = Math.max(0, (m.dur - len * speed) / 2); }
    } else { len = Math.min(auto, m.dur); start = Math.max(0, (m.dur - len) / 2); }
    const s = { m, start, len: Math.max(0.5, len), speed, t0: t };
    t += s.len;
    return s;
  });
  return { segs, total: t };
}
/** 場面（字）は、ぜんぶの長さを等分して順に出す */
function cardTimes(n, total) { return Array.from({ length: n }, (_, i) => [total * i / n, i === n - 1 ? total : total * (i + 1) / n]); }

/** 見本の1コマ（はじめの場面）。見本は半分の大きさで描く（スマホのメモリを使いすぎないように） */
export function drawPreview(canvas, media, text, scale = 0.5) {
  if (canvas.width !== W * scale) { canvas.width = W * scale; canvas.height = H * scale; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (media) drawMedia(ctx, media); else { ctx.fillStyle = '#3a3346'; ctx.fillRect(0, 0, W, H); }
  const cards = cardsOf(text);
  drawText(ctx, cards.length ? layoutCard(ctx, cards[0]) : null, 0, 0, 1, 1);
}

// ---------- 作る（録画） ----------
let audioCtx;
const sources = new WeakMap();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 次のコマ。画面の描きかえが止められても、50ミリ秒で先に進む
const nextFrame = () => new Promise((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(go); setTimeout(go, 50); });
function seek(v, t) { return new Promise((res) => { if (Math.abs(v.currentTime - t) < 0.02) return res(); const done = () => { v.removeEventListener('seeked', done); res(); }; v.addEventListener('seeked', done); v.currentTime = t; setTimeout(done, 3000); }); }
const pickMime = () => ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
  .find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';

/** 押したその場で呼ぶ（スマホで音つきの再生をゆるしてもらうため） */
export function unlock(media, sound) {
  if (sound && !audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
  audioCtx?.resume?.();
  for (const m of media) if (m.kind === 'video') { m.el.preload = 'auto'; m.el.muted = !sound; m.el.play().then(() => m.el.pause()).catch(() => {}); }
}

/** media: loadMedia の結果の配列、text: キーワード、canvas: 作っているところを見せる場所 */
export async function makeReel(canvas, media, { text = '', sound = true, length = 'auto', onProgress } = {}) {
  if (!window.MediaRecorder || !canvas.captureStream) throw new Error('この端末のブラウザではリールを作れません（iPhoneは新しいiOS、PCはChromeでお試しください）');
  await loadFonts(String(text) + 'SPORT FC島本町の少年サッカーチーム');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const { segs, total } = planOf(media, length);
  if (total > MAX_SEC) throw new Error(`長すぎます（${Math.round(total)}秒）。3分までにしてください（長さを「60秒」にするか、動画をへらしてください）`);
  const cardLines = cardsOf(text), cards = cardLines.map((c) => layoutCard(ctx, c)), times = cardTimes(cards.length, total);

  const stream = canvas.captureStream(FPS);
  let master = null;
  if (sound && audioCtx && media.some((m) => m.kind === 'video')) {
    const dest = audioCtx.createMediaStreamDestination();
    master = audioCtx.createGain(); master.connect(dest);
    for (const m of media) if (m.kind === 'video') {
      let src = sources.get(m.el);
      if (!src) { src = audioCtx.createMediaElementSource(m.el); sources.set(m.el, src); }
      try { src.disconnect(); } catch { /* つながっていない */ }
      src.connect(master);
    }
    dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
  }
  const mime = pickMime();
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 128_000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = res; });

  const frame = (seg, local) => {
    const t = seg.t0 + local;
    const k = Math.max(0, times.findIndex(([s, e]) => t >= s && t < e));
    drawMedia(ctx, seg.m);
    drawText(ctx, cards[k] || null, t, ...(times[k] || [0, total]), total);
    onProgress?.(Math.min(1, t / total));
  };
  // はじめのコマを描いてから録画を始める（表紙が黒くならないように）
  for (const s of segs) if (s.m.kind === 'video') { s.m.el.pause(); s.m.el.loop = false; }
  if (segs[0].m.kind === 'video') await seek(segs[0].m.el, segs[0].start);
  frame(segs[0], 0);
  rec.start(500);
  await sleep(60);
  try {
    for (const [i, seg] of segs.entries()) {
      const next = segs[i + 1];
      if (seg.m.kind === 'image') {
        const t0 = performance.now();
        for (let local = 0; local < seg.len; local = (performance.now() - t0) / 1000) { frame(seg, local); await nextFrame(); }
        continue;
      }
      const v = seg.m.el;
      await seek(v, seg.start);
      v.playbackRate = seg.speed;
      if ('preservesPitch' in v) v.preservesPitch = true;
      if (master) {   // つなぎ目と最後は音をすっと消す
        const now = audioCtx.currentTime, g = master.gain;
        g.cancelScheduledValues(now); g.setValueAtTime(0, now); g.linearRampToValueAtTime(1, now + 0.08);
        const endIn = seg.len - (next ? 0.08 : 0.6);
        g.setValueAtTime(1, now + Math.max(0.1, endIn)); g.linearRampToValueAtTime(0, now + seg.len);
      }
      // 2026-12-18（4回目）iPhoneで27%のまま止まった：動画の再生の進みにあわせて作っていたので、再生が止まるとこちらも止まった。
      // いまは時計で進める。動画がとちゅうで止まっても、その絵のまま最後まで作り切る（止まったら再生をたのみ直す）。
      // 次の動画の位置合わせも先にしない（iPhoneは動画を2つ同時に扱うと、いまの再生を止めることがある）
      await Promise.race([v.play().catch(() => {}), sleep(1000)]);
      const t0 = performance.now();
      let kick = 0;
      for (;;) {
        const local = (performance.now() - t0) / 1000;
        if (local >= seg.len) break;
        if (v.paused && !v.ended && performance.now() - kick > 700) { kick = performance.now(); v.play().catch(() => {}); }
        frame(seg, local);
        await nextFrame();
      }
      v.pause();
    }
    await sleep(80);
  } finally {
    if (rec.state !== 'inactive') rec.stop();
    for (const m of media) if (m.kind === 'video') m.el.pause();
  }
  await stopped;
  const type = (mime || 'video/webm').split(';')[0];
  const blob = new Blob(chunks, { type });
  if (!blob.size) throw new Error('リールを作れませんでした（もう一度お試しください）');
  return { blob, type, ext: type === 'video/mp4' ? 'mp4' : 'webm', seconds: total };
}
