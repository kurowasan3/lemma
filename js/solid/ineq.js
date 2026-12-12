// 空間の断面 P2a：不等式で表す立体（例「x^2+y^2<=1, 0<=z<=x」）の、座標平面の断面積 S(t) と体積を数値で求める。
//   方法 A（値）：断面の平面の上で、縦の線ごとに条件をみたす区間の長さを（標本＋二分法で）求め、形の変わり目で切って
//                cos の置き換え＋Gauss（12 点と 24 点）で積分する。誤差の見積もり＝2つの値の差（上限ではない）。
//   方法 B（範囲）：式を区間で計算し、4分木で区画を「全部が中・全部が外・境目」に分けて、断面積を [中, 中＋境目] で囲む。
//   2つを合わせる（承認済み）：A の値が B の範囲の外なら標本を細かくして計算し直し、それでも外なら値は出さず範囲だけ。
//   〔制約〕区間の計算は、1回ごとに外へ広げる（四則・√：1ulp、sin・cos・exp：16ulp）。JavaScript の仕様は sin などの精度を
//   決めていないので、16ulp で足りるかは〔未検証〕。式の中の小数（0.1 など）は、float の値の前後 1ulp も含める。
//   断面の平面の2つの座標は P1 と同じ（x = t は (y, z)、y = t は (x, z)、z = t は (x, y)）。何も保存しない
import { parse, splitRelation, compile, freeVars } from '../parser.js';
export const FILE_VERSION = '0.70.14';

export const MAX_PARTS = 4;          // カンマで区切った条件の数（1つの条件は「a <= b」か「a <= b <= c」）
export const DEFAULT_BOX = 3;        // 計算の範囲 |x|,|y|,|z| ≤ B
const VARS = new Set(['x', 'y', 'z']);
// 文字の定数（v0.55.0）：1 文字の a〜w。e（ネイピア数）と t（断面の位置）は除く。1 つの式に 3 つまで。
//   値は parseSolid(src, params) で受け取り、式を組み立てる前に数に置き換える（点の計算も区間演算もただの数として扱う）
export const PARAM_LETTERS = 'abcdfghijklmnopqrsuvw';
export const MAX_PARAMS = 3;
const isParam = (v) => v.length === 1 && PARAM_LETTERS.includes(v);
// 式に出てくる文字の定数（アルファベット順）。読めない・使えない文字があるときは error
export function paramNames(src) {
  const names = new Set();
  for (const part of splitTop(String(src || '').trim())) {
    const { parts: es } = splitRelation(part);
    for (const e of es) {
      if (!e) continue;
      let a; try { a = parse(e); } catch (err) { return { names: [], error: `「${e}」を読めません：${err.message}` }; }
      for (const v of freeVars(a)) {
        if (VARS.has(v)) continue;
        if (!isParam(v)) return { names: [], error: badLetter(v) };
        names.add(v);
      }
    }
  }
  const out = [...names].sort();
  if (out.length > MAX_PARAMS) return { names: out, error: `文字の定数は ${MAX_PARAMS} つまでです（「${out.join('・')}」）` };
  return { names: out, error: null };
}
const badLetter = (v) => (v === 't' ? '「t」は使えません（t は断面の位置に使います。ほかの文字にしてください）'
  : v === 'e' ? '「e」はネイピア数です（文字の定数には使えません）'
  : `「${v}」は使えません（使える文字は x・y・z と、定数の a〜w の 1 文字。e・t は除く）`);
// 文字の定数を数に置き換えた式（元の式は変えない）
function substParams(a, params) {
  if (!a || typeof a !== 'object') return a;
  if (a.t === 'var' && !VARS.has(a.n)) return { t: 'num', v: params[a.n] };
  const out = { ...a };
  for (const k of ['a', 'b']) if (a[k]) out[k] = substParams(a[k], params);
  if (a.items) out.items = a.items.map(x => substParams(x, params));
  return out;
}
const IV_FUNCS = new Set(['sqrt', 'abs', 'sin', 'cos', 'exp']);
const PA = [[1, 2], [0, 2], [0, 1]];
const AX = 'xyz';
// 時間の上限（v0.53.0）：volume・sectionArea が deadline を受け取って動いている間だけ DL に入れ、線を1本調べるごとに確かめる。
//   過ぎたら OVER_TIME を投げる（1回の断面積の計算が長いと、volume の上限を大きく超えることがあったため。90 秒に 227 秒）
export const OVER_TIME = { overTime: true };
const TOO_MANY = { tooMany: true };   // v0.57.0：区画・標本のヒントが多すぎる（sectionArea が範囲だけにする）
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let DL = Infinity;
const checkTime = () => { if (DL !== Infinity && now() > DL) throw OVER_TIME; };

// ---------------------------------------------------------------------------------------------
// 読み込み：{ ok, conds:[{ f(p) → g, iv(env) → [lo, hi] }], parts, error }（g ≥ 0 が「中」）
//   params（v0.55.0）：{ a: 1.5, … }。式の文字の定数すべてに有限の値が要る
export function parseSolid(src, params = null) {
  const fail = (msg) => ({ ok: false, error: msg, conds: [] });
  const text = String(src || '').trim();
  if (!text) return fail('条件を入れてください');
  const parts = splitTop(text);
  if (parts.length > MAX_PARTS) return fail(`条件は ${MAX_PARTS} つまでです（カンマで区切った数）`);
  const pn = paramNames(text);   // 使えない文字・数の上限は、値の有無より先に知らせる
  if (pn.error && !/^「.*」を読めません/.test(pn.error)) return fail(pn.error);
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
      const others = [...freeVars(a)].filter(v => !VARS.has(v));
      for (const v of others) {
        if (!isParam(v)) return fail(badLetter(v));
        if (!params || !Number.isFinite(params[v])) return fail(`文字の定数「${v}」の値がありません`);
      }
      if (others.length) a = substParams(a, params);
      const why = ivCheck(a);
      if (why) return fail(why);
      asts.push(a);
    }
    for (let i = 0; i < ops.length; i++) {
      const L = asts[i], R = asts[i + 1], ge = ops[i] === '>=' || ops[i] === '>';
      const fL = compile(L), fR = compile(R);
      // abs の中身（v0.54.0）：線の区間の端で符号を見て、折れ目（例：菱形の頂点）を u の方向の形の変わり目に数える
      const absArgs = [];
      const walk = (n) => { if (!n || typeof n !== 'object') return; if (n.t === 'call' && n.f === 'abs') absArgs.push(compile(n.a)); walk(n.a); walk(n.b); };
      walk(L); walk(R);
      conds.push({
        br: absArgs,
        src: `${es[i]} ${ops[i]} ${es[i + 1]}`,
        f: ge ? (p) => fL(p) - fR(p) : (p) => fR(p) - fL(p),
        iv: ge ? (env) => isub(ival(L, env), ival(R, env)) : (env) => isub(ival(R, env), ival(L, env)),
      });
    }
  }
  return { ok: true, conds, parts, params: Object.fromEntries(pn.names.map(n => [n, params[n]])) };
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
// v0.54.0：配列を作らない形に（区間演算の中で最も多く呼ばれ、時間の 1 割ほどを使っていた）
function imul(a, b) {
  let p0 = a[0] * b[0], p1 = a[0] * b[1], p2 = a[1] * b[0], p3 = a[1] * b[1];
  if (p0 !== p0) p0 = 0; if (p1 !== p1) p1 = 0; if (p2 !== p2) p2 = 0; if (p3 !== p3) p3 = 0;   // NaN（0 × ∞）は 0
  let lo = p0, hi = p0;
  if (p1 < lo) lo = p1; if (p1 > hi) hi = p1;
  if (p2 < lo) lo = p2; if (p2 > hi) hi = p2;
  if (p3 < lo) lo = p3; if (p3 > hi) hi = p3;
  return I(lo, hi);
}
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
  const pr = [], cand = new Set(), leaves = [];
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
    if (allIn) { inside += A; if (probes) { pr.push([(u0 + u1) / 2, (v0 + v1) / 2]); cand.add(u0); cand.add((u0 + u1) / 2); cand.add(u1); leaves.push([u0, u1, v0, v1]); } return; }
    if (d >= depth) { boundary += A; if (probes) { if (centerIn((u0 + u1) / 2, (v0 + v1) / 2)) pr.push([(u0 + u1) / 2, (v0 + v1) / 2]); cand.add(u0); cand.add((u0 + u1) / 2); cand.add(u1); leaves.push([u0, u1, v0, v1]); } return; }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    rec(u0, um, v0, vm, d + 1); rec(um, u1, v0, vm, d + 1); rec(u0, um, vm, v1, d + 1); rec(um, u1, vm, v1, d + 1);
  };
  rec(-B, B, -B, B, 0);
  if (tI[0] <= -B || tI[1] >= B) touches = touches || inside + boundary > 0;
  // candU：中か境目の区画の左端・中心・右端の u（方法 A の u の格子に足す。格子の間に入る細い部分のため）
  return { lo: inside, hi: inside + boundary, cells, touches, probes: pr, candU: [...cand], leaves };
}
// 方法 A が見る区間が、点 (u, v) を含むか（u の線を A と同じ方法で調べる）
//   v0.57.0：A と同じく probe（区間演算で標本の間を探す）を使う。前は使わず、細い線分（斜めの断面の端など）を「見落とし」と数え、
//   値が正しくても範囲だけになっていた（P4b-0。外れた点の条件の最小値は 7e-4〜9e-3 で、どれも立体のはっきり中）
function probesMissed(sol, c, t, probes, B, NV) {
  const cache = new Map(); let missed = 0;
  for (const [u, v] of probes) {
    let iv = cache.get(u); if (!iv) { iv = lineIntervals(sol, c, t, u, B, NV, null, null, true); cache.set(u, iv); }
    if (!iv.some(x => v >= x.lo - 1e-12 && v <= x.hi + 1e-12)) missed++;
  }
  return missed;
}

// ---------------------------------------------------------------------------------------------
// 方法 A：断面積の値
// Gauss–Kronrod 15 点（7 点の Gauss を含む。QUADPACK qk15 の節点と重み。K15 は 22 次まで、G7 は 13 次まで厳密：tests で確かめる）
const XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926, 0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961, 0.207784955007898467600689403773245, 0];
const WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518, 0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014, 0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
const WG7 = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780, 0.381830050505118944950369775488975, 0.417959183673469387755102040816327];
export const GK15 = Object.freeze({ XGK, WGK, WG7 });
// [a, b] で f を、cos の置き換え（端の √ の形をなめらかに）＋ Gauss–Kronrod 15 点で：{ k（15 点の値）, g（7 点の値） }
function gkCos(f, a, b) {
  const h = (b - a) / 2, F = (x) => { const th = Math.PI * (x + 1) / 2; return f(a + (b - a) * (1 - Math.cos(th)) / 2) * Math.sin(th); };
  let k = WGK[7] * F(0), g = WG7[3] * F(0);
  for (let i = 0; i < 7; i++) { const s2 = F(XGK[i]) + F(-XGK[i]); k += WGK[i] * s2; if (i % 2 === 1) g += WG7[(i - 1) / 2] * s2; }
  return { k: k * h * Math.PI / 2, g: g * h * Math.PI / 2 };
}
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
//   probe（v0.53.0）：隣どうしの標本が同じ状態（どちらも外・どちらも中）でも、その間に反対の状態の点があり得るかを区間演算で調べ、
//     あり得る所だけ二分して探す（線を細く横切る部分・細い穴を、標本の間に入って見落とさないように）。
//     v0.54.0：細い断面のときだけ探すのをやめ、いつも探す（太い断面の中の細い欠片を見落としていた。III-INT-343・262）。探す幅の下限を
//     1e-4 から 1e-6 に、深さを 14 から 24 に。1回の断面積あたりの上限（2 万回）はなくした（使い切ると、残りの線で細い輪を見落とした。III-INT-033）
//   区間の端の br（v0.54.0）：端で効いている条件の中の abs の中身の符号（'+'・'-' の並び。abs の無い条件は ''）
export const PROBE_MAX = 200;     // 1本の線で区間演算を使う回数の上限
export const PROBE_W = 1e-6;      // 探す幅の下限（窓の幅に対する割合）
export const PROBE_DEPTH = 24;    // 1組の間を二分する深さの上限
// 並んだ数の列 a（昇順・重なりなし）に、b のうち (lo, hi) の中のものを足して、昇順・重なりなしで返す（v0.54.0。Set と全体の並べ替えの代わり。結果は同じ）
function vGrid(V0, V1, NV) { const vs = []; for (let k = 0; k <= NV; k++) vs.push(V0 + (V1 - V0) * k / NV); return vs; }
function mergeSorted(a, b, lo, hi) {
  const add = []; for (const x of b) if (x > lo && x < hi) add.push(x);
  if (!add.length) return a;
  add.sort((x, y) => x - y);
  const out = []; let i = 0, j = 0;
  while (i < a.length || j < add.length) {
    const x = j >= add.length || (i < a.length && a[i] <= add[j]) ? a[i++] : add[j++];
    if (!out.length || out[out.length - 1] !== x) out.push(x);
  }
  return out;
}
//   base（v0.54.0）：v の格子とヒントをすでに合わせた列（昇順・重なりなし・窓の中）。同じヒントで何本も調べるとき、合わせ直さないように。
//     あれば、v の格子の代わりにこれから始めて hints だけを足す（標本の点は base が無いときと同じ）
function lineIntervals(sol, c, t, u, B, NV, hints = null, vw = null, probe = false, base = null) {
  checkTime();
  const [ui, vi] = PA[c], p = { x: 0, y: 0, z: 0 };
  p[AX[c]] = t; p[AX[ui]] = u;
  const at = (v) => { p[AX[vi]] = v; let best = Infinity, arg = -1; for (let i = 0; i < sol.conds.length; i++) { const g = sol.conds[i].f(p); if (!(g >= best)) { best = g; arg = i; } } return [best, arg]; };
  const inside = (v) => at(v)[0] >= 0;
  const root = (a, b) => { const sa = inside(a); for (let k = 0; k < 64 && Math.abs(b - a) > 1e-14 * (1 + Math.abs(a)); k++) { const m = (a + b) / 2; if (inside(m) === sa) a = m; else b = m; } return (a + b) / 2; };
  // vw：v を調べる窓 [v0, v1]（立体を囲む箱を少し広げたもの。窓の端は立体の外なので、範囲の端の扱いは要らない）。無ければ [−B, B]
  const V0 = vw ? vw[0] : -B, V1 = vw ? vw[1] : B;
  let vs = base || vGrid(V0, V1, NV);
  if (hints && hints.length) vs = mergeSorted(vs, hints, V0, V1);
  if (probe) {
    const env = { x: [0, 0], y: [0, 0], z: [0, 0] }; env[AX[c]] = [t, t]; env[AX[ui]] = [u, u];
    const w0 = PROBE_W * (V1 - V0), extra = []; let left = PROBE_MAX;
    // 区間 [a, b] の状態：−1 全部が外／1 全部が中／0 分からない
    const state = (a, b) => { env[AX[vi]] = [a, b]; let all = true; for (const cd of sol.conds) { const r = cd.iv(env); if (r[1] < 0) return -1; if (!(r[0] >= 0)) all = false; } return all ? 1 : 0; };
    const find = (a, b, want, d) => {   // want：探す状態（true 中・false 外）。見つけた点を extra に
      if (--left < 0) return false;
      const st = state(a, b);
      if ((want && st === -1) || (!want && st === 1)) return false;
      const m = (a + b) / 2;
      if (inside(m) === want) { extra.push(m); return true; }
      if (b - a <= w0 || d >= PROBE_DEPTH) return false;
      return find(a, m, want, d + 1) || find(m, b, want, d + 1);
    };
    // 同じ状態が続く標本の並び（番号 i..j）を区間演算でまとめて調べ、分からなければ番号で半分に。隣どうしの1組まで来たら find
    //   （1組ずつ調べると、区間演算の回数が線ごとに標本の数だけ要り、太い断面の多い立体で 2 倍近く遅くなったため）
    const ins0 = vs.map(inside);
    const run = (i, j, want) => {
      if (left <= 0) return;
      if (j - i === 1) { find(vs[i], vs[j], want, 0); return; }
      left--;
      const st = state(vs[i], vs[j]);
      if ((want && st === -1) || (!want && st === 1)) return;
      const m = (i + j) >> 1; run(i, m, want); run(m, j, want);
    };
    for (let i = 0; i < vs.length - 1;) { let j = i; while (j + 1 < vs.length && ins0[j + 1] === ins0[i]) j++; if (j > i) run(i, j, !ins0[i]); i = Math.max(j, i + 1); }
    if (extra.length) vs = mergeSorted(vs, extra, -Infinity, Infinity);
  }
  const out = []; let cur = null, prevV = V0;
  for (let k = 0; k < vs.length; k++) {
    const v = vs[k], ins = inside(v);
    if (ins && !cur) cur = k === 0 ? { lo: V0, aLo: -1 } : { lo: root(v, prevV), aLo: null };
    if (!ins && cur) { cur.hi = root(prevV, v); cur.aHi = null; out.push(cur); cur = null; }
    prevV = v;
  }
  if (cur) { cur.hi = V1; cur.aHi = -1; out.push(cur); }
  // 端で効いている条件：端のすぐ外で負になる条件のうち番号の小さいもの（0 で接しているだけの条件は数えない。
  //   例：z = 0 の平面で 0 <= z はどこでも 0 なので、どちらを選ぶかが揺れて形の変わり目を作ってしまう）
  const brAt = (v, a) => { if (a < 0) return ''; const br = sol.conds[a].br; if (!br.length) return ''; p[AX[vi]] = v; let s = ''; for (const g of br) s += g(p) >= 0 ? '+' : '-'; return s; };
  const activeAt = (vOut) => { p[AX[vi]] = vOut; for (let i = 0; i < sol.conds.length; i++) { const g = sol.conds[i].f(p); if (!(g >= 0)) return i; } return at(vOut)[1]; };
  for (const it of out) {
    const w = Math.max(1e-12, (it.hi - it.lo) * 1e-9);
    if (it.aLo === null) it.aLo = activeAt(it.lo - w);
    if (it.aHi === null) it.aHi = activeAt(it.hi + w);
    it.bLo = brAt(it.lo, it.aLo); it.bHi = brAt(it.hi, it.aHi);
  }
  return out;
}
// u の方向の形（境目を探すため）：端で効いている条件と、その条件の abs の中身の符号（v0.54.0。abs の折れ目でも切る。III-INT-567）
const sigOf = (iv) => iv.map(x => (x.bLo || x.bHi ? `${x.aLo}:${x.aHi}:${x.bLo}:${x.bHi}` : `${x.aLo}:${x.aHi}`)).join('|');
// t の方向の形（体積で切る所を探すため）：効いている条件だけ（abs の符号も入れると変わり目が多すぎ、探す上限に当たった）
const keyOf = (iv) => iv.map(x => `${x.aLo}:${x.aHi}`).join('|');
const lenOf = (iv) => iv.reduce((s, x) => s + x.hi - x.lo, 0);
// 頂点があり得る u の範囲（v0.54.0）：2 つ以上の条件が区間演算で同時に「分からない」区画を、幅が (U1 − U0)·2^−VB_DEPTH になるまで分け、
//   残った区画の u の範囲をまとめて返す。u の格子の同じすき間に変わり目が 2 つ入ると（円と辺がほとんど接する所など）、両隣の線の形が同じで
//   境目を探し始めないので、この範囲に線を足す（III-INT-343・262）。始めは方法 B の区画（cells）から。無ければ窓全体から。
//   調べる区画が VB_NODES を超えたら何も返さない（細い輪では 2 つの条件が輪の全体で「分からない」ので、範囲が広がりすぎる。輪は probe で見る）
export const VB_DEPTH = 10, VB_NODES = 6000, VB_LINES = 4;
export const FC_MAX = 10000;
export const AD_MAX = 30000;   // 1 回の断面積で、u についての積分に使う線の数の上限（v0.54.0）   // 1 回の断面積で、形の変わり目を二分で探す線の数の上限（v0.54.0）
function vertexBands(sol, c, t, U0, U1, V0, V1, cells) {
  if (sol.conds.length < 2) return [];
  const [ui, vi] = PA[c], env = {}; env[AX[c]] = [t, t];
  const wmin = (U1 - U0) * 2 ** -VB_DEPTH, hits = []; let nodes = 0;
  const rec = (u0, u1, v0, v1) => {
    if (++nodes > VB_NODES) return;
    env[AX[ui]] = [u0, u1]; env[AX[vi]] = [v0, v1];
    let amb = 0;
    for (const cd of sol.conds) { const r = cd.iv(env); if (r[1] < 0) return; if (!(r[0] >= 0)) amb++; }
    if (amb < 2) return;
    if (u1 - u0 <= wmin) { hits.push([u0, u1]); return; }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    rec(u0, um, v0, vm); rec(um, u1, v0, vm); rec(u0, um, vm, v1); rec(um, u1, vm, v1);
  };
  if (cells && cells.length) { for (const q of cells) { const a = Math.max(q[0], U0), b = Math.min(q[1], U1); if (a < b) rec(a, b, Math.max(q[2], V0), Math.min(q[3], V1)); } }
  else rec(U0, U1, V0, V1);
  if (nodes > VB_NODES || !hits.length) return [];
  hits.sort((a, b) => a[0] - b[0]);
  const bands = [];
  for (const h of hits) { const last = bands[bands.length - 1]; if (last && h[0] <= last[1] + 1e-12) last[1] = Math.max(last[1], h[1]); else bands.push([h[0], h[1]]); }
  return bands;
}
//   extraU：格子のほかに調べる u（方法 B の区画の中心。格子の間に入る細い部分を見つけるため）
//   cells：方法 B の「全部が外」でない区画 [u0,u1,v0,v1]。u の格子の隣どうしがどちらも空なのに、その間に区画がある所は、
//          間を細かく調べ、区画の v の範囲も標本にする（格子の間に入る細い部分のため）
//   win：[[u0, u1], [v0, v1]]（立体を囲む箱を少し広げたもの）。格子をこの中だけに置く（同じ本数で細かくなる）。窓の端は立体の外であること
//   shapeOnly：値（u についての積分）を求めず、断面の形（shape）と、断面があるか（value は 1 か 0）だけを返す（体積で切る所を探すため）
export function areaValue(sol, c, t, { box = DEFAULT_BOX, NV = 96, NU = 96, extraU = null, cells = null, seedV = null, win = null, shapeOnly = false, seedMax = undefined } = {}) {
  const B = box, U0 = win ? win[0][0] : -B, U1 = win ? win[0][1] : B, vw = win ? win[1] : null;
  // 1回目：格子の線で区間を探し、その真ん中を hints に集める（重なりを除いて最大 64 個）
  const hintSet = new Set(seedV || []);
  let ugrid = []; for (let k = 0; k <= NU; k++) ugrid.push(U0 + (U1 - U0) * k / NU);
  if (extraU && extraU.length) ugrid = mergeSorted(ugrid, extraU, U0, U1);
  // 頂点があり得る範囲に線を足す（範囲ごとに両端と 3 本。v0.54.0）
  { const add = [];
    for (const [a, b] of vertexBands(sol, c, t, U0, U1, vw ? vw[0] : -B, vw ? vw[1] : B, cells)) for (let k = 0; k <= VB_LINES; k++) add.push(a + (b - a) * k / VB_LINES);
    if (add.length) ugrid = mergeSorted(ugrid, add, U0, U1); }
  const first = [];
  // 方法 B の区画（全部が外でないもの）の v の端と中心を、その u の線の標本に足す
  const cellsArr = cells || [];
  const cellV = (u) => { const out = []; for (const q of cellsArr) if (q[0] <= u && u <= q[1]) out.push(q[2], (q[2] + q[3]) / 2, q[3]); return out; };
  const seed = seedV && seedV.length ? [...hintSet] : [];
  // 線ではいつも区間演算で間を探す（v0.54.0。v0.53.0 は細い断面のときだけ）
  const probe = true;
  for (const u of ugrid) { const iv = lineIntervals(sol, c, t, u, B, NV, seed.concat(cellV(u)), vw, probe); first.push(iv); for (const x of iv) hintSet.add(+((x.lo + x.hi) / 2).toPrecision(12)); }
  const hints = [...hintSet].sort((a, b) => a - b);
  const H = hints.length > 64 ? hints.filter((_, i) => i % Math.ceil(hints.length / 64) === 0) : hints;
  // 同じヒント（H と more）で調べる線は、v の格子とヒントを合わせた列を 1 度だけ作って使い回す（v0.54.0。積分の部分の中の線は、
  //   どれも同じ more。合わせ直しが時間の 1〜2 割を使っていた）。最後に使った more だけを覚える
  const VA = vw ? vw[0] : -B, VB = vw ? vw[1] : B, vg = vGrid(VA, VB, NV);
  let lastMore, lastBase = null;
  const baseOf = (more) => { if (lastBase && more === lastMore) return lastBase; lastMore = more; lastBase = mergeSorted(vg, H.concat(more || []), VA, VB); return lastBase; };
  const line = (u, more = null) => lineIntervals(sol, c, t, u, B, NV, cellV(u), vw, probe, baseOf(more));
  // 区間の中の9点（両端を含む）。端に向かって細くなる部分は、たいてい前の区間の中に縮んでいくので、その中を標本にする
  //   両端は 1e-6 だけ内側（求めた端は二分法の誤差で外にはみ出していることがある）
  const FR = [1e-6, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1 - 1e-6];
  const mids = (iv) => iv.flatMap(x => FR.map(f => x.lo + (x.hi - x.lo) * f));
  const us = [], sig = [], ivs = [];
  let touches = false;
  const NG = ugrid.length - 1;
  for (let k = 0; k <= NG; k++) { const u = ugrid[k], iv = H.length ? line(u) : first[k]; us.push(u); sig.push(sigOf(iv)); ivs.push(iv); if (iv.some(x => x.aLo === -1 || x.aHi === -1) || ((k === 0 || k === NG) && iv.length)) touches = true; }
  // 隣の線で見つけた区間の中を標本にして、空と出た線を調べ直す（前へ・後ろへ。端に向かって細くなる部分を格子の線で見落とさないように）
  for (const dir of [1, -1]) {
    for (let k = dir > 0 ? 1 : NG - 1; dir > 0 ? k <= NG : k >= 0; k += dir) {
      if (ivs[k].length || !ivs[k - dir].length) continue;
      const iv = line(us[k], mids(ivs[k - dir]));
      if (iv.length) { ivs[k] = iv; sig[k] = sigOf(iv); if (iv.some(x => x.aLo === -1 || x.aHi === -1) || ((k === 0 || k === NG) && iv.length)) touches = true; }
    }
  }
  if (cells && cells.length) {
    const add = [], found = [];
    for (let k = 0; k < NG; k++) {
      if (sig[k] !== '' || sig[k + 1] !== '') continue;
      const cs = cells.filter(q => q[1] > us[k] && q[0] < us[k + 1]);
      if (!cs.length) continue;
      for (let j = 1; j < 16; j++) {
        const u = us[k] + (us[k + 1] - us[k]) * j / 16, vh = [];
        for (const q of cs) if (q[0] <= u && u <= q[1]) for (let m = 0; m <= 8; m++) vh.push(q[2] + (q[3] - q[2]) * m / 8);
        if (!vh.length) continue;
        const iv = lineIntervals(sol, c, t, u, B, NV, H.concat(vh), vw);
        if (iv.length) { add.push(u); found.push(...mids(iv)); }
      }
    }
    // 安全弁（v0.57.0）：次の計算の標本のヒントが SEED_MAX を超えるなら、やめて範囲だけにする（sectionArea が TOO_MANY を受けて 'range-only'・reason 'size'）。
    //   斜めの断面で区間演算が粗くなり区画が増えたときに、線ごとの標本が膨らんでメモリが尽きないように（P4b-0 の III-INT-567）
    if (add.length && seedMax !== undefined && hintSet.size + found.length + 3 * cellsArr.length > seedMax) throw TOO_MANY;
    if (add.length) return areaValue(sol, c, t, { box, NV, NU, extraU: ugrid.concat(add), cells: null, seedV: [...hintSet, ...found, ...cellsArr.flatMap(q => [q[2], (q[2] + q[3]) / 2, q[3]])], win, shapeOnly, seedMax });
  }
  // 形の変わり目：隣の格子で形が違えば二分して探す。1つの格子の間に変わり目が2つ以上あっても、二分の途中で分かれれば全部見つける
  const cuts = [{ pos: U0, ia: [], ib: [] }], wcut = 2.5e-7 * B; let fcLines = 0;
  //   二分の途中の線では、両側の線の区間の真ん中も標本にする（端に向かって細くなる部分を追いかけて、端を見失わないように）
  const findCuts = (a, ia, b, ib, d) => {
    // 形だけを求めるときは、形の判定に要る幅（wmin の 1/8）まで（v0.54.0。立体の端の近くの小さな断面で、変わり目が揺れて二分が
    //   止まらず、1回に 20 秒かかった。III-INT-535）
    //   安全弁（v0.54.0）：1 回の断面積で、変わり目を探す線は FC_MAX 本まで。超えたらその場の真ん中で切る（探す幅よりずっと細い輪で、
    //   線ごとに見つかったり見つからなかったりして変わり目が増え続け、1 回に 22 万本・19 秒かかった。ふつうの立体では多くて 7542 本）
    if (b - a <= (shapeOnly ? wcut : 1e-14 * (1 + Math.abs(a))) || d > 60 || fcLines >= FC_MAX) { cuts.push({ pos: (a + b) / 2, ia, ib }); return; }
    fcLines++;
    const m = (a + b) / 2, im = line(m, mids(ia).concat(mids(ib))), sm = sigOf(im);
    if (sm !== sigOf(ia)) findCuts(a, ia, m, im, d + 1);
    if (sm !== sigOf(ib)) findCuts(m, im, b, ib, d + 1);
  };
  for (let k = 1; k <= NG; k++) if (sig[k] !== sig[k - 1]) findCuts(us[k - 1], ivs[k - 1], us[k], ivs[k], 0);
  cuts.push({ pos: U1, ia: [], ib: [] });
  // 断面の形（体積で t を切る所を探すため）：u の部分ごとの、両端で効いている条件の並び。とても細い部分（幅が範囲の 1e-6 未満）は入れず、
  //   続けて同じものは1つにまとめる（細い部分が見つかったり見落としたりで、形の判定が揺れないように）
  const wmin = 2e-6 * B, keys = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    if (cuts[k + 1].pos - cuts[k].pos < wmin) continue;
    const sg = keyOf(cuts[k].ib);
    // 間の空の部分も形に入れる（v0.54.0）：v0.53.1 までは空の部分を飛ばしたので、「2 つに分かれた断面」と「1 つの断面」が同じ形になり、
    //   その境の折れ目で切らなかった（例：四角錐から円柱をくり抜いた立体を x 軸で切ると t = ±1。S(t) は √ の形に折れ、相対誤差 2.7e-4 が出た）
    if (sg === '') { if (keys.length && keys[keys.length - 1] !== '') keys.push(''); }
    else if (keys[keys.length - 1] !== sg) keys.push(sg);
  }
  while (keys.length && keys[keys.length - 1] === '') keys.pop();
  const shape = keys.join('/');
  if (shapeOnly) return { value: ivs.some(iv => iv.length) || cuts.some(q => q.ia.length || q.ib.length) ? 1 : 0, est: 0, pieces: cuts.length - 1, touches, shape };
  let value = 0, diff = 0, f = null, adLines = 0;
  // 各部分を適応的に：Gauss–Kronrod 15 点（cos の置き換え）で、部分全体の値と半分ずつの和の差が幅に比べて大きければ二分する
  //   （端の近くの急な形に寄せる）。深さ 10 まで。v0.51.0 で 12 点と 24 点の比べ方から替えた（12 点の側の誤差が大きく、必要以上に
  //   二分していた。体積の t の積分と同じ理由）
  const K = (a, b) => gkCos(f, a, b).k;
  const adapt = (a, b, whole, d) => {
    const m = (a + b) / 2, l = K(a, m), r = K(m, b), e = Math.abs(l + r - whole);
    //   安全弁（v0.54.0）：1 回の断面積で積分に使う線は AD_MAX 本まで。超えたらそれ以上二分しない（探す幅よりずっと細い輪で、線ごとに
    //   見つかったり見つからなかったりして差が小さくならず、1 回に 22 万本・17 秒かかった。ふつうの立体では多くて 9440 本）
    if (e > 1e-11 * (b - a) * (1 + 2 * B) && d < 10 && adLines < AD_MAX) { adapt(a, m, l, d + 1); adapt(m, b, r, d + 1); return; }
    value += l + r; diff += e;
  };
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a = cuts[k].pos, b = cuts[k + 1].pos;
    if (b - a < 1e-13) continue;
    // 両側の変わり目のすぐ内側の線がどちらも空の部分は、形が変わらないので空（積まない）。変わり目の無い部分（端）は片側だけで見る
    const leftEmpty = k === 0 ? null : sigOf(cuts[k].ib) === '', rightEmpty = k + 2 === cuts.length ? null : sigOf(cuts[k + 1].ia) === '';
    if ((leftEmpty !== false && rightEmpty !== false) && (leftEmpty || rightEmpty)) continue;
    // この部分の中の線の標本：両端の変わり目のすぐ内側の線の区間と、部分の中の格子の線の区間の真ん中
    const hp = mids(cuts[k].ib).concat(mids(cuts[k + 1].ia));
    for (let j = 0; j <= NG; j++) if (us[j] > a && us[j] < b) hp.push(...mids(ivs[j]));
    f = (u) => { adLines++; return lenOf(line(u, hp)); };
    adapt(a, b, K(a, b), 0);
  }
  // 見積もり：2つの値の差の 2 倍 ＋ 根の求め方の許し（相対 1e-12。区間の端は 1e-14 まで詰めている）。上限の保証ではない（〔実験〕で確かめる）
  return { value, est: 2 * diff + 1e-12 * (1 + Math.abs(value)), pieces: cuts.length - 1, touches, shape };
}

// ---------------------------------------------------------------------------------------------
// 合わせた結果（承認済みの出し方）
//   status：'ok'（A の値が B の範囲の中）／'refined'（細かくして範囲の中に入った）／'range-only'（値は出さず範囲だけ）
//   食い違いの調べ方（2つ）：A の値が B の範囲の外／B の区画の中心で「中」の点を、A の線の区間が含まない（細い部分の見落とし）
//   deadline（v0.53.0）：performance.now() の時刻。過ぎたら値は出さず、方法 B の範囲だけを返す（status 'range-only'・reason 'budget'）
//   安全弁（v0.57.0）：方法 B の区画が SA_LEAVES を超える・方法 A の標本のヒントが SEED_MAX を超えるときも、値は出さず範囲だけ（reason 'size'）。
//     軸の向きの 42 立体×3 軸×41 点で、区画は最大 51,948（III-INT-202）・ヒントは最大 42（solid_links の体積の計算では 144）なので、どちらにも当たらない。opts.leavesMax・seedMax はテスト用
export const SA_LEAVES = 200000, SEED_MAX = 20000;
export function sectionArea(sol, c, t, opts = {}) {
  const fallback = (reason) => { const b = areaBounds(sol, c, [t, t], { box: opts.box || DEFAULT_BOX, depth: 8 }); return { value: null, est: null, lo: b.lo, hi: b.hi, status: 'range-only', reason, touches: b.touches }; };
  if (opts.deadline === undefined || DL !== Infinity) {
    try { return sectionArea_(sol, c, t, opts); } catch (e) { if (e !== TOO_MANY) throw e; return fallback('size'); }
  }
  DL = opts.deadline;
  try { return sectionArea_(sol, c, t, opts); }
  catch (e) {
    if (e !== OVER_TIME && e !== TOO_MANY) throw e;
    DL = Infinity;
    return fallback(e === OVER_TIME ? 'budget' : 'size');
  } finally { DL = Infinity; }
}
function sectionArea_(sol, c, t, opts) {
  const box = opts.box || DEFAULT_BOX;
  const b = areaBounds(sol, c, [t, t], { box, depth: opts.depth || 10, probes: true });
  const inRange = (v) => v >= b.lo - 1e-9 * (1 + b.hi) && v <= b.hi + 1e-9 * (1 + b.hi);
  if (b.leaves.length > (opts.leavesMax ?? SA_LEAVES)) throw TOO_MANY;
  const extraU = b.candU, cells = b.leaves;
  let a = areaValue(sol, c, t, { box, extraU, cells, seedMax: opts.seedMax ?? SEED_MAX });
  let missed = probesMissed(sol, c, t, b.probes, box, 96);
  let status = 'ok';
  if (!inRange(a.value) || missed) {
    a = areaValue(sol, c, t, { box, NV: 768, NU: 768, extraU, cells, seedMax: opts.seedMax ?? SEED_MAX });
    missed = probesMissed(sol, c, t, b.probes, box, 768);
    status = inRange(a.value) && !missed ? 'refined' : 'range-only';
  }
  return { value: status === 'range-only' ? null : a.value, est: status === 'range-only' ? null : a.est, lo: b.lo, hi: b.hi, status, touches: a.touches || b.touches, probes: b.probes.length, missed };
}
export const KINK_MAX = 24;          // 形の変わり目で切る数の上限（超えたら切らずに、今までどおり二分だけで積む）
export const KINK_EVALS = 400;       // 変わり目を探すのに使ってよい S(t) の回数（超えたら同じく切らない）
// 体積：値は S(t)（方法 A）の t についての積分。範囲は t を 64 枚に切り、各枚で t を区間にした 4分木の範囲の和
//   v0.51.0：(1) t は立体を囲む箱（solidBounds。外側の箱）の中だけを調べる。(2) S > 0 の境目に加えて、断面の形（areaValue の shape）が
//   変わる t でも切る（S(t) の折れ目。例：球と円柱の z = √3、3つの円柱の t = ±1/√2）。二分は幅が範囲の 1e-9 まで。
//   (3) 各部分を Gauss–Kronrod 15 点で。全体と半分ずつの和の差が 1e-9·max(1, |値|) より大きければ二分する（深さ 6 まで）
export function volume(sol, c, opts = {}) {
  const box = opts.box || DEFAULT_BOX, B = box;
  let value = 0, est = 0, evals = 0, keyEvals = 0, touches = false, kinkEvals = 0;
  const NG = opts.grid || 40;   // 断面の格子の本数（窓の中。v0.50.0 までは [−B, B] に 64 本）
  // 終わりの時刻は、立体を囲む箱を求める前に決める（v0.53.0。箱にかかる時間も上限に含める）
  const maxEvals = opts.maxEvals ?? 3000, deadline = opts.deadline ?? (now() + (opts.maxMs ?? 90000));
  const DL0 = DL; DL = Math.min(DL, deadline);
  let sb;
  try { sb = solidBounds(sol, { box }); } finally { DL = DL0; }
  if (sb.touches) touches = true;
  // 範囲（方法 B）：t の枚は立体を囲む箱の t の範囲の中だけ（外は点が無いと区間演算で言えているので 0）
  const range = (t0, t1) => {
    const NS = opts.slabs || 64; let lo = 0, hi = 0;
    for (let k = 0; k < NS; k++) {
      const a = t0 + (t1 - t0) * k / NS, b = t0 + (t1 - t0) * (k + 1) / NS;
      const r = areaBounds(sol, c, [a, b], { box, depth: opts.depth || 8 });
      lo += r.lo * (b - a); hi += r.hi * (b - a);
      if (r.touches) touches = true;
    }
    return { lo, hi };
  };
  if (!sb.bb) return { value: 0, est: 0, lo: 0, hi: 0, status: 'ok', touches: false, evals: 0, kinks: 0 };
  const [T0, T1] = sb.bb[c], span = Math.max(T1 - T0, 1e-9);
  // 断面の格子を置く窓：立体を囲む箱の u・v の範囲を、両側へ幅の 2%（と 1e-6）広げたもの（端は立体の外）
  //   ただし計算の範囲 [−B, B] の外には出さない（範囲からはみ出す立体では、範囲の中の部分だけを数える。端の線は「端に触れる」になる）
  const win = PA[c].map(i => { const [a, b] = sb.bb[i], m = 0.02 * (b - a) + 1e-6; return [Math.max(-B, a - m), Math.min(B, b + m)]; });
  // 安全弁（v0.52.0）：S(t) を求める回数（軽い計算も含む）と、終わりの時刻に上限。超えたら値の計算をやめ、範囲だけを返す
  //   （status 'range-only'・reason 'budget'）。とても細い断面ばかりの立体で、計算が終わらないことがあったため。
  //   maxEvals：既定 3000。deadline：performance.now() の時刻（既定は始めてから maxMs = 90 秒）
  //   v0.53.0：1回の S(t) の計算の途中でも時刻を確かめる（DL）。値の計算をやめたあとの範囲（方法 B）は時刻を見ない
  const BUDGET = { budget: true };
  const spend = () => { if (evals + keyEvals >= maxEvals || now() > deadline) throw BUDGET; };
  let budgetHit = false, nCuts = 0, kinkFb = false;
  DL = Math.min(DL, deadline);
  try {
  // S(t)：方法 B（深さ 7）の区画を u の格子に足した方法 A。値が 0 なのに範囲の上が正・値が範囲の外のときは sectionArea で求め直し、
  //   それでも値が出ないか 0 のままなら、見落としたかもしれない分（gap）を誤差の見積もりに足す。shape は断面の形
  const memo = new Map();
  const S = (t) => {
    if (memo.has(t)) return memo.get(t);
    spend();
    evals++;
    const pb = areaBounds(sol, c, [t, t], { box, depth: 7, probes: true });
    const tolr = 1e-9 * (1 + pb.hi), bad = (v) => (v === 0 && pb.hi > 0) || v < pb.lo - tolr || v > pb.hi + tolr;
    let r = areaValue(sol, c, t, { box, NV: NG, NU: NG, cells: pb.leaves, win }), gap = 0;
    // 見つからない（値 0 なのに範囲の上が正）・範囲の外のときは、方法 B の区画の u も格子に足してもう一度（v0.50.0 と同じ。小さな断面のため）
    if (bad(r.value)) r = areaValue(sol, c, t, { box, NV: NG, NU: NG, extraU: pb.candU, cells: pb.leaves, win });
    const shape = r.value > 0 ? r.shape : '';
    if (r.touches || pb.touches) touches = true;
    if (bad(r.value)) {
      const s2 = sectionArea(sol, c, t, { box });
      if (s2.value === null) r = { value: (s2.lo + s2.hi) / 2 }, gap = (s2.hi - s2.lo) / 2;
      else { r = { value: s2.value }; gap = s2.value === 0 ? s2.hi : 0; }
    }
    const out = { value: r.value, gap, shape };
    memo.set(t, out);
    return out;
  };
  // 切る所を探すための軽い S：値は求めず、断面があるか（value 1/0）と形（shape）だけ。求め直し（sectionArea）もしない
  const kmemo = new Map();
  const Sk = (t) => {
    if (memo.has(t) && kmemo.has(t)) { const m = memo.get(t); return { value: m.value > 0 ? 1 : 0, shape: m.shape, sure0: kmemo.get(t).sure0 }; }
    if (kmemo.has(t)) return kmemo.get(t);
    spend();
    keyEvals++;
    const pb = areaBounds(sol, c, [t, t], { box, depth: 7, probes: true });
    let r = areaValue(sol, c, t, { box, NV: NG, NU: NG, cells: pb.leaves, win, shapeOnly: true });
    if (r.value === 0 && pb.hi > 0) r = areaValue(sol, c, t, { box, NV: NG, NU: NG, extraU: pb.candU, cells: pb.leaves, win, shapeOnly: true });
    if (r.touches || pb.touches) touches = true;
    const out = { value: r.value, shape: r.value > 0 ? r.shape : '', sure0: pb.hi === 0 };   // sure0：方法 B で空と言える
    kmemo.set(t, out);
    return out;
  };
  // 箱の t の範囲（少し広げた）を 64 等分して、S > 0 の境目と形の変わり目を探す
  const NT = 64, a0 = Math.max(-B, T0 - 0.01 * span), b0 = Math.min(B, T1 + 0.01 * span), ts = [], st = [];
  for (let k = 0; k <= NT; k++) { const t = a0 + (b0 - a0) * k / NT; ts.push(t); st.push(Sk(t)); }
  // 両側に S > 0 の点がある「0 の並び」のうち、方法 B で空と言えない点を含むものは、小さな断面を見落としただけとみなして S > 0 に数える
  //   （切らない。切ると、cos の置き換えで部分の端に集まる節点が小さな断面の所ばかりを調べ、求め直しが続いて遅く不正確になる。
  //   例：z ≤ sin(40x)。立体の外側の端（両側に正の点が無い）はそのまま切る）
  const pos = st.map(q => q.value > 0);
  for (let i = 1; i < NT; i++) {
    if (pos[i] || !pos[i - 1]) continue;
    let j = i; while (j <= NT && !pos[j]) j++;
    if (j <= NT && st.slice(i, j).some(q => !q.sure0)) for (let k = i; k < j; k++) pos[k] = true;
    i = j;
  }
  // 二分の幅：形の変わり目は幅の 1e-9（S は続いていることが多く、ずれの影響は2次）。S > 0 の境目は 1e-12（S が跳ぶことがあり、ずれ × 跳びが誤差になる）
  const W = 1e-9 * span, WE = 1e-12 * span;
  const cuts = [];
  for (let k = 1; k <= NT; k++) {
    if (pos[k] === pos[k - 1]) continue;
    let a = ts[k - 1], b = ts[k]; const pa = pos[k - 1];
    while (b - a > WE) { const m = (a + b) / 2; if ((Sk(m).value > 0) === pa) a = m; else b = m; }
    cuts.push((a + b) / 2);
  }
  // 形の変わり目（両側とも S > 0 の所）。安全弁：探すのに使う S(t) の回数と、切る数に上限
  const kinks = []; let kinkOver = false;
  const kinkMax = opts.kinkMax ?? KINK_MAX, kinkBudget = opts.kinkEvals ?? KINK_EVALS;
  const findK = (a, ka, b, kb) => {
    if (kinkOver) return;
    if (b - a <= W) { kinks.push((a + b) / 2); if (kinks.length > kinkMax) kinkOver = true; return; }
    const before = keyEvals, m = (a + b) / 2, sm = Sk(m), km = sm.value > 0 ? sm.shape : '';
    kinkEvals += keyEvals - before; if (kinkEvals > kinkBudget) { kinkOver = true; return; }
    if (km === '') return;   // 間に S = 0 の所（S > 0 の境目として別に切る）
    if (km !== ka) findK(a, ka, m, km);
    if (km !== kb) findK(m, km, b, kb);
  };
  for (let k = 1; k <= NT; k++) {
    const ka = st[k - 1].value > 0 ? st[k - 1].shape : '', kb = st[k].value > 0 ? st[k].shape : '';
    if (ka !== '' && kb !== '' && ka !== kb) findK(ts[k - 1], ka, ts[k], kb);
  }
  // 1e-4·幅より近い変わり目は1つにまとめる（例：3つの円柱の t = 0 では、真ん中の細い部分が判定の幅を出入りして、0 の両側に2つ出る）
  if (!kinkOver) {
    kinks.sort((x, y) => x - y);
    const merged = [];
    for (const q of kinks) { if (merged.length && q - merged[merged.length - 1].hi < 1e-4 * span) merged[merged.length - 1].hi = q; else merged.push({ lo: q, hi: q }); }
    cuts.push(...merged.map(m => (m.lo + m.hi) / 2));
  }
  const edges = [a0, ...cuts.sort((x, y) => x - y), b0];
  nCuts = cuts.length; kinkFb = kinkOver;
  if (opts.debug) opts.debug.edges = edges.slice();
  // 各部分を Gauss–Kronrod 15 点で。誤差は「部分全体の 15 点」と「半分ずつの 15 点の和」の差で見る（15 点と 7 点の差は、
  //   cos の置き換えのもとで 7 点の側の誤差が大きく、15 点の値の誤差を大きく見積もりすぎるため：試作で、球の S(t) で 15 点は 1e-15 まで
  //   合っているのに 15 点と 7 点の差は 5e-6 だった）。差が 1e-9·max(1, |値|) を超えたら半分ずつ同じように調べる（深さ 6 まで）
  const tol = opts.tol || 1e-9;
  const K = (a, b) => gkCos((t) => S(t).value, a, b).k;
  //   求め直しても値が出なかった点（gap > 0：範囲の真ん中を値にしている）があると、差はその揺れより小さくならない。
  //   差が gap の 2 倍以下なら、細かくしても良くならないので二分しない（その分は gap として誤差の見積もりに入れる）。深さ 6 まで
  const rec = (a, b, whole, d) => {
    const m = (a + b) / 2, l = K(a, m), r = K(m, b), diff = Math.abs(l + r - whole);
    const gp = gkCos((t) => S(t).gap, a, m).k + gkCos((t) => S(t).gap, m, b).k;
    if (diff > tol * Math.max(1, Math.abs(l + r)) && diff > 2 * gp && d < 6) { rec(a, m, l, d + 1); rec(m, b, r, d + 1); return; }
    value += l + r; est += diff + gp;
    if (opts.debug) opts.debug.push({ a, b, d, v: l + r, diff });
  };
  // 空の部分は積まない。空と言うのは、中の調べた点（64 等分の点）と 1/4・1/2・3/4 の点の S がどれも 0 のとき
  //   （1点だけで決めると、断面が1点でだけ消える所（例：z ≤ sin(8x) の sin = −1）をまたぐ部分を落とす）
  const emptyPiece = (a, b) => ts.every((t, k) => !(t > a && t < b) || !pos[k]) && [0.25, 0.5, 0.75].every(f => Sk(a + (b - a) * f).value <= 0);
  for (let k = 0; k + 1 < edges.length; k++) {
    const a = edges[k], b = edges[k + 1];
    if (b - a <= 0 || emptyPiece(a, b)) continue;
    rec(a, b, K(a, b), 0);
  }
  } catch (e) { if (e !== BUDGET && e !== OVER_TIME) throw e; budgetHit = true; } finally { DL = DL0; }
  const { lo, hi } = range(T0, T1);
  if (budgetHit) return { value: null, est: null, lo, hi, status: 'range-only', reason: 'budget', touches, evals, keyEvals, cuts: nCuts, kinkFallback: kinkFb };
  est += 1e-12 * (1 + Math.abs(value));
  const inRange = value >= lo - 1e-9 * (1 + hi) && value <= hi + 1e-9 * (1 + hi);
  return { value: inRange ? value : null, est: inRange ? est : null, lo, hi, status: inRange ? 'ok' : 'range-only', reason: inRange ? null : 'out-of-range', touches, evals, keyEvals, cuts: nCuts, kinkFallback: kinkFb };
}

// ---------------------------------------------------------------------------------------------
// 画面のための形（P2b）。表示に使うだけで、面積・体積の値には使わない
// 立体の外接する箱（区間演算の 8分木で「全部が外」でない区画を集める。外側に広め＝必ず立体を含む）。立体が空なら null
export const SB_NODES = 200000;     // 深さ優先で調べる箱の数の上限（1つの面ごと）
export const SB_BEST = 200000;      // 上限を超えたあと、最良優先で調べる箱の数の上限
//   coarse（v0.55.0）：8 分木の粗い箱だけ（面ごとに詰めない）。文字の定数のスライダーを動かしている間に使う（34 件で最大 54 ms）
export function solidBounds(sol, { box = DEFAULT_BOX, depth = 6, coarse = false } = {}) {
  const B = box, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let touches = false, any = false;
  const rec = (x0, x1, y0, y1, z0, z1, d) => {
    const env = { x: [x0, x1], y: [y0, y1], z: [z0, z1] };
    let allIn = true;
    for (const cd of sol.conds) { const r = cd.iv(env); if (r[1] < 0) return; if (!(r[0] >= 0)) allIn = false; }
    if (!allIn && d < depth) {
      const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, zm = (z0 + z1) / 2;
      for (const [a, b] of [[x0, xm], [xm, x1]]) for (const [c, e] of [[y0, ym], [ym, y1]]) for (const [f, g] of [[z0, zm], [zm, z1]]) rec(a, b, c, e, f, g, d + 1);
      return;
    }
    any = true;
    const L = [x0, y0, z0], H = [x1, y1, z1];
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], L[k]); hi[k] = Math.max(hi[k], H[k]); if (L[k] <= -B || H[k] >= B) touches = true; }
  };
  rec(-B, B, -B, B, -B, B, 0);
  if (!any) return { bb: null, touches: false };
  if (coarse) return { bb: [0, 1, 2].map(k => [lo[k], hi[k]]), touches, coarse: true };
  // 面ごとに詰める（分枝限定法）：その向きで最も外の「点があるかもしれない」箱を、深さ depth+10 まで細かく分けて探す。
  //   区間演算で「点が無い」と言えた箱だけを捨てるので、詰めたあとも外側の箱であることは変わらない（v0.50.0。前は葉の大きさ 2B/2^depth の粗さ）
  //   v0.53.0：区間演算が粗い式（例：(x(x−2)²)² の形）で箱の数が増え、1つの面に 40 秒以上かかることがあったため、
  //   深さ優先で調べる箱を SB_NODES までにする。超えた面だけ、最良優先（その向きで最も外の箱から）で調べ直す。最良優先は、
  //   途中でやめても「今いちばん外の候補の端」が外側の端になる（残りの点はすべて候補の箱の中にある）。それも SB_BEST を超えたらそこでやめる。
  //   上限に当たらない面は v0.52.0 と同じ結果。volume の終わりの時刻（DL）を過ぎたときも、同じようにそこでやめる
  const DMAX = depth + 10;
  const side = (k, dir) => {   // dir = −1：最小、+1：最大
    let best = dir < 0 ? Infinity : -Infinity, nodes = 0, over = false;
    const better = (v) => (dir < 0 ? v < best : v > best);
    const go = (L, H, d) => {
      if (over) return;
      if (++nodes > SB_NODES || ((nodes & 1023) === 0 && DL !== Infinity && now() > DL)) { over = true; return; }
      const edge = dir < 0 ? L[k] : H[k];
      if (!better(edge)) return;
      // 今の最良より外の部分だけを調べる（内側は、もう答えを変えない）。外の部分に点が無いと言えれば、この箱ごと捨てる
      if (dir < 0 && H[k] > best) { H = H.slice(); H[k] = best; }
      if (dir > 0 && L[k] < best) { L = L.slice(); L[k] = best; }
      const env = { x: [L[0], H[0]], y: [L[1], H[1]], z: [L[2], H[2]] };
      let allIn = true;
      for (const cd of sol.conds) { const r = cd.iv(env); if (r[1] < 0) return; if (!(r[0] >= 0)) allIn = false; }
      if (allIn || d >= DMAX) { best = edge; return; }
      const M = [0, 1, 2].map(i => (L[i] + H[i]) / 2), kids = [];
      for (let m = 0; m < 8; m++) { const l = [0, 1, 2].map(i => ((m >> i) & 1 ? M[i] : L[i])), h = [0, 1, 2].map(i => ((m >> i) & 1 ? H[i] : M[i])); kids.push([l, h]); }
      kids.sort((a, b) => (dir < 0 ? a[0][k] - b[0][k] : b[1][k] - a[1][k]));   // 外側の子から
      for (const [l, h] of kids) go(l, h, d + 1);
    };
    go([-B, -B, -B], [B, B, B], 0);
    return over ? bestFirst(k, dir) : best;
  };
  // 最良優先（2分ヒープ。鍵はその向きでの箱の端）。最初に取り出した「全部が中」か深さ DMAX の箱の端が答え
  const bestFirst = (k, dir) => {
    const key = (L, H) => (dir < 0 ? L[k] : -H[k]), heap = [];
    const push = (n) => { heap.push(n); let i = heap.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j].key <= n.key) break; heap[i] = heap[j]; i = j; } heap[i] = n; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; const km = (x) => (x === i ? last.key : heap[x].key); if (l < heap.length && heap[l].key < km(m)) m = l; if (r < heap.length && heap[r].key < km(m)) m = r; if (m === i) break; heap[i] = heap[m]; i = m; } heap[i] = last; } return top; };
    push({ L: [-B, -B, -B], H: [B, B, B], d: 0, key: key([-B, -B, -B], [B, B, B]) });
    for (let n = 0; heap.length; n++) {
      const { L, H, d } = pop(), edge = dir < 0 ? L[k] : H[k];
      if (n >= SB_BEST || ((n & 1023) === 0 && DL !== Infinity && now() > DL)) return edge;   // 打ち切り（数・時刻）：残りの候補はすべてこの端より内側
      const env = { x: [L[0], H[0]], y: [L[1], H[1]], z: [L[2], H[2]] };
      let out = false, allIn = true;
      for (const cd of sol.conds) { const r = cd.iv(env); if (r[1] < 0) { out = true; break; } if (!(r[0] >= 0)) allIn = false; }
      if (out) continue;
      if (allIn || d >= DMAX) return edge;
      const M = [0, 1, 2].map(i => (L[i] + H[i]) / 2);
      for (let m = 0; m < 8; m++) { const l = [0, 1, 2].map(i => ((m >> i) & 1 ? M[i] : L[i])), h = [0, 1, 2].map(i => ((m >> i) & 1 ? H[i] : M[i])); push({ L: l, H: h, d: d + 1, key: key(l, h) }); }
    }
    return dir < 0 ? Infinity : -Infinity;   // 候補が無い（この向きには点が無い）
  };
  const bb = [0, 1, 2].map(k => [Math.max(lo[k], side(k, -1)), Math.min(hi[k], side(k, 1))]);
  return { bb, touches };
}
// 断面の境界の線（マーチングスクエア → つなげた折れ線）。uR・vR は調べる範囲、N は格子の数
//   返り値：{ loops:[[[u,v]…]…]（閉じた線は最初と最後が同じ点）, cells:[[u0,v0,u1,v1]…]（4隅とも中の格子。塗りの目安）}
export function contours(sol, c, t, uR, vR, N = 96) {
  const [ui, vi] = PA[c], p = { x: 0, y: 0, z: 0 };
  p[AX[c]] = t;
  const m = (u, v) => { p[AX[ui]] = u; p[AX[vi]] = v; let b = Infinity; for (const cd of sol.conds) { const g = cd.f(p); if (!(g >= b)) b = g; } return Number.isNaN(b) ? -1 : b; };
  const U = (i) => uR[0] + (uR[1] - uR[0]) * i / N, V = (j) => vR[0] + (vR[1] - vR[0]) * j / N;
  const f = []; for (let j = 0; j <= N; j++) { const row = new Float64Array(N + 1); for (let i = 0; i <= N; i++) row[i] = m(U(i), V(j)); f.push(row); }
  const segs = [];
  const ept = (i0, j0, i1, j1) => { const a = f[j0][i0], b = f[j1][i1], s = a / (a - b); return [U(i0) + (U(i1) - U(i0)) * s, V(j0) + (V(j1) - V(j0)) * s, `${Math.min(i0, i1)},${Math.min(j0, j1)},${i0 === i1 ? 'v' : 'h'}`]; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = [f[j][i] >= 0, f[j][i + 1] >= 0, f[j + 1][i + 1] >= 0, f[j + 1][i] >= 0];
    const E = [[i, j, i + 1, j], [i + 1, j, i + 1, j + 1], [i + 1, j + 1, i, j + 1], [i, j + 1, i, j]];
    const cut = []; for (let e = 0; e < 4; e++) { const a = e, b = (e + 1) % 4; if (q[a] !== q[b]) cut.push(e); }
    if (cut.length === 2) segs.push([ept(...E[cut[0]]), ept(...E[cut[1]])]);
    else if (cut.length === 4) {   // 鞍：中心の値で分け方を決める
      const ctr = m((U(i) + U(i + 1)) / 2, (V(j) + V(j + 1)) / 2) >= 0;
      const pairs = ctr === q[0] ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]];
      for (const [x, y] of pairs) segs.push([ept(...E[cut[x]]), ept(...E[cut[y]])]);
    }
  }
  // 辺の上の点（格子の辺の名前）でつなぐ
  const adj = new Map();
  segs.forEach((s, k) => { for (const e of [0, 1]) { const key = s[e][2]; if (!adj.has(key)) adj.set(key, []); adj.get(key).push(k); } });
  const used = new Uint8Array(segs.length), loops = [];
  for (let k = 0; k < segs.length; k++) {
    if (used[k]) continue;
    used[k] = 1;
    const line = [segs[k][0], segs[k][1]];
    for (const dir of [1, 0]) {   // 後ろへ、次に前へ伸ばす
      for (;;) {
        const endPt = dir ? line[line.length - 1] : line[0];
        const nx = (adj.get(endPt[2]) || []).find(x => !used[x]);
        if (nx === undefined) break;
        used[nx] = 1;
        const s = segs[nx], other = s[0][2] === endPt[2] ? s[1] : s[0];
        if (dir) line.push(other); else line.unshift(other);
      }
    }
    loops.push(line.map(q => [q[0], q[1]]));
  }
  return { loops };
}

// ---------------------------------------------------------------------------------------------
// 斜めの平面（v0.57.0・P4b-1）：法線 n（整数 3 つ）の平面 n̂·p = t で切る。新しい座標 (u, v, t) = (U·p, V·p, n̂·p)
//   （U・V・n̂ は直交する単位ベクトル）。tiltSolid は、この座標で読み直した立体（sectionArea・contours・solidBounds に c = 2 で渡す）。
//   計算の範囲：元の範囲 [−B, B]³ を斜めに見ると |u|, |v|, |t| ≤ √3·B に入るので、範囲は tiltBox(B) = √3·B·1.02（切り上げ）とし、
//   元の立方体 [−B, B]³ の条件も加える（元の範囲の外を数えないため。軸の向きの計算と同じ立体になる）。
//   区間演算：新しい座標の箱を、元の座標の箱（その像を囲む、外へ丸めた箱）に移して元の式で計算する。点は元の座標へ移して計算する。
//   体積は向きによらない（回転で変わらない）ので、体積は軸の向き（x・y・z）の計算を使う（P4b-0 の承認。斜めでは積分しない）
export const TILT_MAX = 9;           // 法線の成分は −9〜9 の整数（全部 0 は不可）
export function tiltNormal(nv) {
  if (!Array.isArray(nv) || nv.length !== 3) return null;
  const n = nv.map(Number);
  if (!n.every(k => Number.isInteger(k) && Math.abs(k) <= TILT_MAX) || n.every(k => k === 0)) return null;
  return n.map(k => k + 0);   // −0 → 0
}
export function tiltFrame(nv) {
  const n = tiltNormal(nv); if (!n) return null;
  const nrm = (v) => { const l = Math.hypot(...v); return v.map(x => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const N = nrm(n), seed = Math.abs(N[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], U = nrm(cross(seed, N)), V = cross(N, U);
  return { n, len: Math.hypot(...n), N, U, V, E: [U, V, N] };
}
export const tiltBox = (B) => Math.ceil(Math.sqrt(3) * B * 1.02 * 1000) / 1000;
export function tiltSolid(sol, nv, B) {
  const F = tiltFrame(nv);
  if (!F || !sol || !sol.ok) return null;
  const [U, V, N] = F.E;
  // 点：元の座標へ（同じ点を続けて調べるので、最後の点の結果を使い回す。条件ごとに作り直さない）
  let px = NaN, py = NaN, pz = NaN, po = null;
  const toOrig = (p) => {
    if (p.x === px && p.y === py && p.z === pz) return po;
    px = p.x; py = p.y; pz = p.z;
    return (po = { x: U[0] * px + V[0] * py + N[0] * pz, y: U[1] * px + V[1] * py + N[1] * pz, z: U[2] * px + V[2] * py + N[2] * pz });
  };
  // 区間：新しい座標の箱の像を囲む、元の座標の箱。各成分は Σ e·[a, b]（e ≥ 0 なら [e·a, e·b]、負なら [e·b, e·a]）。
  //   丸めの誤差（積 3 つと和 2 回）は 4·EPS·Σ|e|·max(|a|, |b|) 以下なので、その幅（と最小の正の数）だけ外へ広げる。
  //   同じ箱を条件ごとに続けて調べるので、最後の箱の結果を使い回す（箱の配列が同じもの）
  let ex = null, ey = null, ez = null, eo = null;
  const boxOrig = (env) => {
    if (env.x === ex && env.y === ey && env.z === ez) return eo;
    ex = env.x; ey = env.y; ez = env.z;
    const src = [ex, ey, ez], out = {};
    for (let k = 0; k < 3; k++) {
      let lo = 0, hi = 0, mag = 0;
      for (let i = 0; i < 3; i++) {
        const e = F.E[i][k], a = src[i][0], b = src[i][1];
        if (e >= 0) { lo += e * a; hi += e * b; } else { lo += e * b; hi += e * a; }
        mag += Math.abs(e) * Math.max(Math.abs(a), Math.abs(b));
      }
      const m = 4 * EPS * mag + 5e-324;
      out[AX[k]] = [lo - m, hi + m];
    }
    return (eo = out);
  };
  const wrap = (cd) => ({ ...cd, f: (p) => cd.f(toOrig(p)), iv: (env) => cd.iv(boxOrig(env)), br: cd.br.map(g => (p) => g(toOrig(p))) });
  // 元の立方体 |x|, |y|, |z| ≤ B（区間：B − |区間|）
  const cube = [0, 1, 2].map(k => ({
    br: [], src: `|${AX[k]}| <= ${B}`, f: (p) => B - Math.abs(p[AX[k]]),
    iv: (env) => { const a = env[AX[k]], m = Math.max(Math.abs(a[0]), Math.abs(a[1])), l = a[0] <= 0 && a[1] >= 0 ? 0 : Math.min(Math.abs(a[0]), Math.abs(a[1])); return I(B - m, B - l); },
  }));
  return { ...sol, conds: [...sol.conds, ...cube].map(wrap), tilt: { n: F.n, len: F.len, E: F.E, box: tiltBox(B), orig: B } };
}
