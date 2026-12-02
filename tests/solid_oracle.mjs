// 立体の切断（S2a）の独立した検算（計画 v3 §8.1）。js/solid/geom.js とコードを共有しない（import もしない）。
//   ・BigInt の有理数（Q）と、float をビットから正確に有理数にする fromFloat
//   ・凸包の方法による断面：「平面の上の頂点」と「符号が厳密に逆の辺の交点」の集合の2次元の凸包。種類は次元と片側かで決める。
//     種類 B は「輪郭の線分の両端が元の辺の線分の上にあるか」を座標で判定する（面をたどる方法・識別子の輪・面の情報を使わない）
//   ・向きつきの丸めをした2進の固定小数点の区間演算（π・sin）。U1（tests/solid_u1.mjs）と「意図した平面」の判定で使う
// ブラウザ（e2e）でも読めるように、Node の機能を使わない。

// ---------------------------------------------------------------- 有理数
const babs = (x) => (x < 0n ? -x : x);
const bgcd = (a, b) => { a = babs(a); b = babs(b); while (b) [a, b] = [b, a % b]; return a; };
export class Q {
  constructor(n, d = 1n) {
    if (d === 0n) throw new RangeError('Q：分母が0');
    if (d < 0n) { n = -n; d = -d; }
    const g = bgcd(n, d) || 1n;
    this.n = n / g; this.d = d / g;
  }
  static of(x) { return x instanceof Q ? x : typeof x === 'bigint' ? new Q(x) : Number.isInteger(x) ? new Q(BigInt(x)) : fromFloat(x); }
  add(o) { o = Q.of(o); return new Q(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { o = Q.of(o); return new Q(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { o = Q.of(o); return new Q(this.n * o.n, this.d * o.d); }
  div(o) { o = Q.of(o); return new Q(this.n * o.d, this.d * o.n); }
  neg() { return new Q(-this.n, this.d); }
  sign() { return this.n > 0n ? 1 : this.n < 0n ? -1 : 0; }
  cmp(o) { o = Q.of(o); return this.sub(o).sign(); }
  eq(o) { return this.cmp(o) === 0; }
  abs() { return new Q(babs(this.n), this.d); }
  toString() { return this.d === 1n ? `${this.n}` : `${this.n}/${this.d}`; }
}
export const Q0 = new Q(0n), Q1 = new Q(1n);

// float のビット → 有理数（浮動小数の演算を使わない）。{ sign, mant, exp } は x = sign·mant·2^exp
export function floatParts(x) {
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, x);
  const hi = dv.getUint32(0), lo = dv.getUint32(4);
  const sign = hi >>> 31 ? -1n : 1n, e = (hi >>> 20) & 0x7ff;
  const frac = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  if (e === 0x7ff) throw new RangeError('fromFloat：有限でない');
  if (e === 0) return { sign, mant: frac, exp: -1074 };                 // 0 と subnormal
  return { sign, mant: frac | (1n << 52n), exp: e - 1075 };
}
export function fromFloat(x) {
  const { sign, mant, exp } = floatParts(x);
  return exp >= 0 ? new Q(sign * (mant << BigInt(exp))) : new Q(sign * mant, 1n << BigInt(-exp));
}
// float のビットを ±1 した隣の値（有限の正の値だけで使う）
export function bitsNeighbor(x, delta) {
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, x);
  dv.setBigUint64(0, dv.getBigUint64(0) + BigInt(delta));
  return dv.getFloat64(0);
}
export const bitsOf = (x) => { const dv = new DataView(new ArrayBuffer(8)); dv.setFloat64(0, x); return dv.getBigUint64(0); };

// ---------------------------------------------------------------- 向きつきの丸めの固定小数点（2進、W ビット）
// 値 v を整数 V（v = V / 2^W）で持つ。区間は [lo, hi]（どちらも整数）で、真の値を必ず含む
const fdiv = (a, b) => { const q = a / b; return (a % b !== 0n && ((a < 0n) !== (b < 0n))) ? q - 1n : q; };   // 切り捨て（−∞ へ）
const cdiv = (a, b) => -fdiv(-a, b);                                                                      // 切り上げ（+∞ へ）

// arctan(1/x) の区間（交代級数。項の大きさは単調に減る）。返り値 { lo, hi, terms }
function atanInv(x, W) {
  const X = BigInt(x), one = 1n << BigInt(W);
  let lo = 0n, hi = 0n, k = 0;
  for (;; k++) {
    const den = BigInt(2 * k + 1) * X ** BigInt(2 * k + 1);
    const tlo = fdiv(one, den), thi = cdiv(one, den);
    if (k % 2 === 0) { lo += tlo; hi += thi; } else { lo -= thi; hi -= tlo; }
    // 次の項の上限が 2^-W より小さくなったら、その項で真の値を挟んで終える
    const nden = BigInt(2 * k + 3) * X ** BigInt(2 * k + 3), nthi = cdiv(one, nden);
    if (nthi <= 1n) {
      if ((k + 1) % 2 === 0) hi += nthi; else lo -= nthi;   // 打ち切りの誤差：次の項の符号の側へ広げる
      return { lo, hi, terms: k + 2 };
    }
  }
}
// π の区間（マチンの公式 π = 16·arctan(1/5) − 4·arctan(1/239)）
export function piInterval(W) {
  const a = atanInv(5, W), b = atanInv(239, W);
  return { lo: 16n * a.lo - 4n * b.hi, hi: 16n * a.hi - 4n * b.lo, terms: a.terms + b.terms };
}
// x（区間 [Xlo, Xhi]、0 ≤ x ≤ π/2）の sin の区間。sin は [0, π/2] で単調に増えるので、[下限(sin Xlo), 上限(sin Xhi)]
function sinLower(X, W) { return sinSeries(X, W, true); }
function sinUpper(X, W) { return sinSeries(X, W, false); }
function sinSeries(X, W, lower) {
  if (X === 0n) return { v: 0n, terms: 0 };
  const one = 1n << BigInt(W);
  // T_1 = x（厳密）。T_{n+2} = T_n · x² / ((n+1)(n+2))、固定小数点では T·X·X / (one·one·(n+1)(n+2))
  let tl = X, th = X;                 // 項の下限・上限（正）
  let s = X;                          // 部分和
  let n = 1, terms = 1;
  for (;;) {
    const a = BigInt(n + 1) * BigInt(n + 2) * one * one;
    tl = fdiv(tl * X * X, a);
    th = cdiv(th * X * X, a);
    n += 2; terms++;
    const neg = ((n - 1) / 2) % 2 === 1;   // n=3 は −、n=5 は +、…
    // 下限：+ 項は小さめ（tl）、− 項は大きめ（th）を足し引きする。上限はその逆
    if (neg) s -= lower ? th : tl; else s += lower ? tl : th;
    // 下限は負の項で、上限は正の項で終え、次の項の上限が1以下（2^-W 以下）になるまで続ける
    if (th <= 1n && (lower ? neg : !neg)) return { v: s, terms };
    if (terms > 400) throw new Error('sinSeries：項が多すぎる');
  }
}
// sin(k°) の区間（0 ≤ k ≤ 90）。{ lo, hi, W, terms }（真の値は [lo/2^W, hi/2^W] の中）
export function sinDegInterval(k, W) {
  if (!(Number.isInteger(k) && k >= 0 && k <= 90)) throw new RangeError('k は 0〜90');
  if (k === 0) return { lo: 0n, hi: 0n, W, terms: 0 };
  const pi = piInterval(W);
  const xlo = fdiv(BigInt(k) * pi.lo, 180n), xhi = cdiv(BigInt(k) * pi.hi, 180n);
  const a = sinLower(xlo, W), b = sinUpper(xhi, W);
  return { lo: a.v, hi: b.v, W, terms: pi.terms + a.terms + b.terms };
}
// 区間の端の値を有理数で
export const fixQ = (V, W) => new Q(V, 1n << BigInt(W));

// ---------------------------------------------------------------- 符号つきの値と「意図した平面」の判定（§8.1 の最後の行）
// 角度 (θ, φ)（整数の度）の単位法線の、成分ごとの区間（固定小数点 W）。sin/cos は sin k°（0〜90）の区間から対称性で
export function makeTrig(W) {
  const base = Array.from({ length: 91 }, (_, k) => sinDegInterval(k, W));
  const sinI = (deg) => {
    let k = ((deg % 360) + 360) % 360, sg = 1n;
    if (k >= 180) { k -= 180; sg = -1n; }
    if (k > 90) k = 180 - k;
    const b = base[k];
    return sg > 0n ? { lo: b.lo, hi: b.hi } : { lo: -b.hi, hi: -b.lo };
  };
  const cosI = (deg) => sinI(deg + 90);
  return { W, base, sinI, cosI };
}
// 区間の積（固定小数点 W）：4つの組の最小・最大、向きつきの丸め
export function imul(a, b, W) {
  const one = 1n << BigInt(W);
  const c = [a.lo * b.lo, a.lo * b.hi, a.hi * b.lo, a.hi * b.hi];
  let mn = c[0], mx = c[0];
  for (const x of c) { if (x < mn) mn = x; if (x > mx) mx = x; }
  return { lo: fdiv(mn, one), hi: cdiv(mx, one) };
}
// 意図した法線 n(θ,φ) と整数の差 Δ の内積 n·Δ がちょうど0になるかを、記号で判定する（立方体の Δ は成分が整数）。
//   使う事実（厳密）：cos θ = 0 ⇔ θ = 90。cos φ = 0 ⇔ φ ∈ {90, 270}。sin φ = 0 ⇔ φ ∈ {0, 180}。|cos φ| = |sin φ| ⇔ φ ≡ 45 (mod 90)。
//   n·Δ = sinθ(Δx cosφ + Δy sinφ) + Δz cosθ。sinθ ≠ 0（小数の法線の道では θ ≠ 0, 180）。
//   「ちょうど0」と言えるのは、Δz cosθ = 0（Δz = 0 か θ = 90）かつ Δx cosφ + Δy sinφ = 0 が上の事実から従う場合。
//   それ以外は区間で 0 を含まないことを示す（示せなければ判定できない＝テストの失敗）
export function intendedZeroBySymbolic(th, ph, dl) {
  const [dx, dy, dz] = dl;
  if (!(dz === 0 || th === 90)) return false;
  const c0 = ph === 90 || ph === 270, s0 = ph === 0 || ph === 180;
  if (dx === 0 && dy === 0) return true;
  if (dx === 0) return s0;                    // Δy sinφ = 0
  if (dy === 0) return c0;                    // Δx cosφ = 0
  // Δx・Δy がどちらも0でない：Δx cosφ + Δy sinφ = 0 なら tanφ = −Δx/Δy が有理数。整数の度で tan が有理数になるのは 0・±1 だけ
  // （ニーブンの定理、計画 §6.2）なので |Δx| = |Δy| かつ φ ≡ 45 (mod 90) のときに限る。ほかは0でない（区間でも確かめる）
  if (Math.abs(dx) !== Math.abs(dy)) return false;
  if (ph % 90 !== 45) return false;
  // φ ≡ 45 (mod 90)：cos φ = ±sin φ（符号は象限で決まる）
  const cs = (ph === 45 || ph === 225) ? 1 : -1;     // cos φ / sin φ の符号
  return dx * cs + dy === 0;
}
// 区間で n·Δ を評価：{ lo, hi }（固定小数点 W）
export function intendedDot(trig, th, ph, dl) {
  const st = trig.sinI(th), cp = trig.cosI(ph), sp = trig.sinI(ph), ct = trig.cosI(th);
  const nx = imul(st, cp, trig.W), ny = imul(st, sp, trig.W), nz = ct;
  const term = (iv, k) => (k >= 0 ? { lo: iv.lo * BigInt(k), hi: iv.hi * BigInt(k) } : { lo: iv.hi * BigInt(k), hi: iv.lo * BigInt(k) });
  const a = term(nx, dl[0]), b = term(ny, dl[1]), c = term(nz, dl[2]);
  return { lo: a.lo + b.lo + c.lo, hi: a.hi + b.hi + c.hi };
}

// ---------------------------------------------------------------- 凸包の方法による断面（面をたどる方法とは独立）
// plane：{ kind:'int'|'float', m|n, d } または snap（頂点 k を通る）。浮動小数の平面の値をそのまま有理数にして使う
export function exactValues(V, plane) {
  const nvec = (plane.kind === 'int' ? plane.m : plane.n).map(x => Q.of(x));
  const k = plane.snap;
  return V.map((v, i) => {
    if (k !== undefined) {
      if (i === k) return Q0;
      return nvec[0].mul(v[0] - V[k][0]).add(nvec[1].mul(v[1] - V[k][1])).add(nvec[2].mul(v[2] - V[k][2]));
    }
    return nvec[0].mul(v[0]).add(nvec[1].mul(v[1])).add(nvec[2].mul(v[2])).sub(Q.of(plane.d));
  });
}
const qsub = (a, b) => a.map((x, i) => x.sub(b[i]));
const qcross = (a, b) => [a[1].mul(b[2]).sub(a[2].mul(b[1])), a[2].mul(b[0]).sub(a[0].mul(b[2])), a[0].mul(b[1]).sub(a[1].mul(b[0]))];
const qdot = (a, b) => a[0].mul(b[0]).add(a[1].mul(b[1])).add(a[2].mul(b[2]));
// 辺の一覧（面の情報から作るのではなく、凸包の辺としての判定もしない：入力の面の周の隣り合う2頂点の組。種類 B の判定にだけ使う）
function edgeList(F) {
  const s = new Set(), out = [];
  for (const f of F) for (let j = 0; j < f.length; j++) { const a = f[j], b = f[(j + 1) % f.length], k = a < b ? `${a}-${b}` : `${b}-${a}`; if (!s.has(k)) { s.add(k); out.push([Math.min(a, b), Math.max(a, b)]); } }
  return out;
}
// P が線分 [A, B] の上にあるか（厳密）
function onSegment(P, A, B) {
  const ab = qsub(B, A), ap = qsub(P, A);
  if (!qcross(ab, ap).every(x => x.sign() === 0)) return false;
  const t = qdot(ap, ab), L = qdot(ab, ab);
  return t.sign() >= 0 && t.cmp(L) <= 0;
}
export function oracleSection(V, F, plane) {
  const s = exactValues(V, plane);
  const Vq = V.map(v => v.map(x => Q.of(x)));
  const pts = [];   // { id, p }
  let pos = 0, neg = 0;
  s.forEach((x, i) => { if (x.sign() > 0) pos++; else if (x.sign() < 0) neg++; else pts.push({ id: `v:${i}`, p: Vq[i] }); });
  if (pos === V.length || neg === V.length) return { state: 'empty', s };
  const edges = edgeList(F);
  for (const [a, b] of edges) if (s[a].sign() * s[b].sign() === -1) {
    const t = s[a].div(s[a].sub(s[b]));
    pts.push({ id: `e:${a}-${b}`, p: Vq[a].map((x, c) => x.add(t.mul(Vq[b][c].sub(x)))) });
  }
  const twoSided = pos > 0 && neg > 0;
  if (!twoSided) {
    // 片側だけ：共通部分は平面の上の頂点の凸包（凸多面体の露出面）
    if (pts.length === 1) return { state: 'point', s, ids: [pts[0].id] };
    if (pts.length === 2) {
      const [a, b] = pts.map(x => Number(x.id.slice(2))).sort((x, y) => x - y);
      const isEdge = edges.some(e => e[0] === a && e[1] === b);
      return { state: isEdge ? 'segment' : 'diagonal', s, ids: [`v:${a}`, `v:${b}`] };
    }
  }
  // 2次元：凸包（射影の軸は法線の成分の絶対値が最大のもの）
  const nvec = (plane.kind === 'int' ? plane.m : plane.n).map(x => Q.of(x));
  let ax = 0; for (let c = 1; c < 3; c++) if (nvec[c].abs().cmp(nvec[ax].abs()) > 0) ax = c;
  const [i2, j2] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1];
  const P2 = pts.map(x => ({ ...x, u: x.p[i2], v: x.p[j2] }));
  P2.sort((a, b) => a.u.cmp(b.u) || a.v.cmp(b.v));
  const o = (a, b, c) => b.u.sub(a.u).mul(c.v.sub(a.v)).sub(b.v.sub(a.v).mul(c.u.sub(a.u))).sign();
  const half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && o(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } return h; };
  const lower = half(P2), upper = half(P2.slice().reverse());
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  const dropped = pts.length - hull.length;   // 一直線上・内側の点（定理2から0のはず）
  // 輪郭の種類：両端が同じ元の辺の上 → B
  const segs = hull.map((p, k) => {
    const q = hull[(k + 1) % hull.length];
    const B = edges.some(([a, b]) => onSegment(p.p, Vq[a], Vq[b]) && onSegment(q.p, Vq[a], Vq[b]));
    return { ids: [p.id, q.id], type: B ? 'B' : 'A' };
  });
  // 面積²（厳密）：S = Σ (p_k − p0) × (p_{k+1} − p0)、A² = ¼|S|²
  const S = [Q0, Q0, Q0];
  for (let k = 1; k < hull.length - 1; k++) { const c = qcross(qsub(hull[k].p, hull[0].p), qsub(hull[k + 1].p, hull[0].p)); for (let c2 = 0; c2 < 3; c2++) S[c2] = S[c2].add(c[c2]); }
  const A2 = qdot(S, S).div(4n);
  return { state: twoSided ? 'polygon' : 'face', s, ids: hull.map(x => x.id), points: hull.map(x => x.p), segs, A2, dropped };
}
// 輪の比較：回転と反転を除いて同じか
export function sameRing(a, b) {
  if (a.length !== b.length) return false;
  const n = a.length, i0 = b.indexOf(a[0]);
  if (i0 < 0) return false;
  const fwd = a.every((x, k) => x === b[(i0 + k) % n]), bwd = a.every((x, k) => x === b[(i0 - k + n) % n]);
  return fwd || bwd;
}
// 実装の断面と凸包の方法の照合。違いの一覧（空なら一致）
export function compareSection(V, F, plane, impl) {
  const or = oracleSection(V, F, plane), out = [];
  // 符号：実装の符号（その float の平面）と厳密な符号
  if (impl.sign) or.s.forEach((x, i) => { if (x.sign() !== impl.sign[i]) out.push(`符号 v${i}：実装 ${impl.sign[i]}・厳密 ${x.sign()}`); });
  if (or.state !== impl.state) { out.push(`種類：実装 ${impl.state}・凸包 ${or.state}`); return { diffs: out, oracle: or }; }
  if (or.state === 'empty') return { diffs: out, oracle: or };
  if (or.state === 'point' || or.state === 'segment') {
    if ([...or.ids].sort().join() !== [...impl.ids].sort().join()) out.push(`点：実装 ${impl.ids}・凸包 ${or.ids}`);
    return { diffs: out, oracle: or };
  }
  if (or.dropped) out.push(`凸包で一直線上・内側の点 ${or.dropped}`);
  if (!sameRing(or.ids, impl.ids)) out.push(`輪：実装 ${impl.ids}・凸包 ${or.ids}`);
  const key = (sg) => [...sg.ids].sort().join('|') + ':' + sg.type;
  const a = new Set(or.segs.map(key)), b = new Set(impl.segs.map(key));
  if (a.size !== b.size || [...a].some(x => !b.has(x))) out.push(`輪郭の種類：実装 ${[...b]}・凸包 ${[...a]}`);
  // 面積：|A_float − A_exact| ≤ δA。A_exact² を A2 と比べる：(A−δA)² ≤ A2 ≤ (A+δA)²（A−δA < 0 なら下は 0）
  if (impl.area !== null && impl.area !== undefined) {
    const A = Q.of(impl.area), dA = Q.of(impl.dA);
    const lo = A.sub(dA), hi = A.add(dA);
    const okLo = lo.sign() <= 0 || lo.mul(lo).cmp(or.A2) <= 0, okHi = hi.mul(hi).cmp(or.A2) >= 0;
    if (!(okLo && okHi)) out.push(`面積：実装 ${impl.area}±${impl.dA}・厳密 A²=${or.A2}`);
  }
  return { diffs: out, oracle: or };
}

// ---------------------------------------------------------------- ランダムな凸多面体（整数の点の凸包、厳密）
// 種つきの乱数（mulberry32）
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// 整数の点の凸包（3点ずつの平面で支える面を求め、面ごとに2次元の凸包。辺の途中・面の内部の点は頂点にしない）。
// 返り値 { V, F }（面は外から見て反時計回り）。点が同じ平面の上なら null
export function convexHull3(points) {
  const P = points.map(p => p.slice());
  const n = P.length, I = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };
  const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const planes = new Map();
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let N = I(P[i], P[j], P[k]);
    if (N[0] === 0 && N[1] === 0 && N[2] === 0) continue;
    let pos = 0, neg = 0;
    for (let q = 0; q < n; q++) { const x = dt(N, [P[q][0] - P[i][0], P[q][1] - P[i][1], P[q][2] - P[i][2]]); if (x > 0) pos++; else if (x < 0) neg++; }
    if (pos && neg) continue;
    if (!pos && !neg) return null;
    if (pos) N = N.map(x => -x);   // 外向き：ほかの点は負の側
    const g = N.reduce((a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; }, 0);
    N = N.map(x => x / g);
    const off = dt(N, P[i]);
    planes.set(`${N.join(',')},${off}`, { N, off });
  }
  // 面ごとの頂点：その平面の上の点の2次元の厳密な凸包（一直線上の点を除く）
  const faces = [];
  for (const { N } of planes.values()) {
    const off = [...planes.values()].find(x => x.N === N).off;
    const idx = []; for (let q = 0; q < n; q++) if (dt(N, P[q]) === off) idx.push(q);
    let ax = 0; for (let c = 1; c < 3; c++) if (Math.abs(N[c]) > Math.abs(N[ax])) ax = c;
    const [a, b] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1];
    const pts = idx.map(q => ({ q, u: P[q][a], v: P[q][b] })).sort((x, y) => x.u - y.u || x.v - y.v);
    const o = (x, y, z) => (y.u - x.u) * (z.v - x.v) - (y.v - x.v) * (z.u - x.u);
    const half = (L) => { const h = []; for (const p of L) { while (h.length >= 2 && o(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } return h; };
    const lo = half(pts), up = half(pts.slice().reverse());
    let ring = lo.slice(0, -1).concat(up.slice(0, -1)).map(x => x.q);
    // 2次元で反時計回り（射影の軸の向きを考える）→ 3次元で N の向きに反時計回りにそろえる
    const Nn = newellInt(ring.map(q => P[q]));
    if (dt(Nn, N) < 0) ring = ring.reverse();
    faces.push(ring);
  }
  // 頂点の番号を詰める
  const used = [...new Set(faces.flat())].sort((x, y) => x - y), map = new Map(used.map((q, i) => [q, i]));
  return { V: used.map(q => P[q]), F: faces.map(f => f.map(q => map.get(q))) };
}
function newellInt(P) {
  const N = [0, 0, 0];
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; N[0] += (a[1] - b[1]) * (a[2] + b[2]); N[1] += (a[2] - b[2]) * (a[0] + b[0]); N[2] += (a[0] - b[0]) * (a[1] + b[1]); }
  return N;
}
