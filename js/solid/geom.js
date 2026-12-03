// 立体の切断（S2a）の計算：立体の検査（V1〜V16）・平面の定義域・3段の符号の判定・断面・誤差の上限・表示の桁・形の分類。
// 設計：S1・v3（lemma-solid-section-design-v3.md §B-4・§B-5）と S2a 実装計画 v3（§3〜§10、承認 A1〜A3）。
// DOM を使わない。浮動小数の演算は IEEE 754 の倍精度（積・和を1回ずつ丸める）を前提にする（計画 §5.1 の P2・§16）。
export const FILE_VERSION = '0.46.0';

// ---------------------------------------------------------------------------
// 三角関数の固定の表（承認 A1・計画 §7）：sin 0°〜90° の 91 個。真の値を binary64 の「最も近い偶数への丸め」で丸めた値。
// 作り方：tools/solid_sin_table.py（mpmath）。正しく丸めた値であることの独立の検証：tests/solid_u1.mjs（U1、BigInt の区間演算）。
// ほかの整数の度は対称性で引く（符号の反転と sin(180°−k) = sin k、cos k = sin(k+90°) は厳密）。Math.sin は使わない
export const SIN_TABLE = Object.freeze([
  0.0, 0.01745240643728351, 0.03489949670250097, 0.052335956242943835,
  0.0697564737441253, 0.08715574274765818, 0.10452846326765347, 0.12186934340514748,
  0.13917310096006544, 0.15643446504023087, 0.17364817766693036, 0.1908089953765448,
  0.20791169081775934, 0.224951054343865, 0.24192189559966773, 0.25881904510252074,
  0.27563735581699916, 0.2923717047227367, 0.30901699437494745, 0.32556815445715664,
  0.3420201433256687, 0.35836794954530027, 0.374606593415912, 0.39073112848927377,
  0.4067366430758002, 0.42261826174069944, 0.4383711467890774, 0.4539904997395468,
  0.46947156278589075, 0.484809620246337, 0.5, 0.5150380749100542,
  0.5299192642332049, 0.5446390350150271, 0.5591929034707468, 0.573576436351046,
  0.5877852522924731, 0.6018150231520483, 0.6156614753256583, 0.6293203910498375,
  0.6427876096865394, 0.6560590289905073, 0.6691306063588582, 0.6819983600624985,
  0.6946583704589973, 0.7071067811865476, 0.7193398003386512, 0.7313537016191705,
  0.7431448254773942, 0.754709580222772, 0.766044443118978, 0.7771459614569709,
  0.7880107536067219, 0.7986355100472928, 0.8090169943749475, 0.8191520442889918,
  0.8290375725550417, 0.838670567945424, 0.848048096156426, 0.8571673007021123,
  0.8660254037844386, 0.8746197071393959, 0.882947592858927, 0.8910065241883679,
  0.898794046299167, 0.9063077870366499, 0.9135454576426009, 0.9205048534524404,
  0.9271838545667874, 0.9335804264972017, 0.9396926207859084, 0.9455185755993168,
  0.9510565162951535, 0.9563047559630354, 0.9612616959383189, 0.9659258262890683,
  0.9702957262759965, 0.9743700647852352, 0.9781476007338057, 0.981627183447664,
  0.984807753012208, 0.9876883405951378, 0.9902680687415704, 0.992546151641322,
  0.9945218953682733, 0.9961946980917455, 0.9975640502598242, 0.9986295347545738,
  0.9993908270190958, 0.9998476951563913, 1.0,
]);
// 整数の度の sin・cos（表から引くだけ。丸めは起きない）
export function sind(deg) {
  if (!Number.isInteger(deg)) throw new RangeError('sind：整数の度だけ');
  let k = ((deg % 360) + 360) % 360, sg = 1;
  if (k >= 180) { k -= 180; sg = -1; }
  if (k > 90) k = 180 - k;
  return sg * SIN_TABLE[k];
}
export const cosd = (deg) => sind(deg + 90);

// ---------------------------------------------------------------------------
// 整数の法線の道（計画 §6）：角度の組 (θ, φ) が整数のベクトルに比例する向きのときだけ。736 組・18 方向
function intDirRule(th, ph) {
  if (th === 0) return [0, 0, 1];
  if (th === 180) return [0, 0, -1];
  if (th === 90 && ph % 45 === 0) {
    const t = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]][ph / 45];
    return [t[0], t[1], 0];
  }
  if ((th === 45 || th === 135) && ph % 90 === 0) {
    const t = [[1, 0], [0, 1], [-1, 0], [0, -1]][ph / 90];
    return [t[0], t[1], th === 45 ? 1 : -1];
  }
  return null;
}
const pairs = new Map(), dirs = new Map();
for (let th = 0; th <= 180; th++) for (let ph = 0; ph < 360; ph++) {
  const m = intDirRule(th, ph);
  if (!m) continue;
  pairs.set(`${th},${ph}`, m);
  dirs.set(m.join(','), m);
}
export const INT_PAIRS = pairs;                       // 組 "θ,φ" → 整数の方向（736 項目）
export const INT_DIRS = Object.freeze([...dirs.values()]); // 18 方向

// 角度（整数の度）から平面の向き。整数の方向なら { kind:'int', m }、ほかは { kind:'float', n }
export function planeDir(theta, phi) {
  if (!Number.isInteger(theta) || !Number.isInteger(phi) || theta < 0 || theta > 180 || phi < 0 || phi > 359) throw new RangeError('角度は整数の度（θ 0〜180、φ 0〜359）');
  const m = INT_PAIRS.get(`${theta},${phi}`);
  if (m) return { kind: 'int', m: m.slice() };
  const st = sind(theta);
  return { kind: 'float', n: [st * cosd(phi), st * sind(phi), cosd(theta)] };
}

// ---------------------------------------------------------------------------
// 誤差の無い変換（計画 §5.4 の段2）。FMA は使わない（JavaScript の * と + は1回ずつ丸める：ECMAScript 6.1.6.1.4・6.1.6.1.7）
export const U = 2 ** -53;                       // 単位の丸め
export const gamma = (k) => (k * U) / (1 - k * U); // γₖ
const SPLITTER = 134217729;                      // 2²⁷ + 1（Dekker の分割）
// Dekker：a·b = x + y（x = fl(a·b)）。|a|,|b| ≤ 2⁹⁹⁶ 程度かつ積がアンダーフローしないとき厳密（計画 §5.1 の P3）
export function twoProduct(a, b) {
  const x = a * b;
  let c = SPLITTER * a; const ah = c - (c - a), al = a - ah;
  c = SPLITTER * b; const bh = c - (c - b), bl = b - bh;
  const y = al * bl - (((x - ah * bh) - al * bh) - ah * bl);
  return [x, y];
}
// Knuth：a + b = x + y（x = fl(a + b)）。あふれない限り厳密（P4）
export function twoSum(a, b) {
  const x = a + b, bv = x - a, av = x - bv;
  return [x, (a - av) + (b - bv)];
}
// Shewchuk の Grow-Expansion：重ならない展開 e（小さい順）に b を足した展開
export function growExpansion(e, b) {
  const h = [];
  let q = b;
  for (const ei of e) { const [x, y] = twoSum(q, ei); h.push(y); q = x; }
  h.push(q);
  return h;
}
// 展開の符号：いちばん大きい（最後の）0 でない成分の符号
export function expansionSign(e) {
  for (let i = e.length - 1; i >= 0; i--) if (e[i] !== 0) return e[i] > 0 ? 1 : -1;
  return 0;
}
// Σ aᵢ·bᵢ + c を展開で正確に表す（積は twoProduct、和は growExpansion）
export function dotExpansion(as, bs, c = 0) {
  let e = [];
  for (let i = 0; i < as.length; i++) {
    const [x, y] = twoProduct(as[i], bs[i]);
    e = growExpansion(e, y);
    e = growExpansion(e, x);
  }
  if (c !== 0) e = growExpansion(e, c);
  return e;
}
const expansionApprox = (e) => { let s = 0; for (const x of e) s += x; return s; };

// ---------------------------------------------------------------------------
// 平面の定義域（計画 §5.3・承認 A2）
export const DOMAIN = Object.freeze({ COORD: 1024, D: 2 ** 13, NMIN: 2 ** -20, NMAX: 1, WMIN: 2 ** -24, WMAX: 1, NFMAX: 2 ** 23 });
function planeError(code, info) {
  const err = { code, check: 'plane', info };
  console.error(err);
  return { ok: false, code, info };
}
// 平面：{ kind:'int', m:[…], d } / { kind:'int', m, snap:k } / { kind:'float', n:[…], d } / { kind:'float', n, snap:k }
//   snap：頂点 k に吸い付いた平面（その頂点を通る。d は使わない）
export function checkPlane(solid, plane) {
  const nV = solid.V.length;
  const snap = plane.snap;
  if (snap !== undefined && !(Number.isInteger(snap) && snap >= 0 && snap < nV)) return planeError('E_PLANE_DOMAIN', { field: 'snap', value: snap });
  const vec = plane.kind === 'int' ? plane.m : plane.kind === 'float' ? plane.n : null;
  if (!Array.isArray(vec) || vec.length !== 3) return planeError('E_PLANE_DOMAIN', { field: 'kind', value: plane.kind });
  for (let c = 0; c < 3; c++) if (!Number.isFinite(vec[c])) return planeError('E_PLANE_NONFINITE', { field: plane.kind === 'int' ? 'm' : 'n', c, value: vec[c] });
  if (plane.kind === 'int') {
    for (let c = 0; c < 3; c++) if (!(vec[c] === 0 || vec[c] === 1 || vec[c] === -1)) return planeError('E_PLANE_DOMAIN', { field: 'm', c, value: vec[c] });
  } else {
    for (let c = 0; c < 3; c++) { const a = Math.abs(vec[c]); if (!(a === 0 || (a >= DOMAIN.NMIN && a <= DOMAIN.NMAX))) return planeError('E_PLANE_DOMAIN', { field: 'n', c, value: vec[c] }); }
  }
  if (vec[0] === 0 && vec[1] === 0 && vec[2] === 0) return planeError('E_PLANE_DOMAIN', { field: plane.kind === 'int' ? 'm' : 'n', value: 'zero' });
  if (snap === undefined) {
    if (!Number.isFinite(plane.d)) return planeError('E_PLANE_NONFINITE', { field: 'd', value: plane.d });
    if (Math.abs(plane.d) > DOMAIN.D) return planeError('E_PLANE_DOMAIN', { field: 'd', value: plane.d });
  }
  return { ok: true };
}

// 3段の符号の判定（計画 §5.4）。頂点ごとに s（値）・E（誤差の上限）・sign（−1/0/1、その float の平面に対して厳密）・stage
//   stage：0＝厳密（整数の道・吸い付いた頂点・E=0）、1＝段1で確定、2＝段2（誤差の無い変換）で確定
export function classify(solid, plane) {
  const chk = checkPlane(solid, plane);
  if (!chk.ok) return chk;
  const V = solid.V, nV = V.length, snap = plane.snap;
  const s = new Float64Array(nV), E = new Float64Array(nV), sign = new Int8Array(nV), stage = new Uint8Array(nV);
  const g1 = gamma(1), g4 = gamma(4), g5 = gamma(5), g6 = gamma(6);
  if (plane.kind === 'int') {
    // 整数の和は厳密。− d の1回の丸めは符号を変えず、0 になるのは等しいときだけ（段1で常に厳密）
    const m = plane.m;
    const dv = snap === undefined ? plane.d : m[0] * V[snap][0] + m[1] * V[snap][1] + m[2] * V[snap][2];
    for (let i = 0; i < nV; i++) {
      const mv = m[0] * V[i][0] + m[1] * V[i][1] + m[2] * V[i][2];
      const x = snap === i ? 0 : mv - dv;
      s[i] = x; sign[i] = x > 0 ? 1 : x < 0 ? -1 : 0;
      E[i] = (snap !== undefined || Number.isInteger(dv)) ? 0 : g1 * Math.abs(x);
      stage[i] = 0;
    }
    return { ok: true, s, E, sign, stage };
  }
  const n = plane.n;
  for (let i = 0; i < nV; i++) {
    if (snap === i) { s[i] = 0; E[i] = 0; sign[i] = 0; stage[i] = 0; continue; }
    let t0, t1, t2, x, bound, terms, c;
    if (snap === undefined) {
      const v = V[i];
      t0 = n[0] * v[0]; t1 = n[1] * v[1]; t2 = n[2] * v[2];
      x = ((t0 + t1) + t2) - plane.d;
      bound = g6 * (Math.abs(t0) + Math.abs(t1) + Math.abs(t2) + Math.abs(plane.d));
      terms = v; c = -plane.d;
    } else {
      const v = V[i], k = V[snap];
      const dl = [v[0] - k[0], v[1] - k[1], v[2] - k[2]];   // 整数の差は厳密
      t0 = n[0] * dl[0]; t1 = n[1] * dl[1]; t2 = n[2] * dl[2];
      x = (t0 + t1) + t2;
      bound = g5 * (Math.abs(t0) + Math.abs(t1) + Math.abs(t2));
      terms = dl; c = 0;
    }
    if (!Number.isFinite(x) || !Number.isFinite(bound)) return planeError('E_SIGN_INTERNAL', { vertex: i, stage: 1, s: x, E: bound });
    if (Math.abs(x) > bound) { s[i] = x; E[i] = bound; sign[i] = x > 0 ? 1 : -1; stage[i] = 1; continue; }
    if (bound === 0) { s[i] = x; E[i] = 0; sign[i] = x > 0 ? 1 : x < 0 ? -1 : 0; stage[i] = 0; continue; }
    // 段2：展開で正確な符号
    const e = dotExpansion(n, terms, c);
    for (const y of e) if (!Number.isFinite(y)) return planeError('E_SIGN_INTERNAL', { vertex: i, stage: 2, expansion: e });
    const sg = expansionSign(e), approx = expansionApprox(e);
    s[i] = sg === 0 ? 0 : approx; E[i] = g4 * Math.abs(s[i]); sign[i] = sg; stage[i] = 2;
  }
  return { ok: true, s, E, sign, stage };
}

// ---------------------------------------------------------------------------
// 立体の検査（V1〜V16、S1・v3 §B-4.2）。判定はすべて整数の厳密な計算（座標 ≤ 1024 なので Number の整数で厳密）
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const isZero = (a) => a[0] === 0 && a[1] === 0 && a[2] === 0;
const ekey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
function newell(P) {
  const N = [0, 0, 0];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    N[0] += (a[1] - b[1]) * (a[2] + b[2]); N[1] += (a[2] - b[2]) * (a[0] + b[0]); N[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return N;
}
// 平面の上の2つの線分の交わり（端を含む）。軸 ax を落とした2次元で厳密に
function segsIntersect(p1, p2, q1, q2, ax) {
  const [i, j] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1];
  const o = (a, b, c) => Math.sign((b[i] - a[i]) * (c[j] - a[j]) - (b[j] - a[j]) * (c[i] - a[i]));
  const on = (a, b, c) => Math.min(a[i], b[i]) <= c[i] && c[i] <= Math.max(a[i], b[i]) && Math.min(a[j], b[j]) <= c[j] && c[j] <= Math.max(a[j], b[j]);
  const d1 = o(q1, q2, p1), d2 = o(q1, q2, p2), d3 = o(p1, p2, q1), d4 = o(p1, p2, q2);
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return (d1 === 0 && on(q1, q2, p1)) || (d2 === 0 && on(q1, q2, p2)) || (d3 === 0 && on(p1, p2, q1)) || (d4 === 0 && on(p1, p2, q2));
}
const fail = (code, check, info) => ({ ok: false, error: { code, check, info } });

// 戻り値：{ ok:true, solid } または { ok:false, error:{ code, check, info } }。順に行い、最初の不合格で止める
export function validate(shape) {
  const V = shape && shape.V, F = shape && shape.F;
  // V1 形式
  if (!Array.isArray(V) || !Array.isArray(F)) return fail('E_FORMAT', 'V1', { reason: 'V・F が配列でない' });
  if (V.length < 4 || F.length < 4) return fail('E_FORMAT', 'V1', { reason: '頂点か面が4つ未満', V: V.length, F: F.length });
  for (let i = 0; i < V.length; i++) if (!Array.isArray(V[i]) || V[i].length !== 3 || V[i].some(x => typeof x !== 'number')) return fail('E_FORMAT', 'V1', { vertex: i });
  for (let f = 0; f < F.length; f++) if (!Array.isArray(F[f])) return fail('E_FORMAT', 'V1', { face: f });
  // V2 座標は整数で |x| ≤ 1024
  for (let i = 0; i < V.length; i++) for (let c = 0; c < 3; c++) { const x = V[i][c]; if (!Number.isInteger(x) || Math.abs(x) > DOMAIN.COORD) return fail('E_COORD', 'V2', { vertex: i, c, value: x }); }
  // V3 同じ座標の頂点が無い
  { const seen = new Map(); for (let i = 0; i < V.length; i++) { const k = V[i].join(','); if (seen.has(k)) return fail('E_DUP_VERTEX', 'V3', { vertices: [seen.get(k), i] }); seen.set(k, i); } }
  // V4 面の頂点数 ≥ 3、添字が範囲内
  for (let f = 0; f < F.length; f++) {
    if (F[f].length < 3) return fail('E_FACE_INDEX', 'V4', { face: f, reason: '頂点が3つ未満' });
    for (const i of F[f]) if (!Number.isInteger(i) || i < 0 || i >= V.length) return fail('E_FACE_INDEX', 'V4', { face: f, index: i });
  }
  // V5 面の中で同じ頂点が2回出ない
  for (let f = 0; f < F.length; f++) if (new Set(F[f]).size !== F[f].length) return fail('E_FACE_DUP_VERTEX', 'V5', { face: f, verts: F[f].slice() });
  // V6 同じ頂点の組の面が2つ無い
  { const seen = new Map(); for (let f = 0; f < F.length; f++) { const k = [...F[f]].sort((a, b) => a - b).join(','); if (seen.has(k)) return fail('E_DUP_FACE', 'V6', { faces: [seen.get(k), f] }); seen.set(k, f); } }
  // V7 孤立した頂点が無い
  { const used = new Set(F.flat()); for (let i = 0; i < V.length; i++) if (!used.has(i)) return fail('E_ISOLATED_VERTEX', 'V7', { vertex: i }); }
  // V8 各辺がちょうど2つの面（3つ以上を先に調べる）
  const edgeFaces = new Map();
  for (let f = 0; f < F.length; f++) for (let j = 0; j < F[f].length; j++) {
    const a = F[f][j], b = F[f][(j + 1) % F[f].length], k = ekey(a, b);
    if (!edgeFaces.has(k)) edgeFaces.set(k, []);
    edgeFaces.get(k).push(f);
  }
  for (const [k, fs] of edgeFaces) if (fs.length > 2) return fail('E_EDGE_NONMANIFOLD', 'V8', { edge: k.split('-').map(Number), faces: fs });
  for (const [k, fs] of edgeFaces) if (fs.length === 1) return fail('E_EDGE_BOUNDARY', 'V8', { edge: k.split('-').map(Number), faces: fs });
  // V9 向きつきの辺がそれぞれ1回だけ
  { const seen = new Set(); for (let f = 0; f < F.length; f++) for (let j = 0; j < F[f].length; j++) { const k = `${F[f][j]}>${F[f][(j + 1) % F[f].length]}`; if (seen.has(k)) return fail('E_ORIENTATION', 'V9', { directedEdge: k, face: f }); seen.add(k); } }
  // V10 面が辺でつながっている
  {
    const adj = F.map(() => []);
    for (const fs of edgeFaces.values()) { adj[fs[0]].push(fs[1]); adj[fs[1]].push(fs[0]); }
    const seen = new Set([0]), st = [0];
    while (st.length) for (const g of adj[st.pop()]) if (!seen.has(g)) { seen.add(g); st.push(g); }
    if (seen.size !== F.length) return fail('E_DISCONNECTED', 'V10', { reached: seen.size, faces: F.length });
  }
  // V11 各頂点のまわりの面が1つの輪
  for (let v = 0; v < V.length; v++) {
    const fs = []; for (let f = 0; f < F.length; f++) if (F[f].includes(v)) fs.push(f);
    const nb = new Map(fs.map(f => [f, []]));
    for (const [k, efs] of edgeFaces) { const [a, b] = k.split('-').map(Number); if (a === v || b === v) { nb.get(efs[0]).push(efs[1]); nb.get(efs[1]).push(efs[0]); } }
    if ([...nb.values()].some(x => x.length !== 2)) return fail('E_VERTEX_NONMANIFOLD', 'V11', { vertex: v, faces: fs });
    const seen = new Set([fs[0]]), st = [fs[0]];
    while (st.length) for (const g of nb.get(st.pop())) if (!seen.has(g)) { seen.add(g); st.push(g); }
    if (seen.size !== fs.length) return fail('E_VERTEX_NONMANIFOLD', 'V11', { vertex: v, faces: fs });
  }
  // V12 オイラーの式
  if (V.length - edgeFaces.size + F.length !== 2) return fail('E_EULER', 'V12', { V: V.length, E: edgeFaces.size, F: F.length });
  // V13 面の頂点が1つの平面の上
  const normals = [];
  for (let f = 0; f < F.length; f++) {
    const P = F[f].map(i => V[i]);
    let N = newell(P);
    if (isZero(N)) {   // 自己交差などで Newell の法線が0：一直線でない3点から
      N = null;
      for (let a = 1; a < P.length && !N; a++) for (let b = a + 1; b < P.length && !N; b++) { const c = cross(sub(P[a], P[0]), sub(P[b], P[0])); if (!isZero(c)) N = c; }
      if (!N) return fail('E_FACE_COLLINEAR', 'V13', { face: f });
    }
    for (let j = 0; j < P.length; j++) if (dot(N, sub(P[j], P[0])) !== 0) return fail('E_FACE_NONPLANAR', 'V13', { face: f, vertex: F[f][j] });
    normals.push(N);
  }
  // V14 面が厳密に凸な単純多角形
  for (let f = 0; f < F.length; f++) {
    const P = F[f].map(i => V[i]), N = normals[f], k = P.length;
    let okConvex = true;
    for (let j = 0; j < k && okConvex; j++) {
      const a = P[j], e = sub(P[(j + 1) % k], a);
      for (let q = 0; q < k; q++) { if (q === j || q === (j + 1) % k) continue; if (!(dot(cross(e, sub(P[q], a)), N) > 0)) { okConvex = false; break; } }
    }
    if (okConvex) continue;
    for (let j = 0; j < k; j++) if (isZero(cross(sub(P[(j + 1) % k], P[j]), sub(P[(j + 2) % k], P[(j + 1) % k])))) return fail('E_FACE_COLLINEAR', 'V14', { face: f, verts: [F[f][j], F[f][(j + 1) % k], F[f][(j + 2) % k]] });
    const ax = [0, 1, 2].reduce((m, c) => (Math.abs(N[c]) > Math.abs(N[m]) ? c : m), 0);
    for (let a = 0; a < k; a++) for (let b = a + 2; b < k; b++) {
      if (a === 0 && b === k - 1) continue;   // 隣り合う
      if (segsIntersect(P[a], P[(a + 1) % k], P[b], P[(b + 1) % k], ax)) return fail('E_FACE_SELF_INTERSECT', 'V14', { face: f, edges: [[F[f][a], F[f][(a + 1) % k]], [F[f][b], F[f][(b + 1) % k]]] });
    }
    return fail('E_FACE_NONCONVEX', 'V14', { face: f });
  }
  // V15 隣り合う2つの面が同じ平面に無い（法線が平行でない）
  for (const [k, fs] of edgeFaces) if (isZero(cross(normals[fs[0]], normals[fs[1]]))) return fail('E_ADJ_COPLANAR', 'V15', { edge: k.split('-').map(Number), faces: fs });
  // V16 立体の凸性と外向き：面に属さない頂点はすべて、その面の平面の厳密に内側
  {
    let allOut = true, bad = null;
    for (let f = 0; f < F.length; f++) {
      const p0 = V[F[f][0]], inF = new Set(F[f]);
      for (let i = 0; i < V.length; i++) {
        if (inF.has(i)) continue;
        const x = dot(normals[f], sub(V[i], p0));
        if (!(x > 0)) allOut = false;
        if (!(x < 0) && !bad) bad = { face: f, vertex: i, side: Math.sign(x) };
      }
    }
    if (bad && allOut) return fail('E_ORIENTATION_INWARD', 'V16', {});
    if (bad) return fail('E_NONCONVEX', 'V16', bad);
  }
  const edges = [...edgeFaces].map(([k, fs]) => { const [a, b] = k.split('-').map(Number); return { a, b, faces: fs.slice() }; }).sort((x, y) => x.a - y.a || x.b - y.b);
  const edgeIndex = new Map(edges.map((e, i) => [`${e.a}-${e.b}`, i]));
  const solid = Object.freeze({ id: shape.id, name: shape.name, names: shape.names, V: V.map(v => Object.freeze(v.slice())), F: F.map(f => Object.freeze(f.slice())), normals, edges, edgeIndex });
  return { ok: true, solid };
}
// 読み込み：検査に不合格なら console.error（どの立体の、どの項目の、どの要素か）して null
export function loadSolid(shape) {
  const r = validate(shape);
  if (r.ok) return r.solid;
  console.error({ code: r.error.code, check: r.error.check, shape: shape && shape.name, info: r.error.info });
  return null;
}

// ---------------------------------------------------------------------------
// 断面（S1・v3 §B-4.4〜§B-4.6・§B-5.4〜§B-5.6、計画 §3・§4・§10）
const idNum = (id) => id.slice(2).split('-').map(Number);
// 識別子の順：v: が先、番号の小さい順
export function idCompare(x, y) {
  if (x[0] !== y[0]) return x[0] === 'v' ? -1 : 1;
  const a = idNum(x), b = idNum(y);
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -1) - (b[i] ?? -1); if (d) return d; }
  return 0;
}
const SHAPE_NAMES = { 3: '三角形', 4: '四角形', 5: '五角形', 6: '六角形' };
export const polygonNameOf = (n) => SHAPE_NAMES[n] || `${n}角形`;
// 表示の桁：δA が最後の桁の半分以下になる最大の有効数字（1〜6）。0 なら面積は判定できない（§B-5.5）
export function digitsFor(A, dA) {
  if (!(A > 0) || !Number.isFinite(dA)) return 0;
  const e = Number(A.toExponential().split('e')[1]);
  for (let k = 6; k >= 1; k--) { const unit = 10 ** (e - k + 1); if (dA <= unit / 2) return k; }
  return 0;
}
function internal(reason, info, base) {
  console.error({ code: 'E_SECTION_INTERNAL', check: 'section', info: { reason, ...info } });
  return { ...base, state: 'undetermined', reason: 'E_SECTION_INTERNAL' };
}

// section(solid, plane) → { state:'empty'|'point'|'segment'|'face'|'polygon'|'undetermined', reason?, sign, stage, ids, segs, points, Ep, area, dA, digits, vertexCount, polygonName, ambiguous, face }
export function section(solid, plane) {
  const cls = classify(solid, plane);
  const base = { sign: null, stage: null, ids: [], segs: [], points: [], Ep: [], area: null, dA: null, digits: 0, vertexCount: 0, polygonName: null, ambiguous: 0, face: null };
  if (!cls.ok) return { ...base, state: 'undetermined', reason: cls.code };
  const { V, F, normals } = solid, sign = cls.sign;
  Object.assign(base, { sign: Array.from(sign), stage: Array.from(cls.stage) });
  const nV = V.length;
  let pos = 0, neg = 0;
  for (let i = 0; i < nV; i++) { if (sign[i] > 0) pos++; else if (sign[i] < 0) neg++; }
  if (pos === nV || neg === nV) return { ...base, state: 'empty' };
  // 面と一致
  for (let f = 0; f < F.length; f++) if (F[f].every(i => sign[i] === 0)) {
    const N = normals[f], A = 0.5 * Math.sqrt(dot(N, N));   // N·N は整数で厳密、平方根と ½ で丸めは1回
    const dA = gamma(2) * A;
    const segs = F[f].map((a, j) => { const b = F[f][(j + 1) % F[f].length]; const lo = Math.min(a, b), hi = Math.max(a, b); return { ids: [`v:${lo}`, `v:${hi}`], type: 'B', edge: [lo, hi], faces: solid.edges[solid.edgeIndex.get(`${lo}-${hi}`)].faces.slice() }; });
    return { ...base, state: 'face', face: f, ids: F[f].map(i => `v:${i}`), segs, points: F[f].map(i => V[i].slice()), Ep: F[f].map(() => 0), area: A, dA, digits: digitsFor(A, dA), vertexCount: F[f].length };
  }
  // 面ごとに識別子を集める（重複を除いて2つ以下）
  const raw = [];
  for (let f = 0; f < F.length; f++) {
    const ids = [];
    const k = F[f].length;
    for (let j = 0; j < k; j++) {
      const a = F[f][j], b = F[f][(j + 1) % k];
      if (sign[a] === 0) ids.push(`v:${a}`);
      if (sign[a] * sign[b] === -1) ids.push(`e:${Math.min(a, b)}-${Math.max(a, b)}`);
    }
    const u = [...new Set(ids)];
    if (u.length > 2) return internal('1つの面から3つ以上の点', { face: f, ids: u }, base);
    if (u.length === 2) raw.push({ ids: u.sort(idCompare), face: f });
  }
  // 同じ組をまとめる：1つの面 → 種類 A、2つの面 → 種類 B
  const groups = new Map();
  for (const r of raw) { const k = r.ids.join('|'); if (!groups.has(k)) groups.set(k, { ids: r.ids, faces: [] }); groups.get(k).faces.push(r.face); }
  const segs = [];
  for (const g of groups.values()) {
    if (g.faces.length === 1) segs.push({ ids: g.ids, type: 'A', faces: g.faces });
    else if (g.faces.length === 2) {
      const ok = g.ids.every(x => x[0] === 'v');
      const [a, b] = ok ? g.ids.map(x => Number(x.slice(2))) : [];
      if (!ok || !solid.edgeIndex.has(`${Math.min(a, b)}-${Math.max(a, b)}`)) return internal('2つの面から出た線分が辺でない', { ids: g.ids, faces: g.faces }, base);
      segs.push({ ids: g.ids, type: 'B', edge: [Math.min(a, b), Math.max(a, b)], faces: g.faces });
    } else return internal('3つ以上の面から同じ線分', { ids: g.ids, faces: g.faces }, base);
  }
  const zeros = []; for (let i = 0; i < nV; i++) if (sign[i] === 0) zeros.push(i);
  if (!segs.length) {
    if (zeros.length === 1) return { ...base, state: 'point', ids: [`v:${zeros[0]}`], points: [V[zeros[0]].slice()], Ep: [0], vertexCount: 1 };
    return internal('線分が無いのに平面の上の頂点が1つでない', { zeros }, base);
  }
  if (segs.length === 1) {
    if (segs[0].type === 'B') { const [a, b] = segs[0].edge; return { ...base, state: 'segment', ids: segs[0].ids, segs, points: [V[a].slice(), V[b].slice()], Ep: [0, 0], vertexCount: 2 }; }
    return internal('種類 A の線分が1本だけ', { segs }, base);
  }
  // 輪にする：各点の次数がちょうど2で、1つの輪
  const nb = new Map();
  for (const sg of segs) for (const [x, y] of [[sg.ids[0], sg.ids[1]], [sg.ids[1], sg.ids[0]]]) { if (!nb.has(x)) nb.set(x, []); nb.get(x).push(y); }
  for (const [x, ys] of nb) if (ys.length !== 2) return internal('次数が2でない点', { id: x, nb: ys }, base);
  const start = [...nb.keys()].sort(idCompare)[0];
  const ring = [start];
  let prev = null, cur = start;
  for (;;) {
    const ys = nb.get(cur), next = ys[0] !== prev ? ys[0] : ys[1];
    if (next === start) break;
    if (ring.includes(next)) return internal('輪が閉じない', { ring }, base);
    ring.push(next); prev = cur; cur = next;
    if (ring.length > nb.size) return internal('輪が長すぎる', { ring }, base);
  }
  if (ring.length !== nb.size) return internal('1つの輪にならない', { ring, points: nb.size }, base);
  // 点の座標と位置の誤差の上限（§B-5.4）。座標は常に番号の小さい頂点から（N0）
  const s = cls.s, Es = cls.E, g2 = gamma(2), g3 = gamma(3);
  const pointOf = (id) => {
    if (id[0] === 'v') { const i = Number(id.slice(2)); return { p: V[i].slice(), Ep: 0 }; }
    const [a, b] = idNum(id);
    const D = s[a] - s[b], t = s[a] / D;
    const den = (1 - U) * Math.abs(D) - Es[a] - Es[b];
    const dt = den > 0 ? (Es[a] + Es[b]) / den + g3 : Infinity;
    const p = [0, 0, 0]; let Ep = 0;
    for (let c = 0; c < 3; c++) {
      const dc = V[b][c] - V[a][c];
      p[c] = V[a][c] + t * dc;
      Ep += dt * Math.abs(dc) + g2 * (Math.abs(V[a][c]) + Math.abs(t * dc));
    }
    return { p, Ep };
  };
  const pts = ring.map(pointOf);
  // 向き：S·n > 0（§B-4.4 手順9）
  const nrm = plane.kind === 'int' ? plane.m : plane.n;
  const S = areaVector(pts.map(x => x.p));
  if (dot(S, nrm) < 0) { const r = ring.slice(1).reverse(); ring.splice(1, ring.length - 1, ...r); const q = pts.slice(1).reverse(); pts.splice(1, pts.length - 1, ...q); }
  const P = pts.map(x => x.p), Ep = pts.map(x => x.Ep), N = P.length;
  // 長さ0の辺（N2、承認 A3）：識別子が異なる隣り合う2点の座標が完全に同じ → 判定できない
  for (let k = 0; k < N; k++) {
    const a = P[k], b = P[(k + 1) % N];
    if (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]) {
      console.warn({ code: 'N2_ZERO_EDGE', ids: [ring[k], ring[(k + 1) % N]], plane });
      return { ...base, state: 'undetermined', reason: 'N2_ZERO_EDGE', ids: ring, segs, vertexCount: N };
    }
  }
  // 面積と誤差の上限（§B-5.5）
  const S2 = areaVector(P);
  const A = 0.5 * Math.sqrt(dot(S2, S2));
  const q = P.map(p => sub(p, P[0])), n1 = (v) => Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]), len = (v) => Math.sqrt(dot(v, v));
  let t1 = 0, t2 = 0;
  for (let k = 0; k < N; k++) {
    const nx = P[(k + 1) % N], pv = P[(k - 1 + N) % N];
    t1 += 0.5 * Ep[k] * len(sub(nx, pv)) + 0.5 * Ep[k] * Ep[(k + 1) % N];
    t2 += n1(q[k]) * n1(q[(k + 1) % N]);
  }
  const dA = (1 + gamma(4)) * (t1 + gamma(N + 8) * 0.5 * t2 + gamma(4) * A);
  // 形の分類（§B-5.6）：角ごとに外積と誤差の上限を比べる
  let ambiguous = 0;
  const g8 = gamma(8);
  for (let k = 0; k < N; k++) {
    const pv = P[(k - 1 + N) % N], pk = P[k], nx = P[(k + 1) % N];
    const u1 = sub(pk, pv), u2 = sub(nx, pk), e1 = Ep[(k - 1 + N) % N] + Ep[k], e2 = Ep[k] + Ep[(k + 1) % N];
    const L1 = len(u1), L2 = len(u2);
    const bound = 2 * (e1 * L2 + e2 * L1 + e1 * e2) + g8 * L1 * L2;
    if (!(len(cross(u1, u2)) > bound)) ambiguous++;
  }
  return { ...base, state: 'polygon', ids: ring, segs, points: P, Ep, area: A, dA, digits: digitsFor(A, dA), vertexCount: N, polygonName: ambiguous ? null : polygonNameOf(N), ambiguous };
}
function areaVector(P) {
  const S = [0, 0, 0], p0 = P[0];
  for (let k = 1; k < P.length - 1; k++) {
    const c = cross(sub(P[k], p0), sub(P[k + 1], p0));
    S[0] += c[0]; S[1] += c[1]; S[2] += c[2];
  }
  return S;
}

// 見える面の判定に使う符号（計画 §9.3）：n_f（整数）と視線 w（float）の内積の厳密な符号。工程2・3 で使う。
// 定義域：w は有限・|w_c| ≤ 1・w_c = 0 または |w_c| ≥ 2⁻²⁴、|n_f,c| ≤ 2²³。外なら null（console.error）
export function dotSign(nf, w) {
  for (let c = 0; c < 3; c++) {
    if (!Number.isFinite(w[c])) { console.error({ code: 'E_PLANE_NONFINITE', check: 'view', info: { w } }); return null; }
    const a = Math.abs(w[c]);
    if (!(a === 0 || (a >= DOMAIN.WMIN && a <= DOMAIN.WMAX)) || !(Number.isInteger(nf[c]) && Math.abs(nf[c]) <= DOMAIN.NFMAX)) { console.error({ code: 'E_PLANE_DOMAIN', check: 'view', info: { nf, w } }); return null; }
  }
  const t0 = nf[0] * w[0], t1 = nf[1] * w[1], t2 = nf[2] * w[2], x = (t0 + t1) + t2;
  const bound = gamma(5) * (Math.abs(t0) + Math.abs(t1) + Math.abs(t2));
  if (Math.abs(x) > bound) return x > 0 ? 1 : -1;
  if (bound === 0) return 0;
  return expansionSign(dotExpansion(nf, w));
}
