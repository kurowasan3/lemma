// 立体の切断（S2a）の画面。平面の操作（位置・傾き・向き、頂点の目盛りと吸い付き、表裏の反転、戻す）と視点の操作（回転・拡大、
// 視点を戻す・全体を表示・断面を正面から）。何も保存しない（S2a）。
//   mountSolid(root)                 → { destroy }（app.js から）
//   createSolidView(root, deps)      → { destroy, … }（テストでは raf・ResizeObserver などを差し替える）
// 後片付け（destroy）：rAF の取り消し・ResizeObserver の disconnect・自分で付けた listener を外す・pointer capture の解放・
//   押し続けの timer を止める。2回目の destroy は何もしない
import * as G from './geom.js';
import * as SC from './scene.js';
import * as R from './render.js';
import * as SH from './shapes.js';
import * as PF from './profile.js';
import * as PN from './panel.js';
import * as EX from './exact.js';
import * as IQ from './ineq.js';
export const FILE_VERSION = '0.49.0';
// app.js の版の確認用（読み込んだ立体のファイルすべて）
export const FILE_VERSIONS = { 'js/solid/view.js': FILE_VERSION, 'js/solid/geom.js': G.FILE_VERSION, 'js/solid/scene.js': SC.FILE_VERSION, 'js/solid/render.js': R.FILE_VERSION, 'js/solid/shapes.js': SH.FILE_VERSION, 'js/solid/profile.js': PF.FILE_VERSION, 'js/solid/panel.js': PN.FILE_VERSION, 'js/solid/exact.js': EX.FILE_VERSION, 'js/solid/ineq.js': IQ.FILE_VERSION };   // ineq-worker.js は Worker が読む（版は build_dist の検査で揃える）
// 不等式で表す立体（P2b）
export const DEFAULT_INEQ = 'x^2+y^2<=1, 0<=z<=x';
const IQ_SLICES = 7, IQ_SAMPLES = 41;
const fmt6 = (v) => String(+v.toPrecision(6));
const estText = (e) => (e > 0 ? `1e${Math.ceil(Math.log10(e))}` : '0');

export const DEFAULT_VIEW = Object.freeze({ yaw: SC.quantize(30 * Math.PI / 180), pitch: SC.quantize(25 * Math.PI / 180), zoom: 1 });
// 平面の初めの状態：z = 一定で、立体の高さの真ん中（立方体 0.5・直方体 2・三角柱 1）
export const DEFAULT_PLANE = Object.freeze({ theta: 0, phi: 0, d: 0.5, snap: null });
export function defaultPlane(solid) {
  const z = solid.V.map(p => p[2]);
  return { theta: 0, phi: 0, d: (Math.min(...z) + Math.max(...z)) / 2, snap: null };
}
// 座標の向きの説明：原点にある頂点と、そこから各軸の正の向きに辺で結ばれた頂点（無ければ null）
export function axesText(solid) {
  const o = solid.V.findIndex(v => v[0] === 0 && v[1] === 0 && v[2] === 0);
  if (o < 0) return '';
  const nb = solid.edges.filter(e => e.a === o || e.b === o).map(e => (e.a === o ? e.b : e.a));
  const parts = [0, 1, 2].map(c => {
    const j = nb.find(i => solid.V[i][c] > 0 && solid.V[i].every((x, cc) => cc === c || x === 0));
    return j === undefined ? null : `${solid.names[o]}${solid.names[j]} が ${'xyz'[c]} 軸`;
  });
  if (parts.some(x => !x)) return '';
  return `座標は頂点 ${solid.names[o]} が原点 O で、${parts.join('、')}の向きです。`;
}
const SNAP = 0.005, NEAR = 0.01;   // 頂点への吸い付き（位置の幅の 0.5%）・「頂点の近く」と書く範囲（1%）
const ZMIN = 0.3, ZMAX = 5;

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// 平面の向きと、各頂点の高さ（向きの上での位置）・位置の範囲
export function planeFrame(solid, theta, phi) {
  const dir = G.planeDir(theta, phi);
  const n = dir.kind === 'int' ? dir.m : dir.n;
  const h = solid.V.map(p => dot(n, p));
  const hmin = Math.min(...h), hmax = Math.max(...h), W = hmax - hmin;
  return { dir, n, h, hmin, hmax, W, lo: hmin - 0.05 * W, hi: hmax + 0.05 * W };
}
// 位置 d に最も近い頂点（同じ高さが複数なら番号の小さいもの）と、幅に対する距離
export function nearestVertex(fr, d) {
  let best = -1, dist = Infinity;
  fr.h.forEach((x, k) => { const e = Math.abs(x - d); if (e < dist) { dist = e; best = k; } });
  return { k: best, rel: fr.W > 0 ? dist / fr.W : Infinity };
}
export function planeOf(fr, ps) {
  const base = fr.dir.kind === 'int' ? { kind: 'int', m: fr.dir.m.slice() } : { kind: 'float', n: fr.dir.n.slice() };
  return ps.snap !== null ? { ...base, snap: ps.snap } : { ...base, d: ps.d };
}
// 位置の d を決めたときの吸い付き（傾いた平面：幅の 0.5% 以内）
export function withSnap(fr, d) {
  const nv = nearestVertex(fr, d);
  return nv.rel <= SNAP ? { d: fr.h[nv.k], snap: nv.k } : { d, snap: null };
}
// 座標平面での吸い付き：頂点の座標との差が 0.005（0.01 刻みの半分）以内。頂点の座標は整数なので、刻みの点では頂点とちょうど同じ値だけが吸い付く
export const COORD_SNAP = 0.005;
export function withSnapCoord(fr, d) {
  const nv = nearestVertex(fr, d);
  return nv.k >= 0 && Math.abs(fr.h[nv.k] - d) <= COORD_SNAP ? { d: fr.h[nv.k], snap: nv.k } : { d, snap: null };
}
// 表裏の反転：θ → 180−θ、φ → φ+180、d → −d（法線がちょうど −1 倍になる。表の対称性による）
export function flipPlane(ps) {
  return { theta: 180 - ps.theta, phi: (ps.phi + 180) % 360, d: -ps.d, snap: ps.snap };
}

// ---------------------------------------------------------------------------
// 座標平面（x = 一定・y = 一定・z = 一定）。法線は整数の方向（±1 の成分が1つ）なので、断面は厳密な道で計算される
export const COORD_PRESETS = Object.freeze({ x: [90, 0], y: [90, 90], z: [0, 0] });   // 名前 → [傾き θ, 向き φ]
export const COORD_STEP = 0.01;
// 平面の向きが座標軸に垂直なら { name:'x'|'y'|'z', c:0|1|2, sign:±1 }（平面は sign·(座標) = d、つまり 座標 = sign·d）
export function axisOf(fr) {
  if (fr.dir.kind !== 'int') return null;
  const nz = [0, 1, 2].filter(c => fr.dir.m[c] !== 0);
  return nz.length === 1 ? { name: 'xyz'[nz[0]], c: nz[0], sign: fr.dir.m[nz[0]] } : null;
}
// 座標の値の範囲（位置の範囲を座標に直したもの）を 0.01 刻みの整数 k で。立方体なら −5〜105（−0.05〜1.05）
export function coordRange(fr, ax) {
  const a = ax.sign * fr.lo, b = ax.sign * fr.hi;
  return { kmin: Math.round(Math.min(a, b) / COORD_STEP), kmax: Math.round(Math.max(a, b) / COORD_STEP) };
}
// 座標 k/100 から平面の位置（範囲の外は端に収め、頂点の 0.5% 以内なら吸い付く）
export function coordPlane(fr, ax, k) {
  const { kmin, kmax } = coordRange(fr, ax);
  k = Math.max(kmin, Math.min(kmax, Math.round(k)));
  return withSnapCoord(fr, ax.sign * (k / 100));
}
// 打ち込んだ座標 c（範囲の外は端に収める。0.01 刻みには丸めない）
export function coordPlaneTyped(fr, ax, c) {
  const { kmin, kmax } = coordRange(fr, ax);
  c = Math.max(kmin / 100, Math.min(kmax / 100, c));
  return withSnapCoord(fr, ax.sign * c);
}
// 数の表示：小数4桁まで。表示した値が中身（float）と違う（丸めた）ときだけ「≈」
//   k/100 は「k/100 に最も近い float」なので、4桁の文字列を読み戻すと同じ float になり、≈ は付かない
export function fmtNum(v) {
  const r = Number(v.toFixed(4)) + 0;   // −0 → 0
  const t = r < 0 ? `−${-r}` : String(r);
  return { text: t, approx: r !== v && !(r === 0 && v === 0) };
}
// 平面の式。整数の法線なら式（先頭の係数を正にそろえる）、小数の法線なら null
export function equationOf(fr, ps) {
  if (fr.dir.kind !== 'int') return null;
  let m = fr.dir.m.slice(), d = ps.d;
  const first = m.find(x => x !== 0);
  if (first < 0) { m = m.map(x => -x); d = -d; }
  const terms = [];
  m.forEach((a, c) => { if (a) terms.push((terms.length ? (a > 0 ? ' + ' : ' − ') : (a > 0 ? '' : '−')) + 'xyz'[c]); });
  const f = fmtNum(d);
  return `${terms.join('')} ${f.approx ? '≈' : '='} ${f.text}`;
}

// 面の名前：番号の最も小さい頂点から、隣の2頂点のうち番号の小さい方へ回る（立方体なら ABCD・EFGH・ABFE・BCGF・CDHG・ADHE）
export function faceName(solid, f) {
  const F = solid.F[f], k = F.length, i0 = F.indexOf(Math.min(...F));
  const fwd = F[(i0 + 1) % k], back = F[(i0 - 1 + k) % k], dir = fwd < back ? 1 : -1;
  return Array.from({ length: k }, (_, j) => solid.names[F[(i0 + dir * j + k * k) % k]]).join('');
}
// 断面の説明（画面の文と、canvas の aria-label）
export function summaryOf(solid, sec, fr, ps) {
  const nm = (id) => (id[0] === 'v' ? solid.names[Number(id.slice(2))] : null);
  const area = () => (sec.digits > 0 ? `面積 ${Number(sec.area.toPrecision(sec.digits))}（小数）` : '面積は表示できる桁がありません');
  let s;
  switch (sec.state) {
    case 'empty': s = '断面なし（平面が立体と交わりません）'; break;
    case 'point': s = `断面：点（頂点 ${nm(sec.ids[0])}）`; break;
    case 'segment': s = `断面：線分（辺 ${sec.ids.map(nm).join('')}）`; break;
    case 'face': s = `断面：面 ${faceName(solid, sec.face)} と重なる　${area()}`; break;
    case 'polygon': s = `断面：${sec.polygonName || `多角形（頂点 ${sec.vertexCount} 個。辺がほぼ一直線に並ぶ角があり、形の名前は出しません）`}　${area()}`; break;
    default:
      s = sec.reason === 'N2_ZERO_EDGE' ? '断面を決められません（断面の頂点が重なっています）。位置か向きを少し動かしてください'
        : '断面を決められませんでした（内部の誤り）。位置か向きを少し動かしてください';
  }
  const eq = equationOf(fr, ps);
  if (eq) s = `平面：${eq}　${s}`;
  // 面・辺と重なるときは「頂点を通る」を付けない（同じことのくり返しになる）
  if (ps.snap !== null) { if (sec.state !== 'face' && sec.state !== 'segment') s += `。頂点 ${solid.names[ps.snap]} を通る`; }
  else if (!axisOf(fr)) {   // 座標平面では座標の値が位置を表すので「近く」は書かない
    const nv = nearestVertex(fr, ps.d);
    if (nv.rel <= NEAR) s += `。頂点 ${solid.names[nv.k]} の近く`;
  }
  return s;
}

function ctlRow(key, label, min, max, step, unit) {
  return `<div class="solid-row" data-k="${key}">
    <label for="sv-${key}">${esc(label)}</label>
    <button type="button" class="btn sv-step" data-s="-1" aria-label="${esc(label)}を減らす">−</button>
    <div class="sv-track"><input type="range" id="sv-${key}" min="${min}" max="${max}" step="${step}">${key === 'pos' ? '<div class="sv-ticks" aria-hidden="true"></div>' : ''}</div>
    <button type="button" class="btn sv-step" data-s="1" aria-label="${esc(label)}を増やす">＋</button>
    <input type="number" class="sv-num" min="${min}" max="${max}" step="${key === 'pos' ? 'any' : step}" aria-label="${esc(label)}${unit ? `（${unit}）` : ''}">
  </div>`;
}

export function createSolidView(root, deps = {}) {
  const shapes = deps.shapes || SH.SHAPES;
  const raf = deps.raf || ((f) => requestAnimationFrame(f));
  const caf = deps.caf || ((id) => cancelAnimationFrame(id));
  const RO = deps.ResizeObserver === undefined ? globalThis.ResizeObserver : deps.ResizeObserver;
  const now = deps.now || (() => performance.now());
  const mm = deps.matchMedia === undefined ? globalThis.matchMedia : deps.matchMedia;
  // 検査に合格した立体だけを出す（不合格の立体は loadSolid が構造のある console.error を出す）
  const solids = shapes.map(sh => G.loadSolid(sh)).filter(Boolean);
  let solid = solids[0] || null;
  let destroyed = false;
  const offs = [];
  const listen = (t, type, fn, opt) => { t.addEventListener(type, fn, opt); offs.push(() => t.removeEventListener(type, fn, opt)); };
  if (!solid) {
    root.innerHTML = '<p class="solid-err" role="alert">この立体は表示できません</p>';
    return { destroy() { destroyed = true; }, get destroyed() { return destroyed; }, ok: false };
  }
  root.innerHTML = `
    <h2 class="solid-title">空間の断面：${esc(solid.name)}</h2>
    <div class="segment solid-shape" role="group" aria-label="立体">${solids.map((x, i) => `<button type="button" data-shape="${esc(x.id)}" aria-pressed="${i === 0}" class="${i === 0 ? 'on' : ''}">${esc(x.name)}</button>`).join('')}<button type="button" data-shape="ineq" aria-pressed="false">式で入力</button></div>
    <div class="solid-wrap"><canvas class="solid-cv" role="img" aria-label=""></canvas></div>
    <p class="solid-sum" aria-live="polite"></p>
    <div class="solid-ineq" hidden>
      <label class="iq-label" for="iq-src">立体を表す不等式（カンマで区切って 4 つまで。文字は x・y・z）</label>
      <div class="iq-line"><input id="iq-src" class="iq-src" type="text" inputmode="text" autocomplete="off" spellcheck="false"><button type="button" class="btn iq-go">描く</button></div>
      <div class="iq-line"><label for="iq-box" class="iq-boxlabel">計算の範囲 |x|, |y|, |z| ≤</label><input id="iq-box" class="iq-box sv-num" type="number" min="1" max="20" step="0.5"></div>
      <p class="iq-err" role="alert" hidden></p>
      <p class="iq-warn" role="status" hidden></p>
      <p class="muted iq-help">例：x^2+y^2+z^2&lt;=1（球）、x^2+y^2&lt;=1, x^2+z^2&lt;=1（2つの円柱）、y^2+z^2&lt;=sin(x)^2, 0&lt;=x&lt;=pi（回転体）。使える関数は sqrt・abs・sin・cos・exp。</p>
    </div>
    <div class="btn-row solid-vbtn">
      <button type="button" class="btn" data-v="reset">視点を戻す</button>
      <button type="button" class="btn" data-v="fit">全体を表示</button>
      <button type="button" class="btn" data-v="face">断面を正面から</button>
      <button type="button" class="btn" data-v="axes" aria-pressed="false">座標軸を表示</button>
    </div>
    <div class="segment solid-coord" role="group" aria-label="座標平面">
      <button type="button" data-ax="x" aria-pressed="false" aria-label="x = 一定の平面（yz 平面に平行）"><i>x</i> = 一定</button>
      <button type="button" data-ax="y" aria-pressed="false" aria-label="y = 一定の平面（zx 平面に平行）"><i>y</i> = 一定</button>
      <button type="button" data-ax="z" aria-pressed="false" aria-label="z = 一定の平面（xy 平面に平行）"><i>z</i> = 一定</button>
    </div>
    <div class="solid-ctl">
      ${ctlRow('pos', '位置', 0, 1000, 1, '')}
      ${ctlRow('theta', '傾き', 0, 180, 1, '度')}
      ${ctlRow('phi', '向き', 0, 359, 1, '度')}
    </div>
    <div class="btn-row solid-pbtn">
      <button type="button" class="btn" data-p="flip">表裏を反転</button>
      <button type="button" class="btn" data-p="reset">平面を戻す</button>
    </div>
    <section class="solid-panel" aria-label="断面図と断面積">
      <h3 class="solid-ph">断面図と断面積 <span class="solid-badge">厳密</span></h3>
      <p class="muted solid-pnote" hidden>座標平面（x・y・z = 一定）のときに、断面図と断面積 S(t) のグラフを出します。</p>
      <div class="solid-pgrid">
        <div class="solid-pbox"><div class="solid-pwrap"><canvas class="solid-sv" role="img" aria-label=""></canvas></div></div>
        <div class="solid-pbox"><div class="solid-pwrap"><canvas class="solid-sg" role="img" aria-label=""></canvas></div></div>
        <div class="solid-ptext"></div>
      </div>
    </section>
    <details class="solid-more"><summary>詳しく</summary><div class="solid-ptext2"></div><p class="solid-pts"></p></details>
    <p class="muted solid-help">1本指（マウス）で回転、2本指・ホイールで拡大縮小、2回たたくと視点を戻します。傾きは真上（0度）からの角度、向きは水平な面での方角です。<span class="solid-axes-text"></span></p>`;
  const $ = (s) => root.querySelector(s);
  const cv = $('.solid-cv'), wrap = $('.solid-wrap'), sumEl = $('.solid-sum');
  const svCv = $('.solid-sv'), sgCv = $('.solid-sg'), svCtx = svCv.getContext('2d'), sgCtx = sgCv.getContext('2d');
  // 「詳しく」：PC では開いておく（スマホでは閉じて、図とスライダーを1画面に）
  if (mm) { const q = mm('(min-width: 900px)'); if (q && q.matches) $('.solid-more').open = true; }
  // 不等式で表す立体の状態（P2b）。何も保存しない
  let mode = 'poly';
  const iq = { src: DEFAULT_INEQ, box: IQ.DEFAULT_BOX, sol: null, bounds: null, err: null, gen: 0, slices: new Map(), prof: new Map(), vol: new Map(), cur: null };
  let psize = { w: 0, h: 0, dpr: 1 };
  const profiles = new Map();   // 立体の id・軸 → axisProfile（変わらないので作り置く）
  const profileOf = (c) => { const k = `${solid.id}:${c}`; if (!profiles.has(k)) { const p = PF.axisProfile(solid, c); if (!p.ok) console.error({ code: p.error.code, shape: solid.name, axis: 'xyz'[c], info: p.error }); profiles.set(k, p); } return profiles.get(k); };
  const ctx = cv.getContext('2d');
  const row = (k) => root.querySelector(`.solid-row[data-k="${k}"]`);
  let center = null, radius = 1;
  const measure = () => {
    if (mode === 'ineq') {
      const bb = iq.bounds && iq.bounds.bb ? iq.bounds.bb : [[-1, 1], [-1, 1], [-1, 1]];
      center = bb.map(([a, b]) => (a + b) / 2);
      radius = Math.max(1e-6, Math.hypot(...bb.map(([a, b]) => (b - a) / 2)));
      $('.solid-title').textContent = '空間の断面：式で入力';
      $('.solid-axes-text').textContent = '';
    } else {
      center = [0, 1, 2].map(c => solid.V.reduce((s, p) => s + p[c], 0) / solid.V.length);
      radius = Math.max(...solid.V.map(p => Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2])));
      $('.solid-title').textContent = `空間の断面：${solid.name}`;
      $('.solid-axes-text').textContent = axesText(solid);
    }
    const cur = mode === 'ineq' ? 'ineq' : solid.id;
    for (const b of root.querySelectorAll('.solid-shape button')) { const on = b.dataset.shape === cur; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    $('.solid-ineq').hidden = mode !== 'ineq';
    row('theta').hidden = row('phi').hidden = mode === 'ineq';
    $('.solid-pbtn [data-p="flip"]').hidden = mode === 'ineq';
    $('.solid-vbtn [data-v="axes"]').hidden = mode === 'ineq';   // 不等式の立体では座標軸をいつも描く
  };
  measure();

  let view = { ...DEFAULT_VIEW };
  let showAxes = false;
  let ps = defaultPlane(solid);
  let size = { w: 0, h: 0, dpr: 1 };
  let frame = 0;
  let last = null;   // 最後に描いた結果（テスト用）
  const timers = new Set();
  const captured = new Map();   // pointerId → 要素

  const frameNow = () => (mode === 'ineq' ? ineqFrame() : planeFrame(solid, ps.theta, ps.phi));
  // 不等式の立体の「位置の範囲」：外接する箱のその軸の幅（外側 5%）。頂点は無いので吸い付きは無い
  function ineqFrame() {
    const dir = G.planeDir(ps.theta, ps.phi), n = dir.kind === 'int' ? dir.m : dir.n;
    const ax = n.findIndex(x => x !== 0), bb = iq.bounds && iq.bounds.bb ? iq.bounds.bb[ax] : [-1, 1];
    const sgn = n[ax], hmin = Math.min(sgn * bb[0], sgn * bb[1]), hmax = Math.max(sgn * bb[0], sgn * bb[1]), W = hmax - hmin;
    return { dir, n, h: [], hmin, hmax, W, lo: hmin - 0.05 * W, hi: hmax + 0.05 * W };
  }
  // 入力を読み、外接する箱を求める（失敗したら前の立体のまま、理由を出す）
  function loadIneq(src, box) {
    const sol = IQ.parseSolid(src);
    if (!sol.ok) { iq.err = sol.error; return false; }
    iq.err = null; iq.src = src; iq.box = box; iq.sol = sol; iq.gen++;
    iq.bounds = IQ.solidBounds(sol, { box });
    iq.slices.clear(); iq.prof.clear(); iq.vol.clear(); iq.cur = null;
    return true;
  }
  // 平面の2つの座標の範囲（外接する箱を少し広げて）
  const iqBox2 = (c) => { const bb = iq.bounds && iq.bounds.bb ? iq.bounds.bb : [[-1, 1], [-1, 1], [-1, 1]]; return PF.PLANE_AXES[c].map(i => { const [a, b] = bb[i], m = Math.max(0.05, (b - a) * 0.06); return [a - m, b + m]; }); };
  // 今の t の断面（面積の値・範囲と境界の線）。t と立体が変わったときだけ計算し直す
  function iqCurrent(c, t) {
    const key = `${iq.gen}:${c}:${t}`;
    if (iq.cur && iq.cur.key === key) return iq.cur;
    const [uR, vR] = iqBox2(c);
    iq.cur = { key, t, sect: IQ.sectionArea(iq.sol, c, t, { box: iq.box }), loops: iq.bounds.bb ? IQ.contours(iq.sol, c, t, uR, vR, 96).loops : [] };
    return iq.cur;
  }
  function iqSlices(c) {
    if (iq.slices.has(c)) return iq.slices.get(c);
    const bb = iq.bounds.bb, [uR, vR] = iqBox2(c), out = [];
    if (bb) for (let k = 0; k < IQ_SLICES; k++) { const t = bb[c][0] + (bb[c][1] - bb[c][0]) * (k + 0.5) / IQ_SLICES; out.push({ t, loops: IQ.contours(iq.sol, c, t, uR, vR, 72).loops }); }
    iq.slices.set(c, out);
    return out;
  }
  // S(t) のグラフの点と体積は、Worker（画面とは別の流れ）で計算する（体積は数秒かかることがある）。
  //   立体・軸が変わったら、前の計算は Worker ごとやめる。Worker が使えないときは、画面の流れで少しずつ計算する
  let worker = null, workerJob = null;
  const WorkerCtor = deps.Worker === undefined ? globalThis.Worker : deps.Worker;
  function iqJobs(c) {
    if (!iq.bounds.bb || iq.prof.has(c)) return;
    const gen = iq.gen, jobId = `${gen}:${c}`;
    const fr = frameNow(), ax = axisOf(fr);
    const a = Math.min(ax.sign * fr.lo, ax.sign * fr.hi), b = Math.max(ax.sign * fr.lo, ax.sign * fr.hi);
    const P = { samples: Array.from({ length: IQ_SAMPLES }, (_, k) => ({ t: a + (b - a) * k / (IQ_SAMPLES - 1), value: null, lo: 0, hi: 0, done: false })), range: [a, b] };
    iq.prof.set(c, P); iq.vol.set(c, null);
    const onResult = (m) => {
      if (destroyed || m.id !== jobId || gen !== iq.gen) return;
      if (m.kind === 'sample') Object.assign(P.samples[m.k], { value: m.value, lo: m.lo, hi: m.hi, done: true });
      else if (m.kind === 'volume') { iq.vol.set(c, { value: m.value, lo: m.lo, hi: m.hi, status: m.status, touches: m.touches }); workerJob = null; }
      request();
    };
    if (WorkerCtor) {
      try {
        if (worker && workerJob) { worker.terminate(); worker = null; }   // 前の計算をやめる
        if (!worker) { worker = new WorkerCtor(new URL('./ineq-worker.js', import.meta.url), { type: 'module' }); worker.onmessage = (e) => onResult(e.data); }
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
      const v = IQ.volume(iq.sol, c, { box: iq.box });
      onResult({ id: jobId, kind: 'volume', value: v.value, lo: v.lo, hi: v.hi, status: v.status, touches: v.touches });
    };
    let id = setTimeout(step, 0); timers.add(id);
  }
  const compute = () => {
    const fr = frameNow();
    const plane = planeOf(fr, ps);
    const sec = G.section(solid, plane);
    const vb = SC.viewBasis(view.yaw, view.pitch);
    const res = SC.buildDisplayList(solid, sec, vb.w, { axes: showAxes });
    return { fr, plane, sec, vb, res, summary: summaryOf(solid, sec, fr, ps) };
  };
  const draw = () => {
    frame = 0;
    if (destroyed) return;
    if (mode === 'ineq') return drawIneq();
    const r = compute();
    last = r;
    sumEl.textContent = r.summary;
    cv.setAttribute('aria-label', `${solid.name}と平面。${r.summary}`);
    if (!r.res.ok) return;
    const pts = new Map(r.sec.ids.map((id, i) => [id, r.sec.points[i]]));
    const scale = (Math.min(size.w, size.h) / 2) * 0.78 / radius * view.zoom;
    const theme = R.themeFrom(root);
    R.drawScene(ctx, r.res.list, { V: solid.V, names: solid.names, pts }, { u: r.vb.u, v: r.vb.v, c: center, scale, width: size.w, height: size.h, dpr: size.dpr }, theme);
    drawPanel(r.fr, theme);
  };
  // 不等式で表す立体の描画（3次元の図・断面図・S(t) のグラフ・文）
  function drawIneq() {
    const theme = R.themeFrom(root), fr = frameNow(), ax = axisOf(fr), c = ax.c, t = ax.sign * ps.d;
    $('.solid-pgrid').hidden = false; $('.solid-pnote').hidden = true;
    const badge = $('.solid-badge'); badge.hidden = false; badge.textContent = '数値'; badge.classList.add('num');
    const eq = equationOf(fr, ps);
    if (!iq.bounds.bb) {   // 立体が空
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
      for (const [k, cx] of [[svCv, svCtx], [sgCv, sgCtx]]) { cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, k.width, k.height); }
      sumEl.textContent = '立体がありません（条件をみたす点が見つかりません）';
      $('.solid-ptext').innerHTML = ''; $('.solid-ptext2').innerHTML = ''; $('.solid-pts').textContent = '';
      cv.setAttribute('aria-label', sumEl.textContent);
      last = { ineq: { empty: true } };
      return;
    }
    const cur = iqCurrent(c, t), sl = iqSlices(c);
    iqJobs(c);
    const vb = SC.viewBasis(view.yaw, view.pitch);
    const scale = (Math.min(size.w, size.h) / 2) * 0.78 / radius * view.zoom;
    R.drawIneqScene(ctx, { c, bb: iq.bounds.bb, slices: sl, cur: { t, loops: cur.loops }, tRange: iq.bounds.bb[c] }, { u: vb.u, v: vb.v, c: center, scale, width: size.w, height: size.h, dpr: size.dpr }, theme);
    const [uR, vR] = iqBox2(c), [un, vn] = PF.axisNames(c);
    const s = cur.sect, empty = s.status !== 'range-only' && s.value === 0 && s.hi === 0;
    PN.drawIneqSection(svCtx, cur.loops, { width: psize.w, height: psize.h, dpr: psize.dpr, box: [uR, vR], names: [un, vn], full: !empty }, theme);
    const prof = iq.prof.get(c);
    const samples = prof ? prof.samples.filter(q => q.done) : [];
    PN.drawIneqProfile(sgCtx, samples, t, { width: psize.w, height: psize.h, dpr: psize.dpr, range: prof ? prof.range : [fr.lo, fr.hi], name: 't', current: s }, theme);
    // 文
    const tTxt = fmtNum(t).text;
    const sTxt = empty ? '断面なし' : s.status === 'range-only' ? `断面積 S は ${fmt6(s.lo)}〜${fmt6(s.hi)} の中（細い部分があるかもしれません）` : `断面積 S ≈ ${fmt6(s.value)}（数値）`;
    sumEl.textContent = `平面：${eq}　${sTxt}`;
    cv.setAttribute('aria-label', `不等式で表す立体と平面。${sumEl.textContent}`);
    const main = [
      `<p class="solid-sfx iq-head">平面 ${ax.name} = t の断面積 S(t)（数値）</p>`,
      empty ? `<p>S(${tTxt}) = 0（断面なし）</p>`
        : s.status === 'range-only' ? `<p>S(${tTxt}) は ${fmt6(s.lo)}〜${fmt6(s.hi)} の中。細い部分があるかもしれないので、数値の値は出しません</p>`
        : `<p>S(${tTxt}) ≈ ${fmt6(s.value)}（誤差の見積もり ${estText(s.est)} 程度）</p>`,
    ];
    $('.solid-ptext').innerHTML = main.join('');
    const v = iq.vol.get(c), doneN = samples.length;
    const more = [
      `<p>必ず含む範囲：${fmt6(s.lo)} ≤ S(${tTxt}) ≤ ${fmt6(s.hi)}（区間演算）</p>`,
      v === undefined || v === null ? `<p class="iq-pending">体積：計算しています…（S(t) のグラフ ${doneN}/${IQ_SAMPLES} 点）</p>`
        : v.status === 'range-only' ? `<p>体積 ∫ S(t) dt は ${fmt6(v.lo)}〜${fmt6(v.hi)} の中（範囲。粗い）</p>`
        : `<p>体積 ∫ S(t) dt ≈ ${fmt6(v.value)}（数値）・範囲（粗い）${fmt6(v.lo)}〜${fmt6(v.hi)}</p>`,
      `<p class="muted">数値の値は誤差の見積もりつき（上限の保証ではない）。「必ず含む範囲」は区間演算による。</p>`,
    ];
    $('.solid-ptext2').innerHTML = more.join('');
    $('.solid-pts').textContent = '';
    const touches = s.touches || iq.bounds.touches || (v && v.touches);
    const w = $('.iq-warn'); w.hidden = !touches;
    if (touches) w.textContent = `立体が計算の範囲（|x|, |y|, |z| ≤ ${iq.box}）の端に触れています。端で切り取られているかもしれません。範囲を広げてください。`;
    svCv.setAttribute('aria-label', `断面図（${un}, ${vn}）。${sTxt}`);
    sgCv.setAttribute('aria-label', `断面積 S(t) のグラフ（数値、${doneN}/${IQ_SAMPLES} 点）。今の t = ${tTxt}`);
    last = { ineq: { axis: ax.name, t, status: s.status, value: s.value, lo: s.lo, hi: s.hi, touches: !!touches, samples: doneN, volume: v ? { value: v.value, lo: v.lo, hi: v.hi, status: v.status } : null } };
  }
  // 断面図と S(t)（座標平面のときだけ）
  const drawPanel = (fr, theme) => {
    const ax = axisOf(fr), grid = $('.solid-pgrid'), note = $('.solid-pnote'), badge = $('.solid-badge');
    grid.hidden = !ax; note.hidden = !!ax; badge.hidden = !ax; badge.textContent = '厳密'; badge.classList.remove('num');
    if (!ax) { last.panel = null; return; }
    const c = ax.c, tNum = ax.sign * ps.d, prof = profileOf(c);
    // t の有理数：画面に出した10進の値（小数4桁まで）。表せなければ float の値そのもの（表示は小数）
    const shown = EX.frFromShown(tNum), t = shown || EX.frFromDyadic(tNum);
    const sd = PF.exactSection(solid, c, t, tNum);
    const [un, vn] = PF.axisNames(c), [ui, vi] = PF.PLANE_AXES[c];
    const bb = (i) => { const xs = solid.V.map(p => p[i]), lo = Math.min(...xs), hi = Math.max(...xs), m = Math.max(0.5, (hi - lo) * 0.15); return [lo - m, hi + m]; };
    const nameOf = (id) => (id[0] === 'v' ? solid.names[Number(id.slice(2))] : '');
    const fmt = (f) => (shown ? f.text() : `≈${+f.toNumber().toFixed(4)}`);   // t が小数4桁で書けないときは小数で（厳密な表示はしない）
    PN.drawSectionView(svCtx, sd, { width: psize.w, height: psize.h, dpr: psize.dpr, box: [bb(ui), bb(vi)], names: [un, vn], labels: sd.ids.map(nameOf) }, theme);
    const lo = prof.breaks[0], hi = prof.breaks[prof.breaks.length - 1], m = Math.max(0.5, (hi - lo) * 0.12);
    PN.drawProfile(sgCtx, prof, tNum, { width: psize.w, height: psize.h, dpr: psize.dpr, range: [lo - m, hi + m], name: 't' }, theme);
    // 文：点の座標・S(t) の式・S(t) の値・∫
    const ptsText = sd.ids.length
      ? `断面の点（${un}, ${vn}）：` + sd.ids.map((id, i) => { const nm = id[0] === 'v' ? `頂点 ${nameOf(id)}` : `辺 ${id.slice(2).split('-').map(k => solid.names[k]).join('')} 上`; return `${nm} (${fmt(sd.uv[i][0])}, ${fmt(sd.uv[i][1])})`; }).join('、')
      : '断面なし（平面が立体と交わりません）';
    $('.solid-pts').textContent = ptsText;
    const pc = prof.ok ? PF.pieceAt(prof, t) : null;
    const sNow = prof.ok ? PF.sAt(prof, t) : null;
    const piecesText = prof.ok ? prof.pieces.map(q => `S(t) = ${PF.quadText(q.coef)}（${q.a} ≤ t ≤ ${q.b}）`).join('<br>') : '';
    const lines = prof.ok ? [
      `<p class="solid-sfx">平面 ${ax.name} = t の断面積 ${pc ? `S(t) = ${PF.quadText(pc.coef)}（${pc.a} ≤ t ≤ ${pc.b}）` : 'S(t) = 0（立体の外）'}</p>`,
      `<p>S(${fmt(t)}) = ${fmt(sNow)}${sd.state === 'face' ? '（面と重なる。面の面積）' : ''}</p>`,
    ] : ['<p class="solid-err">断面積の式を決められませんでした（内部の誤り）</p>'];
    const more = prof.ok ? [
      `<p>体積 ∫ S(t) dt（${lo}〜${hi}）= ${prof.volume.text()}</p>`,
      `<p>平面より ${ax.name} の小さい側 ∫ S(t) dt（${lo}〜${fmt(t)}）= ${fmt(PF.integralTo(prof, t))}</p>`,
      prof.pieces.length > 1 ? `<p class="muted">区間ごと：<br>${piecesText}</p>` : '',
    ] : [];
    $('.solid-ptext').innerHTML = lines.join('');
    $('.solid-ptext2').innerHTML = more.join('');
    $('.iq-warn').hidden = true;
    svCv.setAttribute('aria-label', `断面図（${un}, ${vn}）。${ptsText}`);
    sgCv.setAttribute('aria-label', `断面積 S(t) のグラフ。${pc ? `S(t) = ${PF.quadText(pc.coef)}` : 'S(t) = 0'}、今の t = ${fmt(t)}`);
    last.panel = { axis: ax.name, t: t.toString(), exactT: !!shown, state: sd.state, uv: sd.uv.map(p => p.map(f => f.toString())), S: sNow && sNow.toString(), volume: prof.ok ? prof.volume.toString() : null, below: prof.ok ? PF.integralTo(prof, t).toString() : null, pieces: prof.ok ? prof.pieces.map(q => [q.a, q.b, PF.quadText(q.coef)]) : null };
  };
  const request = () => { if (!destroyed && !frame) frame = raf(draw); };

  // 操作部品の表示を今の状態に合わせる
  const syncCtl = () => {
    const fr = frameNow(), ax = axisOf(fr);
    const set = (k, v, num) => { const r = row(k); r.querySelector('input[type=range]').value = String(v); const ni = r.querySelector('.sv-num'); if (document.activeElement !== ni) ni.value = String(num); };
    // 位置の行：座標平面のときは座標（0.01 刻み）、ほかは範囲の中の 0〜1000
    const pr0 = row('pos'), rg = pr0.querySelector('input[type=range]'), lbl = ax ? ax.name : '位置';
    pr0.querySelector('label').textContent = lbl;
    pr0.querySelector('.sv-step[data-s="-1"]').setAttribute('aria-label', `${lbl}を減らす`);
    pr0.querySelector('.sv-step[data-s="1"]').setAttribute('aria-label', `${lbl}を増やす`);
    pr0.querySelector('.sv-num').setAttribute('aria-label', ax ? `${ax.name} 座標` : '位置');
    pr0.classList.toggle('coord', !!ax);
    if (ax) {
      const { kmin, kmax } = coordRange(fr, ax), c = ax.sign * ps.d;
      rg.min = String(kmin); rg.max = String(kmax);
      set('pos', Math.max(kmin, Math.min(kmax, Math.round(c * 100))), Number(c.toFixed(4)) + 0);
    } else {
      rg.min = '0'; rg.max = '1000';
      set('pos', Math.max(0, Math.min(1000, Math.round((ps.d - fr.lo) / (fr.hi - fr.lo) * 1000))), +ps.d.toFixed(4));
    }
    for (const b of root.querySelectorAll('.solid-coord button')) { const on = !!ax && ax.name === b.dataset.ax; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    const ab = root.querySelector('[data-v="axes"]'); ab.classList.toggle('on', showAxes); ab.setAttribute('aria-pressed', String(showAxes));
    set('theta', ps.theta, ps.theta);
    set('phi', ps.phi, ps.phi);
    const pr = row('pos').querySelector('.sv-num');
    if (ax) { const { kmin, kmax } = coordRange(fr, ax); pr.min = String(kmin / 100); pr.max = String(kmax / 100); } else { pr.min = String(+fr.lo.toFixed(4)); pr.max = String(+fr.hi.toFixed(4)); }
    // 頂点の目盛り（同じ高さの頂点はまとめる）
    const groups = new Map();
    fr.h.forEach((x, k) => { const key = x.toFixed(9); if (!groups.has(key)) groups.set(key, { x, names: [] }); groups.get(key).names.push(solid.names[k]); });
    // 目盛りの位置はスライダーの値の向きに合わせる（座標平面で法線が負の向きなら、座標の向きは位置の向きと逆）
    const frac = (h) => (ax ? (() => { const { kmin, kmax } = coordRange(fr, ax); return (ax.sign * h * 100 - kmin) / (kmax - kmin); })() : (h - fr.lo) / (fr.hi - fr.lo));
    row('pos').querySelector('.sv-ticks').innerHTML = [...groups.values()].map(g => `<span style="left:${(frac(g.x) * 100).toFixed(3)}%">${esc(g.names.join(''))}</span>`).join('');
  };
  const update = () => { syncCtl(); request(); };

  // 平面の操作
  const setDir = (theta, phi) => {
    const old = frameNow();
    theta = Math.max(0, Math.min(180, Math.round(theta)));
    phi = ((Math.round(phi) % 360) + 360) % 360;
    ps.theta = theta; ps.phi = phi;
    const fr = frameNow();
    if (ps.snap !== null) ps.d = fr.h[ps.snap];   // 吸い付いた頂点を通ったまま回す
    else ps.d = fr.lo + (ps.d - old.lo) / (old.hi - old.lo) * (fr.hi - fr.lo);   // 範囲の中の割合を保つ
    update();
  };
  const setPosT = (t) => {
    const fr = frameNow();
    t = Math.max(0, Math.min(1000, Math.round(t)));
    Object.assign(ps, withSnap(fr, fr.lo + (fr.hi - fr.lo) * t / 1000));
    update();
  };
  const setPosD = (d) => {
    const fr = frameNow();
    if (!Number.isFinite(d)) return update();
    Object.assign(ps, withSnap(fr, Math.max(fr.lo, Math.min(fr.hi, d))));
    update();
  };
  const setCoordK = (k) => { const fr = frameNow(), ax = axisOf(fr); Object.assign(ps, coordPlane(fr, ax, k)); update(); };
  const setCoordC = (c) => { const fr = frameNow(), ax = axisOf(fr); if (Number.isFinite(c)) Object.assign(ps, coordPlaneTyped(fr, ax, c)); update(); };
  // 座標平面へ：傾きと向きを切り替え、範囲の中の割合を保った位置を 0.01 刻みに丸める
  const setPreset = (name) => {
    const cur = axisOf(frameNow());
    if (cur && cur.name === name) return;
    const [th, ph] = COORD_PRESETS[name];
    setDir(th, ph);
    const fr = frameNow(), ax = axisOf(fr);
    Object.assign(ps, coordPlane(fr, ax, Math.round(ax.sign * ps.d * 100)));
    update();
  };
  const stepOf = {
    pos: (s) => {
      const fr = frameNow(), ax = axisOf(fr);
      if (ax) setCoordK(Math.round(ax.sign * ps.d * 100) + s);
      else setPosT(Math.round((ps.d - fr.lo) / (fr.hi - fr.lo) * 1000) + 10 * s);
    },
    theta: (s) => setDir(ps.theta + s, ps.phi),
    phi: (s) => setDir(ps.theta, ps.phi + s),
  };
  for (const k of ['pos', 'theta', 'phi']) {
    const r = row(k), range = r.querySelector('input[type=range]'), num = r.querySelector('.sv-num');
    listen(range, 'input', () => (k === 'pos' ? (axisOf(frameNow()) ? setCoordK(Number(range.value)) : setPosT(Number(range.value))) : k === 'theta' ? setDir(Number(range.value), ps.phi) : setDir(ps.theta, Number(range.value))));
    listen(num, 'change', () => { const v = Number(num.value); if (k === 'pos') (axisOf(frameNow()) ? setCoordC(v) : setPosD(v)); else if (Number.isFinite(v)) (k === 'theta' ? setDir(v, ps.phi) : setDir(ps.theta, v)); else update(); });
    for (const b of r.querySelectorAll('.sv-step')) holdRepeat(b, () => stepOf[k](Number(b.dataset.s)));
    listen(num, 'blur', syncCtl);   // 打ち込み中は書き換えないので、離れたときに今の値（端に収めた値など）へ合わせる
  }
  // 押し続けると繰り返す（0.4秒後から 0.08秒ごと）。キーボードの決定は click（detail 0）で1回
  function holdRepeat(btn, fn) {
    let t1 = null, t2 = null;
    const stop = () => { if (t1) { clearTimeout(t1); timers.delete(t1); t1 = null; } if (t2) { clearInterval(t2); timers.delete(t2); t2 = null; } };
    listen(btn, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      stop(); fn();
      t1 = setTimeout(() => { timers.delete(t1); t1 = null; t2 = setInterval(fn, 80); timers.add(t2); }, 400); timers.add(t1);
    });
    for (const ty of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) listen(btn, ty, stop);
    listen(btn, 'click', (e) => { if (e.detail === 0) fn(); });
    timers.add({ stop });
  }
  // 立体の切り替え：平面はその立体の初めの状態、視点の角度はそのまま・大きさは「全体を表示」。保存しない
  const setShape = (id) => {
    if (id === 'ineq') {
      if (mode === 'ineq') return;
      if (!iq.sol) loadIneq(iq.src, iq.box);
      mode = 'ineq'; measure();
      ps = iqDefaultPlane();
      view = { ...view, zoom: 1 };
      $('.iq-src').value = iq.src; $('.iq-box').value = String(iq.box);
      return update();
    }
    const next = solids.find(x => x.id === id);
    if (!next || (next === solid && mode === 'poly')) return;
    mode = 'poly';
    solid = next; measure();
    ps = defaultPlane(solid);
    view = { ...view, zoom: 1 };
    update();
  };
  // 不等式の立体の初めの平面：z = 一定で、外接する箱の高さの真ん中（0.01 刻みに丸める）
  const iqDefaultPlane = () => { const bb = iq.bounds && iq.bounds.bb; const z = bb ? Math.round((bb[2][0] + bb[2][1]) / 2 * 100) / 100 : 0; return { theta: 0, phi: 0, d: z, snap: null }; };
  // 「描く」：入力を読み直す。範囲は 1〜20
  const applyIneq = () => {
    const src = $('.iq-src').value, box = Math.max(1, Math.min(20, Number($('.iq-box').value) || IQ.DEFAULT_BOX));
    const okLoad = loadIneq(src, box);
    const er = $('.iq-err'); er.hidden = okLoad; er.textContent = okLoad ? '' : iq.err;
    $('.iq-box').value = String(iq.box);
    if (okLoad) { measure(); const ax = axisOf(frameNow()); const [th, ph] = COORD_PRESETS[ax ? ax.name : 'z']; ps = { ...iqDefaultPlane(), theta: th, phi: ph }; if (ax && ax.name !== 'z') { const bb = iq.bounds.bb; ps.d = bb ? Math.round((bb[ax.c][0] + bb[ax.c][1]) / 2 * 100) / 100 : 0; } view = { ...view, zoom: 1 }; }
    update();
  };
  listen($('.iq-go'), 'click', applyIneq);
  listen($('.iq-src'), 'keydown', (e) => { if (e.key === 'Enter') applyIneq(); });
  listen($('.iq-box'), 'change', applyIneq);
  if (root.querySelector('.solid-shape')) listen($('.solid-shape'), 'click', (e) => { const b = e.target.closest('button[data-shape]'); if (b) setShape(b.dataset.shape); });
  listen($('.solid-coord'), 'click', (e) => { const b = e.target.closest('button[data-ax]'); if (b) setPreset(b.dataset.ax); });
  listen($('.solid-pbtn'), 'click', (e) => {
    const b = e.target.closest('button[data-p]'); if (!b) return;
    ps = b.dataset.p === 'flip' ? flipPlane(ps) : mode === 'ineq' ? iqDefaultPlane() : defaultPlane(solid);
    update();
  });

  // 視点の操作
  const setView = (yaw, pitch, zoom = view.zoom) => {
    view = { yaw: SC.wrapYaw(yaw), pitch: Math.max(-SC.PITCH_MAX, Math.min(SC.PITCH_MAX, SC.quantize(pitch))), zoom: Math.max(ZMIN, Math.min(ZMAX, zoom)) };
    request();
  };
  listen($('.solid-vbtn'), 'click', (e) => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    if (b.dataset.v === 'reset') setView(DEFAULT_VIEW.yaw, DEFAULT_VIEW.pitch, 1);
    else if (b.dataset.v === 'fit') setView(view.yaw, view.pitch, 1);
    else if (b.dataset.v === 'axes') { showAxes = !showAxes; update(); }
    else { const f = SC.faceOnView(frameNow().n); setView(f.yaw, f.pitch); }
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
    get state() { return { view: { ...view }, plane: { ...ps }, axes: showAxes, shape: mode === 'ineq' ? 'ineq' : solid.id, ineq: mode === 'ineq' ? { src: iq.src, box: iq.box } : null }; },
    setShape,
    get last() { return last; },
    get listeners() { return offs.length; },
    setPlane(p) { ps = { ...ps, ...p }; update(); },
    setView,
    drawNow: draw,
  };
}

export function mountSolid(root) { return createSolidView(root); }
