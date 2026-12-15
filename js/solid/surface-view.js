// 空間の断面「曲面」の画面（v0.58.0・P4d-1）：曲面 z = F(x, y)（定義域 D）を平面 x = t・y = t・z = k で切る。
//   - x = t・y = t：切り口の曲線 z = F(t, u) と、その上の最小（白丸）・最大（黒丸）。右の図は m(t)・M(t) のグラフ（予選）、
//     全体の最小・最大はその最小・最大（決勝）
//   - z = k：xy 平面の等高線 F = k（D の中。逆像法）。右の図は x = t の m(t)・M(t) と横の線 k（等高線がある t の範囲が分かる）
//   - 面積・体積は出さない。数値の値と、区間演算の必ず含む範囲（詳しく）。計算は軽いので画面の流れで（Worker は使わない）
//   - 文字の定数：立体と同じ（動かしている間は切り口と面だけ。離すと m(t)・M(t) と全体の最小・最大）
//   - 立体の画面（view.js）と同じ部品・クラス名（スマホの並びも同じ CSS）。何も保存しない。URL を書き換えない
//   createSurfaceView(root, deps)：deps は view.js と同じ（raf・caf・ResizeObserver・now・matchMedia）に加えて
//     initial：{ f, d, box, axis, params }（解説から開くとき）・link：url.js の parseSurfaceLink の結果・share(frag)・mode：{ onSwitch(name) }
import * as SF from './surface.js';
import * as CAM from './camera.js';
import * as R from './render.js';
import * as PN from './panel.js';
import * as UL from './url.js';
import { coordRange, coordFromK, coordTyped, midCoord, fmtNum, DEFAULT_VIEW, PARAM_DEFAULT, PARAM_STEP, modeSwitchHTML, FILE_VERSIONS as VIEW_FILES } from './view.js';
export const FILE_VERSION = '0.70.16';
// 版の確かめ（app.js の checkSolidVersions）：立体の画面のファイルと、曲面の 2 つ
export const FILE_VERSIONS = { ...VIEW_FILES, 'js/solid/surface-view.js': FILE_VERSION, 'js/solid/surface.js': SF.FILE_VERSION };
export const DEFAULT_SURFACE = Object.freeze({ f: 'x^2-y^2', d: '', box: 2, axis: 'x' });
const MESH_N = 40, ZMIN = 0.3, ZMAX = 5;
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 数の表示：有効数字 6 桁。絶対値が 1e-12 未満は 0（丸めの誤差で −1e-16 などと出さないように）
const fmt6 = (v) => (Number.isFinite(v) ? (Math.abs(v) < 1e-12 ? '0' : String(+v.toPrecision(6))) : v > 0 ? '∞' : v < 0 ? '−∞' : '—');
// 点の座標：最大・最小の点は黄金分割で 1e-8 程度までしか決まらない（平らな山の頂上）ので、絶対値が 1e-6 未満は 0 と出す
const fmtPt = (v) => fmt6(Math.abs(v) < 1e-6 ? 0 : v);
const U_NAME = ['y', 'x'];   // x = t の切り口の横軸は y、y = t は x

function ctlRow(key, label) {
  return `<div class="solid-row coord" data-k="${key}">
    <label for="sf-${key}">${esc(label)}</label>
    <button type="button" class="btn sv-step" data-s="-1" aria-label="${esc(label)}を減らす">−</button>
    <div class="sv-track"><input type="range" id="sf-${key}" min="0" max="100" step="1"></div>
    <button type="button" class="btn sv-step" data-s="1" aria-label="${esc(label)}を増やす">＋</button>
    <input type="number" class="sv-num" step="any" aria-label="${esc(label)}">
  </div>`;
}
// 平面の式（例「x = 0.5」「z ≈ 1.333」）
export const planeEq = (c, t) => { const f = fmtNum(t); return `${'xyz'[c]} ${f.approx ? '≈' : '='} ${f.text}`; };

export function createSurfaceView(root, deps = {}) {
  const raf = deps.raf || ((f) => requestAnimationFrame(f));
  const caf = deps.caf || ((id) => cancelAnimationFrame(id));
  const RO = deps.ResizeObserver === undefined ? globalThis.ResizeObserver : deps.ResizeObserver;
  const now = deps.now || (() => performance.now());
  const mm = deps.matchMedia === undefined ? globalThis.matchMedia : deps.matchMedia;
  let destroyed = false;
  const offs = [];
  const listen = (t, type, fn, opt) => { t.addEventListener(type, fn, opt); offs.push(() => t.removeEventListener(type, fn, opt)); };
  root.innerHTML = `
    <h2 class="solid-title">空間の断面</h2>
    ${deps.mode ? modeSwitchHTML('surface') : ''}
    <div class="solid-ineq sf-in">
      <div class="iq-line"><label class="sf-zeq" for="sf-f">z =</label><input id="sf-f" class="iq-src sf-f" type="text" inputmode="text" autocomplete="off" spellcheck="false" aria-label="曲面の式 F(x, y)（z = の右側）"><button type="button" class="btn iq-go">描く</button></div>
      <div class="iq-line"><label class="sf-dlabel" for="sf-d">定義域</label><input id="sf-d" class="iq-src sf-d" type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="なし（範囲いっぱい）">
        <select class="iq-preset sf-preset" aria-label="曲面の例を選ぶ"><option value="">例</option>${SF.SURFACE_PRESETS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
      <p class="iq-err" role="alert" hidden></p>
    </div>
    <div class="solid-iqopt">
      <div class="iq-line"><label for="sf-box" class="iq-boxlabel">計算の範囲 |x|, |y| ≤</label><input id="sf-box" class="iq-box sv-num" type="number" min="1" max="20" step="0.5"></div>
      <div class="btn-row iq-sharerow"${deps.share ? '' : ' hidden'}><button type="button" class="btn iq-share">この曲面のリンクをコピー</button></div>
      <p class="iq-note" role="status" hidden></p>
      <p class="muted iq-help">曲面は z = の右側を x と y の式で書きます。定義域は x と y の不等式をカンマで区切って ${SF.MAX_DOM} つまで。例：x^2+y^2&lt;=4, x+y&gt;=2。F が計算できない点（0 で割るなど）は使いません。使える関数は sqrt・abs・sin・cos・exp。</p>
    </div>
    <div class="solid-wrap"><canvas class="solid-cv" role="img" aria-label=""></canvas></div>
    <p class="solid-sum" aria-live="polite"></p>
    <div class="btn-row solid-vbtn">
      <button type="button" class="btn" data-v="reset">視点を戻す</button>
      <button type="button" class="btn" data-v="fit">全体を表示</button>
      <button type="button" class="btn" data-v="face">切り口を正面から</button>
      <button type="button" class="btn" data-v="axes" aria-pressed="true">座標軸を表示</button>
    </div>
    <div class="segment solid-coord sf-coord" role="group" aria-label="切る平面">
      <button type="button" data-ax="x" aria-pressed="false" aria-label="x = 一定の平面で切る（y を動かす：予選決勝法）"><i>x</i> = 一定</button>
      <button type="button" data-ax="y" aria-pressed="false" aria-label="y = 一定の平面で切る（x を動かす：予選決勝法）"><i>y</i> = 一定</button>
      <button type="button" data-ax="z" aria-pressed="false" aria-label="z = 一定の平面で切る（等高線：逆像法）"><i>z</i> = 一定</button>
    </div>
    <div class="solid-ctl">${ctlRow('pos', 'x')}</div>
    <div class="btn-row solid-pbtn">
      <button type="button" class="btn" data-p="reset">平面を戻す</button>
    </div>
    <div class="solid-params" role="group" aria-label="文字の定数" hidden></div>
    <section class="solid-panel" aria-label="切り口と最小・最大">
      <h3 class="solid-ph">切り口と最小・最大 <span class="solid-badge num">数値</span></h3>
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
  if (mm) { const q = mm('(min-width: 900px)'); if (q && q.matches) $('.solid-more').open = true; }

  // 曲面の状態。何も保存しない
  //   ex・ey：切り口が空でない x・y の範囲。zr：面の z の範囲（表示の箱）。prof：軸（0 x・1 y）ごとの m(t)・M(t)。glob：全体の必ず含む範囲
  const sf = { f: DEFAULT_SURFACE.f, d: DEFAULT_SURFACE.d, box: DEFAULT_SURFACE.box, S: null, err: null, gen: 0, ex: null, ey: null, zr: null, mesh: null,
    prof: new Map(), glob: undefined, cur: null, params: {}, pspec: {}, names: [], light: false, heavy: 0 };
  let view = { ...DEFAULT_VIEW };
  let showAxes = true;
  let pl = { c: 0, t: 0 };
  let size = { w: 0, h: 0, dpr: 1 }, psize = { w: 0, h: 0, dpr: 1 };
  let frame = 0, last = null;
  const timers = new Set(), captured = new Map();
  let center = [0, 0, 0], radius = 1;
  // 平面の座標の範囲（coordRange に渡す箱）：x・y は切り口が空でない範囲、z は面の値の範囲
  const bb3 = () => (sf.ex ? [sf.ex, sf.ey, sf.zr] : null);
  const measure = () => {
    const bb = bb3() || [[-1, 1], [-1, 1], [-1, 1]];
    center = bb.map(([a, b]) => (a + b) / 2);
    radius = Math.max(1e-6, Math.hypot(...bb.map(([a, b]) => (b - a) / 2)));
  };

  // 入力を読む（失敗したら前の曲面のまま、理由を出す）。light：文字の定数を動かしている間（m(t)・M(t) と全体の範囲は計算しない）
  function load(f, d, box, { spec = null, light = false } = {}) {
    const pn = SF.surfaceParamNames(f, d);
    if (pn.error) { sf.err = pn.error; return false; }
    const params = {}, pspec = {};
    for (const n of pn.names) {
      const sp = (spec && spec[n]) || null, keep = !sp && n in sf.params;
      params[n] = sp ? sp.value : keep ? sf.params[n] : PARAM_DEFAULT.value;
      pspec[n] = sp ? { min: sp.min, max: sp.max } : keep ? sf.pspec[n] : { min: PARAM_DEFAULT.min, max: PARAM_DEFAULT.max };
    }
    const S = SF.parseSurface(f, d, params);
    if (!S.ok) { sf.err = S.error; return false; }
    const ex = SF.extentT(S, 0, box), ey = ex ? SF.extentT(S, 1, box) : null;
    if (!ex || !ey) { sf.err = `定義域が空です（計算の範囲 |x|, |y| ≤ ${box} の中に、F が計算できる点がありません）`; return false; }
    const mesh = SF.mesh(S, [ex, ey], MESH_N);
    let z0 = Infinity, z1 = -Infinity;
    for (const z of mesh.z) if (Number.isFinite(z)) { if (z < z0) z0 = z; if (z > z1) z1 = z; }
    if (!(z1 >= z0)) { z0 = -1; z1 = 1; }
    const namesChanged = pn.names.join() !== sf.names.join();
    Object.assign(sf, { err: null, f, d, box, S, ex, ey, mesh, params, pspec, names: pn.names, light, zr: zRange(z0, z1) });
    sf.gen++; sf.prof.clear(); sf.glob = undefined; sf.cur = null;
    if (!light) sf.heavy++;
    if (namesChanged) buildParams();
    return true;
  }
  const zRange = (z0, z1) => { const m = Math.max(1e-6, (z1 - z0) * 0.04); return [z0 - m, z1 + m]; };
  // m(t)・M(t)（軸 0・1）。z = k のときは x の向きを使う。全体の最小・最大で z の範囲を広げる（格子の外れ値を含めるため）
  function prof(c) {
    if (sf.light) return null;
    if (!sf.prof.has(c)) {
      const P = SF.profile(sf.S, c, sf.box);
      sf.prof.set(c, P);
      if (P && P.min && P.max) { const zr = zRange(Math.min(sf.zr[0], P.min.v), Math.max(sf.zr[1], P.max.v)); if (zr[0] < sf.zr[0] || zr[1] > sf.zr[1]) { sf.zr = zr; measure(); } }
    }
    return sf.prof.get(c);
  }
  function glob() {
    if (sf.light) return null;
    if (sf.glob === undefined) sf.glob = SF.globalBounds(sf.S, sf.box, prof(0));
    return sf.glob;
  }
  // 今の切り口（t と曲面が変わったときだけ）
  function current() {
    const key = `${sf.gen}:${pl.c}:${pl.t}`;
    if (sf.cur && sf.cur.key === key) return sf.cur;
    if (pl.c < 2) {
      const r = SF.slice(sf.S, pl.c, pl.t, sf.box);
      sf.cur = { key, r, b: sf.light ? null : SF.sliceBounds(sf.S, pl.c, pl.t, sf.box, r) };
    } else sf.cur = { key, L: SF.level(sf.S, pl.t, pad2([sf.ex, sf.ey]), 96) };
    return sf.cur;
  }
  const pad2 = (b2) => b2.map(([a, b]) => { const m = Math.max(0.05, (b - a) * 0.06); return [a - m, b + m]; });

  const clear = (k, cx) => { cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, k.width, k.height); };
  const paramText = () => sf.names.map(n => `${n} = ${fmtNum(sf.params[n]).text}`).join('、');
  const at = (c, t, u) => (c === 0 ? `(x, y) = (${fmtPt(t)}, ${fmtPt(u)})` : `(x, y) = (${fmtPt(u)}, ${fmtPt(t)})`);
  const draw = () => {
    frame = 0;
    if (destroyed) return;
    const theme = R.themeFrom(root), { c, t } = pl, bb = bb3(), eq = planeEq(c, t);
    if (!bb || !sf.S) { clear(cv, ctx); clear(svCv, svCtx); clear(sgCv, sgCtx); sumEl.textContent = sf.err || ''; return; }
    const cur = current(), vb = CAM.viewBasis(view.yaw, view.pitch);
    const scale = (Math.min(size.w, size.h) / 2) * 0.78 / radius * view.zoom;
    const proj = { u: vb.u, v: vb.v, w: vb.w, c: center, scale, width: size.w, height: size.h, dpr: size.dpr };
    const P0 = prof(c < 2 ? c : 0), G = glob();
    // 3D：面・平面・切り口（x = t・y = t は曲線と最小・最大の点、z = k は等高線）
    const curve = c < 2 ? cur.r.pts.map(l => l.map(([u, z]) => (c === 0 ? [t, u, z] : [u, t, z]))) : [];
    const marks = c < 2 ? [cur.r.min, cur.r.max].filter(Boolean).map(q => (c === 0 ? [t, q.u, q.v] : [q.u, t, q.v])) : [];
    R.drawSurfaceScene(ctx, { mesh: sf.mesh, bb, c, t, curve, segs: c === 2 ? cur.L.segs : null, marks, axes: showAxes }, proj, theme);
    // 左：切り口の曲線（u, z）か、xy 平面の等高線
    const po = { width: psize.w, height: psize.h, dpr: psize.dpr };
    if (c < 2) PN.drawSurfaceSlice(svCtx, cur.r, { ...po, box: [pad2([c === 0 ? sf.ey : sf.ex])[0], sf.zr], names: [U_NAME[c], 'z'] }, theme);
    else PN.drawSurfaceLevel(svCtx, cur.L, sf.mesh, { ...po, box: pad2([sf.ex, sf.ey]), names: ['x', 'y'] }, theme);
    // 右：m(t)・M(t)（文字の定数を動かしている間は描かない）
    if (P0) PN.drawSurfaceProfile(sgCtx, P0, { ...po, name: c < 2 ? 'xy'[c] : 'x', t: c < 2 ? t : null, k: c === 2 ? t : null, cur: c < 2 ? cur.r : null }, theme);
    else clear(sgCv, sgCtx);
    // 文
    const light = sf.light, lightMsg = '文字の定数を動かしています。離すと m(t)・M(t) と全体の最小・最大を計算します';
    let sTxt, lines, lines2 = [];
    if (c < 2) {
      const r = cur.r, un = U_NAME[c], Fe = c === 0 ? `F(${fmt6(t)}, ${un})` : `F(${un}, ${fmt6(t)})`;
      sTxt = r.min ? `切り口 z = ${Fe}：最小 ${fmt6(r.min.v)}（${un} = ${fmtPt(r.min.u)}）・最大 ${fmt6(r.max.v)}（${un} = ${fmtPt(r.max.u)}）` : '切り口なし（この平面は定義域と交わりません）';
      lines = [`<p class="solid-sfx iq-head">平面 ${'xy'[c]} = t の切り口 z = F の最小 m(t)・最大 M(t)（数値。予選決勝法）</p>`,
        r.min ? `<p>${'xy'[c]} = ${fmt6(t)}：m = ${fmt6(r.min.v)}（${un} = ${fmtPt(r.min.u)}）、M = ${fmt6(r.max.v)}（${un} = ${fmtPt(r.max.u)}）</p>` : `<p>${'xy'[c]} = ${fmt6(t)}：切り口なし</p>`];
      if (cur.b) lines2.push(`<p>必ず含む範囲：m(${fmt6(t)}) ≥ ${fmt6(cur.b.lo)}、M(${fmt6(t)}) ≤ ${fmt6(cur.b.hi)}（区間演算${cur.b.capped ? '。箱の数の上限で打ち切り' : ''}）</p>`);
      if (r.I.length) lines2.push(`<p>切り口の ${un} の範囲：${r.I.map(([a, b]) => `${fmt6(a)} ≤ ${un} ≤ ${fmt6(b)}`).join('、')}</p>`);
    } else {
      const has = cur.L.segs.length > 0;
      sTxt = `等高線 F(x, y) = ${fmt6(t)}：${has ? 'あり' : 'なし'}`;
      lines = [`<p class="solid-sfx iq-head">平面 z = k の切り口：等高線 F(x, y) = k（D の中。逆像法）</p>`,
        `<p>k = ${fmt6(t)}：F(x, y) = k となる (x, y) が D の中に${has ? 'あります' : '見つかりません'}</p>`];
    }
    if (light) lines.push(`<p class="iq-light">${esc(lightMsg)}</p>`);
    else if (P0 && P0.min) {
      const mn = P0.min, mx = P0.max;
      lines.push(`<p class="sf-fin">全体：最小 ${fmt6(mn.v)}（${at(c < 2 ? c : 0, mn.t, mn.u)}）・最大 ${fmt6(mx.v)}（${at(c < 2 ? c : 0, mx.t, mx.u)}）</p>`);
      if (c === 2) lines.push(`<p>z = k の等高線があるのは ${fmt6(mn.v)} ≤ k ≤ ${fmt6(mx.v)} のとき（数値）</p>`);
      if (G) lines2.push(`<p>全体の必ず含む範囲：最小 ≥ ${fmt6(G.lo)}、最大 ≤ ${fmt6(G.hi)}（区間演算${G.capped ? '。箱の数の上限で打ち切り' : ''}）</p>`);
    }
    lines2.push(`<p>切り口が空でない範囲：${fmt6(sf.ex[0])} ≤ x ≤ ${fmt6(sf.ex[1])}、${fmt6(sf.ey[0])} ≤ y ≤ ${fmt6(sf.ey[1])}</p>`);
    lines2.push('<p class="muted">最小・最大は標本と黄金分割で求めた数値です。必ず含む範囲は区間演算で、定義域の端では外側に甘くなります。面積・体積は出しません（曲面の切り口は曲線です）。</p>');
    sumEl.textContent = sf.names.length ? `平面：${eq}　${paramText()}　${sTxt}` : `平面：${eq}　${sTxt}`;
    cv.setAttribute('aria-label', `曲面 z = ${sf.f} と平面。${sumEl.textContent}`);
    svCv.setAttribute('aria-label', c < 2 ? `切り口の曲線（${U_NAME[c]}, z）。${sTxt}` : `xy 平面の定義域と等高線。${sTxt}`);
    sgCv.setAttribute('aria-label', light ? `m(t)・M(t) のグラフ。${lightMsg}` : P0 && P0.min ? `${c < 2 ? 'xy'[c] : 'x'} = t の切り口の最小 m(t)・最大 M(t) のグラフ。全体の最小 ${fmt6(P0.min.v)}・最大 ${fmt6(P0.max.v)}` : 'm(t)・M(t) のグラフ');
    $('.solid-ptext').innerHTML = lines.join('');
    $('.solid-ptext2').innerHTML = lines2.join('');
    last = { axis: 'xyz'[c], t, light, params: { ...sf.params }, f: sf.f, d: sf.d, axes: showAxes,
      slice: c < 2 ? { min: cur.r.min ? { ...cur.r.min } : null, max: cur.r.max ? { ...cur.r.max } : null, I: cur.r.I.map(x => [...x]), bounds: cur.b ? { ...cur.b } : null } : null,
      level: c === 2 ? { segs: cur.L.segs.length } : null,
      global: P0 && P0.min ? { min: { ...P0.min }, max: { ...P0.max }, bounds: G ? { lo: G.lo, hi: G.hi, capped: G.capped } : null } : null };
  };
  const request = () => { if (!destroyed && !frame) frame = raf(draw); };

  const syncCtl = () => {
    const { c, t } = pl, name = 'xyz'[c], { kmin, kmax } = coordRange(bb3(), c);
    row.querySelector('label').textContent = name;
    row.querySelector('.sv-step[data-s="-1"]').setAttribute('aria-label', `${name}を減らす`);
    row.querySelector('.sv-step[data-s="1"]').setAttribute('aria-label', `${name}を増やす`);
    num.setAttribute('aria-label', c < 2 ? `${name} 座標` : 'z = k の k');
    range.min = String(kmin); range.max = String(kmax);
    range.value = String(Math.max(kmin, Math.min(kmax, Math.round(t * 100))));
    num.min = String(kmin / 100); num.max = String(kmax / 100);
    if (document.activeElement !== num) num.value = String(Number(t.toFixed(4)) + 0);
    for (const b of root.querySelectorAll('.sf-coord button')) { const on = b.dataset.ax === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    const ab = $('[data-v="axes"]'); ab.classList.toggle('on', showAxes); ab.setAttribute('aria-pressed', String(showAxes));
  };
  const update = () => { syncCtl(); request(); };
  const setK = (k) => { pl.t = coordFromK(bb3(), pl.c, k); update(); };
  const setTyped = (v) => { if (Number.isFinite(v)) pl.t = coordTyped(bb3(), pl.c, v); update(); };
  const setAxis = (name) => { const c = 'xyz'.indexOf(name); if (c < 0 || c === pl.c) return; pl = { c, t: midCoord(bb3(), c) }; update(); };
  listen(range, 'input', () => setK(Number(range.value)));
  listen(num, 'change', () => setTyped(Number(num.value)));
  listen(num, 'blur', syncCtl);
  for (const b of row.querySelectorAll('.sv-step')) holdRepeat(b, () => setK(Math.round(pl.t * 100) + Number(b.dataset.s)));
  // 押し続けると繰り返す（view.js と同じ）
  function holdRepeat(btn, fn, onEnd = null, offList = offs) {
    let t1 = null, t2 = null, active = false;
    const on = (t, ty, f) => { t.addEventListener(ty, f); offList.push(() => t.removeEventListener(ty, f)); };
    const stop = () => { if (t1) { clearTimeout(t1); timers.delete(t1); t1 = null; } if (t2) { clearInterval(t2); timers.delete(t2); t2 = null; } };
    on(btn, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      try { btn.setPointerCapture(e.pointerId); captured.set(e.pointerId, btn); } catch { /* 取れなくても動く */ }
      stop(); active = true; fn();
      t1 = setTimeout(() => { timers.delete(t1); t1 = null; t2 = setInterval(fn, 80); timers.add(t2); }, 400); timers.add(t1);
    });
    const end = (e) => {
      stop();
      if (e && captured.get(e.pointerId) === btn) { try { btn.releasePointerCapture(e.pointerId); } catch { /* 既に外れている */ } captured.delete(e.pointerId); }
      if (active) { active = false; if (onEnd) onEnd(); }
    };
    for (const ty of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) on(btn, ty, end);
    on(btn, 'click', (e) => { if (e.detail === 0) { fn(); if (onEnd) onEnd(); } });
    timers.add({ stop });
  }
  // 文字の定数（view.js と同じ操作）
  const pOffs = [];
  function buildParams() {
    const host = $('.solid-params');
    while (pOffs.length) pOffs.pop()();
    host.innerHTML = sf.names.length ? `<p class="solid-sfx iq-phead">文字の定数（動かしている間は切り口だけ。離すと m(t)・M(t) と全体の最小・最大を計算します）</p>${sf.names.map(n => ctlRow('p-' + n, n)).join('')}` : '';
    host.hidden = !sf.names.length;
    const on = (t, ty, f) => { t.addEventListener(ty, f); pOffs.push(() => t.removeEventListener(ty, f)); };
    for (const n of sf.names) {
      const r = host.querySelector(`.solid-row[data-k="p-${n}"]`), rg = r.querySelector('input[type=range]'), nb = r.querySelector('.sv-num');
      rg.setAttribute('aria-label', `文字の定数 ${n}`); nb.setAttribute('aria-label', `文字の定数 ${n} の値`);
      r.querySelector('.sv-step[data-s="-1"]').setAttribute('aria-label', `${n}を減らす`);
      r.querySelector('.sv-step[data-s="1"]').setAttribute('aria-label', `${n}を増やす`);
      on(rg, 'input', () => setParam(n, Number(rg.value) / 100, true));
      on(rg, 'change', () => commitParams());
      on(nb, 'change', () => { const v = Number(nb.value); if (Number.isFinite(v)) typedParam(n, v); else syncParams(); });
      on(nb, 'blur', syncParams);
      for (const b of r.querySelectorAll('.sv-step')) holdRepeat(b, () => setParam(n, Math.round(sf.params[n] / PARAM_STEP + Number(b.dataset.s)) * PARAM_STEP, true), commitParams, pOffs);
    }
    syncParams();
  }
  function syncParams() {
    for (const n of sf.names) {
      const r = $(`.solid-row[data-k="p-${n}"]`); if (!r) continue;
      const rg = r.querySelector('input[type=range]'), nb = r.querySelector('.sv-num'), sp = sf.pspec[n], v = sf.params[n];
      rg.min = String(Math.round(sp.min * 100)); rg.max = String(Math.round(sp.max * 100));
      rg.value = String(Math.max(Math.round(sp.min * 100), Math.min(Math.round(sp.max * 100), Math.round(v * 100))));
      nb.min = String(sp.min); nb.max = String(sp.max);
      if (document.activeElement !== nb) nb.value = String(Number(v.toFixed(4)) + 0);
    }
  }
  const showErr = () => { const er = $('.iq-err'); er.hidden = !sf.err; er.textContent = sf.err || ''; };
  function setParam(n, v, light) {
    const sp = sf.pspec[n]; v = Math.max(sp.min, Math.min(sp.max, Math.round(v * 100) / 100));
    if (v === sf.params[n] && sf.light === light) return;
    sf.params = { ...sf.params, [n]: v };
    if (!load(sf.f, sf.d, sf.box, { light })) { showErr(); return; }
    if (!light) measure();
    pl = { ...pl, t: coordTyped(bb3(), pl.c, pl.t) };
    syncParams(); update();
  }
  function commitParams() {
    if (!sf.names.length) return;
    if (!load(sf.f, sf.d, sf.box)) { showErr(); return; }
    measure();
    pl = { ...pl, t: coordTyped(bb3(), pl.c, pl.t) };
    syncParams(); update();
  }
  function typedParam(n, v) {
    const sp = sf.pspec[n];
    sf.pspec = { ...sf.pspec, [n]: { min: Math.min(sp.min, v), max: Math.max(sp.max, v) } };
    sf.params = { ...sf.params, [n]: v };
    commitParams();
  }

  // 「描く」：入力を読み直す（範囲は 1〜20）。読めたら軸はそのまま（例を選んだときはその軸）、位置は真ん中
  const syncPreset = () => { const f = $('.sf-f').value.trim(), d = $('.sf-d').value.trim(), b = Number($('.iq-box').value); const p = SF.SURFACE_PRESETS.find(q => q.f === f && q.d === d && q.box === b); $('.iq-preset').value = p ? p.id : ''; };
  const apply = (axis = null) => {
    const f = $('.sf-f').value, d = $('.sf-d').value, box = Math.max(1, Math.min(20, Number($('.iq-box').value) || 3));
    const okLoad = load(f.trim(), d.trim(), box);
    showErr(); if (okLoad) $('.iq-err').hidden = true;
    $('.iq-box').value = String(sf.box);
    if (okLoad) { measure(); const c = axis ? 'xyz'.indexOf(axis) : pl.c; pl = { c, t: midCoord(bb3(), c) }; view = { ...view, zoom: 1 }; }
    syncPreset(); update();
  };
  const usePreset = (p) => { $('.sf-f').value = p.f; $('.sf-d').value = p.d; $('.iq-box').value = String(p.box); $('.iq-note').hidden = true; apply(p.axis); };
  listen($('.iq-preset'), 'change', () => { const p = SF.surfacePresetById($('.iq-preset').value); if (p) usePreset(p); });
  for (const s of ['.sf-f', '.sf-d', '.iq-box']) listen($(s), 'input', syncPreset);
  listen($('.iq-go'), 'click', () => apply());
  for (const s of ['.sf-f', '.sf-d']) listen($(s), 'keydown', (e) => { if (e.key === 'Enter') apply(); });
  listen($('.iq-box'), 'change', () => apply());
  listen($('.iq-share'), 'click', () => { if (deps.share) deps.share(UL.surfaceLink({ f: sf.f, d: sf.d, box: sf.box, axis: 'xyz'[pl.c], params: sf.params, pspec: sf.pspec })); });
  listen($('.sf-coord'), 'click', (e) => { const b = e.target.closest('button[data-ax]'); if (b) setAxis(b.dataset.ax); });
  listen($('.solid-pbtn'), 'click', (e) => { if (e.target.closest('button[data-p="reset"]')) { pl = { c: 0, t: midCoord(bb3(), 0) }; update(); } });
  if (deps.mode) listen($('.solid-mode'), 'click', (e) => { const b = e.target.closest('button[data-mode]'); if (b && b.dataset.mode !== 'surface') deps.mode.onSwitch(b.dataset.mode); });

  // 視点
  const setView = (yaw, pitch, zoom = view.zoom) => { view = { yaw: CAM.wrapYaw(yaw), pitch: CAM.clampPitch(pitch), zoom: Math.max(ZMIN, Math.min(ZMAX, zoom)) }; request(); };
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
    p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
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
  const resize = () => {
    const r = wrap.getBoundingClientRect(), dpr = Math.min(3, globalThis.devicePixelRatio || 1);
    size = { w: Math.round(r.width), h: Math.round(r.height), dpr };
    cv.width = Math.round(size.w * dpr); cv.height = Math.round(size.h * dpr);
    cv.style.width = size.w + 'px'; cv.style.height = size.h + 'px';
    const pw = $('.solid-pwrap').getBoundingClientRect();
    psize = { w: Math.round(pw.width), h: Math.round(pw.height), dpr };
    for (const c of [svCv, sgCv]) { c.width = Math.round(psize.w * dpr); c.height = Math.round(psize.h * dpr); }
    request();
  };

  // 初めの曲面：deps.initial（解説から）・deps.link（#solid=f=…）・deps.preset（例の名前）。読めなければ初めの曲面で開いて知らせる
  const link = deps.link || null;
  let first = deps.initial || (link && link.f ? { f: link.f, d: link.d, box: link.box, axis: link.axis, params: link.params } : null) || (deps.preset ? SF.surfacePresetById(deps.preset) : null);
  let linkErr = null;
  if (!first || !load(first.f, first.d || '', first.box, { spec: first.params || null })) {
    if (first) linkErr = sf.err;
    first = null; load(DEFAULT_SURFACE.f, DEFAULT_SURFACE.d, DEFAULT_SURFACE.box);
  }
  $('.sf-f').value = linkErr !== null && link ? link.f : sf.f; $('.sf-d').value = linkErr !== null && link ? link.d : sf.d; $('.iq-box').value = String(linkErr !== null && link ? link.box : sf.box);
  if (linkErr !== null) { const er = $('.iq-err'); er.hidden = false; er.textContent = linkErr; }
  if (link) {
    const lines = [...(linkErr !== null || !link.f ? ['リンクの曲面を読めませんでした。初めの曲面（鞍形）で開いています。入力欄の式を直して「描く」を押してください。'] : []), ...link.notes];
    if (lines.length) { const n = $('.iq-note'); n.hidden = false; n.textContent = linkErr !== null || !link.f ? lines.join(' ') : `リンクの一部を直して開きました：${lines.join('、')}`; }
  }
  syncPreset();
  measure();
  const c0 = first ? Math.max(0, 'xyz'.indexOf(first.axis || 'x')) : 0;
  pl = { c: c0, t: midCoord(bb3(), c0) };
  let ro = null;
  if (RO) { ro = new RO(resize); ro.observe(wrap); ro.observe($('.solid-pwrap')); }
  resize();
  if (mm) { const q = mm('(prefers-color-scheme: dark)'); if (q && q.addEventListener) listen(q, 'change', request); }
  update();

  return {
    ok: true,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (frame) { caf(frame); frame = 0; }
      if (ro) { ro.disconnect(); ro = null; }
      for (const t of timers) { if (t && t.stop) t.stop(); else { clearTimeout(t); clearInterval(t); } }
      timers.clear();
      for (const [id, el] of captured) { try { el.releasePointerCapture(id); } catch { /* 既に外れている */ } }
      captured.clear(); pointers.clear();
      while (offs.length) offs.pop()();
      while (pOffs.length) pOffs.pop()();
    },
    get destroyed() { return destroyed; },
    get state() { return { mode: 'surface', view: { ...view }, plane: { axis: 'xyz'[pl.c], t: pl.t }, axes: showAxes, surface: { f: sf.f, d: sf.d, box: sf.box }, params: { ...sf.params }, light: sf.light, heavy: sf.heavy, preset: $('.iq-preset').value || null }; },
    get last() { return last; },
    get listeners() { return offs.length + pOffs.length; },
    setParam(n, v, light = false) { if (light) setParam(n, v, true); else { sf.params = { ...sf.params, [n]: v }; commitParams(); } },
    setPlane(p) { pl = { ...pl, ...p }; update(); },
    setView,
    drawNow: draw,
  };
}

export function mountSurface(root, opts = {}) {
  return createSurfaceView(root, { preset: opts.preset || null, link: opts.link ? UL.parseSurfaceLink(opts.link) : null, share: opts.share || null, mode: opts.mode || null });
}
