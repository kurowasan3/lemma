// 空間の断面「曲面」（v0.58.0・P4d-1）：曲面 z = F(x, y)（定義域 D）の切り口。DOM を使わない（node で確かめる）
//   - x = t・y = t の切り口は曲線 z = F(t, u)（u は残りの座標、u ∈ D_t）。その上の最小・最大を m(t)・M(t) とし、
//     全体の最小・最大はその最小・最大（予選決勝法）。z = k の切り口は xy 平面の等高線 F = k（D の中。逆像法）
//   - 面積・体積は出さない（曲面の切り口は曲線なので。微小幅の帯で近似しない。P4d 事前調査）
//   - 数値の値：標本と、最良の標本のまわりの黄金分割。D の端（頂点の近く）で切り口がとても細くなっても見落とさないように、
//     外の標本の間は区間演算で「確かに外」と言えない間だけ二分して探す（立体の probe と同じ考え）
//   - 必ず含む範囲：区間演算の分枝限定。切り口ごと（u の区間）と全体（x・y の箱）。D の端の箱は F を箱全体で計算するので外側に甘い
//   - F が計算できない点（0 で割る・負の数の sqrt など）は D の外として扱う（曲線は切れる）
//   - 文字の定数（a など）は立体と同じ（ineq.js の paramNames・parseSolid）。z は使えない
import * as IQ from './ineq.js';
export const FILE_VERSION = '0.70.13';
export const MAX_DOM = IQ.MAX_PARTS - 1;   // 定義域の条件の数（曲面の式で 1 つ使う）
export const SLICE_N = 400;                // 切り口の曲線の標本（D_t の長さに比例して分ける）
export const DOM_N = 512;                  // D_t を探す標本
export const PROFILE_N = 101;              // m(t)・M(t) のグラフの点
export const PROBE_BUDGET = 4000;          // D_t の細い部分を区間演算で探す箱の数の上限（1 本の切り口）
export const SB_NODES = 4000, GB_NODES = 40000;   // 必ず含む範囲：切り口ごと（最小・最大それぞれ）・全体の箱の数の上限
export const SURFACE_PRESETS = Object.freeze([
  Object.freeze({ id: 'saddle', name: '鞍形 z = x² − y²', f: 'x^2-y^2', d: '', box: 2, axis: 'x' }),
  Object.freeze({ id: 'tri', name: '三角形の上の z = xy + x − y', f: 'x*y+x-y', d: 'x>=0, y>=0, x+2*y<=2', box: 3, axis: 'x' }),
  Object.freeze({ id: 'para', name: '平行四辺形の上の z = xy', f: 'x*y', d: '1<=x-y<=3, 2<=x+2*y<=5', box: 5, axis: 'x' }),
  Object.freeze({ id: 'disc', name: '円板の上の z = (x+y−1)/(x−1)', f: '(x+y-1)/(x-1)', d: '(x-3)^2+(y-2)^2<=1', box: 5, axis: 'x' }),
  Object.freeze({ id: 'bump', name: '山 z = 1 − x² + 2xy − 3y²（z ≥ 0）', f: '1-x^2+2*x*y-3*y^2', d: '1-x^2+2*x*y-3*y^2>=0', box: 2, axis: 'z' }),
]);
export const surfacePresetById = (id) => SURFACE_PRESETS.find(p => p.id === id) || null;

const hasZ = (s) => /(^|[^A-Za-z_])z([^A-Za-z_0-9]|$)/.test(String(s));
const splitTop = (s) => {
  const out = []; let depth = 0, last = 0;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === ',' && depth === 0) { out.push(s.slice(last, i)); last = i + 1; } }
  out.push(s.slice(last));
  return out.map(x => x.trim()).filter(Boolean);
};
const GR = (Math.sqrt(5) - 1) / 2;

// 曲面の文字の定数（曲面の式と定義域を合わせて。立体と同じ決まり）
export function surfaceParamNames(f, d = '') { return IQ.paramNames([String(f || ''), String(d || '')].filter(s => s.trim()).join(', ')); }

// 読み込み：{ ok, error, F(x, y), FI(xI, yI), inD(x, y), g(x, y)（D の条件の最小。≥ 0 が中）, dI(xI, yI)（条件ごとの区間）, parts, params }
export function parseSurface(f, d = '', params = null) {
  const fail = (msg) => ({ ok: false, error: msg });
  const fs = String(f || '').trim(), ds = String(d || '').trim();
  if (!fs) return fail('曲面の式 z = … を入れてください');
  if (/[<>=≤≥]/.test(fs)) return fail('曲面の式には不等号・等号を書きません（z = の右側だけ）');
  if (hasZ(fs)) return fail('曲面の式に z は使えません（x と y の式にします）');
  const dparts = ds ? splitTop(ds) : [];
  if (dparts.length > MAX_DOM) return fail(`定義域の条件は ${MAX_DOM} つまでです（カンマで区切った数）`);
  if (dparts.some(hasZ)) return fail('定義域に z は使えません（x と y の不等式にします）');
  const sol = IQ.parseSolid([`z <= (${fs})`, ...dparts].join(', '), params);
  if (!sol.ok) return fail(sol.error.replace(/^「z <= \((.*)\)」/, '「$1」'));
  const [obj, ...dom] = sol.conds;
  const P = { x: 0, y: 0, z: 0 };
  const F = (x, y) => { P.x = x; P.y = y; P.z = 0; const v = obj.f(P); return Number.isFinite(v) ? v : NaN; };
  const g = (x, y) => { if (!dom.length) return 1; P.x = x; P.y = y; P.z = 0; let m = Infinity; for (const c of dom) { const v = c.f(P); if (!(v >= 0)) return Number.isNaN(v) ? -1 : v; if (v < m) m = v; } return m; };
  const Z0 = [0, 0];
  const FI = (xI, yI) => obj.iv({ x: xI, y: yI, z: Z0 });
  const dI = (xI, yI) => dom.map(c => c.iv({ x: xI, y: yI, z: Z0 }));
  const inD = (x, y) => g(x, y) >= 0 && Number.isFinite(F(x, y));
  return { ok: true, F, FI, g, dI, inD, nDom: dom.length, parts: dparts, params: sol.params, f: fs, d: ds };
}

// 座標：c = 0（x = t、u は y）・1（y = t、u は x）
const XY = (c, t, u) => (c === 0 ? [t, u] : [u, t]);
const IXY = (c, tI, uI) => (c === 0 ? [tI, uI] : [uI, tI]);

// x = t（c = 0）・y = t（c = 1）の切り口の定義域 D_t（u の区間の並び）。u ∈ [−B, B]
export function domainT(S, c, t, B, N = DOM_N) {
  const h = (u) => { const [x, y] = XY(c, t, u); return S.g(x, y) >= 0 && Number.isFinite(S.F(x, y)) ? 1 : -1; };
  const us = Array.from({ length: N + 1 }, (_, k) => -B + 2 * B * k / N), s = us.map(h);
  // 中と外の間を二分（a が中、b が外。どちらの向きでもよい）
  const edge = (a, b) => { for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (h(m) > 0) a = m; else b = m; } return a; };
  const out = [];
  let st = null;
  for (let k = 0; k <= N; k++) {
    if (s[k] > 0 && st === null) st = k === 0 ? us[0] : edge(us[k], us[k - 1]);
    if (s[k] < 0 && st !== null) { out.push([st, edge(us[k - 1], us[k])]); st = null; }
  }
  if (st !== null) out.push([st, us[N]]);
  // 外の標本が続く所の細い部分：区間演算で確かに外と言えない間だけ二分して、中の点を探す
  let budget = PROBE_BUDGET;
  const tI = [t, t];
  const find = (a, b, dep) => {
    if (budget-- <= 0) return null;
    if (S.nDom) { const [xI, yI] = IXY(c, tI, [a, b]); if (S.dI(xI, yI).some(q => q[1] < 0)) return null; }
    const m = (a + b) / 2; if (h(m) > 0) return m;
    if (dep > 50) return null;
    return find(a, m, dep + 1) ?? find(m, b, dep + 1);
  };
  for (let k = 0; k < N; k++) {
    if (s[k] > 0 || s[k + 1] > 0) continue;
    const m = find(us[k], us[k + 1], 0);
    if (m !== null) out.push([edge(m, us[k]), edge(m, us[k + 1])]);
  }
  out.sort((p, q) => p[0] - q[0]);
  return out;
}

// 1 変数の黄金分割（[a, b] で sgn·φ を小さくする）
function golden(phi, a, b, sgn, it = 60) {
  const g = (u) => { const v = phi(u); return Number.isFinite(v) ? sgn * v : Infinity; };
  let c = b - GR * (b - a), d = a + GR * (b - a), gc = g(c), gd = g(d);
  for (let i = 0; i < it; i++) {
    if (gc < gd) { b = d; d = c; gd = gc; c = b - GR * (b - a); gc = g(c); }
    else { a = c; c = d; gc = gd; d = a + GR * (b - a); gd = g(d); }
  }
  const u = (a + b) / 2;
  return { u, v: phi(u) };
}

// x = t・y = t の切り口：曲線の点（D_t のかたまりごと）と、数値の最小・最大（u と値）
//   返す：{ I:[[u0,u1]…], pts:[[[u, z]…]…], min:{ u, v } | null, max:{ u, v } | null }
export function slice(S, c, t, B, N = SLICE_N) {
  const I = domainT(S, c, t, B), pts = [];
  let mn = null, mx = null;
  const phi = (u) => { const [x, y] = XY(c, t, u); return S.F(x, y); };
  for (const [a, b] of I) {
    const M = Math.max(8, Math.round(N * (b - a) / (2 * B))), us = [], vs = [];
    for (let k = 0; k <= M; k++) { const u = a + (b - a) * k / M; us.push(u); vs.push(phi(u)); }
    pts.push(us.map((u, k) => [u, vs[k]]).filter(p => Number.isFinite(p[1])));
    let kn = -1, kx = -1;
    vs.forEach((v, k) => { if (!Number.isFinite(v)) return; if (kn < 0 || v < vs[kn]) kn = k; if (kx < 0 || v > vs[kx]) kx = k; });
    if (kn < 0) continue;
    const cands = (k, sgn) => [golden(phi, us[Math.max(0, k - 1)], us[Math.min(M, k + 1)], sgn), { u: a, v: vs[0] }, { u: b, v: vs[M] }].filter(q => Number.isFinite(q.v));
    for (const q of cands(kn, 1)) if (!mn || q.v < mn.v) mn = q;
    for (const q of cands(kx, -1)) if (!mx || q.v > mx.v) mx = q;
  }
  return { I, pts, min: mn, max: mx };
}

// 区間演算の分枝限定（最良優先）：箱の並び boxes（[xI, yI]）の上で、sgn·F の下界。best は数値の値。
//   下界の小さい箱から分ける。取り出した箱の下界が best（の tol 手前）に届いたら終わり（それより小さい下界の箱は残っていない）。
//   箱の数が nodes を超えたら、そのときの下界の最小で打ち切る（capped）
function bnb(S, boxes, sgn, best, nodes, split, tol = 1e-9) {
  const H = [];   // 二分ヒープ（lo の小さい順）
  const push = (bx) => {
    const [xI, yI] = bx;
    if (S.nDom && S.dI(xI, yI).some(q => q[1] < 0)) return;   // 確かに D の外
    const fI = S.FI(xI, yI);
    let lo = sgn > 0 ? fI[0] : -fI[1];
    if (Number.isNaN(lo)) lo = -Infinity;
    H.push({ bx, lo }); let i = H.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (H[p].lo <= H[i].lo) break; [H[p], H[i]] = [H[i], H[p]]; i = p; }
  };
  const pop = () => {
    const top = H[0], last = H.pop();
    if (H.length) { H[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < H.length && H[l].lo < H[m].lo) m = l; if (r < H.length && H[r].lo < H[m].lo) m = r; if (m === i) break; [H[m], H[i]] = [H[i], H[m]]; i = m; } }
    return top;
  };
  for (const b of boxes) push(b);
  let n = 0;
  while (H.length) {
    const { bx, lo } = pop(); n++;
    if (lo >= sgn * best - tol) return { bound: Math.min(lo, sgn * best), nodes: n, capped: false };
    if (n > nodes) return { bound: lo, nodes: n, capped: true };
    const kids = split(bx);
    if (!kids) return { bound: lo, nodes: n, capped: true };   // これ以上分けられない（その箱の下界で）
    kids.forEach(push);
  }
  return { bound: sgn * best, nodes: n, capped: false };   // 箱が残らない（数値の値の点は D の中なので、ふつうは起きない）
}
// 切り口ごとの必ず含む範囲：最小 ≥ lo、最大 ≤ hi（数値の最小・最大 r から）
export function sliceBounds(S, c, t, B, r, nodes = SB_NODES) {
  if (!r.min) return null;
  const tI = [t, t];
  const split = ([xI, yI]) => { const uI = c === 0 ? yI : xI; if (uI[1] - uI[0] < 1e-12) return null; const m = (uI[0] + uI[1]) / 2; return [IXY(c, tI, [uI[0], m]), IXY(c, tI, [m, uI[1]])]; };
  const a = bnb(S, [IXY(c, tI, [-B, B])], 1, r.min.v, nodes, split), b = bnb(S, [IXY(c, tI, [-B, B])], -1, r.max.v, nodes, split);
  return { lo: a.bound, hi: -b.bound, capped: a.capped || b.capped };
}

// 切り口が空でない t の範囲（x・y の格子で粗く見て、端を二分で詰める）。空なら null
export function extentT(S, c, B, N = 200) {
  const ne = (t) => domainT(S, c, t, B, 128).length > 0;
  let ka = -1, kb = -1;
  const ts = Array.from({ length: N + 1 }, (_, k) => -B + 2 * B * k / N);
  // 粗い格子で中の点を探す（D が細いときも見落としにくいように、u は domainT の probe つき）
  const has = ts.map(ne);
  has.forEach((h, k) => { if (h) { if (ka < 0) ka = k; kb = k; } });
  if (ka < 0) return null;
  const bis = (inT, outT) => { for (let i = 0; i < 50; i++) { const m = (inT + outT) / 2; if (ne(m)) inT = m; else outT = m; } return inT; };
  const a = ka === 0 ? -B : bis(ts[ka], ts[ka - 1]), b = kb === N ? B : bis(ts[kb], ts[kb + 1]);
  return [a, b];
}

// m(t)・M(t) のグラフと、全体の最小・最大（決勝：最良の点のまわりを黄金分割、t の範囲の端も）
//   返す：{ range:[a, b], samples:[{ t, min, max }]（無い所は null）, min:{ t, u, v, x, y }, max:{…} } | null（D が空）
export function profile(S, c, B, N = PROFILE_N) {
  const R = extentT(S, c, B);
  if (!R) return null;
  const [a, b] = R, samples = [];
  for (let k = 0; k < N; k++) {
    const t = a + (b - a) * k / (N - 1), r = slice(S, c, t, B, 200);
    samples.push({ t, min: r.min ? r.min.v : null, max: r.max ? r.max.v : null, umin: r.min ? r.min.u : null, umax: r.max ? r.max.u : null });
  }
  const fin = (sgn) => {
    const key = sgn > 0 ? 'min' : 'max', ukey = sgn > 0 ? 'umin' : 'umax';
    let kb = -1;
    samples.forEach((q, k) => { if (q[key] !== null && (kb < 0 || sgn * q[key] < sgn * samples[kb][key])) kb = k; });
    if (kb < 0) return null;
    const at = (t) => { const r = slice(S, c, t, B); return r[key] ? { t, u: r[key].u, v: r[key].v } : null; };
    const cands = [{ t: samples[kb].t, u: samples[kb][ukey], v: samples[kb][key] }];
    const g = golden((t) => { const q = at(t); return q ? q.v : NaN; }, samples[Math.max(0, kb - 1)].t, samples[Math.min(N - 1, kb + 1)].t, sgn, 40);
    for (const t of [g.u, a, b]) { const q = at(t); if (q) cands.push(q); }
    let best = null; for (const q of cands) if (!best || sgn * q.v < sgn * best.v) best = q;
    const [x, y] = XY(c, best.t, best.u);
    return { ...best, x, y };
  };
  return { range: [a, b], samples, min: fin(1), max: fin(-1) };
}

// 全体の必ず含む範囲（x・y の箱の分枝限定）：最小 ≥ lo、最大 ≤ hi
export function globalBounds(S, B, prof, nodes = GB_NODES) {
  if (!prof || !prof.min) return null;
  const split = ([xI, yI]) => {
    const wx = xI[1] - xI[0], wy = yI[1] - yI[0];
    if (Math.max(wx, wy) < 1e-12) return null;
    if (wx >= wy) { const m = (xI[0] + xI[1]) / 2; return [[[xI[0], m], yI], [[m, xI[1]], yI]]; }
    const m = (yI[0] + yI[1]) / 2; return [[xI, [yI[0], m]], [xI, [m, yI[1]]]];
  };
  const root = [[[-B, B], [-B, B]]];
  const a = bnb(S, root, 1, prof.min.v, nodes, split), b = bnb(S, root, -1, prof.max.v, nodes, split);
  return { lo: a.bound, hi: -b.bound, capped: a.capped || b.capped, nodes: a.nodes + b.nodes };
}

// z = k の等高線（xy 平面）：格子 N の marching squares。D の外・F が計算できない格子点の角は使わない（4 つとも中のときだけ線を引く）
//   返す：{ segs:[[x1, y1, x2, y2]…], inside:[[x0, y0, h]…]（D の中の格子の升。塗り用）, h }
export function level(S, k, box, N = 96) {
  const [[x0, x1], [y0, y1]] = box, hx = (x1 - x0) / N, hy = (y1 - y0) / N;
  const V = new Float64Array((N + 1) * (N + 1)), M = new Uint8Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = x0 + i * hx, y = y0 + j * hy, id = j * (N + 1) + i; M[id] = S.inD(x, y) ? 1 : 0; V[id] = M[id] ? S.F(x, y) - k : NaN; }
  const segs = [];
  const P = (i, j) => [x0 + i * hx, y0 + j * hy];
  const lerp = (p, q, a, b) => { const s = a / (a - b); return [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]; };
  let cells = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const id = j * (N + 1) + i, ids = [id, id + 1, id + N + 2, id + N + 1];
    if (!ids.every(q => M[q])) continue;
    cells++;
    const v = ids.map(q => V[q]), p = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
    const e = [];
    for (let s = 0; s < 4; s++) { const a = v[s], b = v[(s + 1) % 4]; if ((a >= 0) !== (b >= 0)) e.push(lerp(p[s], p[(s + 1) % 4], a, b)); }
    if (e.length === 2) segs.push([...e[0], ...e[1]]);
    else if (e.length === 4) { segs.push([...e[0], ...e[1]]); segs.push([...e[2], ...e[3]]); }
  }
  return { segs, cells };
}

// D の中の点の格子（3D の面・xy の塗り）：{ N, x0, y0, hx, hy, z:Float64Array（D の外は NaN） }
export function mesh(S, box, N = 40) {
  const [[x0, x1], [y0, y1]] = box, hx = (x1 - x0) / N, hy = (y1 - y0) / N, z = new Float64Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = x0 + i * hx, y = y0 + j * hy; z[j * (N + 1) + i] = S.inD(x, y) ? S.F(x, y) : NaN; }
  return { N, x0, y0, hx, hy, z };
}
