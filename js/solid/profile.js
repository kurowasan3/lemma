// 空間の断面 P1：凸多面体を座標軸に垂直な平面（x = t・y = t・z = t）で切ったときの、断面の点の厳密な座標・断面積 S(t)・∫S(t)dt。
//   S(t) は頂点の座標で区切られた区間ごとに t の2次式（S1・v3 §B-4.7）。区間の中の3点で厳密な面積を求めて2次式を決め、
//   4つ目の点で確かめる（合わなければ内部の誤り）。座標平面の断面は軸に垂直な平面の上にあるので、面積は残りの2つの座標での
//   多角形の面積（平方根が出ない）で、頂点が整数・t が有理数なら有理数になる。
//   断面の点の順番（輪）は geom.section（整数の法線の道：符号は厳密）から取り、座標は有理数で計算し直す
import * as G from './geom.js';
import { Fr, F0, frFromDyadic } from './exact.js';
export const FILE_VERSION = '0.48.0';

// 断面図の2つの座標（承認：x = t は (y, z)、y = t は (x, z)、z = t は (x, y)）
export const PLANE_AXES = Object.freeze([[1, 2], [0, 2], [0, 1]]);
const AX = 'xyz';
export const axisNames = (c) => PLANE_AXES[c].map(i => AX[i]);

// 識別子 → 点（有理数の3次元座標）。t は Fr、c は軸
function pointOf(solid, c, t, id) {
  if (id[0] === 'v') return solid.V[Number(id.slice(2))].map(x => Fr.int(x));
  const [a, b] = id.slice(2).split('-').map(Number), P = solid.V[a], Qv = solid.V[b];
  const r = t.sub(P[c]).div(Qv[c] - P[c]);   // 辺の上の割合（0 < r < 1）
  return [0, 1, 2].map(k => Fr.int(P[k]).add(r.mul(Qv[k] - P[k])));
}
// t（Fr）での断面：{ state, ids, points（3次元の有理数）, uv（断面図の2つの座標）, area（Fr、多角形・面のとき）, sec }
//   tf は geom に渡す float（t と同じ値、またはごく近い値）。t の符号の判定は geom の結果を使う
export function exactSection(solid, c, t, tf = t.toNumber()) {
  const m = [0, 0, 0]; m[c] = 1;
  const sec = G.section(solid, { kind: 'int', m, d: tf });
  const out = { state: sec.state, ids: sec.ids || [], sec, points: [], uv: [], area: null };
  if (sec.state === 'undetermined' || sec.state === 'empty') return out;
  out.points = out.ids.map(id => pointOf(solid, c, t, id));
  const [i, j] = PLANE_AXES[c];
  out.uv = out.points.map(p => [p[i], p[j]]);
  if (sec.state === 'polygon' || sec.state === 'face') {
    let s = F0;
    for (let k = 0; k < out.uv.length; k++) { const [u0, v0] = out.uv[k], [u1, v1] = out.uv[(k + 1) % out.uv.length]; s = s.add(u0.mul(v1).sub(u1.mul(v0))); }
    out.area = s.abs().div(2);
  } else out.area = F0;
  return out;
}
// 区間ごとの2次式。{ c, breaks:[整数…], pieces:[{ a, b, coef:[α, β, γ]（Fr）}], volume（Fr）, ok, error }
//   S(t) = α t² + β t + γ（a ≤ t ≤ b）。区間の外は 0
export function axisProfile(solid, c) {
  const breaks = [...new Set(solid.V.map(p => p[c]))].sort((x, y) => x - y);
  const pieces = [];
  let volume = F0;
  for (let k = 0; k + 1 < breaks.length; k++) {
    const a = Fr.int(breaks[k]), b = Fr.int(breaks[k + 1]), w = b.sub(a);
    const at = (num, den) => a.add(w.mul(new Fr(BigInt(num), BigInt(den))));   // 区間の中の点（2 進で正確な値）
    const ts = [at(1, 4), at(1, 2), at(3, 4)];
    const S = ts.map(t => exactSection(solid, c, t, t.toNumber()));
    if (S.some(r => r.state !== 'polygon')) return { c, breaks, pieces, volume: null, ok: false, error: { code: 'E_PROFILE_STATE', interval: [breaks[k], breaks[k + 1]], states: S.map(r => r.state) } };
    const coef = fit3(ts, S.map(r => r.area));
    // 4つ目の点で確かめる（2次式であることは S1・v3 §B-4.7。合わなければ内部の誤り）
    const t4 = at(1, 8), s4 = exactSection(solid, c, t4, t4.toNumber());
    if (s4.state !== 'polygon' || !evalQ(coef, t4).eq(s4.area)) return { c, breaks, pieces, volume: null, ok: false, error: { code: 'E_PROFILE_NOT_QUADRATIC', interval: [breaks[k], breaks[k + 1]] } };
    pieces.push({ a: breaks[k], b: breaks[k + 1], coef });
    volume = volume.add(integrate(coef, a, b));
  }
  return { c, breaks, pieces, volume, ok: true, error: null };
}
// 3点を通る2次式（ラグランジュ）
function fit3(ts, ss) {
  const [t0, t1, t2] = ts, [s0, s1, s2] = ss;
  const l = (ti, tj, tk, s) => s.div(ti.sub(tj).mul(ti.sub(tk)));   // s / ((ti−tj)(ti−tk))
  const c0 = l(t0, t1, t2, s0), c1 = l(t1, t0, t2, s1), c2 = l(t2, t0, t1, s2);
  // c_i (t − tj)(t − tk) = c_i (t² − (tj+tk) t + tj tk)
  const alpha = c0.add(c1).add(c2);
  const beta = c0.mul(t1.add(t2)).add(c1.mul(t0.add(t2))).add(c2.mul(t0.add(t1))).neg();
  const gamma = c0.mul(t1.mul(t2)).add(c1.mul(t0.mul(t2))).add(c2.mul(t0.mul(t1)));
  return [alpha, beta, gamma];
}
export const evalQ = ([al, be, ga], t) => al.mul(t).mul(t).add(be.mul(t)).add(ga);
// ∫_a^b (α t² + β t + γ) dt
export function integrate([al, be, ga], a, b) {
  const p = (t) => al.mul(t.mul(t).mul(t)).div(3).add(be.mul(t.mul(t)).div(2)).add(ga.mul(t));
  return p(b).sub(p(a));
}
// S(t)（Fr）：区間の外は 0。区間の境目では、どちらの式でも同じ値（凸多面体の内側では連続）
export function sAt(prof, t) {
  for (const pc of prof.pieces) if (t.cmp(pc.a) >= 0 && t.cmp(pc.b) <= 0) return evalQ(pc.coef, t);
  return F0;
}
// t を含む区間（境目では t 以上の側。最後の境目は最後の区間）。外なら null
export function pieceAt(prof, t) {
  const P = prof.pieces;
  for (let k = 0; k < P.length; k++) if (t.cmp(P[k].a) >= 0 && (t.cmp(P[k].b) < 0 || (k === P.length - 1 && t.cmp(P[k].b) <= 0))) return P[k];
  return null;
}
// ∫_{最小}^{t} S(s) ds（平面より座標の小さい側の体積）
export function integralTo(prof, t) {
  let v = F0;
  for (const pc of prof.pieces) {
    const a = Fr.int(pc.a), b = Fr.int(pc.b);
    if (t.cmp(a) <= 0) break;
    v = v.add(integrate(pc.coef, a, t.cmp(b) < 0 ? t : b));
  }
  return v;
}
// 2次式の表示：「2t² − 3t + 1/2」「6」「0」
export function quadText([al, be, ga], v = 't') {
  const terms = [];
  const push = (c, tail) => {
    if (c.sign() === 0) return;
    const abs = c.abs(), coefStr = tail && abs.eq(1) ? '' : tail && !abs.isInt() ? `(${abs.toString()})` : abs.toString();   // 分数の係数は括弧（「(1/2)t²」）
    terms.push({ neg: c.sign() < 0, s: coefStr + tail });
  };
  push(al, `${v}²`); push(be, v); push(ga, '');
  if (!terms.length) return '0';
  return terms.map((x, i) => (i === 0 ? (x.neg ? '−' : '') + x.s : (x.neg ? ' − ' : ' + ') + x.s)).join('');
}
export { frFromDyadic };
