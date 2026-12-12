// 空間の断面の画面（v0.50.0 から「式で入力」だけ）。x・y・z の不等式で表す立体を、座標平面 x = t・y = t・z = t で切る。
//   3次元の図（視点の操作：回転・拡大、視点を戻す・全体を表示・断面を正面から・座標軸の表示）、断面図、S(t) のグラフ、
//   断面積・体積の数値と範囲。何も保存しない（入力した式も、文字の定数の値も保存しない）。
//   文字の定数（v0.55.0）：式に a〜w（e・t を除く）の文字があれば、t のスライダーの下に 1 文字 1 行のスライダーを出す（3 つまで）。
//     動かしている間（input・± の押し続け）は軽い計算だけ（粗い箱・輪郭・3D の断面。視点の中心と大きさは動かし始めたときのまま）。
//     離したとき（change・± を離したとき・数を打ち込んだとき）に、詰めた箱・断面積・S(t) のグラフ・体積（Worker）を計算し直す
//   斜めの平面（v0.57.0・P4b-1）：「斜め」を選ぶと、法線 (a, b, c)（−9〜9 の整数）の平面 ax + by + cz = 一定 で切る。
//     スライダーの t は原点から平面までの向きつきの距離（S(t) のグラフの横軸も t。∫ S(t) dt が体積）。
//     今の断面積は別の Worker で（スライダーを止めて少したってから。古い計算はやめる）。S(t) のグラフはいつもの Worker で少しずつ。
//     体積は向きによらないので、軸の向き（x・y・z）で計算した値を出す（計算済みならそれ、無ければ直前の軸で）。斜めでは積分しない
//   mountSolid(root, { preset, link, share }) → { destroy }（app.js から。preset：#solid=<名前> の名前、link：#solid=src=… の元の文字列。
//     どちらも開いたときに一度だけ読む。share(frag)：「この立体のリンクをコピー」で呼ぶ。無ければボタンを出さない）
//   createSolidView(root, deps)      → { destroy, … }（テストでは raf・ResizeObserver・Worker などを差し替える）
// 後片付け（destroy）：rAF の取り消し・ResizeObserver の disconnect・Worker の停止・自分で付けた listener を外す・
//   pointer capture の解放・押し続けの timer を止める。2回目の destroy は何もしない
import * as CAM from './camera.js';
import * as R from './render.js';
import * as PN from './panel.js';
import * as IQ from './ineq.js';
import * as PR from './presets.js';
import * as UL from './url.js';
export const FILE_VERSION = '0.70.14';
// app.js の版の確認用（読み込んだ立体のファイルすべて）。ineq-worker.js は Worker が読む（版は build_dist の検査で揃える）
export const FILE_VERSIONS = { 'js/solid/view.js': FILE_VERSION, 'js/solid/camera.js': CAM.FILE_VERSION, 'js/solid/render.js': R.FILE_VERSION, 'js/solid/panel.js': PN.FILE_VERSION, 'js/solid/ineq.js': IQ.FILE_VERSION, 'js/solid/presets.js': PR.FILE_VERSION, 'js/solid/url.js': UL.FILE_VERSION };
export const DEFAULT_INEQ = 'x^2+y^2<=1, 0<=z<=x';
// 文字の定数のスライダー：自分で式を入れたときは値 1・範囲 0.1〜3・刻み 0.01。範囲の外の値を打ち込んだら、スライダーの範囲を広げる
export const PARAM_DEFAULT = Object.freeze({ value: 1, min: 0.1, max: 3 });
export const PARAM_STEP = 0.01;
const IQ_SLICES = 7, IQ_SAMPLES = 41;
export const POINT_WAIT = 150;   // 斜めの平面：t が止まってから今の断面積を頼むまで（ミリ秒）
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
// 斜めの平面（v0.57.0）：法線 n（整数）の平面 n·p = |n|·t の式（例「x + y + z ≈ 0.866（t = 0.5）」）
export const DEFAULT_TILT = Object.freeze([1, 1, 1]);
export function tiltLhs(n) {
  let out = '';
  n.forEach((k, i) => {
    if (!k) return;
    const a = Math.abs(k), term = `${a === 1 ? '' : a}${'xyz'[i]}`;
    out += out ? (k < 0 ? ` − ${term}` : ` + ${term}`) : (k < 0 ? `−${term}` : term);
  });
  return out;
}
export function tiltEquation(n, t) {
  const d = fmtNum(t * Math.hypot(...n)), tt = fmtNum(t);
  return `${tiltLhs(n)} ${d.approx ? '≈' : '='} ${d.text}（t ${tt.approx ? '≈' : '='} ${tt.text}）`;
}

// 立体・曲面の切り替え（v0.58.0・P4d-1。#solid の画面だけ。deps.mode.onSwitch(名前) で画面を作り直す。何も保存しない）
export function modeSwitchHTML(cur) {
  const b = (m, label) => `<button type="button" data-mode="${m}" aria-pressed="${cur === m}" class="${cur === m ? 'on' : ''}">${label}</button>`;
  return `<div class="segment solid-mode" role="group" aria-label="切るもの">${b('solid', '立体（不等式）')}${b('surface', '曲面 z = F(x, y)')}</div>`;
}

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
    ${deps.mode ? modeSwitchHTML('solid') : ''}
    <div class="solid-ineq">
      <div class="iq-top"><label class="iq-label" for="iq-src">不等式（x・y・z、4 つまで）</label>
        <select class="iq-preset" aria-label="典型例を選ぶ"><option value="">典型例</option>${PR.PRESETS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
      <div class="iq-line"><input id="iq-src" class="iq-src" type="text" inputmode="text" autocomplete="off" spellcheck="false"><button type="button" class="btn iq-go">描く</button></div>
      <p class="iq-err" role="alert" hidden></p>
    </div>
    <div class="solid-iqopt">
      <div class="iq-line"><label for="iq-box" class="iq-boxlabel">計算の範囲 |x|, |y|, |z| ≤</label><input id="iq-box" class="iq-box sv-num" type="number" min="1" max="20" step="0.5"></div>
      <div class="btn-row iq-sharerow"${deps.share ? '' : ' hidden'}><button type="button" class="btn iq-share">この立体のリンクをコピー</button></div>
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
      <button type="button" data-ax="n" aria-pressed="false" aria-label="斜めの平面（法線を決める）">斜め</button>
    </div>
    <div class="solid-tilt" role="group" aria-label="斜めの平面の法線" hidden>
      <div class="iq-line"><span class="iq-tlabel">法線 (a, b, c)</span>${[0, 1, 2].map(i => `<input type="number" class="sv-num iq-tn" data-i="${i}" min="-${IQ.TILT_MAX}" max="${IQ.TILT_MAX}" step="1" inputmode="numeric" aria-label="法線の${'abc'[i]}（${'xyz'[i]} の係数）">`).join('')}</div>
      <p class="iq-terr" role="alert" hidden></p>
      <p class="muted iq-thelp">平面 ax + by + cz = 一定。a・b・c は −${IQ.TILT_MAX}〜${IQ.TILT_MAX} の整数。t は原点から平面までの距離（法線の向きが正）。体積は向きによらないので、軸の向きの計算の値を出します。</p>
    </div>
    <div class="solid-ctl">${ctlRow('pos', 'z')}</div>
    <div class="btn-row solid-pbtn">
      <button type="button" class="btn" data-p="reset">平面を戻す</button>
    </div>
    <div class="solid-params" role="group" aria-label="文字の定数" hidden></div>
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
  //   params：文字の定数の値、pspec：スライダーの範囲（{ min, max }）。light：文字の定数を動かしている間（軽い計算だけ）
  //   tilts・pts（v0.57.0）：斜めの平面の立体と粗い箱（法線ごと）・今の断面積（Worker で求めたもの。t ごと）
  const iq = { src: DEFAULT_INEQ, box: IQ.DEFAULT_BOX, sol: null, bounds: null, err: null, gen: 0, slices: new Map(), prof: new Map(), vol: new Map(), cur: null, tilts: new Map(), pts: new Map(),
    params: {}, pspec: {}, names: [], light: false, heavy: 0 };
  let view = { ...DEFAULT_VIEW };
  let showAxes = true;
  let pl = { c: 2, t: 0, tilt: null };   // 平面：座標 c（0 x・1 y・2 z）= t。tilt（v0.57.0）：斜めの平面の法線（そのとき t は距離、c は直前の軸）
  let lastTilt = [...DEFAULT_TILT];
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
  //   文字の定数：前から同じ文字があればその値のまま、新しい文字は spec（解説から開くとき）か PARAM_DEFAULT の値
  //   light：粗い箱だけ（文字の定数を動かしている間）
  function loadIneq(src, box, { spec = null, light = false } = {}) {
    const pn = IQ.paramNames(src);
    if (pn.error) { iq.err = pn.error; return false; }
    const params = {}, pspec = {};
    for (const n of pn.names) {
      const sp = (spec && spec[n]) || null;
      const keep = !sp && n in iq.params;
      params[n] = sp ? sp.value : keep ? iq.params[n] : PARAM_DEFAULT.value;
      pspec[n] = sp ? { min: sp.min, max: sp.max } : keep ? iq.pspec[n] : { min: PARAM_DEFAULT.min, max: PARAM_DEFAULT.max };
    }
    const sol = IQ.parseSolid(src, params);
    if (!sol.ok) { iq.err = sol.error; return false; }
    const namesChanged = pn.names.join() !== iq.names.join();
    iq.err = null; iq.src = src; iq.box = box; iq.sol = sol; iq.gen++;
    iq.params = params; iq.pspec = pspec; iq.names = pn.names; iq.light = light;
    iq.bounds = IQ.solidBounds(sol, { box, coarse: light });
    if (!light) iq.heavy++;
    iq.slices.clear(); iq.prof.clear(); iq.vol.clear(); iq.cur = null; iq.tilts.clear(); iq.pts.clear();
    if (namesChanged) buildParams();
    return true;
  }
  // 今の平面の座標（v0.57.0）：軸の向きなら元の立体・箱（c は軸）。斜めなら tiltSolid と、その座標の粗い箱（c = 2、key 'n1,1,1' など）
  function tiltOf(n) {
    const k = n.join(',');
    if (!iq.tilts.has(k)) {
      const sol = IQ.tiltSolid(iq.sol, n, iq.box);
      iq.tilts.set(k, { sol, bounds: sol ? IQ.solidBounds(sol, { box: sol.tilt.box, coarse: true }) : { bb: null } });
    }
    return iq.tilts.get(k);
  }
  const G = () => {
    if (pl.tilt && iq.sol) {
      const T = tiltOf(pl.tilt);
      return { key: 'n' + pl.tilt.join(','), sol: T.sol, c: 2, bb: T.bounds.bb, box: T.sol.tilt.box, E: T.sol.tilt.E, n: pl.tilt, names: ['u', 'v'] };
    }
    return { key: 'xyz'[pl.c], sol: iq.sol, c: pl.c, bb: bbNow(), box: iq.box, E: null, n: null, names: axisNames(pl.c) };
  };
  // 平面の2つの座標の範囲（囲む箱を少し広げて）
  const box2 = (g) => { const bb = g.bb || BOX0; return PLANE_AXES[g.c].map(i => { const [a, b] = bb[i], m = Math.max(0.05, (b - a) * 0.06); return [a - m, b + m]; }); };
  // 今の t の断面（面積の値・範囲と境界の線）。t と立体が変わったときだけ計算し直す
  //   文字の定数を動かしている間（light）は輪郭だけ（断面積は離したときに）。斜めの平面の断面積は Worker（pointSect。届くまで null）
  function current(g, t) {
    const key = `${iq.gen}:${g.key}:${t}`;
    if (iq.cur && iq.cur.key === key) { if (!iq.cur.sect && !iq.light && g.n) iq.cur.sect = iq.pts.get(key) || null; return iq.cur; }
    const [uR, vR] = box2(g);
    iq.cur = { key, t, sect: iq.light ? null : g.n ? pointSect(g, t, key) : IQ.sectionArea(g.sol, g.c, t, { box: g.box }), loops: IQ.contours(g.sol, g.c, t, uR, vR, 96).loops };
    return iq.cur;
  }
  function slices(g) {
    if (iq.slices.has(g.key)) return iq.slices.get(g.key);
    const bb = g.bb, [uR, vR] = box2(g), out = [], c = g.c;
    for (let k = 0; k < IQ_SLICES; k++) { const t = bb[c][0] + (bb[c][1] - bb[c][0]) * (k + 0.5) / IQ_SLICES; out.push({ t, loops: IQ.contours(g.sol, c, t, uR, vR, 72).loops }); }
    iq.slices.set(g.key, out);
    return out;
  }
  // 斜めの平面の今の断面積（v0.57.0）：別の Worker で 1 点ずつ。t が POINT_WAIT ミリ秒変わらなかったら頼む。
  //   前の点を計算中なら、その Worker をやめて新しく作る（最後の t を早く出すため）。Worker が無ければ画面の流れで計算する
  // Worker の作り方・頼み方・やめ方（v0.58.1）：Worker が ineq.js を読み終えた知らせ（'ready'）のあとにだけ頼み、やめる。
  //   読み込みの途中でやめると、WebKit は読み込みの打ち切りをページのエラーとして出す（「Cannot load … ineq.js due to access control
  //   checks」「Importing a module script failed」）。軸・典型例をすぐ変える・別の画面へ移るときに起きていた（e2e で再現）。
  //   読み込みの途中に新しい計算を頼んだら、待っている頼みを差し替える（やめない）。やめるときは、読み終えてから止める
  //   root の data-worker-loading：読み込みの途中の Worker の数（e2e が、再読み込みの前に読み込みが終わるのを待つため。
  //   ページの再読み込み・別のページへ移るときはブラウザが Worker を止めるので、画面では避けられない）
  let wLoading = 0;
  const setLoading = (d) => { wLoading += d; root.dataset.workerLoading = String(wLoading); };
  setLoading(0);
  const spawnWorker = () => {
    const h = { w: new WorkerCtor(new URL('./ineq-worker.js', import.meta.url), { type: 'module' }), ready: false, queued: null, closing: false, onMsg: null };
    setLoading(1);
    h.w.onmessage = (e) => {
      const m = e.data;
      if (m && m.kind === 'ready') {
        if (!h.ready) setLoading(-1);
        h.ready = true;
        if (h.closing) { h.w.terminate(); return; }
        if (h.queued) { const q = h.queued; h.queued = null; h.w.postMessage(q); }
        return;
      }
      if (!h.closing && h.onMsg) h.onMsg(e);
    };
    return h;
  };
  const postTo = (h, msg) => { if (h.ready) h.w.postMessage(msg); else h.queued = msg; };
  const stopWorker = (h) => { if (!h) return; if (h.ready) h.w.terminate(); else { h.closing = true; h.queued = null; } };
  let pworker = null, pBusy = null, pNext = null, pTimer = null;
  function pointSect(g, t, key) {
    if (iq.pts.has(key)) return iq.pts.get(key);
    if (!WorkerCtor) { const r = IQ.sectionArea(g.sol, g.c, t, { box: g.box }); iq.pts.set(key, r); return r; }
    pNext = { key, msg: { id: key, kind: 'point', src: iq.src, params: iq.params, box: iq.box, c: 2, t, tilt: g.n } };
    if (pTimer) { clearTimeout(pTimer); timers.delete(pTimer); }
    pTimer = setTimeout(() => { timers.delete(pTimer); pTimer = null; pumpPoint(); }, POINT_WAIT); timers.add(pTimer);
    return null;
  }
  function pumpPoint() {
    if (destroyed || !pNext) return;
    const job = pNext; pNext = null;
    if (pBusy === job.key) return;
    if (pBusy && pworker && pworker.ready) { stopWorker(pworker); pworker = null; }   // 読み込みの途中なら、待っている頼みを差し替える
    try {
      if (!pworker) pworker = spawnWorker();
      pworker.onMsg = (e) => {
        const m = e.data; pBusy = null;
        if (destroyed) return;
        if (m.kind === 'point') iq.pts.set(m.id, { value: m.value, est: m.est, lo: m.lo, hi: m.hi, status: m.status, reason: m.reason, touches: m.touches });
        if (pNext) pumpPoint();
        request();
      };
      pBusy = job.key;
      postTo(pworker, job.msg);
    } catch (err) {   // Worker を作れない：画面の流れで
      pworker = null; pBusy = null;
      const T = tiltOf(job.msg.tilt); iq.pts.set(job.key, IQ.sectionArea(T.sol, 2, job.msg.t, { box: T.sol.tilt.box })); request();
    }
  }
  // S(t) のグラフの点と体積は、Worker（画面とは別の流れ）で計算する（体積は数秒かかることがある）。
  //   立体・軸ごとにとっておく。新しい計算を始めるときは、前の計算を Worker ごとやめる。Worker が使えないときは、画面の流れで少しずつ計算する
  let worker = null, workerJob = null;
  // 体積（v0.57.0）：軸の向きは、その軸で計算したもの。斜めの平面は、どれかの軸で計算済みならそれ（今の軸を先に）、無ければ今の軸 pl.c で
  const volFor = (g) => {
    if (!g.n) return { v: iq.vol.get(g.c), axis: g.c };
    for (const a of [pl.c, 0, 1, 2]) { const v = iq.vol.get(a); if (v) return { v, axis: a }; }
    return { v: iq.vol.get(pl.c), axis: pl.c };
  };
  // 途中でやめた仕事は、グラフの点と体積の「計算中」を消す（次にその軸・法線を見たときに計算し直す。v0.56.0 までは、軸を切り替えて
  //   計算をやめたあと元の軸に戻ると、「計算しています…」のまま止まっていた）
  const dropJob = (j) => { if (!j) return; iq.prof.delete(j.key); if (j.volC !== null && iq.vol.get(j.volC) === null) iq.vol.delete(j.volC); };
  function jobs(g) {
    if (iq.prof.has(g.key)) return;
    // 前の計算をやめる（やめた仕事の「計算中」を消してから、体積を頼むかを決める）
    //   （読み込みの途中の Worker はやめずに、待っている頼みを差し替える。v0.58.1）
    if (WorkerCtor && worker && workerJob) { if (worker.ready) { stopWorker(worker); worker = null; } dropJob(workerJob); workerJob = null; }
    const gen = iq.gen, jobId = `${gen}:${g.key}`, c = g.c;
    const { kmin, kmax } = coordRange(g.bb, c), a = kmin / 100, b = kmax / 100;
    const P = { samples: Array.from({ length: IQ_SAMPLES }, (_, k) => ({ t: a + (b - a) * k / (IQ_SAMPLES - 1), value: null, lo: 0, hi: 0, done: false })), range: [a, b] };
    const vf = volFor(g), volC = vf.v ? null : (iq.vol.has(vf.axis) ? null : vf.axis);   // 計算済み・計算中（ほかの仕事）なら頼まない
    iq.prof.set(g.key, P); if (volC !== null) iq.vol.set(volC, null);
    const job = { id: jobId, key: g.key, volC };
    const onResult = (m) => {
      if (destroyed || m.id !== jobId || gen !== iq.gen) return;
      if (m.kind === 'sample') Object.assign(P.samples[m.k], { value: m.value, lo: m.lo, hi: m.hi, done: true });
      else if (m.kind === 'volume') { iq.vol.set(volC, { value: m.value, lo: m.lo, hi: m.hi, status: m.status, reason: m.reason || null, touches: m.touches }); if (!g.n && workerJob === job) workerJob = null; }
      else if (m.kind === 'done' || m.kind === 'error') { if (workerJob === job) workerJob = null; }
      request();
    };
    if (WorkerCtor) {
      try {
        if (!worker) worker = spawnWorker();
        // 受け取りは頼むたびに今の仕事へ付け替える（v0.49.0 では作ったときだけ付けていたので、Worker を使い回すと結果を捨てていた）
        worker.onMsg = (e) => onResult(e.data);
        workerJob = job;
        postTo(worker, { id: jobId, src: iq.src, params: iq.params, box: iq.box, c: g.n ? pl.c : c, ts: P.samples.map(q => q.t), tilt: g.n, volC });
        return;
      } catch (e) { worker = null; }
    }
    // Worker が無いとき：画面の流れで 2 点ずつ、最後に体積（斜めの平面の体積は軸 volC の向きで）
    let k = 0;
    const step = () => {
      timers.delete(id);
      if (destroyed || gen !== iq.gen) return;
      for (let j = 0; j < 2 && k < P.samples.length; j++, k++) { const r = IQ.sectionArea(g.sol, c, P.samples[k].t, { box: g.box }); onResult({ id: jobId, kind: 'sample', k, value: r.value, lo: r.lo, hi: r.hi }); }
      if (k < P.samples.length) { id = setTimeout(step, 0); timers.add(id); return; }
      if (volC === null) { onResult({ id: jobId, kind: 'done' }); return; }
      const v = IQ.volume(iq.sol, volC, { box: iq.box, maxMs: 30000 });
      onResult({ id: jobId, kind: 'volume', value: v.value, lo: v.lo, hi: v.hi, status: v.status, reason: v.reason, touches: v.touches });
    };
    let id = setTimeout(step, 0); timers.add(id);
  }

  const clear = (k, cx) => { cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, k.width, k.height); };
  const draw = () => {
    frame = 0;
    if (destroyed) return;
    const theme = R.themeFrom(root), { t } = pl, g = G(), c = g.c, bb = bbNow();
    const eq = g.n ? tiltEquation(g.n, t) : equationOf(c, t);
    if (!bb || !g.bb) {   // 立体が空
      for (const [k, cx] of [[cv, ctx], [svCv, svCtx], [sgCv, sgCtx]]) clear(k, cx);
      sumEl.textContent = '立体がありません（条件をみたす点が見つかりません）';
      $('.solid-ptext').innerHTML = ''; $('.solid-ptext2').innerHTML = '';
      cv.setAttribute('aria-label', sumEl.textContent);
      $('.iq-warn').hidden = !(iq.bounds && iq.bounds.touches);
      last = { empty: true };
      return;
    }
    const cur = current(g, t), sl = slices(g);
    if (iq.light) { drawLight(g, t, cur, sl, bb, eq); return; }
    jobs(g);
    const vb = CAM.viewBasis(view.yaw, view.pitch);
    const scale = (Math.min(size.w, size.h) / 2) * 0.78 / radius * view.zoom;
    R.drawIneqScene(ctx, { c, bb, E: g.E, slices: sl, cur: { t, loops: cur.loops }, tRange: g.bb[c], axes: showAxes }, { u: vb.u, v: vb.v, c: center, scale, width: size.w, height: size.h, dpr: size.dpr }, theme);
    const [uR, vR] = box2(g), [un, vn] = g.names;
    // s：今の断面積。斜めの平面で Worker から届く前は null（計算中）
    const s = cur.sect, pending = !s, empty = !pending && s.status !== 'range-only' && s.value === 0 && s.hi === 0;
    PN.drawIneqSection(svCtx, cur.loops, { width: psize.w, height: psize.h, dpr: psize.dpr, box: [uR, vR], names: [un, vn], full: pending ? cur.loops.length > 0 : !empty }, theme);
    const prof = iq.prof.get(g.key);
    const samples = prof ? prof.samples.filter(q => q.done) : [];
    PN.drawIneqProfile(sgCtx, samples, t, { width: psize.w, height: psize.h, dpr: psize.dpr, range: prof.range, name: 't', current: s }, theme);
    // 文
    const tTxt = fmtNum(t).text;
    const sTxt = pending ? '断面積：計算しています…' : empty ? '断面なし' : s.status === 'range-only' ? `断面積 S は ${fmt6(s.lo)}〜${fmt6(s.hi)} の中（細い部分があるかもしれません）` : `断面積 S ≈ ${fmt6(s.value)}（数値）`;
    sumEl.textContent = iq.names.length ? `平面：${eq}　${paramText()}　${sTxt}` : `平面：${eq}　${sTxt}`;
    cv.setAttribute('aria-label', `不等式で表す立体と平面。${sumEl.textContent}`);
    $('.solid-ptext').innerHTML = [
      g.n ? `<p class="solid-sfx iq-head">斜めの平面 ${esc(tiltLhs(g.n))} = 一定 の断面積 S(t)（t は原点からの距離。数値）</p>` : `<p class="solid-sfx iq-head">平面 ${'xyz'[c]} = t の断面積 S(t)（数値）</p>`,
      pending ? `<p class="iq-pending">S(${tTxt})：計算しています…</p>`
        : empty ? `<p>S(${tTxt}) = 0（断面なし）</p>`
        : s.status === 'range-only' ? `<p>S(${tTxt}) は ${fmt6(s.lo)}〜${fmt6(s.hi)} の中。細い部分があるかもしれないので、数値の値は出しません</p>`
        : `<p>S(${tTxt}) ≈ ${fmt6(s.value)}（誤差の見積もり ${estText(s.est)} 程度）</p>`,
    ].join('');
    const vf = volFor(g), v = vf.v, doneN = samples.length;
    // 斜めの平面：体積は軸の向きで計算した値（回転で変わらない）
    const vNote = g.n ? `（${'xyz'[vf.axis]} = 一定 の断面で計算。切断面を傾けても体積は変わりません）` : '';
    // 式で求めた値：入力欄の式・範囲と、描いている立体が、どちらも典型例と完全に同じときだけ
    const pre = PR.presetFor(iq.src, iq.box), exact = pre && $('.iq-src').value === pre.src && Number($('.iq-box').value) === pre.box ? pre : null;
    $('.solid-ptext2').innerHTML = [
      // スマホでは断面図の下の S(t) の行を出さない（下の要約と同じ内容）ので、誤差の見積もりはここに出す（PC では出さない）
      pending || empty || s.status === 'range-only' ? '' : `<p class="iq-est2">S(${tTxt}) の誤差の見積もり ${estText(s.est)} 程度</p>`,
      pending ? '' : `<p>必ず含む範囲：${fmt6(s.lo)} ≤ S(${tTxt}) ≤ ${fmt6(s.hi)}（区間演算）</p>`,
      exact ? `<p class="iq-exact">体積 = ${esc(exact.volume.text)} ≈ ${fmt6(exact.volume.value)}（式で求めた値。典型例「${esc(exact.name)}」）</p>` : '',
      v === undefined || v === null ? `<p class="iq-pending">体積${exact ? 'の数値の確かめ' : ''}：計算しています…（S(t) のグラフ ${doneN}/${IQ_SAMPLES} 点）</p>`
        : v.status === 'range-only' && v.reason === 'budget' ? `<p class="iq-budget">体積：計算が長くなったので、数値の値は打ち切りました（とても細い断面が多い立体など）。∫ S(t) dt は ${fmt6(v.lo)}〜${fmt6(v.hi)} の中（範囲。粗い）${vNote}</p>`
        : v.status === 'range-only' ? `<p>体積 ∫ S(t) dt は ${fmt6(v.lo)}〜${fmt6(v.hi)} の中（範囲。粗い）${vNote}</p>`
        : exact ? `<p>数値の確かめ：∫ S(t) dt ≈ ${fmt6(v.value)}（数値）・範囲（粗い）${fmt6(v.lo)}〜${fmt6(v.hi)}${vNote}</p>`
        : `<p>体積 ∫ S(t) dt ≈ ${fmt6(v.value)}（数値）・範囲（粗い）${fmt6(v.lo)}〜${fmt6(v.hi)}${vNote}</p>`,
      `<p class="muted">数値の値は誤差の見積もりつき（上限の保証ではない）。「必ず含む範囲」は区間演算による。</p>`,
    ].join('');
    const touches = (s && s.touches) || iq.bounds.touches || (v && v.touches);
    const w = $('.iq-warn'); w.hidden = !touches;
    if (touches) w.textContent = `立体が計算の範囲（|x|, |y|, |z| ≤ ${iq.box}）の端に触れています。端で切り取られているかもしれません。範囲を広げてください。`;
    svCv.setAttribute('aria-label', `断面図（${un}, ${vn}）。${sTxt}`);
    sgCv.setAttribute('aria-label', `断面積 S(t) のグラフ（数値、${doneN}/${IQ_SAMPLES} 点）。今の t = ${tTxt}`);
    last = { axis: g.n ? 'n' : 'xyz'[c], tilt: g.n ? [...g.n] : null, t, light: false, params: { ...iq.params }, status: pending ? 'pending' : s.status, value: pending ? null : s.value, lo: pending ? null : s.lo, hi: pending ? null : s.hi, touches: !!touches, samples: doneN, axes: showAxes, volume: v ? { value: v.value, lo: v.lo, hi: v.hi, status: v.status, reason: v.reason || null, axis: 'xyz'[vf.axis] } : null, exact: exact ? exact.id : null };
  };
  // 文字の定数を動かしている間の絵と文：3D・断面図は描き、S(t) のグラフは軸だけ、数値は出さない
  function drawLight(g, t, cur, sl, bb, eq) {
    const theme = R.themeFrom(root), vb = CAM.viewBasis(view.yaw, view.pitch), c = g.c;
    const scale = (Math.min(size.w, size.h) / 2) * 0.78 / radius * view.zoom;
    R.drawIneqScene(ctx, { c, bb, E: g.E, slices: sl, cur: { t, loops: cur.loops }, tRange: g.bb[c], axes: showAxes }, { u: vb.u, v: vb.v, c: center, scale, width: size.w, height: size.h, dpr: size.dpr }, theme);
    const [uR, vR] = box2(g), [un, vn] = g.names, { kmin, kmax } = coordRange(g.bb, c);
    PN.drawIneqSection(svCtx, cur.loops, { width: psize.w, height: psize.h, dpr: psize.dpr, box: [uR, vR], names: [un, vn], full: cur.loops.length > 0 }, theme);
    PN.drawIneqProfile(sgCtx, [], t, { width: psize.w, height: psize.h, dpr: psize.dpr, range: [kmin / 100, kmax / 100], name: 't', current: null }, theme);
    const msg = '文字の定数を動かしています。離すと断面積と体積を計算します';
    sumEl.textContent = `平面：${eq}　${paramText()}　${msg}`;
    cv.setAttribute('aria-label', `不等式で表す立体と平面。${sumEl.textContent}`);
    $('.solid-ptext').innerHTML = `<p class="solid-sfx iq-head">${g.n ? `斜めの平面 ${esc(tiltLhs(g.n))} = 一定 の断面積 S(t)（t は原点からの距離。数値）` : `平面 ${'xyz'[c]} = t の断面積 S(t)（数値）`}</p><p class="iq-light">${esc(msg)}</p>`;
    $('.solid-ptext2').innerHTML = `<p class="iq-pending">体積：${esc(msg)}</p>`;
    const w = $('.iq-warn'); w.hidden = !iq.bounds.touches;
    if (iq.bounds.touches) w.textContent = `立体が計算の範囲（|x|, |y|, |z| ≤ ${iq.box}）の端に触れています。端で切り取られているかもしれません。範囲を広げてください。`;
    svCv.setAttribute('aria-label', `断面図（${un}, ${vn}）。${msg}`);
    sgCv.setAttribute('aria-label', `断面積 S(t) のグラフ。${msg}`);
    last = { axis: g.n ? 'n' : 'xyz'[c], tilt: g.n ? [...g.n] : null, t, light: true, params: { ...iq.params }, touches: !!iq.bounds.touches, axes: showAxes, volume: null, exact: null };
  }
  const paramText = () => iq.names.map(n => `${n} = ${fmtNum(iq.params[n]).text}`).join('、');
  const request = () => { if (!destroyed && !frame) frame = raf(draw); };

  // 操作部品の表示を今の状態に合わせる
  const syncCtl = () => {
    const { t } = pl, g = G(), name = g.n ? 't' : 'xyz'[g.c], { kmin, kmax } = coordRange(g.bb, g.c);
    row.querySelector('label').textContent = name;
    row.querySelector('.sv-step[data-s="-1"]').setAttribute('aria-label', `${name}を減らす`);
    row.querySelector('.sv-step[data-s="1"]').setAttribute('aria-label', `${name}を増やす`);
    num.setAttribute('aria-label', g.n ? '原点から平面までの距離 t' : `${name} 座標`);
    range.min = String(kmin); range.max = String(kmax);
    range.value = String(Math.max(kmin, Math.min(kmax, Math.round(t * 100))));
    num.min = String(kmin / 100); num.max = String(kmax / 100);
    if (document.activeElement !== num) num.value = String(Number(t.toFixed(4)) + 0);
    for (const b of root.querySelectorAll('.solid-coord button')) { const on = g.n ? b.dataset.ax === 'n' : b.dataset.ax === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    // 斜めの平面の法線の行（v0.57.0）
    const tw = $('.solid-tilt'); tw.hidden = !pl.tilt;
    for (const inp of root.querySelectorAll('.iq-tn')) if (document.activeElement !== inp) inp.value = String((pl.tilt || lastTilt)[Number(inp.dataset.i)]);
    const ab = $('[data-v="axes"]'); ab.classList.toggle('on', showAxes); ab.setAttribute('aria-pressed', String(showAxes));
  };
  const update = () => { syncCtl(); request(); };

  // 平面の操作
  const setK = (k) => { const g = G(); pl.t = coordFromK(g.bb, g.c, k); update(); };
  const setTyped = (v) => { const g = G(); if (Number.isFinite(v)) pl.t = coordTyped(g.bb, g.c, v); update(); };
  // 今の平面の座標の箱の真ん中へ（軸・法線を変えたとき）
  const toMid = () => { const g = G(); pl.t = midCoord(g.bb, g.c); };
  // 軸の切り替え：新しい軸の箱の真ん中から。「斜め」（v0.57.0）：前に使った法線（初めは (1, 1, 1)）で、箱の真ん中から
  const setAxis = (name) => {
    if (name === 'n') { if (pl.tilt) return; pl = { c: pl.c, t: 0, tilt: [...lastTilt] }; toMid(); update(); return; }
    const c = 'xyz'.indexOf(name); if (c < 0 || (c === pl.c && !pl.tilt)) return;
    pl = { c, t: midCoord(bbNow(), c), tilt: null }; update();
  };
  // 法線の入力（v0.57.0）：3 つとも −9〜9 の整数で、全部 0 でないとき。読めなければ理由を出し、前の法線のまま
  const setTilt = () => {
    const n = [...root.querySelectorAll('.iq-tn')].map(inp => (inp.value.trim() === '' ? NaN : Number(inp.value)));
    const v = IQ.tiltNormal(n), er = $('.iq-terr');
    er.hidden = !!v; er.textContent = v ? '' : `法線は −${IQ.TILT_MAX}〜${IQ.TILT_MAX} の整数 3 つにしてください（全部 0 は使えません）`;
    if (!v || (pl.tilt && v.join() === pl.tilt.join())) { if (v) syncCtl(); return; }
    lastTilt = v; pl = { ...pl, tilt: v }; toMid(); update();
  };
  for (const inp of root.querySelectorAll('.iq-tn')) { listen(inp, 'change', setTilt); listen(inp, 'keydown', (e) => { if (e.key === 'Enter') setTilt(); }); }
  listen(range, 'input', () => setK(Number(range.value)));
  listen(num, 'change', () => setTyped(Number(num.value)));
  listen(num, 'blur', syncCtl);   // 打ち込み中は書き換えないので、離れたときに今の値（端に収めた値など）へ合わせる
  for (const b of row.querySelectorAll('.sv-step')) holdRepeat(b, () => setK(Math.round(pl.t * 100) + Number(b.dataset.s)));
  // 押し続けると繰り返す（0.4秒後から 0.08秒ごと）。キーボードの決定は click（detail 0）で1回。
  //   押したときに pointer を捕まえる：文の長さが変わってボタンの位置が動いても（字体によっては1行増える）、離すまで続ける。
  //   v0.49.0 までは pointerleave でも止めていたので、位置が動くと1歩で止まった（CI の字体で見つかった）
  //   onEnd（v0.55.0）：押し続けをやめたとき・キーボードで1回押したあとに呼ぶ（文字の定数：離したら重い計算）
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
  // 文字の定数の行（式の文字が変わったときに作り直す）。行の listener は pOffs（作り直すとき・destroy で外す）
  const pOffs = [];
  function buildParams() {
    const host = $('.solid-params');
    while (pOffs.length) pOffs.pop()();
    host.innerHTML = iq.names.length ? `<p class="solid-sfx iq-phead">文字の定数（動かしている間は形だけ。離すと断面積と体積を計算します）</p>${iq.names.map(n => ctlRow('p-' + n, n)).join('')}` : '';
    host.hidden = !iq.names.length;
    const on = (t, ty, f) => { t.addEventListener(ty, f); pOffs.push(() => t.removeEventListener(ty, f)); };
    for (const n of iq.names) {
      const r = host.querySelector(`.solid-row[data-k="p-${n}"]`), rg = r.querySelector('input[type=range]'), nb = r.querySelector('.sv-num');
      rg.setAttribute('aria-label', `文字の定数 ${n}`); nb.setAttribute('aria-label', `文字の定数 ${n} の値`);
      r.querySelector('.sv-step[data-s="-1"]').setAttribute('aria-label', `${n}を減らす`);
      r.querySelector('.sv-step[data-s="1"]').setAttribute('aria-label', `${n}を増やす`);
      on(rg, 'input', () => setParam(n, Number(rg.value) / 100, true));
      on(rg, 'change', () => commitParams());
      on(nb, 'change', () => { const v = Number(nb.value); if (Number.isFinite(v)) typedParam(n, v); else syncParams(); });
      on(nb, 'blur', syncParams);
      for (const b of r.querySelectorAll('.sv-step')) holdRepeat(b, () => setParam(n, Math.round(iq.params[n] / PARAM_STEP + Number(b.dataset.s)) * PARAM_STEP, true), commitParams, pOffs);
    }
    syncParams();
  }
  function syncParams() {
    for (const n of iq.names) {
      const r = $(`.solid-row[data-k="p-${n}"]`); if (!r) continue;
      const rg = r.querySelector('input[type=range]'), nb = r.querySelector('.sv-num'), sp = iq.pspec[n], v = iq.params[n];
      rg.min = String(Math.round(sp.min * 100)); rg.max = String(Math.round(sp.max * 100));
      rg.value = String(Math.max(Math.round(sp.min * 100), Math.min(Math.round(sp.max * 100), Math.round(v * 100))));
      nb.min = String(sp.min); nb.max = String(sp.max);
      if (document.activeElement !== nb) nb.value = String(Number(v.toFixed(4)) + 0);
    }
  }
  // 動かしている間：値を変えて軽く描き直す（粗い箱・輪郭・3D の断面。視点の中心と大きさは measure しないのでそのまま）
  function setParam(n, v, light) {
    const sp = iq.pspec[n]; v = Math.max(sp.min, Math.min(sp.max, Math.round(v * 100) / 100));
    if (v === iq.params[n] && iq.light === light) return;
    iq.params = { ...iq.params, [n]: v };
    if (!loadIneq(iq.src, iq.box, { light })) { showErr(); return; }
    if (!light) measure();
    { const g = G(); pl = { ...pl, t: coordTyped(g.bb, g.c, pl.t) }; }
    syncParams(); update();
  }
  // 離したとき：詰めた箱・断面積・グラフ・体積（Worker）を計算し直す
  function commitParams() {
    if (!iq.names.length) return;
    if (!loadIneq(iq.src, iq.box)) { showErr(); return; }
    measure();
    { const g = G(); pl = { ...pl, t: coordTyped(g.bb, g.c, pl.t) }; }
    syncParams(); update();
  }
  // 打ち込んだ値：スライダーの範囲の外なら範囲を広げる（0.01 刻みには丸めない）。すぐに重い計算
  function typedParam(n, v) {
    const sp = iq.pspec[n];
    iq.pspec = { ...iq.pspec, [n]: { min: Math.min(sp.min, v), max: Math.max(sp.max, v) } };
    iq.params = { ...iq.params, [n]: v };
    commitParams();
  }
  const showErr = () => { const er = $('.iq-err'); er.hidden = !iq.err; er.textContent = iq.err || ''; };

  // 「描く」：入力を読み直す。範囲は 1〜20。読めたら軸はそのまま（典型例を選んだときはその軸）、位置は箱の真ん中、大きさは「全体を表示」
  const syncPreset = () => { const p = PR.presetFor($('.iq-src').value, Number($('.iq-box').value)); $('.iq-preset').value = p ? p.id : ''; };
  const applyIneq = (axis = null) => {
    const src = $('.iq-src').value, box = Math.max(1, Math.min(20, Number($('.iq-box').value) || IQ.DEFAULT_BOX));
    const okLoad = loadIneq(src, box);
    const er = $('.iq-err'); er.hidden = okLoad; er.textContent = okLoad ? '' : iq.err;
    $('.iq-box').value = String(iq.box);
    // 典型例を選んだとき（axis）は軸の向きに。「描く」では今の向き（斜めなら法線）のまま（v0.57.0）
    if (okLoad) { measure(); const c = axis ? 'xyz'.indexOf(axis) : pl.c; pl = { c, t: 0, tilt: axis ? null : pl.tilt }; toMid(); view = { ...view, zoom: 1 }; }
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
  if (deps.mode) listen($('.solid-mode'), 'click', (e) => { const b = e.target.closest('button[data-mode]'); if (b && b.dataset.mode !== 'solid') deps.mode.onSwitch(b.dataset.mode); });
  // 「この立体のリンクをコピー」：描いている立体（式・範囲・今の軸・文字の定数）。URL は書き換えない。何も保存しない
  listen($('.iq-share'), 'click', () => { if (deps.share) deps.share(UL.solidLink({ src: iq.src, box: iq.box, axis: 'xyz'[pl.c], params: iq.params, pspec: iq.pspec })); });
  listen($('.iq-src'), 'keydown', (e) => { if (e.key === 'Enter') applyIneq(); });
  listen($('.iq-box'), 'change', () => applyIneq());
  listen($('.solid-coord'), 'click', (e) => { const b = e.target.closest('button[data-ax]'); if (b) setAxis(b.dataset.ax); });
  // 平面を戻す：z = 一定で、箱の高さの真ん中（斜めの平面もやめる）
  listen($('.solid-pbtn'), 'click', (e) => { if (e.target.closest('button[data-p="reset"]')) { pl = { c: 2, t: midCoord(bbNow(), 2), tilt: null }; update(); } });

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
    else { const g = G(); let n = [0, 0, 0]; if (g.E) n = [...g.E[2]]; else n[pl.c] = 1; const f = CAM.faceOnView(n); setView(f.yaw, f.pitch); }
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
  //   deps.initial：{ src, box, axis, params }（問題の解説から開くとき。links.js。params は文字の定数の { value, min, max }）。典型例より先に使う
  //   deps.link：url.js の parseSolidLink の結果（#solid=src=…）。式が読めないときは、くさびで描き、リンクの式を入力欄に残して理由を出す
  const link = deps.link || null;
  let first = deps.initial || (link && link.src ? { src: link.src, box: link.box, axis: link.axis, params: link.params } : null) || (deps.preset ? PR.presetById(deps.preset) : null);
  let linkErr = null;
  if (first) { iq.src = first.src; iq.box = first.box; }
  if (!loadIneq(iq.src, iq.box, { spec: first && first.params ? first.params : null }) && first) {
    linkErr = iq.err; first = null; iq.src = DEFAULT_INEQ; iq.box = IQ.DEFAULT_BOX; loadIneq(iq.src, iq.box);
  }
  $('.iq-src').value = linkErr !== null && link ? link.src : iq.src; $('.iq-box').value = String(linkErr !== null && link ? link.box : iq.box);
  if (linkErr !== null) { const er = $('.iq-err'); er.hidden = false; er.textContent = linkErr; }
  if (link) {
    const lines = [...(linkErr !== null || !link.src ? ['リンクの式を読めませんでした。くさびで開いています。入力欄の式を直して「描く」を押してください。'] : []), ...link.notes];
    if (lines.length) { const n = $('.iq-note'); n.hidden = false; n.textContent = linkErr !== null || !link.src ? lines.join(' ') : `リンクの一部を直して開きました：${lines.join('、')}`; }
  }
  syncPreset();
  measure();
  const c0 = first ? 'xyz'.indexOf(first.axis) : 2;
  pl = { c: c0, t: midCoord(bbNow(), c0), tilt: null };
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
      stopWorker(worker); worker = null;
      stopWorker(pworker); pworker = null;
      for (const t of timers) { if (t && t.stop) t.stop(); else { clearTimeout(t); clearInterval(t); } }
      timers.clear();
      for (const [id, el] of captured) { try { el.releasePointerCapture(id); } catch { /* 既に外れている */ } }
      captured.clear(); pointers.clear();
      while (offs.length) offs.pop()();
      while (pOffs.length) pOffs.pop()();
    },
    get destroyed() { return destroyed; },
    // テスト・確かめ用
    get state() { return { view: { ...view }, plane: { axis: pl.tilt ? 'n' : 'xyz'[pl.c], t: pl.t, tilt: pl.tilt ? [...pl.tilt] : null }, axes: showAxes, ineq: { src: iq.src, box: iq.box }, params: { ...iq.params }, light: iq.light, heavy: iq.heavy, preset: $('.iq-preset').value || null }; },
    get last() { return last; },
    get listeners() { return offs.length + pOffs.length; },
    setParam(n, v, light = false) { if (light) setParam(n, v, true); else { iq.params = { ...iq.params, [n]: v }; commitParams(); } },
    setPlane(p) { pl = { ...pl, ...p }; update(); },
    setView,
    drawNow: draw,
  };
}

export function mountSolid(root, opts = {}) {
  return createSolidView(root, { preset: opts.preset || null, link: opts.link ? UL.parseSolidLink(opts.link) : null, share: opts.share || null, mode: opts.mode || null });
}
