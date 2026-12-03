// 空間の断面 P2a：不等式で表す立体（例「x^2+y^2<=1, 0<=z<=x」）の、座標平面の断面積 S(t) と体積を数値で求める。
//   方法 A（値）：断面の平面の上で、縦の線ごとに条件をみたす区間の長さを（標本＋二分法で）求め、形の変わり目で切って
//                cos の置き換え＋Gauss（12 点と 24 点）で積分する。誤差の見積もり＝2つの値の差（上限ではない）。
//   方法 B（範囲）：式を区間で計算し、4分木で区画を「全部が中・全部が外・境目」に分けて、断面積を [中, 中＋境目] で囲む。
//   2つを合わせる（承認済み）：A の値が B の範囲の外なら標本を細かくして計算し直し、それでも外なら値は出さず範囲だけ。
//   〔制約〕区間の計算は、1回ごとに外へ広げる（四則・√：1ulp、sin・cos・exp：16ulp）。JavaScript の仕様は sin などの精度を
//   決めていないので、16ulp で足りるかは〔未検証〕。式の中の小数（0.1 など）は、float の値の前後 1ulp も含める。
//   断面の平面の2つの座標は P1 と同じ（x = t は (y, z)、y = t は (x, z)、z = t は (x, y)）。何も保存しない
import { parse, splitRelation, compile, freeVars } from '../parser.js';
export const FILE_VERSION = '0.48.0';

export const MAX_PARTS = 4;          // カンマで区切った条件の数（1つの条件は「a <= b」か「a <= b <= c」）
export const DEFAULT_BOX = 3;        // 計算の範囲 |x|,|y|,|z| ≤ B
const VARS = new Set(['x', 'y', 'z']);
const IV_FUNCS = new Set(['sqrt', 'abs', 'sin', 'cos', 'exp']);
const PA = [[1, 2], [0, 2], [0, 1]];
const AX = 'xyz';

// ---------------------------------------------------------------------------------------------
// 読み込み：{ ok, conds:[{ f(p) → g, iv(env) → [lo, hi] }], parts, error }（g ≥ 0 が「中」）
export function parseSolid(src) {
  const fail = (msg) => ({ ok: false, error: msg, conds: [] });
  const text = String(src || '').trim();
  if (!text) return fail('条件を入れてください');
  const parts = splitTop(text);
  if (parts.length > MAX_PARTS) return fail(`条件は ${MAX_PARTS} つまでです（カンマで区切った数）`);
  const conds = [];
  for (const part of parts) {
    const { parts: es, ops } = splitRelation(part);
    if (!ops.length) return fail(`「${part}」に不等号がありません`);
    if (ops.length > 2) return fail(`「${part}」は不等号が多すぎます（a ≤ b ≤ c まで）`);
    if (ops.some(o => o === '=')) return fail('「=」は使えません（立体は不等式で表します）');
    const asts = [];
    for (const e of es) {
      if (!e) return fail(`「${part}」の不等号の両側に式が必要です`);
      let a; try { a = parse(e); } catch (err) { return fail(`「${e}」を読めません：${err.message}`); }
      const bad = [...freeVars(a)].filter(v => !VARS.has(v));
      if (bad.length) return fail(`使える文字は x・y・z だけです（「${bad.join('・')}」）`);
      const why = ivCheck(a);
      if (why) return fail(why);
      asts.push(a);
    }
    for (let i = 0; i < ops.length; i++) {
      const L = asts[i], R = asts[i + 1], ge = ops[i] === '>=' || ops[i] === '>';
      const fL = compile(L), fR = compile(R);
      conds.push({
        src: `${es[i]} ${ops[i]} ${es[i + 1]}`,
        f: ge ? (p) => fL(p) - fR(p) : (p) => fR(p) - fL(p),
        iv: ge ? (env) => isub(ival(L, env), ival(R, env)) : (env) => isub(ival(R, env), ival(L, env)),
      });
    }
  }
  return { ok: true, conds, parts };
}
// 入れ子の外のカンマで区切る
function splitTop(s) {
  const out = []; let depth = 0, last = 0;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === ',' && depth === 0) { out.push(s.slice(last, i)); last = i + 1; } }
  out.push(s.slice(last));
  return out.map(x => x.trim()).filter(Boolean);
}
// 区間で計算できる式か（関数・累乗の指数）
function ivCheck(a) {
  switch (a.t) {
    case 'num': case 'var': return null;
    case 'const': return a.n === 'pi' || a.n === 'e' ? null : `定数「${a.n}」は使えません`;
    case 'neg': return ivCheck(a.a);
    case 'call': return IV_FUNCS.has(a.f) ? ivCheck(a.a) : `関数「${a.f}」はまだ使えません（使えるのは sqrt・abs・sin・cos・exp）`;
    case 'bin':
      if (a.op === '^' && !(a.b.t === 'num' && Number.isInteger(a.b.v) && a.b.v >= 0 && a.b.v <= 64)) return '累乗の指数は 0〜64 の整数にしてください（平方根は sqrt）';
      return ivCheck(a.a) || ivCheck(a.b);
    default: return '使えない書き方があります';
  }
}

// ---------------------------------------------------------------------------------------------
// 区間演算（外へ広げる）
const EPS = 2 ** -52;
const dn = (x, k = 1) => (x === -Infinity || Number.isNaN(x) ? x : x - Math.abs(x) * EPS * k - 5e-324 * k);
const up = (x, k = 1) => (x === Infinity || Number.isNaN(x) ? x : x + Math.abs(x) * EPS * k + 5e-324 * k);
const I = (a, b, k = 1) => [dn(a, k), up(b, k)];
const iadd = (a, b) => I(a[0] + b[0], a[1] + b[1]);
const isub = (a, b) => I(a[0] - b[1], a[1] - b[0]);
function imul(a, b) { const p = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]].map(x => (Number.isNaN(x) ? 0 : x)); return I(Math.min(...p), Math.max(...p)); }
const idiv = (a, b) => (b[0] <= 0 && b[1] >= 0 ? [-Infinity, Infinity] : imul(a, I(1 / b[1], 1 / b[0])));
function ipow(a, n) {
  if (n === 0) return [1, 1];
  let base = a;
  if (n % 2 === 0) base = a[0] >= 0 ? a : a[1] <= 0 ? [-a[1], -a[0]] : [0, Math.max(-a[0], a[1])];
  let r = [1, 1];
  for (let k = 0; k < n; k++) r = imul(r, base);
  return n % 2 === 0 ? [Math.max(0, r[0]), r[1]] : r;
}
const TWO_PI = 2 * Math.PI;
function isin(a) {
  if (!(a[1] - a[0] < TWO_PI)) return [-1, 1];
  let l = Math.min(Math.sin(a[0]), Math.sin(a[1])), h = Math.max(Math.sin(a[0]), Math.sin(a[1]));
  // 間に最大（π/2 + 2kπ）・最小（−π/2 + 2kπ）があるか。π の誤差を考えて少し広く数える（広く数えても範囲が広がるだけ）
  if (Math.ceil((a[0] - Math.PI / 2) / TWO_PI - 1e-12) <= Math.floor((a[1] - Math.PI / 2) / TWO_PI + 1e-12)) h = 1;
  if (Math.ceil((a[0] + Math.PI / 2) / TWO_PI - 1e-12) <= Math.floor((a[1] + Math.PI / 2) / TWO_PI + 1e-12)) l = -1;
  return [Math.max(-1, dn(l, 16)), Math.min(1, up(h, 16))];
}
export function ival(a, env) {
  switch (a.t) {
    case 'num': return Number.isInteger(a.v) ? [a.v, a.v] : I(a.v, a.v);
    case 'const': return a.n === 'pi' ? [dn(Math.PI), up(Math.PI)] : [dn(Math.E), up(Math.E)];
    case 'var': return env[a.n];
    case 'neg': { const r = ival(a.a, env); return [-r[1], -r[0]]; }
    case 'bin': {
      const l = ival(a.a, env);
      if (a.op === '^') return ipow(l, a.b.v);
      const r = ival(a.b, env);
      return a.op === '+' ? iadd(l, r) : a.op === '-' ? isub(l, r) : a.op === '*' ? imul(l, r) : idiv(l, r);
    }
    case 'call': {
      const r = ival(a.a, env);
      switch (a.f) {
        case 'sqrt': return r[1] < 0 ? [NaN, NaN] : I(Math.sqrt(Math.max(0, r[0])), Math.sqrt(r[1]));
        case 'abs': return r[0] >= 0 ? r : r[1] <= 0 ? [-r[1], -r[0]] : [0, Math.max(-r[0], r[1])];
        case 'sin': return isin(r);
        case 'cos': return isin([r[0] + Math.PI / 2 - 4e-16 * (1 + Math.abs(r[0])), r[1] + Math.PI / 2 + 4e-16 * (1 + Math.abs(r[1]))]);
        case 'exp': return [Math.max(0, dn(Math.exp(r[0]), 16)), up(Math.exp(r[1]), 16)];
      }
    }
  }
  throw new Error('区間で計算できない式');
}

// ---------------------------------------------------------------------------------------------
// 方法 B：断面積の範囲（4分木）。tI は t の区間（[t, t] か、体積の範囲を求めるときの [t0, t1]）
//   touches：中か境目の区画が範囲の端に触れている（立体が範囲からはみ出しているかもしれない）
//   probes（t が1点のときだけ）：中の区画の中心と、境目の区画のうち中心が中にある所（方法 A の見落としを調べる点）
export function areaBounds(sol, c, tI, { box = DEFAULT_BOX, depth = 10, probes = false } = {}) {
  let inside = 0, boundary = 0, cells = 0, touches = false;
  const pr = [];
  const centerIn = (u, v) => { const p = { x: 0, y: 0, z: 0 }; p[AX[c]] = tI[0]; p[AX[PA[c][0]]] = u; p[AX[PA[c][1]]] = v; return sol.conds.every(cd => cd.f(p) >= 0); };
  const B = box, env = {}, [ui, vi] = PA[c];
  const rec = (u0, u1, v0, v1, d) => {
    cells++;
    env[AX[c]] = tI; env[AX[ui]] = [u0, u1]; env[AX[vi]] = [v0, v1];
    let allIn = true;
    for (const cd of sol.conds) {
      const r = cd.iv(env);
      if (r[1] < 0) return;                            // 全部が外
      if (!(r[0] >= 0)) allIn = false;                 // NaN（√ の中が負の所を含む）も「中とは言えない」
    }
    const A = (u1 - u0) * (v1 - v0);
    if (u0 <= -B || u1 >= B || v0 <= -B || v1 >= B) { if (allIn || d >= depth) touches = true; }
    if (allIn) { inside += A; if (probes) pr.push([(u0 + u1) / 2, (v0 + v1) / 2]); return; }
    if (d >= depth) { boundary += A; if (probes && centerIn((u0 + u1) / 2, (v0 + v1) / 2)) pr.push([(u0 + u1) / 2, (v0 + v1) / 2]); return; }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    rec(u0, um, v0, vm, d + 1); rec(um, u1, v0, vm, d + 1); rec(u0, um, vm, v1, d + 1); rec(um, u1, vm, v1, d + 1);
  };
  rec(-B, B, -B, B, 0);
  if (tI[0] <= -B || tI[1] >= B) touches = touches || inside + boundary > 0;
  return { lo: inside, hi: inside + boundary, cells, touches, probes: pr };
}
// 方法 A が見る区間が、点 (u, v) を含むか（u の線を A と同じ方法で調べる）
function probesMissed(sol, c, t, probes, B, NV) {
  const cache = new Map(); let missed = 0;
  for (const [u, v] of probes) {
    let iv = cache.get(u); if (!iv) { iv = lineIntervals(sol, c, t, u, B, NV); cache.set(u, iv); }
    if (!iv.some(x => v >= x.lo - 1e-12 && v <= x.hi + 1e-12)) missed++;
  }
  return missed;
}

// ---------------------------------------------------------------------------------------------
// 方法 A：断面積の値
const GL = {};
function gauss(n) {
  if (GL[n]) return GL[n];
  const xs = [], ws = [];
  for (let i = 1; i <= n; i++) {
    let x = Math.cos(Math.PI * (i - 0.25) / (n + 0.5)), dp = 1;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = x;
      for (let k = 2; k <= n; k++) { const p2 = ((2 * k - 1) * x * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; }
      dp = n * (x * p1 - p0) / (x * x - 1);
      const dx = p1 / dp; x -= dx;
      if (Math.abs(dx) < 1e-16) break;
    }
    xs.push(x); ws.push(2 / ((1 - x * x) * dp * dp));
  }
  return (GL[n] = { xs, ws });
}
// [a, b] で f を、cos の置き換え（端の √ の形をなめらかに）＋ Gauss n 点で
function quadCos(f, a, b, n) {
  const { xs, ws } = gauss(n); let s = 0;
  for (let i = 0; i < n; i++) { const th = Math.PI * (xs[i] + 1) / 2, u = a + (b - a) * (1 - Math.cos(th)) / 2; s += ws[i] * f(u) * Math.sin(th); }
  return s * (b - a) * Math.PI / 4;
}
// 1本の線（u 固定）の上で条件をみたす区間：[{ lo, hi, aLo, aHi }]（a は端で効いている条件の番号、範囲の端は −1）
//   hints：格子のほかに調べる v（ほかの線で見つけた区間の真ん中。細い部分の端の近くで、区間が格子の間に入っても見つけられるように）
function lineIntervals(sol, c, t, u, B, NV, hints = null) {
  const [ui, vi] = PA[c], p = { x: 0, y: 0, z: 0 };
  p[AX[c]] = t; p[AX[ui]] = u;
  const at = (v) => { p[AX[vi]] = v; let best = Infinity, arg = -1; for (let i = 0; i < sol.conds.length; i++) { const g = sol.conds[i].f(p); if (!(g >= best)) { best = g; arg = i; } } return [best, arg]; };
  const inside = (v) => at(v)[0] >= 0;
  const root = (a, b) => { const sa = inside(a); for (let k = 0; k < 64 && Math.abs(b - a) > 1e-14 * (1 + Math.abs(a)); k++) { const m = (a + b) / 2; if (inside(m) === sa) a = m; else b = m; } return (a + b) / 2; };
  let vs = []; for (let k = 0; k <= NV; k++) vs.push(-B + 2 * B * k / NV);
  if (hints && hints.length) vs = [...new Set(vs.concat(hints.filter(h => h > -B && h < B)))].sort((a, b) => a - b);
  const out = []; let cur = null, prevV = -B;
  for (let k = 0; k < vs.length; k++) {
    const v = vs[k], ins = inside(v);
    if (ins && !cur) cur = k === 0 ? { lo: -B, aLo: -1 } : { lo: root(v, prevV), aLo: null };
    if (!ins && cur) { cur.hi = root(prevV, v); cur.aHi = null; out.push(cur); cur = null; }
    prevV = v;
  }
  if (cur) { cur.hi = B; cur.aHi = -1; out.push(cur); }
  for (const it of out) { if (it.aLo === null) it.aLo = at(it.lo)[1]; if (it.aHi === null) it.aHi = at(it.hi)[1]; }
  return out;
}
const sigOf = (iv) => iv.map(x => `${x.aLo}:${x.aHi}`).join('|');
const lenOf = (iv) => iv.reduce((s, x) => s + x.hi - x.lo, 0);
export function areaValue(sol, c, t, { box = DEFAULT_BOX, NV = 96, NU = 96 } = {}) {
  const B = box;
  // 1回目：格子の線で区間を探し、その真ん中を hints に集める（重なりを除いて最大 64 個）
  const hintSet = new Set();
  const first = [];
  for (let k = 0; k <= NU; k++) { const u = -B + 2 * B * k / NU, iv = lineIntervals(sol, c, t, u, B, NV); first.push(iv); for (const x of iv) hintSet.add(+((x.lo + x.hi) / 2).toPrecision(12)); }
  const hints = [...hintSet].sort((a, b) => a - b);
  const H = hints.length > 64 ? hints.filter((_, i) => i % Math.ceil(hints.length / 64) === 0) : hints;
  const line = (u) => lineIntervals(sol, c, t, u, B, NV, H);
  const us = [], sig = [];
  let touches = false;
  for (let k = 0; k <= NU; k++) { const u = -B + 2 * B * k / NU, iv = H.length ? line(u) : first[k]; us.push(u); sig.push(sigOf(iv)); if (iv.some(x => x.aLo === -1 || x.aHi === -1) || ((k === 0 || k === NU) && iv.length)) touches = true; }
  const cuts = [-B];
  for (let k = 1; k <= NU; k++) if (sig[k] !== sig[k - 1]) {
    let a = us[k - 1], b = us[k];
    for (let j = 0; j < 60 && b - a > 1e-14; j++) { const m = (a + b) / 2; if (sigOf(line(m)) === sig[k - 1]) a = m; else b = m; }
    cuts.push((a + b) / 2);
  }
  cuts.push(B);
  let value = 0, diff = 0;
  const f = (u) => lenOf(line(u));
  // 各部分を適応的に：12 点と 24 点の差が幅に比べて大きければ二分する（端の近くの急な形に寄せる）。深さ 10 まで
  const adapt = (a, b, d) => {
    const q12 = quadCos(f, a, b, 12), q24 = quadCos(f, a, b, 24), e = Math.abs(q24 - q12);
    if (e > 1e-11 * (b - a) * (1 + 2 * B) && d < 10) { const m = (a + b) / 2; adapt(a, m, d + 1); adapt(m, b, d + 1); return; }
    value += q24; diff += e;
  };
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a = cuts[k], b = cuts[k + 1];
    if (b - a < 1e-13) continue;
    const mid = sig[Math.min(NU, Math.max(0, Math.round(((a + b) / 2 + B) / (2 * B) * NU)))];
    if (mid === '' && f((a + b) / 2) === 0) continue;   // 外の部分
    adapt(a, b, 0);
  }
  // 見積もり：2つの値の差の 2 倍 ＋ 根の求め方の許し（相対 1e-12。区間の端は 1e-14 まで詰めている）。上限の保証ではない（〔実験〕で確かめる）
  return { value, est: 2 * diff + 1e-12 * (1 + Math.abs(value)), pieces: cuts.length - 1, touches };
}

// ---------------------------------------------------------------------------------------------
// 合わせた結果（承認済みの出し方）
//   status：'ok'（A の値が B の範囲の中）／'refined'（細かくして範囲の中に入った）／'range-only'（値は出さず範囲だけ）
//   食い違いの調べ方（2つ）：A の値が B の範囲の外／B の区画の中心で「中」の点を、A の線の区間が含まない（細い部分の見落とし）
export function sectionArea(sol, c, t, opts = {}) {
  const box = opts.box || DEFAULT_BOX;
  const b = areaBounds(sol, c, [t, t], { box, depth: opts.depth || 10, probes: true });
  const inRange = (v) => v >= b.lo - 1e-9 * (1 + b.hi) && v <= b.hi + 1e-9 * (1 + b.hi);
  let a = areaValue(sol, c, t, { box });
  let missed = probesMissed(sol, c, t, b.probes, box, 96);
  let status = 'ok';
  if (!inRange(a.value) || missed) {
    a = areaValue(sol, c, t, { box, NV: 768, NU: 768 });
    missed = probesMissed(sol, c, t, b.probes, box, 768);
    status = inRange(a.value) && !missed ? 'refined' : 'range-only';
  }
  return { value: status === 'range-only' ? null : a.value, est: status === 'range-only' ? null : a.est, lo: b.lo, hi: b.hi, status, touches: a.touches || b.touches, probes: b.probes.length, missed };
}
// 体積：値は S(t)（方法 A）の t についての適応的な積分。範囲は t を 64 枚に切り、各枚で t を区間にした 4分木の範囲の和
export function volume(sol, c, opts = {}) {
  const box = opts.box || DEFAULT_BOX, B = box, tol = opts.tol || 1e-7;
  let value = 0, est = 0, evals = 0, touches = false;
  const S = (t) => { evals++; const r = areaValue(sol, c, t, { box, NV: 64, NU: 64 }); if (r.touches) touches = true; return r; };
  // t の範囲（S > 0 の所）：96 等分で探して二分
  const ts = [], pos = [];
  for (let k = 0; k <= 96; k++) { const t = -B + 2 * B * k / 96; ts.push(t); pos.push(S(t).value > 0); }
  const cuts = [-B];
  for (let k = 1; k <= 96; k++) if (pos[k] !== pos[k - 1]) { let a = ts[k - 1], b = ts[k]; for (let j = 0; j < 50; j++) { const m = (a + b) / 2; if ((S(m).value > 0) === pos[k - 1]) a = m; else b = m; } cuts.push((a + b) / 2); }
  cuts.push(B);
  const rec = (a, b, d) => {
    const s12 = quadCos((t) => S(t).value, a, b, 12), s24 = quadCos((t) => S(t).value, a, b, 24), diff = Math.abs(s24 - s12);
    if (diff > tol && d < 5) { const m = (a + b) / 2; rec(a, m, d + 1); rec(m, b, d + 1); return; }
    value += s24; est += diff;
  };
  for (let k = 0; k + 1 < cuts.length; k++) { const m = (cuts[k] + cuts[k + 1]) / 2; if (S(m).value > 0) rec(cuts[k], cuts[k + 1], 0); }
  if (pos[0] || pos[96]) touches = true;
  // 範囲
  const NS = opts.slabs || 64;
  let lo = 0, hi = 0;
  for (let k = 0; k < NS; k++) {
    const t0 = -B + 2 * B * k / NS, t1 = -B + 2 * B * (k + 1) / NS;
    const r = areaBounds(sol, c, [t0, t1], { box, depth: opts.depth || 8 });
    lo += r.lo * (t1 - t0); hi += r.hi * (t1 - t0);
    if (r.touches) touches = true;
  }
  const inRange = value >= lo - 1e-9 * (1 + hi) && value <= hi + 1e-9 * (1 + hi);
  return { value: inRange ? value : null, est: inRange ? est : null, lo, hi, status: inRange ? 'ok' : 'range-only', touches, evals };
}
