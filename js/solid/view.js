// 空間の断面の画面（v0.50.0 から「式で入力」だけ）。x・y・z の不等式で表す立体を、座標平面 x = t・y = t・z = t で切る。
//   3次元の図（視点の操作：回転・拡大、視点を戻す・全体を表示・断面を正面から・座標軸の表示）、断面図、S(t) のグラフ、
//   断面積・体積の数値と範囲。何も保存しない（入力した式も保存しない）。
//   mountSolid(root, { preset })     → { destroy }（app.js から。preset：#solid=<名前> の名前。開いたときに一度だけ読む）
//   createSolidView(root, deps)      → { destroy, … }（テストでは raf・ResizeObserver・Worker などを差し替える）
// 後片付け（destroy）：rAF の取り消し・ResizeObserver の disconnect・Worker の停止・自分で付けた listener を外す・
//   pointer capture の解放・押し続けの timer を止める。2回目の destroy は何もしない
import * as CAM from './camera.js';
import * as R from './render.js';
import * as PN from './panel.js';
import * as IQ from './ineq.js';
import * as PR from './presets.js';
export const FILE_VERSION = '0.52.0';
// app.js の版の確認用（読み込んだ立体のファイルすべて）。ineq-worker.js は Worker が読む（版は build_dist の検査で揃える）
export const FILE_VERSIONS = { 'js/solid/view.js': FILE_VERSION, 'js/solid/camera.js': CAM.FILE_VERSION, 'js/solid/render.js': R.FILE_VERSION, 'js/solid/panel.js': PN.FILE_VERSION, 'js/solid/ineq.js': IQ.FILE_VERSION, 'js/solid/presets.js': PR.FILE_VERSION };
export const DEFAULT_INEQ = 'x^2+y^2<=1, 0<=z<=x';
const IQ_SLICES = 7, IQ_SAMPLES = 41;
const fmt6 = (v) => String(+v.toPrecision(6));
const estText = (e) => (e > 0 ? `1e${Math.ceil(Math.log10(e))}` : '0');
export const DEFAULT_VIEW = Object.freeze({ yaw: CAM.quantize(30 * Math.PI / 180), pitch: CAM.quantize(25 * Math.PI / 180), zoom: 1 });
const ZMIN = 0.3, ZMAX = 5;
// 断面の平面の2つの座標：x = t → (y, z)、y = t → (x, z)、z = t → (x, y)
export const PLANE_AXES = Object.freeze([[1, 2], [0, 2], [0, 1]]);
export const axisNames = (c) => PLANE_AXES[c].map(i => 'xyz'[i]);
export const COORD_STEP = 0.01;
const BOX0 = [[-1, 1], [-1, 1], [-1, 1]];   // 立体が空のときの箱

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 座標 t の範囲を 0.01 刻みの整数 k で：立体を囲む箱のその軸の幅を外側へ 5% 広げたもの
export function coordRange(bb, c) {
  const [a, b] = (bb || BOX0)[c], W = b - a;
  return { kmin: Math.round((a - 0.05 * W) / COORD_STEP), kmax: Math.round((b + 0.05 * W) / COORD_STEP) };
}
// スライダー・±：k/100（範囲の外は端に収める）
export function coordFromK(bb, c, k) {
  const { kmin, kmax } = coordRange(bb, c);
  return Math.max(kmin, Math.min(kmax, Math.round(k))) / 100;
}
// 打ち込んだ値：範囲の外は端に収める（0.01 刻みには丸めない）
export function coordTyped(bb, c, v) {
  const { kmin, kmax } = coordRange(bb, c);
  return Math.max(kmin / 100, Math.min(kmax / 100, v));
}
// 初めの位置：箱のその軸の真ん中（0.01 刻み）
export const midCoord = (bb, c) => (bb ? Math.round((bb[c][0] + bb[c][1]) / 2 * 100) / 100 : 0);
// 数の表示：小数4桁まで。表示した値が中身（float）と違う（丸めた）ときだけ「≈」
export function fmtNum(v) {
  const r = Number(v.toFixed(4)) + 0;   // −0 → 0
  const t = r < 0 ? `−${-r}` : String(r);
  return { text: t, approx: r !== v && !(r === 0 && v === 0) };
}
export const equationOf = (c, t) => { const f = fmtNum(t); return `${'xyz'[c]} ${f.approx ? '≈' : '='} ${f.text}`; };

function ctlRow(key, label) {
  return `<div class="solid-row coord" data-k="${key}">
    <label for="sv-${key}">${esc(label)}</label>
    <button type="button" class="btn sv-step" data-s="-1" aria-label="${esc(label)}を減らす">−</button>
    <div class="sv-track"><input type="range" id="sv-${key}" min="0" max="100" step="1"></div>
    <button type="button" class="btn sv-step" data-s="1" aria-label="${esc(label)}を増やす">＋</button>
    <input type="number" class="sv-num" step="any" aria-label="${esc(label)}">
  </div>`;
}

export function createSolidView(root, deps = {}) {
  const raf = deps.raf || ((f) => requestAnimationFrame(f));
  const caf = deps.caf || ((id) => cancelAnimationFrame(id));
  const RO = deps.ResizeObserver === undefined ? globalThis.ResizeObserver : deps.ResizeObserver;
  const now = deps.now || (() => performance.now());
  const mm = deps.matchMedia === undefined ? globalThis.matchMedia : deps.matchMedia;
  const WorkerCtor = deps.Worker === undefined ? globalThis.Worker : deps.Worker;
  let destroyed = false;
  const offs = [];
  const listen = (t, type, fn, opt) => { t.addEventListener(type, fn, opt); offs.push(() => t.removeEventListener(type, fn, opt)); };
  root.innerHTML = `
    <h2 class="solid-title">空間の断面</h2>
    <div class="solid-ineq">
      <div class="iq-top"><label class="iq-label" for="iq-src">不等式（x・y・z、4 つまで）</label>
        <select class="iq-preset" aria-label="典型例を選ぶ"><option value="">典型例</option>${PR.PRESETS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
      <div class="iq-line"><input id="iq-src" class="iq-src" type="text" inputmode="text" autocomplete="off" spellcheck="false"><button type="button" class="btn iq-go">描く</button></div>
      <p class="iq-err" role="alert" hidden></p>
    </div>
    <div class="solid-iqopt">
      <div class="iq-line"><label for="iq-box" class="iq-boxlabel">計算の範囲 |x|, |y|, |z| ≤</label><input id="iq-box" class="iq-box sv-num" type="number" min="1" max="20" step="0.5"></div>
      <p class="iq-warn" role="status" hidden></p>
      <p class="iq-note" role="status" hidden></p>
      <p class="muted iq-help">不等式はカンマで区切ります。例：x^2+y^2+z^2&lt;=1（球）、x^2+y^2&lt;=1, x^2+z^2&lt;=1（2つの円柱）、y^2+z^2&lt;=sin(x)^2, 0&lt;=x&lt;=pi（回転体）、0&lt;=x&lt;=1, 0&lt;=y&lt;=1, 0&lt;=z&lt;=1（立方体）。使える関数は sqrt・abs・sin・cos・exp。</p>
    </div>
    <div class="solid-wrap"><canvas class="solid-cv" role="img" aria-label=""></canvas></div>
    <p class="solid-sum" aria-live="polite"></p>
    <div class="btn-row solid-vbtn">
      <button type="button" class="btn" data-v="reset">視点を戻す</button>
      <button type="button" class="btn" data-v="fit">全体を表示</button>
      <button type="button" class="btn" data-v="face">断面を正面から</button>
      <button type="button" class="btn" data-v="axes" aria-pressed="true">座標軸を表示</button>
    </div>
    <div class="segment solid-coord" role="group" aria-label="座標平面">
      <button type="button" data-ax="x" aria-pressed="false" aria-label="x = 一定の平面（yz 平面に平行）"><i>x</i> = 一定</button>
      <button type="button" data-ax="y" aria-pressed="false" aria-label="y = 一定の平面（zx 平面に平行）"><i>y</i> = 一定</button>
      <button type="button" data-ax="z" aria-pressed="false" aria-label="z = 一定の平面（xy 平面に平行）"><i>z</i> = 一定</button>
    </div>
    <div class="solid-ctl">${ctlRow('pos', 'z')}</div>
    <div class="btn-row solid-pbtn">
      <button type="button" class="btn" data-p="reset">平面を戻す</button>
    </div>
    <section class="solid-panel" aria-label="断面図と断面積">
      <h3 class="solid-ph">断面図と断面積 <span class="solid-badge num">数値</span></h3>
      <div class="solid-pgrid">
        <div class="solid-pbox"><div class="solid-pwrap"><canvas class="solid-sv" role="img" aria-label=""></canvas></div></div>
        <div class="solid-pbox"><div class="solid-pwrap"><canvas class="solid-sg" role="img" aria-label=""></canvas></div></div>
        <div class="solid-ptext"></div>
      </div>
    </section>
    <details class="solid-more"><summary>詳しく</summary><div class="solid-ptext2"></div></details>
    <p class="muted solid-help">1本指（マウス）で回転、2本指・ホイールで拡大縮小、2回たたくと視点を戻します。</p>`;
  const $ = (s) => root.querySelector(s);
  const cv = $('.solid-cv'), wrap = $('.solid-wrap'), sumEl = $('.solid-sum');
  const svCv = $('.solid-sv'), sgCv = $('.solid-sg'), svCtx = svCv.getContext('2d'), sgCtx = sgCv.getContext('2d');
  const ctx = cv.getContext('2d');
  const row = $('.solid-row[data-k="pos"]'), range = row.querySelector('input[type=range]'), num = row.querySelector('.sv-num');
  // 「詳しく」：PC では開いておく（スマホでは閉じて、図とスライダーを1画面に）
  if (mm) { const q = mm('(min-width: 900px)'); if (q && q.matches) $('.solid-more').open = true; }

  // 立体の状態。何も保存しない
  const iq = { src: DEFAULT_INEQ, box: IQ.DEFAULT_BOX, sol: null, bounds: null, err: null, gen: 0, slices: new Map(), prof: new Map(), vol: new Map(), cur: null };
  let view = { ...DEFAULT_VIEW };
  let showAxes = true;
  let pl = { c: 2, t: 0 };   // 平面：座標 c（0 x・1 y・2 z）= t
  let size = { w: 0, h: 0, dpr: 1 }, psize = { w: 0, h: 0, dpr: 1 };
  let frame = 0;
  let last = null;   // 最後に描いた結果（テスト用）
  const timers = new Set();
  const captured = new Map();   // pointerId → 要素
  let center = [0, 0, 0], radius = 1;
  const bbNow = () => (iq.bounds && iq.bounds.bb) || null;
  const measure = () => {
    const bb = bbNow() || BOX0;
    center = bb.map(([a, b]) => (a + b) / 2);
    radius = Math.max(1e-6, Math.hypot(...bb.map(([a, b]) => (b - a) / 2)));
  };

  // 入力を読み、立体を囲む箱を求める（失敗したら前の立体のまま、理由を出す）
  function loadIneq(src, box) {
    const sol = IQ.parseSolid(src);
    if (!sol.ok) { iq.err = sol.error; return false; }
    iq.err = null; iq.src = src; iq.box = box; iq.sol = sol; iq.gen++;
    iq.bounds = IQ.solidBounds(sol, { box });
    iq.slices.clear(); iq.prof.clear(); iq.vol.clear(); iq.cur = null;
    return true;
  }
  // 平面の2つの座標の範囲（囲む箱を少し広げて）
  const box2 = (c) => { const bb = bbNow() || BOX0; return PLANE_AXES[c].map(i => { const [a, b] = bb[i], m = Math.max(0.05, (b - a) * 0.06); return [a - m, b + m]; }); };
  // 今の t の断面（面積の値・範囲と境界の線）。t と立体が変わったときだけ計算し直す
  function current(c, t) {
    const key = `${iq.gen}:${c}:${t}`;
    if (iq.cur && iq.cur.key === key) return iq.cur;
    const [uR, vR] = box2(c);
    iq.cur = { key, t, sect: IQ.sectionArea(iq.sol, c, t, { box: iq.box }), loops: IQ.contours(iq.sol, c, t, uR, vR, 96).loops };
    return iq.cur;
  }
  function slices(c) {
    if (iq.slices.has(c)) return iq.slices.get(c);
    const bb = bbNow(), [uR, vR] = box2(c), out = [];
    for (let k = 0; k < IQ_SLICES; k++) { const t = bb[c][0] + (bb[c][1] - bb[c][0]) * (k + 0.5) / IQ_SLICES; out.push({ t, loops: IQ.contours(iq.sol, c, t, uR, vR, 72).loops }); }
    iq.slices.set(c, out);
    return out;
  }
  // S(t) のグラフの点と体積は、Worker（画面とは別の流れ）で計算する（体積は数秒かかることがある）。
  //   立体・軸ごとにとっておく。新しい計算を始めるときは、前の計算を Worker ごとやめる。Worker が使えないときは、画面の流れで少しずつ計算する
  let worker = null, workerJob = null;
  function jobs(c) {
    if (iq.prof.has(c)) return;
    const gen = iq.gen, jobId = `${gen}:${c}`;
    const { kmin, kmax } = coordRange(bbNow(), c), a = kmin / 100, b = kmax / 100;
    const P = { samples: Array.from({ length: IQ_SAMPLES }, (_, k) => ({ t: a + (b - a) * k / (IQ_SAMPLES - 1), value: null, lo: 0, hi: 0, done: false })), range: [a, b] };
    iq.prof.set(c, P); iq.vol.set(c, null);
    const onResult = (m) => {
      if (destroyed || m.id !== jobId || gen !== iq.gen) return;
      if (m.kind === 'sample') Object.assign(P.samples[m.k], { value: m.value, lo: m.lo, hi: m.hi, done: true });
      else if (m.kind === 'volume') { iq.vol.set(c, { value: m.value, lo: m.lo, hi: m.hi, status: m.status, reason: m.reason || null, touches: m.touches }); workerJob = null; }
      request();
    };
    if (WorkerCtor) {
      try {
        if (worker && workerJob) { worker.terminate(); worker = null; }   // 前の計算をやめる
        if (!worker) worker = new WorkerCtor(new URL('./ineq-worker.js', import.meta.url), { type: 'module' });
        // 受け取りは頼むたびに今の仕事へ付け替える（v0.49.0 では作ったときだけ付けていたので、Worker を使い回すと結果を捨てていた）
        worker.onmessage = (e) => onResult(e.data);
        workerJob = jobId;
        worker.postMessage({ id: jobId, src: iq.src, box: iq.box, c, ts: P.samples.map(q => q.t) });
        return;
      } catch (e) { worker = null; }
    }
    // Worker が無いとき：画面の流れで 2 点ずつ、最後に体積
    let k = 0;
    const step = () => {
      timers.delete(id);
      if (destroyed || gen !== iq.gen) return;
      for (let j = 0; j < 2 && k < P.samples.length; j++, k++) { const r = IQ.sectionArea(iq.sol, c, P.samples[k].t, { box: iq.box }); onResult({ id: jobId, kind: 'sample', k, value: r.value, lo: r.lo, hi: r.hi }); }
      if (k < P.samples.length) { id = setTimeout(step, 0); timers.add(id); return; }
      const v = IQ.volume(iq.sol, c, { box: iq.box, maxMs: 30000 });
      onResult({ id: jobId, kind: 'volume', value: v.value, lo: v.lo, hi: v.hi, status: v.status, reason: v.reason, touches: v.touches });
    };
    let id = setTimeout(step, 0); timers.add(id);
  }

  const clear = (k, cx) => { cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, k.width, k.height); };
  const draw = () => {
    frame = 0;
    if (destroyed) return;
    const theme = R.themeFrom(root), { c, t } = pl, bb = bbNow();
    const eq = equationOf(c, t);
    if (!bb) {   // 立体が空
      for (const [k, cx] of [[cv, ctx], [svCv, svCtx], [sgCv, sgCtx]]) clear(k, cx);
      sumEl.textContent = '立体がありません（条件をみたす点が見つかりません）';
      $('.solid-ptext').innerHTML = ''; $('.solid-ptext2').innerHTML = '';
      cv.setAttribute('aria-label', sumEl.textContent);
      $('.iq-warn').hidden = !(iq.bounds && iq.bounds.touches);
      last = { empty: true };
      return;
    }
    const cur = current(c, t), sl = slices(c);
    jobs(c);
    const vb = CAM.viewBasis(view.yaw, view.pitch);
    const scale = (Math.min(size.w, size.h) / 2) * 0.78 / radius * view.zoom;
    R.drawIneqScene(ctx, { c, bb, slices: sl, cur: { t, loops: cur.loops }, tRange: bb[c], axes: showAxes }, { u: vb.u, v: vb.v, c: center, scale, width: size.w, height: size.h, dpr: size.dpr }, theme);
    const [uR, vR] = box2(c), [un, vn] = axisNames(c);
    const s = cur.sect, empty = s.status !== 'range-only' && s.value === 0 && s.hi === 0;
    PN.drawIneqSection(svCtx, cur.loops, { width: psize.w, height: psize.h, dpr: psize.dpr, box: [uR, vR], names: [un, vn], full: !empty }, theme);
    const prof = iq.prof.get(c);
    const samples = prof ? prof.samples.filter(q => q.done) : [];
    PN.drawIneqProfile(sgCtx, samples, t, { width: psize.w, height: psize.h, dpr: psize.dpr, range: prof.range, name: 't', current: s }, theme);
    // 文
    const tTxt = fmtNum(t).text;
    const sTxt = empty ? '断面なし' : s.status === 'range-only' ? `断面積 S は ${fmt6(s.lo)}〜${fmt6(s.hi)} の中（細い部分があるかもしれません）` : `断面積 S ≈ ${fmt6(s.value)}（数値）`;
    sumEl.textContent = `平面：${eq}　${sTxt}`;
    cv.setAttribute('aria-label', `不等式で表す立体と平面。${sumEl.textContent}`);
    $('.solid-ptext').innerHTML = [
      `<p class="solid-sfx iq-head">平面 ${'xyz'[c]} = t の断面積 S(t)（数値）</p>`,
      empty ? `<p>S(${tTxt}) = 0（断面なし）</p>`
        : s.status === 'range-only' ? `<p>S(${tTxt}) は ${fmt6(s.lo)}〜${fmt6(s.hi)} の中。細い部分があるかもしれないので、数値の値は出しません</p>`
        : `<p>S(${tTxt}) ≈ ${fmt6(s.value)}（誤差の見積もり ${estText(s.est)} 程度）</p>`,
    ].join('');
    const v = iq.vol.get(c), doneN = samples.length;
    // 式で求めた値：入力欄の式・範囲と、描いている立体が、どちらも典型例と完全に同じときだけ
    const pre = PR.presetFor(iq.src, iq.box), exact = pre && $('.iq-src').value === pre.src && Number($('.iq-box').value) === pre.box ? pre : null;
    $('.solid-ptext2').innerHTML = [
      // スマホでは断面図の下の S(t) の行を出さない（下の要約と同じ内容）ので、誤差の見積もりはここに出す（PC では出さない）
      empty || s.status === 'range-only' ? '' : `<p class="iq-est2">S(${tTxt}) の誤差の見積もり ${estText(s.est)} 程度</p>`,
      `<p>必ず含む範囲：${fmt6(s.lo)} ≤ S(${tTxt}) ≤ ${fmt6(s.hi)}（区間演算）</p>`,
      exact ? `<p class="iq-exact">体積 = ${esc(exact.volume.text)} ≈ ${fmt6(exact.volume.value)}（式で求めた値。典型例「${esc(exact.name)}」）</p>` : '',
      v === undefined || v === null ? `<p class="iq-pending">体積${exact ? 'の数値の確かめ' : ''}：計算しています…（S(t) のグラフ ${doneN}/${IQ_SAMPLES} 点）</p>`
        : v.status === 'range-only' && v.reason === 'budget' ? `<p class="iq-budget">体積：計算が長くなったので、数値の値は打ち切りました（とても細い断面が多い立体など）。∫ S(t) dt は ${fmt6(v.lo)}〜${fmt6(v.hi)} の中（範囲。粗い）</p>`
        : v.status === 'range-only' ? `<p>体積 ∫ S(t) dt は ${fmt6(v.lo)}〜${fmt6(v.hi)} の中（範囲。粗い）</p>`
        : exact ? `<p>数値の確かめ：∫ S(t) dt ≈ ${fmt6(v.value)}（数値）・範囲（粗い）${fmt6(v.lo)}〜${fmt6(v.hi)}</p>`
        : `<p>体積 ∫ S(t) dt ≈ ${fmt6(v.value)}（数値）・範囲（粗い）${fmt6(v.lo)}〜${fmt6(v.hi)}</p>`,
      `<p class="muted">数値の値は誤差の見積もりつき（上限の保証ではない）。「必ず含む範囲」は区間演算による。</p>`,
    ].join('');
    const touches = s.touches || iq.bounds.touches || (v && v.touches);
    const w = $('.iq-warn'); w.hidden = !touches;
    if (touches) w.textContent = `立体が計算の範囲（|x|, |y|, |z| ≤ ${iq.box}）の端に触れています。端で切り取られているかもしれません。範囲を広げてください。`;
    svCv.setAttribute('aria-label', `断面図（${un}, ${vn}）。${sTxt}`);
    sgCv.setAttribute('aria-label', `断面積 S(t) のグラフ（数値、${doneN}/${IQ_SAMPLES} 点）。今の t = ${tTxt}`);
    last = { axis: 'xyz'[c], t, status: s.status, value: s.value, lo: s.lo, hi: s.hi, touches: !!touches, samples: doneN, axes: showAxes, volume: v ? { value: v.value, lo: v.lo, hi: v.hi, status: v.status, reason: v.reason || null } : null, exact: exact ? exact.id : null };
  };
  const request = () => { if (!destroyed && !frame) frame = raf(draw); };

  // 操作部品の表示を今の状態に合わせる
  const syncCtl = () => {
    const { c, t } = pl, name = 'xyz'[c], { kmin, kmax } = coordRange(bbNow(), c);
    row.querySelector('label').textContent = name;
    row.querySelector('.sv-step[data-s="-1"]').setAttribute('aria-label', `${name}を減らす`);
    row.querySelector('.sv-step[data-s="1"]').setAttribute('aria-label', `${name}を増やす`);
    num.setAttribute('aria-label', `${name} 座標`);
    range.min = String(kmin); range.max = String(kmax);
    range.value = String(Math.max(kmin, Math.min(kmax, Math.round(t * 100))));
    num.min = String(kmin / 100); num.max = String(kmax / 100);
    if (document.activeElement !== num) num.value = String(Number(t.toFixed(4)) + 0);
    for (const b of root.querySelectorAll('.solid-coord button')) { const on = b.dataset.ax === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    const ab = $('[data-v="axes"]'); ab.classList.toggle('on', showAxes); ab.setAttribute('aria-pressed', String(showAxes));
  };
  const update = () => { syncCtl(); request(); };

  // 平面の操作
  const setK = (k) => { pl.t = coordFromK(bbNow(), pl.c, k); update(); };
  const setTyped = (v) => { if (Number.isFinite(v)) pl.t = coordTyped(bbNow(), pl.c, v); update(); };
  // 軸の切り替え：新しい軸の箱の真ん中から
  const setAxis = (name) => { const c = 'xyz'.indexOf(name); if (c < 0 || c === pl.c) return; pl = { c, t: midCoord(bbNow(), c) }; update(); };
  listen(range, 'input', () => setK(Number(range.value)));
  listen(num, 'change', () => setTyped(Number(num.value)));
  listen(num, 'blur', syncCtl);   // 打ち込み中は書き換えないので、離れたときに今の値（端に収めた値など）へ合わせる
  for (const b of row.querySelectorAll('.sv-step')) holdRepeat(b, () => setK(Math.round(pl.t * 100) + Number(b.dataset.s)));
  // 押し続けると繰り返す（0.4秒後から 0.08秒ごと）。キーボードの決定は click（detail 0）で1回。
  //   押したときに pointer を捕まえる：文の長さが変わってボタンの位置が動いても（字体によっては1行増える）、離すまで続ける。
  //   v0.49.0 までは pointerleave でも止めていたので、位置が動くと1歩で止まった（CI の字体で見つかった）
  function holdRepeat(btn, fn) {
    let t1 = null, t2 = null;
    const stop = () => { if (t1) { clearTimeout(t1); timers.delete(t1); t1 = null; } if (t2) { clearInterval(t2); timers.delete(t2); t2 = null; } };
    listen(btn, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      try { btn.setPointerCapture(e.pointerId); captured.set(e.pointerId, btn); } catch { /* 取れなくても動く */ }
      stop(); fn();
      t1 = setTimeout(() => { timers.delete(t1); t1 = null; t2 = setInterval(fn, 80); timers.add(t2); }, 400); timers.add(t1);
    });
    const end = (e) => { stop(); if (e && captured.get(e.pointerId) === btn) { try { btn.releasePointerCapture(e.pointerId); } catch { /* 既に外れている */ } captured.delete(e.pointerId); } };
    for (const ty of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) listen(btn, ty, end);
    listen(btn, 'click', (e) => { if (e.detail === 0) fn(); });
    timers.add({ stop });
  }
  // 「描く」：入力を読み直す。範囲は 1〜20。読めたら軸はそのまま（典型例を選んだときはその軸）、位置は箱の真ん中、大きさは「全体を表示」
  const syncPreset = () => { const p = PR.presetFor($('.iq-src').value, Number($('.iq-box').value)); $('.iq-preset').value = p ? p.id : ''; };
  const applyIneq = (axis = null) => {
    const src = $('.iq-src').value, box = Math.max(1, Math.min(20, Number($('.iq-box').value) || IQ.DEFAULT_BOX));
    const okLoad = loadIneq(src, box);
    const er = $('.iq-err'); er.hidden = okLoad; er.textContent = okLoad ? '' : iq.err;
    $('.iq-box').value = String(iq.box);
    if (okLoad) { measure(); const c = axis ? 'xyz'.indexOf(axis) : pl.c; pl = { c, t: midCoord(bbNow(), c) }; view = { ...view, zoom: 1 }; }
    syncPreset();
    update();
  };
  // 典型例：式・範囲・最初の軸を入れて描く（URL は書き換えない。何も保存しない）
  const usePreset = (p) => { $('.iq-src').value = p.src; $('.iq-box').value = String(p.box); $('.iq-note').hidden = true; applyIneq(p.axis); };
  listen($('.iq-preset'), 'change', () => { const p = PR.presetById($('.iq-preset').value); if (p) usePreset(p); });
  // 入力欄を1文字でも変えたら、典型例の選択と「式で求めた値」を外す（描き直すまでの間も）
  listen($('.iq-src'), 'input', () => { syncPreset(); request(); });
  listen($('.iq-box'), 'input', () => { syncPreset(); request(); });
  listen($('.iq-go'), 'click', () => applyIneq());
  listen($('.iq-src'), 'keydown', (e) => { if (e.key === 'Enter') applyIneq(); });
  listen($('.iq-box'), 'change', () => applyIneq());
  listen($('.solid-coord'), 'click', (e) => { const b = e.target.closest('button[data-ax]'); if (b) setAxis(b.dataset.ax); });
  // 平面を戻す：z = 一定で、箱の高さの真ん中
  listen($('.solid-pbtn'), 'click', (e) => { if (e.target.closest('button[data-p="reset"]')) { pl = { c: 2, t: midCoord(bbNow(), 2) }; update(); } });

  // 視点の操作
  const setView = (yaw, pitch, zoom = view.zoom) => {
    view = { yaw: CAM.wrapYaw(yaw), pitch: CAM.clampPitch(pitch), zoom: Math.max(ZMIN, Math.min(ZMAX, zoom)) };
    request();
  };
  listen($('.solid-vbtn'), 'click', (e) => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    if (b.dataset.v === 'reset') setView(DEFAULT_VIEW.yaw, DEFAULT_VIEW.pitch, 1);
    else if (b.dataset.v === 'fit') setView(view.yaw, view.pitch, 1);
    else if (b.dataset.v === 'axes') { showAxes = !showAxes; update(); }
    else { const n = [0, 0, 0]; n[pl.c] = 1; const f = CAM.faceOnView(n); setView(f.yaw, f.pitch); }
  });
  const pointers = new Map();
  let pinch = null, lastTap = null, moved = 0;
  listen(cv, 'pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { cv.setPointerCapture(e.pointerId); captured.set(e.pointerId, cv); } catch { /* 取れなくても動く */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) moved = 0;
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: view.zoom }; }
  });
  listen(cv, 'pointermove', (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 1) setView(view.yaw - dx * 0.01, view.pitch + dy * 0.01);
    else if (pointers.size === 2 && pinch) { const [a, b] = [...pointers.values()]; setView(view.yaw, view.pitch, pinch.zoom * (Math.hypot(a.x - b.x, a.y - b.y) || 1) / pinch.dist); }
  });
  const up = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (captured.has(e.pointerId)) { try { cv.releasePointerCapture(e.pointerId); } catch { /* 既に外れている */ } captured.delete(e.pointerId); }
    if (pointers.size < 2) pinch = null;
    if (e.type === 'pointerup' && pointers.size === 0 && moved < 8) {
      const t = now();
      if (lastTap !== null && t - lastTap < 350) { lastTap = null; setView(DEFAULT_VIEW.yaw, DEFAULT_VIEW.pitch, 1); } else lastTap = t;
    }
  };
  listen(cv, 'pointerup', up); listen(cv, 'pointercancel', up);
  listen(cv, 'wheel', (e) => { e.preventDefault(); setView(view.yaw, view.pitch, view.zoom * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

  // 大きさ（0 のときは描かない）
  const resize = () => {
    const r = wrap.getBoundingClientRect();
    const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
    size = { w: Math.round(r.width), h: Math.round(r.height), dpr };
    cv.width = Math.round(size.w * dpr); cv.height = Math.round(size.h * dpr);
    cv.style.width = size.w + 'px'; cv.style.height = size.h + 'px';
    const pw = $('.solid-pwrap').getBoundingClientRect();
    psize = { w: Math.round(pw.width), h: Math.round(pw.height), dpr };
    for (const c of [svCv, sgCv]) { c.width = Math.round(psize.w * dpr); c.height = Math.round(psize.h * dpr); }   // 大きさは CSS（枠いっぱい）。ここで style を変えると大きさの監視が回り続ける
    request();
  };
  // 初めの立体：#solid=<名前> の典型例（無い名前なら、くさびで開いて知らせる）。無ければくさび
  //   deps.initial：{ src, box, axis }（問題の解説から開くとき。links.js）。典型例より先に使う
  const first = deps.initial || (deps.preset ? PR.presetById(deps.preset) : null);
  if (first) { iq.src = first.src; iq.box = first.box; }
  loadIneq(iq.src, iq.box);
  $('.iq-src').value = iq.src; $('.iq-box').value = String(iq.box);
  syncPreset();
  measure();
  const c0 = first ? 'xyz'.indexOf(first.axis) : 2;
  pl = { c: c0, t: midCoord(bbNow(), c0) };
  if (deps.preset && !deps.initial && !first) { const n = $('.iq-note'); n.hidden = false; n.textContent = `典型例「${deps.preset}」は見つかりません。初めの立体（くさび）で開きました。`; }
  let ro = null;
  if (RO) { ro = new RO(resize); ro.observe(wrap); ro.observe($('.solid-pwrap')); }
  resize();
  // 明るい・暗いの切り替え（設定の「自動」のとき）に描き直す
  if (mm) { const q = mm('(prefers-color-scheme: dark)'); if (q && q.addEventListener) listen(q, 'change', request); }
  update();

  return {
    ok: true,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (frame) { caf(frame); frame = 0; }
      if (ro) { ro.disconnect(); ro = null; }
      if (worker) { worker.terminate(); worker = null; }
      for (const t of timers) { if (t && t.stop) t.stop(); else { clearTimeout(t); clearInterval(t); } }
      timers.clear();
      for (const [id, el] of captured) { try { el.releasePointerCapture(id); } catch { /* 既に外れている */ } }
      captured.clear(); pointers.clear();
      while (offs.length) offs.pop()();
    },
    get destroyed() { return destroyed; },
    // テスト・確かめ用
    get state() { return { view: { ...view }, plane: { axis: 'xyz'[pl.c], t: pl.t }, axes: showAxes, ineq: { src: iq.src, box: iq.box }, preset: $('.iq-preset').value || null }; },
    get last() { return last; },
    get listeners() { return offs.length; },
    setPlane(p) { pl = { ...pl, ...p }; update(); },
    setView,
    drawNow: draw,
  };
}

export function mountSolid(root, opts = {}) { return createSolidView(root, { preset: opts.preset || null }); }
