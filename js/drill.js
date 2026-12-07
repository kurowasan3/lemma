// 計算トレーニング：テンプレートから問題をその場で作り、入力した答えを自動採点する
import { parse, toTeX } from './parser.js';
import { parseSpec, checkField } from './answer.js';
import { addDrillLog } from './store.js';

export const FILE_VERSION = '0.60.0';

// ---------------------------------------------------------------- 乱数・分数
// テンプレートの中の乱数は rand を通す。makeFromTemplate が種から作った乱数に差し替えるので、
// 同じテンプレート ID と種からは同じ問題ができる（v0.59.0）。テンプレートの中で Math.random を直接呼ばないこと。
let rand = () => Math.random();
// 種（32ビットの整数）→ [0,1) の乱数（mulberry32）
export function rngFrom(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const nz = (a, b) => { let v; do v = ri(a, b); while (v === 0); return v; };
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
function frac(n, d) { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return { n: n / g, d: d / g }; }
const fplain = (f) => f.d === 1 ? `${f.n}` : `${f.n}/${f.d}`;
const ftex = (f) => f.d === 1 ? `${f.n}` : `${f.n < 0 ? '-' : ''}\\dfrac{${Math.abs(f.n)}}{${f.d}}`;
const tex = (plain) => { try { return toTeX(parse(plain)); } catch { return plain; } };

// 係数つきの項（TeX）：c=1 は省略、-1 は - だけ
function term(c, body, first = false) {
  if (c === 0) return '';
  const sign = c < 0 ? '-' : first ? '' : '+';
  const a = Math.abs(c);
  return `${sign}${a === 1 && body ? '' : a}${body}`;
}
function poly(cs, v = 'x') { // 係数（高次から）→ TeX
  const n = cs.length - 1;
  let out = '', first = true;
  cs.forEach((c, i) => {
    const p = n - i;
    const body = p === 0 ? '' : p === 1 ? v : `${v}^{${p}}`;
    const t = term(c, body, first);
    if (t) { out += t; first = false; }
  });
  return out || '0';
}
const lin = (a, b, v = 'x') => poly([a, b], v); // ax+b
// 係数（高次から）→ 入力書式の展開形（例 x^3+6x^2-3x-10）。先頭を「(数)」で始めない（parseSpec が小問の番号「(1)」と読むため）
const pplain = (cs, v = 'x') => {
  const n = cs.length - 1;
  const out = cs.map((c, i) => {
    const p = n - i; if (c === 0) return '';
    const a = Math.abs(c), body = p === 0 ? '' : p === 1 ? v : `${v}^${p}`;
    return `${c < 0 ? '-' : '+'}${a === 1 && body ? '' : a}${body}`;
  }).join('').replace(/^\+/, '');
  return out || '0';
};

// ---------------------------------------------------------------- 問題テンプレート
// T(id, axes, sec, tech, gen)（v0.59.0。docs/calculation-improvement-plan.md 第5・8・12章）
//   id   ：「分野.名前」。一度出した ID は変えない・消さない（tests/golden/drill-ids.txt で守る）
//   axes ：難易度の5軸を 0〜3 の数字5つで「V T I P K」の順に書く
//          V 計算量・T 変形の複雑さ・I 発想・P 精度（誤りやすさ）・K 技巧性。作者の見積もり（記録で直す）
//   sec  ：目安の秒数（見積もり。記録で直す）
//   tech ：解法カード（content/techniques.json）の ID。req 必須・short 簡潔化・alt 別解・ext 発展
//   gen  ：() → { q: 問題の TeX, ask: 問い方, ans: 採点用の答え（入力書式）, a: 答えの TeX, form?: 'factor'|'expand' }
// 計算帯（基礎・標準・応用・発展）は axes から bandOf で求める（保存しない）。
const T = (id, axes, sec, tech, gen) => ({
  id, sec, tech, gen,
  axes: { V: +axes[0], T: +axes[1], I: +axes[2], P: +axes[3], K: +axes[4] },
});
const D = '\\dfrac{d}{dx}';
const GEN = {
  diff: [
    T('diff.xn-exp', '11010', 60, { req: [], short: [], alt: [], ext: [] },
      () => { const n = ri(1, 3), a = nz(-3, 3);
      return { q: `y=x^{${n}}e^{${a === 1 ? '' : a === -1 ? '-' : a}x}`.replace('x^{1}', 'x'), ask: '$y\'$ を求めよ',
        ans: `x^(${n - 1})*e^((${a})x)*(${n}+(${a})x)`, a: `${n === 1 ? '' : n === 2 ? 'x' : `x^{${n - 1}}`}e^{${a === 1 ? '' : a === -1 ? '-' : a}x}(${lin(a, n)})` }; }),
    T('diff.sin-cos-product', '10010', 60, { req: [], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), b = ri(1, 4);
      return { q: `y=\\sin ${a === 1 ? '' : a}x\\cos ${b === 1 ? '' : b}x`, ask: '$y\'$ を求めよ',
        ans: `${a}cos((${a})x)cos((${b})x)-(${b})sin((${a})x)sin((${b})x)`,
        a: `${a === 1 ? '' : a}\\cos ${a === 1 ? '' : a}x\\cos ${b === 1 ? '' : b}x-${b === 1 ? '' : b}\\sin ${a === 1 ? '' : a}x\\sin ${b === 1 ? '' : b}x` }; }),
    T('diff.log-quadratic', '00000', 30, { req: [], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 6);
      return { q: `y=\\log(x^2+${a})`, ask: '$y\'$ を求めよ', ans: `2x/(x^2+${a})`, a: `\\dfrac{2x}{x^2+${a}}` }; }),
    T('diff.quotient-linear', '10010', 60, { req: [], short: [], alt: [], ext: [] },
      () => { let a, b, c, d; do { a = nz(-4, 4); b = ri(-5, 5); c = ri(1, 4); d = nz(-5, 5); } while (a * d - b * c === 0);
      return { q: `y=\\dfrac{${lin(a, b)}}{${lin(c, d)}}`, ask: '$y\'$ を求めよ', ans: `${a * d - b * c}/((${c})x+(${d}))^2`, a: `\\dfrac{${a * d - b * c}}{(${lin(c, d)})^2}` }; }),
    T('diff.sqrt-quadratic', '10010', 45, { req: [], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), b = ri(1, 6);
      return { q: `y=\\sqrt{${a === 1 ? '' : a}x^2+${b}}`, ask: '$y\'$ を求めよ', ans: `${a}x/sqrt((${a})x^2+${b})`, a: `\\dfrac{${a === 1 ? '' : a}x}{\\sqrt{${a === 1 ? '' : a}x^2+${b}}}` }; }),
    T('diff.exp-sin', '11010', 60, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 3), b = ri(1, 4);
      const ea = a === 1 ? '' : a === -1 ? '-' : a, bb = b === 1 ? '' : b;
      return { q: `y=e^{${ea}x}\\sin ${bb}x`, ask: '$y\'$ を求めよ', ans: `e^((${a})x)*((${a})sin((${b})x)+(${b})cos((${b})x))`,
        a: `e^{${ea}x}(${term(a, `\\sin ${bb}x`, true)}${term(b, `\\cos ${bb}x`)})` }; }),
    T('diff.xn-log', '11000', 45, { req: [], short: [], alt: [], ext: [] },
      () => { const n = ri(1, 3);
      return { q: `y=${n === 1 ? 'x' : `x^{${n}}`}\\log x`, ask: '$y\'$ を求めよ', ans: `x^(${n - 1})*((${n})log(x)+1)`, a: `${n === 1 ? '' : n === 2 ? 'x' : `x^{${n - 1}}`}(${n === 1 ? '' : n}\\log x+1)` }; }),
    T('diff.power-chain', '00000', 30, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-4, 5), n = ri(2, 5);
      return { q: `y=(x^2${a > 0 ? '+' : ''}${a})^{${n}}`, ask: '$y\'$ を求めよ', ans: `${2 * n}x(x^2+(${a}))^(${n - 1})`, a: `${2 * n}x(x^2${a > 0 ? '+' : ''}${a})${n - 1 === 1 ? '' : `^{${n - 1}}`}` }; }),
    T('diff.tan', '00000', 20, { req: [], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), aa = a === 1 ? '' : a;
      return { q: `y=\\tan ${aa}x`, ask: '$y\'$ を求めよ', ans: `${a}/cos((${a})x)^2`, a: `\\dfrac{${a}}{\\cos^2 ${aa}x}` }; }),
    T('diff.reciprocal-quadratic', '00010', 30, { req: [], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 6);
      return { q: `y=\\dfrac{1}{x^2+${a}}`, ask: '$y\'$ を求めよ', ans: `-2x/(x^2+${a})^2`, a: `-\\dfrac{2x}{(x^2+${a})^2}` }; }),
  ],
  int: [
    T('int.quadratic-definite', '20020', 90, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 3), b = ri(-4, 4), c = ri(-5, 5); let p = ri(-2, 1), q = ri(p + 1, 3);
      // ∫_p^q (ax^2+bx+c) dx を分数で
      const N = 2 * a * (q ** 3 - p ** 3) + 3 * b * (q ** 2 - p ** 2) + 6 * c * (q - p), f = frac(N, 6);
      return { q: `\\displaystyle\\int_{${p}}^{${q}}(${poly([a, b, c])})\\,dx`, ask: '値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('int.one-sixth', '10112', 45, { req: [], short: [], alt: [], ext: [] },
      () => { const al = ri(-4, 2), be = ri(al + 1, 5), f = frac(-((be - al) ** 3), 6);
      return { q: `\\displaystyle\\int_{${al}}^{${be}}(${lin(1, -al)})(${lin(1, -be)})\\,dx`, ask: '値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('int.wallis-sin', '11112', 60, { req: [], short: [], alt: [], ext: ['parts'] },
      () => { const n = ri(2, 6);
      let num = 1, den = 1; for (let k = n - 1; k >= 1; k -= 2) num *= k; for (let k = n; k >= 1; k -= 2) den *= k;
      const f = frac(num, den), even = n % 2 === 0;
      return { q: `\\displaystyle\\int_0^{\\frac{\\pi}{2}}\\sin^{${n}}x\\,dx`, ask: '値を求めよ', ans: even ? `(${fplain(f)})*π/2` : fplain(f), a: even ? `\\dfrac{${f.n === 1 ? '' : f.n}\\pi}{${2 * f.d}}` : ftex(f) }; }),
    T('int.x-exp-definite', '21121', 90, { req: ['parts'], short: [], alt: [], ext: [] },
      () => { const a = pick([1, 2, 3, -1, -2]);
      return { q: `\\displaystyle\\int_0^1 xe^{${a === 1 ? '' : a === -1 ? '-' : a}x}\\,dx`, ask: '値を求めよ', ans: `(e^(${a})*(${a}-1)+1)/(${a})^2`,
        a: a === 1 ? '1' : tex(`(e^(${a})*(${a - 1})+1)/${a * a}`) }; }),
    T('int.xn-log-definite', '21111', 90, { req: ['parts'], short: [], alt: [], ext: [] },
      () => { const n = ri(0, 3);
      return { q: `\\displaystyle\\int_1^e ${n === 0 ? '' : n === 1 ? 'x' : `x^{${n}}`}\\log x\\,dx`, ask: '値を求めよ', ans: `(${n}*e^(${n + 1})+1)/${(n + 1) ** 2}`,
        a: n === 0 ? '1' : `\\dfrac{${n === 1 ? '' : n}e^{${n + 1}}+1}{${(n + 1) ** 2}}` }; }),
    T('int.classic', '11211', 90, { req: [], short: ['parts', 'subst-int'], alt: [], ext: [] },
      () => pick([
      { q: '\\displaystyle\\int_0^{\\pi}x\\sin x\\,dx', ask: '値を求めよ', ans: 'π', a: '\\pi' },
      { q: '\\displaystyle\\int_0^{\\frac{\\pi}{2}}x\\cos x\\,dx', ask: '値を求めよ', ans: 'π/2-1', a: '\\dfrac{\\pi}{2}-1' },
      { q: '\\displaystyle\\int_0^{\\frac{\\pi}{4}}\\tan x\\,dx', ask: '値を求めよ', ans: 'log(2)/2', a: '\\dfrac{1}{2}\\log 2' },
      { q: '\\displaystyle\\int_0^{1}\\dfrac{dx}{1+x^2}', ask: '値を求めよ', ans: 'π/4', a: '\\dfrac{\\pi}{4}' },
      { q: '\\displaystyle\\int_0^{\\pi}\\sin^2 x\\,dx', ask: '値を求めよ', ans: 'π/2', a: '\\dfrac{\\pi}{2}' },
      { q: '\\displaystyle\\int_1^{e}\\dfrac{\\log x}{x}\\,dx', ask: '値を求めよ', ans: '1/2', a: '\\dfrac12' },
    ])),
    T('int.semicircle', '01201', 30, { req: [], short: ['area'], alt: ['subst-int'], ext: [] },
      () => { const a = ri(1, 4);
      return { q: `\\displaystyle\\int_0^{${a}}\\sqrt{${a * a}-x^2}\\,dx`, ask: '値を求めよ', ans: `${a * a}π/4`, a: `\\dfrac{${a * a === 1 ? '' : a * a}\\pi}{4}` }; }),
    T('int.linear-power', '10111', 40, { req: [], short: ['subst-int'], alt: [], ext: [] },
      () => { const a = ri(1, 3), b = ri(-4, 4), n = ri(2, 5);
      return { q: `\\displaystyle\\int(${lin(a, b)})^{${n}}\\,dx`, ask: '不定積分を求めよ（積分定数は C）', ans: `((${a})x+(${b}))^(${n + 1})/(${a * (n + 1)})+C`,
        a: `\\dfrac{(${lin(a, b)})^{${n + 1}}}{${a * (n + 1)}}+C` }; }),
    T('int.x-exp-indefinite', '11121', 60, { req: ['parts'], short: [], alt: [], ext: [] },
      () => { const a = pick([1, 2, 3, -1]);
      const ea = a === 1 ? '' : a === -1 ? '-' : a;
      return { q: `\\displaystyle\\int xe^{${ea}x}\\,dx`, ask: '不定積分を求めよ（積分定数は C）', ans: `e^((${a})x)*(x/(${a})-1/(${a})^2)+C`,
        a: tex(`e^(${a}x)*(x/${a}-1/${a * a})`).replace(/\\cdot\s*/g, '') + '+C' }; }),
    T('int.f-prime-over-f', '00101', 30, { req: ['subst-int'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 6);
      return { q: `\\displaystyle\\int\\dfrac{2x}{x^2+${a}}\\,dx`, ask: '不定積分を求めよ（積分定数は C）', ans: `log(x^2+${a})+C`, a: `\\log(x^2+${a})+C` }; }),
  ],
  lim: [
    T('lim.sin-ratio', '01101', 30, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 6), b = ri(1, 6), f = frac(a, b);
      return { q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{\\sin ${a === 1 ? '' : a}x}{${b === 1 ? '' : b}x}`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.exp-minus-one', '01101', 30, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = nz(-4, 5);
      return { q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{e^{${a === 1 ? '' : a === -1 ? '-' : a}x}-1}{x}`, ask: '極限値を求めよ', ans: `${a}`, a: `${a}` }; }),
    T('lim.e-def', '01111', 30, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 4);
      return { q: `\\displaystyle\\lim_{n\\to\\infty}\\left(1${a > 0 ? '+' : '-'}\\dfrac{${Math.abs(a)}}{n}\\right)^{n}`, ask: '極限値を求めよ', ans: `e^(${a})`, a: `e^{${a}}` }; }),
    T('lim.sqrt-difference', '12111', 60, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-6, 6), f = frac(a, 2);
      return { q: `\\displaystyle\\lim_{n\\to\\infty}\\left(\\sqrt{n^2${a > 0 ? '+' : '-'}${Math.abs(a) === 1 ? '' : Math.abs(a)}n}-n\\right)`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.one-minus-cos', '12111', 60, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 5), f = frac(a * a, 2);
      return { q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{1-\\cos ${a === 1 ? '' : a}x}{x^2}`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.rational-n', '01010', 30, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-5, 5), b = ri(-5, 5), c = ri(-5, 5), d = ri(1, 5), e = ri(-5, 5), f = frac(a, d);
      return { q: `\\displaystyle\\lim_{n\\to\\infty}\\dfrac{${poly([a, b, c], 'n')}}{${poly([d, 0, e], 'n')}}`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.log-one-plus', '01101', 30, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = nz(-4, 5);
      return { q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{\\log(1${a > 0 ? '+' : '-'}${Math.abs(a) === 1 ? '' : Math.abs(a)}x)}{x}`, ask: '極限値を求めよ', ans: `${a}`, a: `${a}` }; }),
  ],
  poly: [
    T('poly.factor-quadratic', '11111', 60, { req: [], short: [], alt: [], ext: [] },
      () => { let a, b, c, d; do { a = ri(1, 3); b = nz(-6, 6); c = ri(1, 3); d = nz(-6, 6); } while (gcd(a, b) !== 1 || gcd(c, d) !== 1);
      return { q: poly([a * c, a * d + b * c, b * d]), ask: '因数分解せよ', ans: `((${a})x+(${b}))((${c})x+(${d}))`, a: `(${lin(a, b)})(${lin(c, d)})`, form: 'factor' }; }),
    T('poly.factor-cubic-sum', '00110', 30, { req: [], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), s = pick([1, -1]);
      return { q: `x^3${s > 0 ? '+' : '-'}${a ** 3}`, ask: '因数分解せよ', ans: `(x+(${s * a}))(x^2-(${s * a})x+${a * a})`, a: `(${lin(1, s * a)})(x^2${s > 0 ? '-' : '+'}${a === 1 ? '' : a}x+${a * a})`, form: 'factor' }; }),
    T('poly.factor-homogeneous', '00110', 40, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-5, 5), b = nz(-5, 5);
      return { q: `x^2${term(-(a + b), 'xy')}${term(a * b, 'y^2')}`, ask: '因数分解せよ', ans: `(x-(${a})y)(x-(${b})y)`, a: `(x${term(-a, 'y')})(x${term(-b, 'y')})`, form: 'factor' }; }),
    T('poly.expand-three-linear', '20010', 60, { req: [], short: ['vieta'], alt: [], ext: [] },
      () => { const a = nz(-4, 4), b = nz(-4, 4), c = nz(-4, 4);
      const cs = [1, a + b + c, a * b + b * c + c * a, a * b * c];
      return { q: `(${lin(1, a)})(${lin(1, b)})(${lin(1, c)})`, ask: '展開せよ', ans: pplain(cs), a: poly(cs), form: 'expand' }; }),
    T('poly.expand-cube', '10011', 45, { req: [], short: ['binomial'], alt: [], ext: [] },
      () => { const a = ri(1, 3), b = nz(-4, 4);
      const cs = [a ** 3, 3 * a * a * b, 3 * a * b * b, b ** 3];
      return { q: `(${lin(a, b)})^3`, ask: '展開せよ', ans: pplain(cs), a: poly(cs), form: 'expand' }; }),
  ],
  trig: [
    T('trig.special-values', '01020', 30, { req: [], short: ['addition'], alt: [], ext: [] },
      () => { // 15°刻みの角の三角関数の値
      const SIN = { 0: '0', 15: '(sqrt(6)-sqrt(2))/4', 30: '1/2', 45: 'sqrt(2)/2', 60: 'sqrt(3)/2', 75: '(sqrt(6)+sqrt(2))/4', 90: '1' };
      const TAN = { 0: '0', 15: '2-sqrt(3)', 30: 'sqrt(3)/3', 45: '1', 60: 'sqrt(3)', 75: '2+sqrt(3)' };
      let k, fn; do { k = ri(1, 23); fn = pick(['sin', 'cos', 'tan']); } while (fn === 'tan' && k % 12 === 6 || [0, 6, 12, 18].includes(k) && fn !== 'tan' && rand() < 0.7);
      const deg = k * 15, rad = `${frac(k, 12).n === 1 ? '' : frac(k, 12).n}\\pi/${frac(k, 12).d}`.replace('/1', '');
      const red = (d) => { // 第1象限の角と符号
        const q = Math.floor(d / 90) % 4, r = d % 90;
        if (fn === 'tan') { const ref = d % 180 <= 90 ? d % 180 : 180 - d % 180; return { v: TAN[ref], s: d % 180 <= 90 ? 1 : -1 }; }
        const sinRef = (x) => (x % 180 <= 90 ? x % 180 : 180 - x % 180);
        if (fn === 'sin') return { v: SIN[sinRef(d)], s: d % 360 < 180 || d % 360 === 0 ? 1 : -1 };
        const c = (d + 90) % 360; return { v: SIN[sinRef(c)], s: c < 180 || c === 0 ? 1 : -1 };
      };
      const { v, s } = red(deg);
      const ans = s < 0 && v !== '0' ? `-(${v})` : v;
      const radTeX = (() => { const f = frac(k, 12); return `\\dfrac{${f.n === 1 ? '' : f.n}\\pi}{${f.d}}`.replace('\\dfrac{\\pi}{1}', '\\pi'); })();
      return { q: `\\${fn}${radTeX}`, ask: '値を求めよ', ans, a: tex(ans) };
    }),
    T('trig.double-angle', '11110', 45, { req: [], short: ['addition'], alt: [], ext: [] },
      () => { const [p, q, r] = pick([[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25]]);
      const which = pick(['sin', 'cos']);
      const s = frac(p, r), sin2 = frac(2 * p * q, r * r), cos2 = frac(q * q - p * p, r * r);
      return { q: `0<\\theta<\\dfrac{\\pi}{2},\\ \\sin\\theta=${ftex(s)}`, ask: `$\\${which} 2\\theta$ を求めよ`, ans: fplain(which === 'sin' ? sin2 : cos2), a: ftex(which === 'sin' ? sin2 : cos2) }; }),
  ],
  explog: [
    T('explog.log-difference', '01100', 20, { req: [], short: [], alt: [], ext: [] },
      () => { const b = pick([2, 3, 5]), k = ri(1, 4), m = pick([3, 5, 6, 7, 10].filter(x => x % b !== 0));
      return { q: `\\log_{${b}}${b ** k * m}-\\log_{${b}}${m}`, ask: '値を求めよ', ans: `${k}`, a: `${k}` }; }),
    T('explog.log-power-base', '01110', 30, { req: [], short: [], alt: [], ext: [] },
      () => { const c = pick([2, 3]), p = ri(2, 3), q = nz(-4, 5);
      const f = frac(q, p);
      return { q: `\\log_{${c ** p}}${c}^{${q}}`.replace(`^{1}`, ''), ask: '値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('explog.rational-exponent', '01010', 20, { req: [], short: [], alt: [], ext: [] },
      () => { const c = pick([2, 3]), p = ri(2, 3), q = nz(-3, 3), f = frac(q, p);
      const base = c ** p, val = q > 0 ? `${c ** q}` : `1/${c ** -q}`;
      return { q: `${base}^{${f.d === 1 ? f.n : `${f.n < 0 ? '-' : ''}\\frac{${Math.abs(f.n)}}{${f.d}}`}}`, ask: '値を求めよ', ans: val, a: tex(val) }; }),
    T('explog.change-of-base', '01101', 30, { req: [], short: [], alt: [], ext: [] },
      () => { const a = pick([2, 3, 5]), b = pick([3, 5, 7].filter(x => x !== a)), k = ri(2, 4);
      return { q: `\\log_{${a}}${b}\\cdot\\log_{${b}}${a ** k}`, ask: '値を求めよ', ans: `${k}`, a: `${k}` }; }),
    T('explog.exp-equation', '00000', 20, { req: [], short: [], alt: [], ext: [] },
      () => { const b = pick([2, 3]), k = ri(2, 6), m = nz(-2, 3);
      return { q: `${b}^{x${m > 0 ? '+' : '-'}${Math.abs(m)}}=${b ** k}`, ask: '$x$ を求めよ', ans: `${k - m}`, a: `x=${k - m}` }; }),
  ],
};
export { GEN, formOK };   // テスト（tests/drill_templates.test.mjs）用
export const TOPICS = [
  { id: 'diff', name: '微分', sub: '数III・積・商・合成関数', icon: 'd/dx' },
  { id: 'int', name: '積分', sub: '定積分・不定積分', icon: '∫' },
  { id: 'lim', name: '極限', sub: '数III・関数と数列', icon: 'lim' },
  { id: 'poly', name: '展開・因数分解', sub: '数I・数II', icon: '( )' },
  { id: 'trig', name: '三角関数', sub: '値・2倍角', icon: 'sin' },
  { id: 'explog', name: '指数・対数', sub: '数II', icon: 'log' },
  { id: 'mix', name: 'ミックス', sub: 'すべての分野から', icon: '∗' },
];
// ---------------------------------------------------------------- 計算帯（第5.3節）
// 上から順に判定する。level は画面に出す既存の段階（js/catalog.js の LEVELS：0 基礎・1 標準・2 入試基礎・3 入試標準）
export const BANDS = [
  { id: 'advanced', name: '発展', level: 3 },
  { id: 'applied', name: '応用', level: 2 },
  { id: 'standard', name: '標準', level: 1 },
  { id: 'basic', name: '基礎', level: 0 },
];
export function bandOf(axes) {
  const keys = ['V', 'T', 'I', 'P', 'K'], v = keys.map(k => axes[k]);
  const max = Math.max(...v), c2 = v.filter(x => x >= 2).length;
  const hard = ['I', 'K'].some(k => axes[k] === 3 && keys.filter(o => o !== k && axes[o] >= 2).length >= 2);
  if (hard) return BANDS[0];
  if (max === 3 || c2 >= 3) return BANDS[1];
  if (max === 2) return BANDS[2];
  return BANDS[3];
}

export const TEMPLATES = Object.entries(GEN).flatMap(([topic, list]) => list.map(t => ({ ...t, topic })));
const BY_ID = new Map(TEMPLATES.map(t => [t.id, t]));
export const templateById = (id) => BY_ID.get(id) || null;
const newSeed = () => Math.floor(Math.random() * 4294967296);

// テンプレート ID と種から問題を作る（同じ ID・種なら同じ問題）。答えが採点の書式として読めなければ null
export function makeFromTemplate(id, seed) {
  const tpl = BY_ID.get(id);
  if (!tpl) return null;
  const saved = rand;
  rand = rngFrom(seed);
  let p;
  try { p = tpl.gen(); } finally { rand = saved; }
  try {
    const spec = parseSpec(p.ans);
    // 答えが1つの欄として読めること（先頭の「(数)」を小問の番号と読まれて係数が消えるのを防ぐ。v0.58.2）
    if (spec.parts.length !== 1 || spec.parts[0].n !== '' || spec.parts[0].fields.length !== 1) return null;
    const f = spec.parts[0].fields[0];
    if (checkField(f, { mode: 'plain', text: f.kind === 'expr' ? f.value.src : f.src }).ok !== true) return null;
    return { ...p, id, seed: seed >>> 0, topic: tpl.topic, field: f };
  } catch { return null; }
}

export function makeProblem(topic) {
  const t = topic === 'mix' ? pick(Object.keys(GEN)) : topic;
  for (let tries = 0; tries < 20; tries++) {
    const p = makeFromTemplate(pick(GEN[t]).id, newSeed());
    if (p) return p;
  }
  throw new Error('問題を作れませんでした');
}

// 「因数分解せよ」は積の形、「展開せよ」は和の形で答えているか
function formOK(text, form) {
  if (!form) return true;
  let ast;
  try { ast = parse(text.replace(/^[^=]*=(?!=)/, '')); } catch { return true; }
  while (ast.t === 'neg') ast = ast.a;
  if (form === 'factor') return ast.t === 'bin' && (ast.op === '*' || ast.op === '^');
  if (form === 'expand') {
    const noProd = (a) => a.t === 'num' || a.t === 'var' || (a.t === 'bin' && a.op === '^' && a.a.t === 'var') || (a.t === 'neg' && noProd(a.a)) ||
      (a.t === 'bin' && a.op === '*' && (a.a.t === 'num' || a.a.t === 'var' || a.a.t === 'bin' && a.a.op === '^') && (a.b.t === 'var' || a.b.t === 'bin' && a.b.op === '^' && a.b.a.t === 'var' || a.b.t === 'num'));
    const terms = (a) => a.t === 'bin' && (a.op === '+' || a.op === '-') ? [...terms(a.a), ...terms(a.b)] : [a];
    return terms(ast).every(noProd);
  }
  return true;
}

// ---------------------------------------------------------------- 画面
const KEYS = ['^', '(', ')', '/', '√', 'π', 'e', 'sin', 'cos', 'log', 'x', 'y', '+C'];

export function renderDrillHome(view, ctx) {
  const st = ctx.state.drill || (ctx.state.drill = { size: 10, best: {} });
  view.innerHTML = `
    <div class="fade-in">
      <div class="kicker">計算トレーニング</div>
      <h1>計算</h1>
      <p class="sub">その場で作る計算問題を、入力して自動採点します。正確さを優先して、慣れたら速さも。</p>
      <div class="toolbar"><span class="muted">1セット</span>
        <select id="dsize">${[5, 10, 20].map(n => `<option value="${n}" ${n === st.size ? 'selected' : ''}>${n}問</option>`).join('')}</select></div>
      <div class="drill-grid">${TOPICS.map(t => {
        const b = (st.best || {})[t.id];
        return `<button class="drill-card" data-t="${t.id}">
          <span class="dicon">${t.icon}</span>
          <b>${t.name}</b><span>${t.sub}</span>
          <small>${b ? `ベスト ${b.ok}/${b.n}・${fmtTime(b.ms)}` : 'まだ記録なし'}</small>
        </button>`;
      }).join('')}</div>
    </div>`;
  view.querySelector('#dsize').addEventListener('change', (e) => { (ctx.state.drill || (ctx.state.drill = { size: 10, best: {} })).size = +e.target.value; ctx.save(); });
  view.querySelectorAll('.drill-card').forEach(b => b.addEventListener('click', () => runDrill(view, ctx, b.dataset.t)));
}

function fmtTime(ms) { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`; }

function runDrill(view, ctx, topic) {
  // state.drill は同期・別のタブとの合わせで別のオブジェクトに置き換わることがあるので、書くときに取り直す（v0.60.0）
  const drillState = () => ctx.state.drill || (ctx.state.drill = { size: 10, best: {} });
  const n = drillState().size || 10;
  const probs = [];
  for (let i = 0; i < n; i++) probs.push(makeProblem(topic));
  const res = [];
  const t0 = Date.now();
  let i = 0;
  ctx.setImmersive(true);
  const T = TOPICS.find(t => t.id === topic);

  function show() {
    const p = probs[i];
    const shownAt = Date.now();
    view.innerHTML = `
      <div class="fade-in drill">
        <div class="player-top"><button class="icon-btn" id="dquit" aria-label="やめる">×</button>
          <div class="progress"><div style="width:${Math.round(i / n * 100)}%"></div></div>
          <span class="count">${i + 1} / ${n}</span></div>
        <div class="kicker">${T.name}</div>
        <div class="dq"><div class="dask">${p.ask.replace(/\$([^$]+)\$/g, (_, m) => `<span class="m">$${m}$</span>`)}</div><div class="dexpr" id="dexpr"></div></div>
        <div class="answer-row"><input class="answer-input" id="dans" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="${p.form === 'factor' ? '例：(x+1)(2x-3)' : p.form === 'expand' ? '例：x^3+2x^2-x+5' : '答えを入力'}"></div>
        <div class="preview" id="dpv"></div>
        <div class="keypad" id="dkp">${KEYS.map(k => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>
        <div class="btn-row"><button class="btn primary" id="dgo">判定</button></div>
        <div id="dfb"></div>
      </div>`;
    ctx.tex(view.querySelector('#dexpr'), p.q, true);
    ctx.math(view.querySelector('.dask'));
    const inp = view.querySelector('#dans'), pv = view.querySelector('#dpv');
    inp.focus({ preventScroll: true });
    inp.addEventListener('input', () => {
      const v = inp.value.trim();
      if (!v) { pv.textContent = ''; return; }
      try { ctx.tex(pv, toTeX(parse(v.replace(/^[^=]*=(?!=)/, '')))); pv.className = 'preview'; } catch { pv.textContent = '…'; pv.className = 'preview err'; }
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); view.querySelector('#dgo')?.click(); } });
    view.querySelectorAll('#dkp button').forEach(b => {
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        const k = b.dataset.k, ins = { sin: 'sin(', cos: 'cos(', log: 'log(', '√': 'sqrt(' }[k] ?? k;
        const s = inp.selectionStart ?? inp.value.length, e2 = inp.selectionEnd ?? s;
        inp.value = inp.value.slice(0, s) + ins + inp.value.slice(e2);
        inp.focus(); inp.setSelectionRange(s + ins.length, s + ins.length);
        inp.dispatchEvent(new Event('input'));
      });
    });
    view.querySelector('#dquit').addEventListener('click', () => { ctx.setImmersive(false); renderDrillHome(view, ctx); });
    view.querySelector('#dgo').addEventListener('click', () => {
      const v = inp.value.trim();
      if (!v) return;
      const r = checkField(p.field, { mode: 'plain', text: v });
      if (r.syntax) { view.querySelector('#dfb').innerHTML = `<div class="inline-err">${ctx.esc(r.error || '書き方を確かめてください')}</div>`; return; }
      let ok = r.ok === true, note = '';
      if (ok && !formOK(v, p.form)) { ok = false; note = p.form === 'factor' ? '値は合っていますが、因数分解した形（積の形）で答えます。' : '値は合っていますが、展開した形（和の形）で答えます。'; }
      res.push(ok);
      // 1問ごとの記録（v0.60.0）：テンプレートID・種で問題を作り直せる。時間は1時間で頭打ち（開いたまま離れた場合）
      const now = Date.now();
      addDrillLog(drillState(), { d: p.id, s: p.seed, t: now, ok: ok ? 1 : 0, ms: Math.min(now - shownAt, 3600000), ...(note ? { f: 1 } : {}) });
      ctx.save();
      ctx.play(ok ? 'correct' : 'wrong');
      inp.readOnly = true;
      view.querySelector('#dgo').remove();
      const fb = view.querySelector('#dfb');
      fb.innerHTML = `<div class="result ${ok ? 'ok' : 'ng'} fade-in"><span class="mark">${ok ? ctx.ICON.ok : ctx.ICON.ng}</span><div>${ok ? '正解' : '違います'}${note ? `<small>${note}</small>` : ''}</div></div>
        ${ok ? '' : `<div class="solution"><div class="title">答</div><div class="dans" id="dkey"></div></div>`}
        <button class="btn primary block" id="dnext" style="margin-top:12px">${i + 1 < n ? '次へ' : '結果を見る'}</button>`;
      if (!ok) ctx.tex(fb.querySelector('#dkey'), p.a, true);
      const next = () => { i++; i < n ? show() : finish(); };
      fb.querySelector('#dnext').addEventListener('click', next);
      if (ok) setTimeout(() => { if (document.body.contains(fb) && fb.querySelector('#dnext')) next(); }, 650);
    });
  }

  function finish() {
    const ms = Date.now() - t0, ok = res.filter(Boolean).length;
    const st = drillState();
    st.best = st.best || {};
    const prev = st.best[topic];
    const better = !prev || ok / n > prev.ok / prev.n || (ok / n === prev.ok / prev.n && ms < prev.ms);
    if (better) st.best[topic] = { ok, n, ms, at: Date.now() };
    ctx.save();
    ctx.play('finish');
    view.innerHTML = `
      <div class="fade-in">
        <div class="kicker">${T.name}</div>
        <h1>${ok} / ${n} 正解</h1>
        <div class="stat-row">
          <div class="stat"><b>${Math.round(ok / n * 100)}%</b><span>正答率</span></div>
          <div class="stat"><b>${fmtTime(ms)}</b><span>かかった時間</span></div>
          <div class="stat"><b>${Math.round(ms / n / 1000)}秒</b><span>1問あたり</span></div>
        </div>
        ${better ? '<p class="sub">自己ベストを更新しました。</p>' : ''}
        <div class="btn-row"><button class="btn" id="dagain">もう一度</button><button class="btn primary" id="dhome">計算トップへ</button></div>
      </div>`;
    ctx.setImmersive(false);
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    ctx.birdSay(pick(ok === n
      ? ['全問正解！ 計算が安定してきました。', 'パーフェクト！ 手が覚えてきましたね。', '全問正解です。次は時間を少し縮めてみよう。']
      : ok >= n * 0.7
        ? ['いい調子です。間違えた形を、次はゆっくり確かめよう。', 'あと少しで全問正解！ 間違えた1問を見直そう。', 'だいぶ安定してきました。ミスの形をメモしておくと減らせます。']
        : ['計算はまず正確さから。符号と係数を1つずつ確認しよう。', '焦らなくて大丈夫。途中式を1行ずつ書くとミスが減ります。', 'ゆっくりでいいので、まずは全部合わせることを目指そう。']), { sound: false });
    view.querySelector('#dagain').addEventListener('click', () => runDrill(view, ctx, topic));
    view.querySelector('#dhome').addEventListener('click', () => renderDrillHome(view, ctx));
  }
  show();
}
