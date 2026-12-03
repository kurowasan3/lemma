// 立体の切断（空間の断面 P1）：BigInt の有理数。座標平面の断面の点・面積・S(t) の係数・積分を厳密に表す。
//   tests/solid_oracle.mjs の Q とはコードを共有しない（照合の相手を独立に保つ）
export const FILE_VERSION = '0.47.0';

const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
export class Fr {
  constructor(n, d = 1n) {
    if (typeof n !== 'bigint' || typeof d !== 'bigint') throw new TypeError('Fr：BigInt で');
    if (d === 0n) throw new RangeError('Fr：分母が0');
    if (d < 0n) { n = -n; d = -d; }
    const g = gcd(n, d) || 1n;
    this.n = n / g; this.d = d / g;
  }
  static int(k) { return new Fr(BigInt(k)); }
  static of(x) { return x instanceof Fr ? x : Fr.int(x); }
  add(o) { o = Fr.of(o); return new Fr(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { o = Fr.of(o); return new Fr(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { o = Fr.of(o); return new Fr(this.n * o.n, this.d * o.d); }
  div(o) { o = Fr.of(o); return new Fr(this.n * o.d, this.d * o.n); }
  neg() { return new Fr(-this.n, this.d); }
  abs() { return this.n < 0n ? this.neg() : this; }
  sign() { return this.n > 0n ? 1 : this.n < 0n ? -1 : 0; }
  cmp(o) { return this.sub(o).sign(); }
  eq(o) { return this.cmp(o) === 0; }
  isInt() { return this.d === 1n; }
  toNumber() { return Number(this.n) / Number(this.d); }
  // 10進で割り切れて、小数 maxDigits 桁までで書けるなら「−0.75」の形。書けなければ null
  toDecimal(maxDigits = 6) {
    let d = this.d, k = 0;
    while (d % 2n === 0n) { d /= 2n; k++; }
    let j = 0; while (d % 5n === 0n) { d /= 5n; j++; }
    if (d !== 1n) return null;
    const digits = Math.max(k, j);
    if (digits > maxDigits) return null;
    const scale = 10n ** BigInt(digits), n = this.n * scale / this.d, neg = n < 0n, a = neg ? -n : n;
    const ip = a / scale, fp = (a % scale).toString().padStart(digits, '0').replace(/0+$/, '');
    return (neg ? '−' : '') + ip + (fp ? '.' + fp : '');
  }
  // 画面に出す形：割り切れる小数ならその小数、そうでなければ分数と「≈小数」（例「1/3（≈0.3333）」）
  text() { const dec = this.toDecimal(); return dec !== null ? dec : `${this.toString()}（≈${+this.toNumber().toFixed(4)}）`; }
  // 表示：「−3/4」「2」（マイナスは U+2212）
  toString() { const s = this.d === 1n ? `${this.n < 0n ? -this.n : this.n}` : `${this.n < 0n ? -this.n : this.n}/${this.d}`; return (this.n < 0n ? '−' : '') + s; }
}
export const F0 = new Fr(0n), F1 = new Fr(1n);
// 10 進の文字列（「0.25」「−1.5」「3」）をそのままの有理数に。読めなければ null
export function frFromDecimal(str) {
  const m = String(str).trim().replace('−', '-').match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!m) return null;
  const frac = m[3] || '';
  const n = BigInt(m[2] + frac) * (m[1] ? -1n : 1n);
  return new Fr(n, 10n ** BigInt(frac.length));
}
// 小数4桁までで表せる float（スライダーの k/100・打ち込んだ「0.3333」など）は、その10進の値の有理数。表せなければ null
export function frFromShown(v) {
  if (!Number.isFinite(v)) return null;
  const r = Number(v.toFixed(4));
  if (r !== v) return null;
  return frFromDecimal(r.toFixed(4).replace(/0+$/, '').replace(/\.$/, ''));
}
// 2 進で正確な float（整数・2 のべきの分母）をそのまま有理数に
export function frFromDyadic(v) {
  if (Number.isInteger(v)) return Fr.int(v);
  let d = 1n, x = v;
  while (!Number.isInteger(x)) { x *= 2; d *= 2n; if (d > 1n << 60n) throw new RangeError('frFromDyadic：2 進で短く表せない'); }
  return new Fr(BigInt(x), d);
}
