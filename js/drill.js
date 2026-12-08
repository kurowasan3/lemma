// 計算トレーニング：テンプレートから問題をその場で作り、入力した答えを自動採点する
import { parse, toTeX } from './parser.js';
import { parseSpec, checkField } from './answer.js';
import { addDrillLog } from './store.js';
import { LEVELS } from './catalog.js';
import { cardFeel, feelText, FEEL_LABELS, FEEL } from './drillfeel.js';

export const FILE_VERSION = '0.68.0';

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
// ヒントの文章用（v0.62.0）：係数（1 は省き、-1 は -）・x の累乗・分数係数の多項式・e^{ax} の原始関数・ウォリスの積
const co = (a) => (a === 1 ? '' : a === -1 ? '-' : `${a}`);
const xp = (k) => (k === 0 ? '1' : k === 1 ? 'x' : `x^{${k}}`);
const nz = (a, b) => { let v; do v = ri(a, b); while (v === 0); return v; };
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
function frac(n, d) { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return { n: n / g, d: d / g }; }
const fplain = (f) => f.d === 1 ? `${f.n}` : `${f.n}/${f.d}`;
const ftex = (f) => f.d === 1 ? `${f.n}` : `${f.n < 0 ? '-' : ''}\\dfrac{${Math.abs(f.n)}}{${f.d}}`;
// 分数係数の多項式の TeX（[[frac, 'x^3'], …]。係数 0 の項は書かない）
const fpoly = (ts) => {
  let out = '';
  for (const [f, v] of ts) {
    if (f.n === 0) continue;
    const an = Math.abs(f.n), c = f.d === 1 ? (an === 1 && v ? '' : `${an}`) : `\\dfrac{${an}}{${f.d}}`;
    out += (f.n < 0 ? '-' : out ? '+' : '') + c + v;
  }
  return out || '0';
};
// 符号つきの分数の項（+\\dfrac{1}{2} など。分母1なら整数）
const fsig = (f) => (f.n < 0 ? '-' : '+') + ftex({ n: Math.abs(f.n), d: f.d });
// e^{ax} の原始関数（a=1 なら e^{x}）
const eInt = (a) => (a === 1 ? 'e^{x}' : `\\dfrac{e^{${a === -1 ? '-' : a}x}}{${a}}`);
// ∫_0^{π/2} sin^n x dx = (n-1)/n・(n-3)/(n-2)・…（偶数は最後に π/2、奇数は 1）
const wallis = (n) => {
  const ps = [];
  for (let k = n; k >= 2; k -= 2) ps.push(`\\dfrac{${k - 1}}{${k}}`);
  ps.push(n % 2 === 0 ? '\\dfrac{\\pi}{2}' : '1');
  return ps.join('\\cdot ');
};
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
//   axes ：難易度の5軸を 0〜3 の数字5つで「V T I P K」の順に書く（v0.68.0 で同じ物差しで付け直した）
//          V 計算量（紙に書く行数：0 は1行・1 は2〜3行・2 は4〜5行・3 は6行以上）
//          T 変形の複雑さ（0 公式に当てはめる・1 書き換え1回・2 書き換えを2〜3回つなぐ・3 見通しのきかない中間の形）
//          I 発想（0 手順が決まっている・1 典型の手がかりが見える・2 方針を選ぶ・3 新しい文字や補助の式を入れる）
//          P 精度（落とし穴 0〜2 個・3 は条件や場合分けで答えが変わる）
//          K 技巧性（0 基本操作だけ・1 技法で短くなる・2 技法が要る・3 技法を組み合わせる）
//   sec  ：目安の秒数（見積もり。記録で直す）
//   tech ：解法カード（content/techniques.json）の ID。req 必須・short 簡潔化・alt 別解・ext 発展
//   gen  ：() → { q: 問題の TeX, ask: 問い方, ans: 採点用の答え（入力書式）, a: 答えの TeX, form?: 'factor'|'expand',
//                 look: ヒント1 着眼点, how: ヒント2 技法の名前, step: ヒント3 変形の方向（v0.62.0。$…$ の数式を含む文章） }
//          ヒント4は答え（a）。ヒント2では、tech の req・short・alt のカード名も出す（gen が cards を返せば、そちらを使う）
// 計算帯（基礎・標準・応用・発展）は axes から bandOf で求める（保存しない）。
const T = (id, axes, sec, tech, gen) => ({
  id, sec, tech, gen,
  axes: { V: +axes[0], T: +axes[1], I: +axes[2], P: +axes[3], K: +axes[4] },
});
const D = '\\dfrac{d}{dx}';
const GEN = {
  diff: [
    T('diff.xn-exp', '11010', 45, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const n = ri(1, 3), a = nz(-3, 3);
      return { look: `$x^n$ と $e^{ax}$ の積`, how: `積の微分（$e^{ax}$ の微分は合成関数の微分）`, step: `$y'=(${xp(n)})'e^{${co(a)}x}+${xp(n)}(e^{${co(a)}x})'$、$(e^{${co(a)}x})'=${co(a)}e^{${co(a)}x}$。最後に ${n === 1 ? `$e^{${co(a)}x}$` : `$${xp(n - 1)}e^{${co(a)}x}$`} でくくる`,
        q: `y=x^{${n}}e^{${a === 1 ? '' : a === -1 ? '-' : a}x}`.replace('x^{1}', 'x'), ask: '$y\'$ を求めよ',
        ans: `x^(${n - 1})*e^((${a})x)*(${n}+(${a})x)`, a: `${n === 1 ? '' : n === 2 ? 'x' : `x^{${n - 1}}`}e^{${a === 1 ? '' : a === -1 ? '-' : a}x}(${lin(a, n)})` }; }),
    T('diff.sin-cos-product', '10010', 40, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), b = ri(1, 4);
      return { look: `$\\sin$ と $\\cos$ の積`, how: `積の微分と、$(\\sin ax)'=a\\cos ax$・$(\\cos bx)'=-b\\sin bx$`, step: `$y'=(\\sin ${co(a)}x)'\\cos ${co(b)}x+\\sin ${co(a)}x(\\cos ${co(b)}x)'$、$(\\sin ${co(a)}x)'=${co(a)}\\cos ${co(a)}x$、$(\\cos ${co(b)}x)'=-${co(b)}\\sin ${co(b)}x$`,
        q: `y=\\sin ${a === 1 ? '' : a}x\\cos ${b === 1 ? '' : b}x`, ask: '$y\'$ を求めよ',
        ans: `${a}cos((${a})x)cos((${b})x)-(${b})sin((${a})x)sin((${b})x)`,
        a: `${a === 1 ? '' : a}\\cos ${a === 1 ? '' : a}x\\cos ${b === 1 ? '' : b}x-${b === 1 ? '' : b}\\sin ${a === 1 ? '' : a}x\\sin ${b === 1 ? '' : b}x` }; }),
    T('diff.log-quadratic', '00000', 20, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 6);
      return { look: `$\\log$ の中が $x$ の式`, how: `合成関数の微分：$(\\log f)'=\\dfrac{f'}{f}$`, step: `$f=x^2+${a}$ とすると $f'=2x$`,
        q: `y=\\log(x^2+${a})`, ask: '$y\'$ を求めよ', ans: `2x/(x^2+${a})`, a: `\\dfrac{2x}{x^2+${a}}` }; }),
    T('diff.quotient-linear', '10010', 40, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { let a, b, c, d; do { a = nz(-4, 4); b = ri(-5, 5); c = ri(1, 4); d = nz(-5, 5); } while (a * d - b * c === 0);
      return { look: `1次式 ÷ 1次式の分数`, how: `商の微分：$\\left(\\dfrac{f}{g}\\right)'=\\dfrac{f'g-fg'}{g^2}$`, step: `$f=${lin(a, b)},\\ g=${lin(c, d)}$、$f'=${a},\\ g'=${c}$`,
        q: `y=\\dfrac{${lin(a, b)}}{${lin(c, d)}}`, ask: '$y\'$ を求めよ', ans: `${a * d - b * c}/((${c})x+(${d}))^2`, a: `\\dfrac{${a * d - b * c}}{(${lin(c, d)})^2}` }; }),
    T('diff.sqrt-quadratic', '00010', 30, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), b = ri(1, 6);
      return { look: `根号の中が $x$ の式`, how: `合成関数の微分：$(\\sqrt{f})'=\\dfrac{f'}{2\\sqrt{f}}$`, step: `$f=${co(a)}x^2+${b}$ とすると $f'=${2 * a}x$`,
        q: `y=\\sqrt{${a === 1 ? '' : a}x^2+${b}}`, ask: '$y\'$ を求めよ', ans: `${a}x/sqrt((${a})x^2+${b})`, a: `\\dfrac{${a === 1 ? '' : a}x}{\\sqrt{${a === 1 ? '' : a}x^2+${b}}}` }; }),
    T('diff.exp-sin', '11010', 45, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 3), b = ri(1, 4);
      const ea = a === 1 ? '' : a === -1 ? '-' : a, bb = b === 1 ? '' : b;
      return { look: `$e^{ax}$ と $\\sin bx$ の積`, how: `積の微分（それぞれは合成関数の微分）`, step: `$y'=(e^{${ea}x})'\\sin ${bb}x+e^{${ea}x}(\\sin ${bb}x)'$、$(e^{${ea}x})'=${co(a)}e^{${ea}x}$、$(\\sin ${bb}x)'=${co(b)}\\cos ${bb}x$。最後に $e^{${ea}x}$ でくくる`,
        q: `y=e^{${ea}x}\\sin ${bb}x`, ask: '$y\'$ を求めよ', ans: `e^((${a})x)*((${a})sin((${b})x)+(${b})cos((${b})x))`,
        a: `e^{${ea}x}(${term(a, `\\sin ${bb}x`, true)}${term(b, `\\cos ${bb}x`)})` }; }),
    T('diff.xn-log', '11000', 35, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const n = ri(1, 3);
      return { look: `$x^n$ と $\\log x$ の積`, how: `積の微分：$(\\log x)'=\\dfrac{1}{x}$`, step: `$y'=(${xp(n)})'\\log x+${xp(n)}\\cdot\\dfrac{1}{x}$${n === 1 ? '' : `。最後に $${xp(n - 1)}$ でくくる`}`,
        q: `y=${n === 1 ? 'x' : `x^{${n}}`}\\log x`, ask: '$y\'$ を求めよ', ans: `x^(${n - 1})*((${n})log(x)+1)`, a: `${n === 1 ? '' : n === 2 ? 'x' : `x^{${n - 1}}`}(${n === 1 ? '' : n}\\log x+1)` }; }),
    T('diff.power-chain', '00000', 20, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = nz(-4, 5), n = ri(2, 5);
      return { look: `$(\\cdots)^n$ の中が $x$ の式`, how: `合成関数の微分：$(f^n)'=nf^{n-1}f'$`, step: `$f=x^2${a > 0 ? '+' : ''}${a}$ とすると $f'=2x$`,
        q: `y=(x^2${a > 0 ? '+' : ''}${a})^{${n}}`, ask: '$y\'$ を求めよ', ans: `${2 * n}x(x^2+(${a}))^(${n - 1})`, a: `${2 * n}x(x^2${a > 0 ? '+' : ''}${a})${n - 1 === 1 ? '' : `^{${n - 1}}`}` }; }),
    T('diff.tan', '00000', 20, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), aa = a === 1 ? '' : a;
      return { look: `$\\tan$ の中が $${co(a)}x$`, how: `$(\\tan x)'=\\dfrac{1}{\\cos^2x}$ と合成関数の微分`, step: `$y'=\\dfrac{1}{\\cos^2 ${co(a)}x}\\cdot(${co(a)}x)'$`,
        q: `y=\\tan ${aa}x`, ask: '$y\'$ を求めよ', ans: `${a}/cos((${a})x)^2`, a: `\\dfrac{${a}}{\\cos^2 ${aa}x}` }; }),
    T('diff.reciprocal-quadratic', '00010', 25, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 6);
      return { look: `$\\dfrac{1}{f}$ の形`, how: `合成関数の微分：$\\left(\\dfrac{1}{f}\\right)'=-\\dfrac{f'}{f^2}$`, step: `$f=x^2+${a}$ とすると $f'=2x$`,
        q: `y=\\dfrac{1}{x^2+${a}}`, ask: '$y\'$ を求めよ', ans: `-2x/(x^2+${a})^2`, a: `-\\dfrac{2x}{(x^2+${a})^2}` }; }),
    T('diff.log-diff', '12111', 75, { req: ['log-diff'], short: [], alt: [], ext: [] },
      () => { if (rand() < 0.5) { const k = ri(1, 3);
        return { look: `底にも指数にも $x$ がある`, how: `対数微分法：両辺の対数をとってから微分する`,
          step: `$\\log y=${co(k)}x\\log x$ を微分して $\\dfrac{y'}{y}=${co(k)}(\\log x+1)$`,
          q: `y=x^{${co(k)}x}\\quad(x>0)`, ask: '$y\'$ を求めよ', ans: `${k}x^(${k}x)*(log(x)+1)`, a: `${co(k)}x^{${co(k)}x}(\\log x+1)` }; }
      const a = ri(1, 4);
      return { look: `底にも指数にも $x$ がある`, how: `対数微分法：両辺の対数をとってから微分する`,
        step: `$\\log y=x\\log(x^2+${a})$ を微分して $\\dfrac{y'}{y}=\\log(x^2+${a})+x\\cdot\\dfrac{2x}{x^2+${a}}$`,
        q: `y=(x^2+${a})^{x}`, ask: '$y\'$ を求めよ', ans: `(x^2+${a})^x*(log(x^2+${a})+2x^2/(x^2+${a}))`, a: `(x^2+${a})^{x}\\left\\{\\log(x^2+${a})+\\dfrac{2x^2}{x^2+${a}}\\right\\}` }; }),
    T('diff.max-xn-exp', '21221', 150, { req: ['chain-rule'], short: ['monotonic'], alt: [], ext: [] },
      () => { const n = ri(1, 4), k = pick([1, 2]), xm = n * k;
      const ex = k === 1 ? 'e^{-x}' : 'e^{-\\frac{x}{2}}', inner = k === 1 ? `${n}-x` : `${n}-\\dfrac{x}{2}`;
      return { look: `$x$ の累乗と、減っていく指数関数の積の最大値`, how: `微分して増減表を書く（$f'(x)=0$ の点の前後で $f'(x)$ の符号を調べる）`,
        step: `$f'(x)=${n === 1 ? '' : xp(n - 1)}${ex}\\left(${inner}\\right)$。$x=${xm}$ の前後で $f'(x)$ は正から負に変わる`,
        q: `f(x)=${xp(n)}${ex}\\quad(x\\ge 0)`, ask: '最大値を求めよ', ans: `${xm ** n}*e^(-${n})`, a: `\\dfrac{${xm ** n}}{${n === 1 ? 'e' : `e^{${n}}`}}` }; }),
    T('diff.cubic-extremum', '21121', 120, { req: ['monotonic'], short: [], alt: [], ext: [] },
      () => { const p = ri(-3, 2), q = p + 2 * ri(1, 2), b2 = -3 * (p + q) / 2, b1 = 3 * p * q, c = ri(-5, 5);
      const v = p ** 3 + b2 * p * p + b1 * p + c;   // 極大は小さい方の解 x=p
      return { look: `3次関数の極値`, how: `$f'(x)=0$ の解を求め、増減表で極大と極小を決める`,
        step: `$f'(x)=${poly([3, 2 * b2, b1])}=3(${lin(1, -p)})(${lin(1, -q)})$。$x=${p}$ の前後で $f'(x)$ は正から負に変わる`,
        q: `f(x)=${poly([1, b2, b1, c])}`, ask: '極大値を求めよ', ans: `${v}`, a: `${v}` }; }),
    T('diff.log-sqrt', '11311', 120, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = pick([1, 2, 3, 4, 5, 9]), r = `\\sqrt{x^2+${a}}`;
      if (rand() < 0.5) return { look: `$\\log$ の中に $x+\\sqrt{x^2+a}$ がある`, how: `合成関数の微分のあと、通分して式をまとめる`,
        step: `$y'=\\dfrac{1}{x+${r}}\\left(1+\\dfrac{x}{${r}}\\right)$。かっこの中を通分すると、分子が $x+${r}$ になって約分できる`,
        q: `y=\\log\\left(x+${r}\\right)`, ask: `$y'$ を求めよ（できるだけ簡単に）`, ans: `1/sqrt(x^2+${a})`, a: `\\dfrac{1}{${r}}` };
      return { look: `積 $x\\sqrt{x^2+a}$ と $\\log\\left(x+\\sqrt{x^2+a}\\right)$ の和`, how: `項ごとに微分（積の微分・合成関数の微分）して、通分してまとめる`,
        step: `第1項は $${r}+\\dfrac{x^2}{${r}}$、第2項は $\\dfrac{${a}}{${r}}$。分母を $${r}$ にそろえる`,
        q: `y=x${r}+${a}\\log\\left(x+${r}\\right)`, ask: `$y'$ を求めよ（できるだけ簡単に）`, ans: `2sqrt(x^2+${a})`, a: `2${r}` }; }),
  ],
  int: [
    T('int.quadratic-definite', '20020', 75, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 3), b = ri(-4, 4), c = ri(-5, 5); let p = ri(-2, 1), q = ri(p + 1, 3);
      // ∫_p^q (ax^2+bx+c) dx を分数で
      const N = 2 * a * (q ** 3 - p ** 3) + 3 * b * (q ** 2 - p ** 2) + 6 * c * (q - p), f = frac(N, 6);
      return { look: `多項式の定積分`, how: `原始関数を求め、（上端の値）−（下端の値）`, step: `$\\left[${fpoly([[frac(a, 3), 'x^3'], [frac(b, 2), 'x^2'], [frac(c, 1), 'x']])}\\right]_{${p}}^{${q}}$ を計算する（分数は通分してから足す）`,
        q: `\\displaystyle\\int_{${p}}^{${q}}(${poly([a, b, c])})\\,dx`, ask: '値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('int.one-sixth', '10112', 50, { req: [], short: ['area'], alt: [], ext: [] },
      () => { const al = ri(-4, 2), be = ri(al + 1, 5), f = frac(-((be - al) ** 3), 6);
      return { look: `$(x-\\alpha)(x-\\beta)$ を $\\alpha$ から $\\beta$ まで積分`, how: `$\\int_\\alpha^\\beta(x-\\alpha)(x-\\beta)\\,dx=-\\dfrac{(\\beta-\\alpha)^3}{6}$`, step: `$\\alpha=${al},\\ \\beta=${be}$ なので $\\beta-\\alpha=${be - al}$`,
        q: `\\displaystyle\\int_{${al}}^{${be}}(${lin(1, -al)})(${lin(1, -be)})\\,dx`, ask: '値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('int.wallis-sin', '11112', 60, { req: [], short: [], alt: [], ext: ['parts'] },
      () => { const n = ri(2, 6);
      let num = 1, den = 1; for (let k = n - 1; k >= 1; k -= 2) num *= k; for (let k = n; k >= 1; k -= 2) den *= k;
      const f = frac(num, den), even = n % 2 === 0;
      return { look: `$\\sin^n x$ を $0$ から $\\dfrac{\\pi}{2}$ まで積分`, how: `部分積分で作る漸化式 $I_n=\\dfrac{n-1}{n}I_{n-2}$`, step: `$I_0=\\dfrac{\\pi}{2},\\ I_1=1$ からたどる：$I_{${n}}=${wallis(n)}$`,
        q: `\\displaystyle\\int_0^{\\frac{\\pi}{2}}\\sin^{${n}}x\\,dx`, ask: '値を求めよ', ans: even ? `(${fplain(f)})*π/2` : fplain(f), a: even ? `\\dfrac{${f.n === 1 ? '' : f.n}\\pi}{${2 * f.d}}` : ftex(f) }; }),
    T('int.x-exp-definite', '21111', 90, { req: ['parts'], short: [], alt: [], ext: [] },
      () => { const a = pick([1, 2, 3, -1, -2]);
      return { look: `$x$ と $e^{ax}$ の積`, how: `部分積分（$x$ を微分する側、$e^{ax}$ を積分する側に）`, step: `$\\left[x\\cdot ${eInt(a)}\\right]_0^1-\\int_0^1 ${eInt(a)}\\,dx$`,
        q: `\\displaystyle\\int_0^1 xe^{${a === 1 ? '' : a === -1 ? '-' : a}x}\\,dx`, ask: '値を求めよ', ans: `(e^(${a})*(${a}-1)+1)/(${a})^2`,
        a: a === 1 ? '1' : tex(`(e^(${a})*(${a - 1})+1)/${a * a}`) }; }),
    T('int.xn-log-definite', '21111', 90, { req: ['parts'], short: [], alt: [], ext: [] },
      () => { const n = ri(0, 3);
      return { look: n === 0 ? `$\\log x$ の積分` : `$${xp(n)}$ と $\\log x$ の積`, how: `部分積分（$\\log x$ を微分する側に）`, step: n === 0 ? `$\\log x=1\\cdot\\log x$ とみて $\\left[x\\log x\\right]_1^e-\\int_1^e x\\cdot\\dfrac{1}{x}\\,dx$` : `$\\left[\\dfrac{x^{${n + 1}}}{${n + 1}}\\log x\\right]_1^e-\\int_1^e\\dfrac{x^{${n + 1}}}{${n + 1}}\\cdot\\dfrac{1}{x}\\,dx$`,
        q: `\\displaystyle\\int_1^e ${n === 0 ? '' : n === 1 ? 'x' : `x^{${n}}`}\\log x\\,dx`, ask: '値を求めよ', ans: `(${n}*e^(${n + 1})+1)/${(n + 1) ** 2}`,
        a: n === 0 ? '1' : `\\dfrac{${n === 1 ? '' : n}e^{${n + 1}}+1}{${(n + 1) ** 2}}` }; }),
    T('int.classic', '11211', 90, { req: [], short: ['parts', 'subst-int', 'addition', 'trig-subst'], alt: [], ext: [] },
      () => pick([
      { q: '\\displaystyle\\int_0^{\\pi}x\\sin x\\,dx', cards: ['parts'], look: '$x$ と $\\sin x$ の積', how: '部分積分（$x$ を微分する側に）', step: '$\\left[-x\\cos x\\right]_0^{\\pi}+\\int_0^{\\pi}\\cos x\\,dx$', ask: '値を求めよ', ans: 'π', a: '\\pi' },
      { q: '\\displaystyle\\int_0^{\\frac{\\pi}{2}}x\\cos x\\,dx', cards: ['parts'], look: '$x$ と $\\cos x$ の積', how: '部分積分（$x$ を微分する側に）', step: '$\\left[x\\sin x\\right]_0^{\\frac{\\pi}{2}}-\\int_0^{\\frac{\\pi}{2}}\\sin x\\,dx$', ask: '値を求めよ', ans: 'π/2-1', a: '\\dfrac{\\pi}{2}-1' },
      { q: '\\displaystyle\\int_0^{\\frac{\\pi}{4}}\\tan x\\,dx', cards: ['subst-int'], look: '$\\tan x=\\dfrac{\\sin x}{\\cos x}$ の分子は、分母の微分の $-1$ 倍', how: '置換積分（$\\dfrac{f^{\\prime}}{f}$ 型）', step: '$\\int\\tan x\\,dx=-\\log|\\cos x|+C$。$0\\le x\\le\\dfrac{\\pi}{4}$ で $\\cos x>0$', ask: '値を求めよ', ans: 'log(2)/2', a: '\\dfrac{1}{2}\\log 2' },
      { q: '\\displaystyle\\int_0^{1}\\dfrac{dx}{1+x^2}', cards: ['trig-subst'], look: '$\\dfrac{1}{1+x^2}$ の積分', how: '置換積分（$x=\\tan\\theta$ と置く）', step: '$dx=\\dfrac{d\\theta}{\\cos^2\\theta}$、$1+\\tan^2\\theta=\\dfrac{1}{\\cos^2\\theta}$。$x$ が $0\\to1$ のとき $\\theta$ は $0\\to\\dfrac{\\pi}{4}$', ask: '値を求めよ', ans: 'π/4', a: '\\dfrac{\\pi}{4}' },
      { q: '\\displaystyle\\int_0^{\\pi}\\sin^2 x\\,dx', cards: ['addition'], look: '$\\sin x$ の2乗', how: '半角の公式で次数を下げる', step: '$\\sin^2x=\\dfrac{1-\\cos2x}{2}$', ask: '値を求めよ', ans: 'π/2', a: '\\dfrac{\\pi}{2}' },
      { q: '\\displaystyle\\int_1^{e}\\dfrac{\\log x}{x}\\,dx', cards: ['subst-int'], look: '$\\dfrac{1}{x}$ は $\\log x$ の微分', how: '置換積分（$t=\\log x$ と置く）', step: '$dt=\\dfrac{dx}{x}$。$x$ が $1\\to e$ のとき $t$ は $0\\to1$', ask: '値を求めよ', ans: '1/2', a: '\\dfrac12' },
    ])),
    T('int.semicircle', '01201', 50, { req: [], short: ['area'], alt: ['trig-subst'], ext: [] },
      () => { const a = ri(1, 4);
      return { look: `$\\sqrt{${a * a}-x^2}$ は、半径 $${a}$ の円の上半分`, how: `図形の面積として求める（または $x=${co(a)}\\sin\\theta$ と置換）`, step: `$0\\le x\\le ${a}$ の部分は、半径 $${a}$ の円の $\\dfrac{1}{4}$`,
        q: `\\displaystyle\\int_0^{${a}}\\sqrt{${a * a}-x^2}\\,dx`, ask: '値を求めよ', ans: `${a * a}π/4`, a: `\\dfrac{${a * a === 1 ? '' : a * a}\\pi}{4}` }; }),
    T('int.linear-power', '10110', 40, { req: [], short: ['subst-int'], alt: [], ext: [] },
      () => { const a = ri(1, 3), b = ri(-4, 4), n = ri(2, 5);
      return { look: `$(\\cdots)^{${n}}$ の中が1次式`, how: `1次式の置換：$\\int(ax+b)^n\\,dx=\\dfrac{(ax+b)^{n+1}}{a(n+1)}+C$`, step: `$t=${lin(a, b)}$ と置くと $dt=${a === 1 ? '' : `${a}\\,`}dx$`,
        q: `\\displaystyle\\int(${lin(a, b)})^{${n}}\\,dx`, ask: '不定積分を求めよ（積分定数は C）', ans: `((${a})x+(${b}))^(${n + 1})/(${a * (n + 1)})+C`,
        a: `\\dfrac{(${lin(a, b)})^{${n + 1}}}{${a * (n + 1)}}+C` }; }),
    T('int.x-exp-indefinite', '11121', 75, { req: ['parts'], short: [], alt: [], ext: [] },
      () => { const a = pick([1, 2, 3, -1]);
      const ea = a === 1 ? '' : a === -1 ? '-' : a;
      return { look: `$x$ と $e^{ax}$ の積`, how: `部分積分（$x$ を微分する側、$e^{ax}$ を積分する側に）`, step: `$x\\cdot ${eInt(a)}-\\int ${eInt(a)}\\,dx$`,
        q: `\\displaystyle\\int xe^{${ea}x}\\,dx`, ask: '不定積分を求めよ（積分定数は C）', ans: `e^((${a})x)*(x/(${a})-1/(${a})^2)+C`,
        a: tex(`e^(${a}x)*(x/${a}-1/${a * a})`).replace(/\\cdot\s*/g, '') + '+C' }; }),
    T('int.f-prime-over-f', '00101', 30, { req: ['subst-int'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 6);
      return { look: `分子の $2x$ は、分母 $x^2+${a}$ の微分`, how: `置換積分（$\\dfrac{f'}{f}$ 型）：$\\int\\dfrac{f'}{f}\\,dx=\\log|f|+C$`, step: `$t=x^2+${a}$ と置くと $dt=2x\\,dx$。$x^2+${a}>0$ なので絶対値は要らない`,
        q: `\\displaystyle\\int\\dfrac{2x}{x^2+${a}}\\,dx`, ask: '不定積分を求めよ（積分定数は C）', ans: `log(x^2+${a})+C`, a: `\\log(x^2+${a})+C` }; }),
    T('int.partial-fraction', '22122', 150, { req: ['partial-frac'], short: [], alt: [], ext: [] },
      () => { const p = ri(0, 2), q = p + ri(1, 2), a = ri(p === 0 ? 1 : 0, 3), b = a + ri(1, 3), d = b - a;
      const F = frac((q + a) * (p + b), (q + b) * (p + a)), xa = lin(1, a), xb = lin(1, b);
      const lg = F.d === 1 ? `log(${F.n})` : `log(${F.n}/${F.d})`, lgT = F.d === 1 ? `\\log ${F.n}` : `\\log\\dfrac{${F.n}}{${F.d}}`;
      return { look: `分母が1次式の積の分数`, how: `部分分数分解：$\\dfrac{1}{(x+a)(x+b)}=\\dfrac{1}{b-a}\\left(\\dfrac{1}{x+a}-\\dfrac{1}{x+b}\\right)$`,
        step: `$${d === 1 ? '' : `\\dfrac{1}{${d}}`}\\left[\\log\\dfrac{${xa}}{${xb}}\\right]_{${p}}^{${q}}$（区間では $${xa}>0$ なので絶対値は外せる）`,
        q: `\\displaystyle\\int_{${p}}^{${q}}\\dfrac{dx}{${a === 0 ? 'x' : `(${xa})`}(${xb})}`, ask: '値を求めよ', ans: d === 1 ? lg : `${lg}/${d}`, a: `${d === 1 ? '' : `\\dfrac{1}{${d}}`}${lgT}` }; }),
    T('int.trig-subst', '11211', 90, { req: ['trig-subst'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), aa = a === 1 ? '' : a;
      if (rand() < 0.5) { const [U, th, k] = pick([[`\\dfrac{${a}}{\\sqrt{3}}`, '\\dfrac{\\pi}{6}', 6], [`${a}`, '\\dfrac{\\pi}{4}', 4], [`${aa}\\sqrt{3}`, '\\dfrac{\\pi}{3}', 3]]);
        return { look: `$\\dfrac{1}{x^2+a^2}$ の形（$a=${a}$）`, how: `三角関数による置換：$x=${aa}\\tan\\theta$ と置く`,
          step: `$dx=\\dfrac{${a}}{\\cos^2\\theta}d\\theta$、$x^2+${a * a}=\\dfrac{${a * a}}{\\cos^2\\theta}$。$x$ が $0\\to ${U}$ のとき $\\theta$ は $0\\to ${th}$`,
          q: `\\displaystyle\\int_0^{${U}}\\dfrac{dx}{x^2+${a * a}}`, ask: '値を求めよ', ans: `π/${k * a}`, a: `\\dfrac{\\pi}{${k * a}}` }; }
      const [U, th, k] = pick([[`\\dfrac{${a}}{2}`, '\\dfrac{\\pi}{6}', 6], [`\\dfrac{${a}}{\\sqrt{2}}`, '\\dfrac{\\pi}{4}', 4], [`\\dfrac{${aa}\\sqrt{3}}{2}`, '\\dfrac{\\pi}{3}', 3]]);
      return { look: `$\\dfrac{1}{\\sqrt{a^2-x^2}}$ の形（$a=${a}$）`, how: `三角関数による置換：$x=${aa}\\sin\\theta$ と置く`,
        step: `$0\\le\\theta\\le\\dfrac{\\pi}{2}$ で $\\sqrt{${a * a}-x^2}=${aa}\\cos\\theta$、$dx=${aa}\\cos\\theta\\,d\\theta$。$x$ が $0\\to ${U}$ のとき $\\theta$ は $0\\to ${th}$`,
        q: `\\displaystyle\\int_0^{${U}}\\dfrac{dx}{\\sqrt{${a * a}-x^2}}`, ask: '値を求めよ', ans: `π/${k}`, a: `\\dfrac{\\pi}{${k}}` }; }),
    T('int.area-parabola-line', '21212', 150, { req: ['area'], short: [], alt: [], ext: [] },
      () => { const al = ri(-3, 1), be = al + ri(1, 4), m = nz(-3, 3), k = ri(-4, 4), b = m - (al + be), c = k + al * be, d = be - al, S = frac(d ** 3, 6);
      return { look: `放物線と直線で囲まれた部分の面積`, how: `交点を求め、$\\int_\\alpha^\\beta(x-\\alpha)(x-\\beta)\\,dx=-\\dfrac{(\\beta-\\alpha)^3}{6}$ を使う`,
        step: `交点の $x$ 座標は、$${poly([1, b - m, c - k])}=0$ を解いて $x=${al},\\ ${be}$。区間では直線が上にある`,
        q: `y=${poly([1, b, c])},\\quad y=${poly([m, k])}`, ask: 'で囲まれた部分の面積を求めよ', ans: fplain(S), a: ftex(S) }; }),
    T('int.parts-twice', '22222', 180, { req: ['parts'], short: [], alt: [], ext: [] },
      () => { const a = pick([1, 2, -1, -2]), d = a * a + 1;
      const look = `$e^{ax}$ と三角関数の積の定積分`, how = `部分積分を2回して、元の積分 $I$ についての方程式を作って解く`;
      const step = `2回とも $e^{${co(a)}x}$ を同じ側（微分する側か積分する側）にそろえると、$${d}I=(\\text{端の値})$ の形になる`;
      if (rand() < 0.5) return { look, how, step,
        q: `\\displaystyle\\int_0^{\\pi}e^{${co(a)}x}\\sin x\\,dx`, ask: '値を求めよ', ans: `(e^(${a}π)+1)/${d}`, a: `\\dfrac{e^{${co(a)}\\pi}+1}{${d}}` };
      const eT = a === 2 ? '\\pi' : a === -2 ? '-\\pi' : a === 1 ? '\\frac{\\pi}{2}' : '-\\frac{\\pi}{2}';
      return { look, how, step,
        q: `\\displaystyle\\int_0^{\\frac{\\pi}{2}}e^{${co(a)}x}\\cos x\\,dx`, ask: '値を求めよ', ans: `(e^(${a}π/2)-(${a}))/${d}`, a: `\\dfrac{e^{${eT}}${a > 0 ? '-' : '+'}${Math.abs(a)}}{${d}}` }; }),
  ],
  lim: [
    T('lim.sin-ratio', '01101', 30, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 6), b = ri(1, 6), f = frac(a, b);
      return { look: `$x\\to0$ で $\\sin$ を含む分数`, how: `基本的な極限 $\\lim_{x\\to0}\\dfrac{\\sin x}{x}=1$`, step: a === b ? `そのまま基本的な極限の形` : `$\\dfrac{\\sin ${co(a)}x}{${co(b)}x}=${ftex(frac(a, b))}\\cdot\\dfrac{\\sin ${co(a)}x}{${co(a)}x}$`,
        q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{\\sin ${a === 1 ? '' : a}x}{${b === 1 ? '' : b}x}`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.exp-minus-one', '01101', 30, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = nz(-4, 5);
      return { look: `$e^{ax}-1$ を $x$ で割る形`, how: `基本的な極限 $\\lim_{x\\to0}\\dfrac{e^x-1}{x}=1$`, step: a === 1 ? `そのまま基本的な極限の形` : `$\\dfrac{e^{${co(a)}x}-1}{x}=${a}\\cdot\\dfrac{e^{${co(a)}x}-1}{${co(a)}x}$`,
        q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{e^{${a === 1 ? '' : a === -1 ? '-' : a}x}-1}{x}`, ask: '極限値を求めよ', ans: `${a}`, a: `${a}` }; }),
    T('lim.e-def', '01101', 30, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 4);
      return { look: `$\\left(1+\\dfrac{a}{n}\\right)^n$ の形`, how: `$e$ の定義：$\\lim_{h\\to0}(1+h)^{\\frac{1}{h}}=e$`, step: `$h=${a > 0 ? '' : '-'}\\dfrac{${Math.abs(a)}}{n}$ と置くと $n=\\dfrac{${a}}{h}$ なので、$\\left\\{(1+h)^{\\frac{1}{h}}\\right\\}^{${a}}$ の形`,
        q: `\\displaystyle\\lim_{n\\to\\infty}\\left(1${a > 0 ? '+' : '-'}\\dfrac{${Math.abs(a)}}{n}\\right)^{n}`, ask: '極限値を求めよ', ans: `e^(${a})`, a: `e^{${a}}` }; }),
    T('lim.sqrt-difference', '12111', 60, { req: ['rationalize'], short: [], alt: [], ext: [] },
      () => { const a = nz(-6, 6), f = frac(a, 2);
      const sq = `n^2${a > 0 ? '+' : '-'}${Math.abs(a) === 1 ? '' : Math.abs(a)}n`;
      return { look: `$\\infty-\\infty$ の形（根号の差）`, how: `分子の有理化`, step: `$\\sqrt{${sq}}-n=\\dfrac{${co(a)}n}{\\sqrt{${sq}}+n}$。分母分子を $n$ で割る`,
        q: `\\displaystyle\\lim_{n\\to\\infty}\\left(\\sqrt{n^2${a > 0 ? '+' : '-'}${Math.abs(a) === 1 ? '' : Math.abs(a)}n}-n\\right)`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.one-minus-cos', '12111', 60, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 5), f = frac(a * a, 2);
      return { look: `$1-\\cos$ の形`, how: `$1-\\cos\\theta=2\\sin^2\\dfrac{\\theta}{2}$ と、$\\dfrac{\\sin x}{x}\\to1$`, step: `$1-\\cos ${co(a)}x=2\\sin^2\\dfrac{${co(a)}x}{2}$。$\\dfrac{\\sin\\frac{${co(a)}x}{2}}{\\frac{${co(a)}x}{2}}$ の形を作る`,
        q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{1-\\cos ${a === 1 ? '' : a}x}{x^2}`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.rational-n', '01010', 30, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-5, 5), b = ri(-5, 5), c = ri(-5, 5), d = ri(1, 5), e = ri(-5, 5), f = frac(a, d);
      return { look: `$n\\to\\infty$ の分数式（分母・分子とも2次）`, how: `分母の最高次 $n^2$ で分母分子を割る`, step: `分母分子を $n^2$ で割ると、$\\dfrac{1}{n},\\ \\dfrac{1}{n^2}$ の項は $0$ に近づく`,
        q: `\\displaystyle\\lim_{n\\to\\infty}\\dfrac{${poly([a, b, c], 'n')}}{${poly([d, 0, e], 'n')}}`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.log-one-plus', '01101', 30, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = nz(-4, 5);
      const lg = `\\log(1${a > 0 ? '+' : '-'}${Math.abs(a) === 1 ? '' : Math.abs(a)}x)`;
      return { look: `$\\log(1+ax)$ を $x$ で割る形`, how: `基本的な極限 $\\lim_{x\\to0}\\dfrac{\\log(1+x)}{x}=1$`, step: a === 1 ? `そのまま基本的な極限の形` : `$\\dfrac{${lg}}{x}=${a}\\cdot\\dfrac{${lg}}{${co(a)}x}$`,
        q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{\\log(1${a > 0 ? '+' : '-'}${Math.abs(a) === 1 ? '' : Math.abs(a)}x)}{x}`, ask: '極限値を求めよ', ans: `${a}`, a: `${a}` }; }),
    T('lim.rationalize-root', '12101', 60, { req: ['rationalize'], short: [], alt: [], ext: [] },
      () => { const a = nz(-4, 5), s = ri(1, 3), b = s * s, inner = `${b}${a > 0 ? '+' : '-'}${co(Math.abs(a))}x`, f = frac(a, 2 * s);
      return { look: `$x\\to0$ で $\\dfrac{0}{0}$、分子が根号の差`, how: `分子の有理化`,
        step: `分母分子に $\\sqrt{${inner}}+${s}$ を掛けると、分子は $${co(a)}x$、分母は $x(\\sqrt{${inner}}+${s})$`,
        q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{\\sqrt{${inner}}-${s}}{x}`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.cos-sin-combo', '12212', 120, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), b = ri(1, 4), f = frac(a * a, 2 * b);
      return { look: `$\\dfrac{0}{0}$ の形で、$1-\\cos$ と $\\sin$ が混ざっている`, how: `$x^2$ で分けて、$\\dfrac{1-\\cos ax}{x^2}$ と $\\dfrac{\\sin bx}{x}$ の2つの基本の極限にする`,
        step: `$\\dfrac{1-\\cos ${co(a)}x}{x\\sin ${co(b)}x}=\\dfrac{1-\\cos ${co(a)}x}{x^2}\\cdot\\dfrac{x}{\\sin ${co(b)}x}$。それぞれ $\\dfrac{${a * a}}{2}$ と $\\dfrac{1}{${b}}$ に近づく`,
        q: `\\displaystyle\\lim_{x\\to 0}\\dfrac{1-\\cos ${co(a)}x}{x\\sin ${co(b)}x}`, ask: '極限値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('lim.log-infinity', '12212', 120, { req: ['e-limit'], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 3), s = a > 0 ? '+' : '-', A = Math.abs(a);
      if (rand() < 0.5) return { look: `$\\infty\\cdot 0$ の形（対数の差に $x$ が掛かる）`, how: `対数を1つにまとめ、$t=\\dfrac{1}{x}$ と置いて $\\dfrac{\\log(1+t)}{t}\\to1$ の形にする`,
        step: `$x\\log\\left(1${s}\\dfrac{${A}}{x}\\right)$ で $t=\\dfrac{1}{x}$ とすると $\\dfrac{\\log(1${s}${co(A)}t)}{t}\\ (t\\to+0)$`,
        q: `\\displaystyle\\lim_{x\\to\\infty}x\\left\\{\\log(x${s}${A})-\\log x\\right\\}`, ask: '極限値を求めよ', ans: `${a}`, a: `${a}` };
      const b = ri(1, 3);
      return { look: `$1^{\\infty}$ の形`, how: `$e$ の定義 $(1+h)^{\\frac{1}{h}}\\to e$ の形に直す`,
        step: `$h=${a > 0 ? '' : '-'}\\dfrac{${A}}{x}$ と置くと、指数は $${co(b)}x=\\dfrac{${a * b}}{h}$。$\\left\\{(1+h)^{\\frac{1}{h}}\\right\\}^{${a * b}}$ の形`,
        q: `\\displaystyle\\lim_{x\\to\\infty}\\left(1${s}\\dfrac{${A}}{x}\\right)^{${co(b)}x}`, ask: '極限値を求めよ', ans: `e^(${a * b})`, a: `e^{${a * b}}` }; }),
    T('lim.riemann', '12312', 150, { req: ['riemann'], short: [], alt: [], ext: [] },
      () => { const how = `区分求積法：$\\lim_{n\\to\\infty}\\dfrac{1}{n}\\sum_{k=1}^{n}f\\left(\\dfrac{k}{n}\\right)=\\int_0^1 f(x)\\,dx$`, look = `$n\\to\\infty$ の和の極限で、項が $\\dfrac{k}{n}$ で書ける`;
      const form = ri(0, 2);
      if (form === 0) { const p = ri(1, 4);
        return { look, how, step: `$\\dfrac{1}{n}\\sum_{k=1}^{n}\\left(\\dfrac{k}{n}\\right)^{${p}}$ と書けるので $\\int_0^1 x^{${p}}\\,dx$`,
          q: `\\displaystyle\\lim_{n\\to\\infty}\\dfrac{1}{n^{${p + 1}}}\\sum_{k=1}^{n}${p === 1 ? 'k' : `k^{${p}}`}`, ask: '極限値を求めよ', ans: `1/${p + 1}`, a: `\\dfrac{1}{${p + 1}}` }; }
      if (form === 1) { const c = ri(1, 3);
        return { look, how, step: `$\\dfrac{1}{n}\\sum_{k=1}^{n}\\dfrac{1}{1+${c === 1 ? '' : c}\\frac{k}{n}}$ と書けるので $\\int_0^1\\dfrac{dx}{1+${co(c)}x}$`,
          q: `\\displaystyle\\lim_{n\\to\\infty}\\sum_{k=1}^{n}\\dfrac{1}{n+${co(c)}k}`, ask: '極限値を求めよ',
          ans: c === 1 ? 'log(2)' : `log(${1 + c})/${c}`, a: c === 1 ? '\\log 2' : `\\dfrac{1}{${c}}\\log ${1 + c}` }; }
      return { look, how, step: `$\\dfrac{1}{n}\\sum_{k=1}^{n}\\dfrac{1}{1+\\left(\\frac{k}{n}\\right)^2}$ と書けるので $\\int_0^1\\dfrac{dx}{1+x^2}$`,
        q: `\\displaystyle\\lim_{n\\to\\infty}\\sum_{k=1}^{n}\\dfrac{n}{n^2+k^2}`, ask: '極限値を求めよ', ans: 'π/4', a: '\\dfrac{\\pi}{4}' }; }),
  ],
  poly: [
    T('poly.factor-quadratic', '10110', 45, { req: ['factor-grouping'], short: [], alt: [], ext: [] },
      () => { let a, b, c, d; do { a = ri(1, 3); b = nz(-6, 6); c = ri(1, 3); d = nz(-6, 6); } while (gcd(a, b) !== 1 || gcd(c, d) !== 1);
      return { look: `$x^2$ の係数が $${a * c}$ の2次式`, how: `たすき掛け`, step: `$${a * c}=\\square\\times\\square$、$${b * d}=\\square\\times\\square$ と分け、たすきに掛けた和が $x$ の係数 $${a * d + b * c}$ になる組を探す`,
        q: poly([a * c, a * d + b * c, b * d]), ask: '因数分解せよ', ans: `((${a})x+(${b}))((${c})x+(${d}))`, a: `(${lin(a, b)})(${lin(c, d)})`, form: 'factor' }; }),
    T('poly.factor-cubic-sum', '00110', 30, { req: [], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), s = pick([1, -1]);
      return { look: `$x^3\\pm a^3$ の形`, how: `$x^3+a^3=(x+a)(x^2-ax+a^2)$、$x^3-a^3=(x-a)(x^2+ax+a^2)$`, step: `$${a ** 3}=${a}^3$`,
        q: `x^3${s > 0 ? '+' : '-'}${a ** 3}`, ask: '因数分解せよ', ans: `(x+(${s * a}))(x^2-(${s * a})x+${a * a})`, a: `(${lin(1, s * a)})(x^2${s > 0 ? '-' : '+'}${a === 1 ? '' : a}x+${a * a})`, form: 'factor' }; }),
    T('poly.factor-homogeneous', '00110', 40, { req: ['factor-grouping'], short: [], alt: [], ext: [] },
      () => { const a = nz(-5, 5), b = nz(-5, 5);
      return { look: `$x,\\ y$ の2次の同次式`, how: `$y$ を定数とみて、$x$ の2次式として因数分解`, step: `積が $${a * b}y^2$、和が $${a + b === 0 ? '0' : `${co(-(a + b))}y`}$ になる2つの式を探す`,
        q: `x^2${term(-(a + b), 'xy')}${term(a * b, 'y^2')}`, ask: '因数分解せよ', ans: `(x-(${a})y)(x-(${b})y)`, a: `(x${term(-a, 'y')})(x${term(-b, 'y')})`, form: 'factor' }; }),
    T('poly.expand-three-linear', '20020', 60, { req: [], short: ['vieta'], alt: [], ext: [] },
      () => { const a = nz(-4, 4), b = nz(-4, 4), c = nz(-4, 4);
      const cs = [1, a + b + c, a * b + b * c + c * a, a * b * c];
      return { look: `1次式3つの積`, how: `$(x+a)(x+b)(x+c)=x^3+(a+b+c)x^2+(ab+bc+ca)x+abc$`, step: `$a=${a},\\ b=${b},\\ c=${c}$ として $a+b+c,\\ ab+bc+ca,\\ abc$ を計算する`,
        q: `(${lin(1, a)})(${lin(1, b)})(${lin(1, c)})`, ask: '展開せよ', ans: pplain(cs), a: poly(cs), form: 'expand' }; }),
    T('poly.expand-cube', '10011', 45, { req: [], short: ['binomial'], alt: [], ext: [] },
      () => { const a = ri(1, 3), b = nz(-4, 4);
      const cs = [a ** 3, 3 * a * a * b, 3 * a * b * b, b ** 3];
      return { look: `1次式の3乗`, how: `$(p+q)^3=p^3+3p^2q+3pq^2+q^3$（二項定理）`, step: `$p=${co(a)}x,\\ q=${b}$ として各項を計算する`,
        q: `(${lin(a, b)})^3`, ask: '展開せよ', ans: pplain(cs), a: poly(cs), form: 'expand' }; }),
    T('poly.square-min', '11010', 40, { req: ['square'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 3), b = nz(-6, 6), c = ri(-5, 5), m = frac(4 * a * c - b * b, 4 * a);
      return { look: `$x^2$ の係数が正の2次関数`, how: `平方完成：$ax^2+bx+c=a\\left(x+\\dfrac{b}{2a}\\right)^2-\\dfrac{b^2-4ac}{4a}$`,
        step: `$y=${co(a)}\\left(x${fsig(frac(b, 2 * a))}\\right)^2${m.n === 0 ? '' : fsig(m)}$`,
        q: `y=${poly([a, b, c])}`, ask: '最小値を求めよ', ans: fplain(m), a: ftex(m) }; }),
    T('poly.square-min-interval', '11121', 75, { req: ['square'], short: [], alt: [], ext: [] },
      () => { const h = ri(-3, 3), k = ri(-5, 5), p = ri(-3, 2), q = p + ri(1, 3);
      const f = (x) => (x - h) ** 2 + k, m = h < p ? f(p) : h > q ? f(q) : k;
      return { look: `区間のついた2次関数の最小値`, how: `平方完成して、軸と区間の位置関係で場合を分ける`,
        step: `$y=${h === 0 ? 'x^2' : `(x${h > 0 ? '-' : '+'}${Math.abs(h)})^2`}${k === 0 ? '' : k > 0 ? `+${k}` : k}$。軸 $x=${h}$ と区間 $${p}\\le x\\le ${q}$ の位置を比べる`,
        q: `y=${poly([1, -2 * h, h * h + k])}\\quad(${p}\\le x\\le ${q})`, ask: '最小値を求めよ', ans: `${m}`, a: `${m}` }; }),
    T('poly.remainder', '21212', 150, { req: ['remainder'], short: [], alt: [], ext: [] },
      () => { const [a, b] = pick([[1, 2], [-1, 1], [1, -2], [2, -1], [1, 3], [-1, 2]]), n = ri(4, 8);
      const p = (a ** n - b ** n) / (a - b), q = (a * b ** n - b * a ** n) / (a - b);
      const rT = p === 0 ? `${q}` : poly([p, q]), rP = p === 0 ? `${q}` : `${p}x+(${q})`;
      return { look: `高い次数の式を2次式で割った余り`, how: `余りを $px+q$ と置き、割る式が $0$ になる $x$ を代入する（剰余の定理）`,
        step: `$x^{${n}}=(${lin(1, -a)})(${lin(1, -b)})Q(x)+px+q$ に $x=${a},\\ ${b}$ を代入して、$${co(a)}p+q=${a ** n}$、$${co(b)}p+q=${b ** n}$`,
        q: `x^{${n}}`, ask: `を $(${lin(1, -a)})(${lin(1, -b)})$ で割った余りを求めよ`, ans: rP, a: rT }; }),
    T('poly.symmetric-power', '22112', 120, { req: ['symmetry'], short: ['vieta'], alt: [], ext: [] },
      () => { const s = nz(-4, 4), p = nz(-5, 5), k = pick([3, 4]);
      const v = k === 3 ? s ** 3 - 3 * p * s : (s * s - 2 * p) ** 2 - 2 * p * p;
      return { look: `$x+y$ と $xy$ がわかっている対称式`, how: `対称式は、基本対称式 $x+y,\\ xy$ で表して計算する`,
        step: k === 3 ? `$x^3+y^3=(x+y)^3-3xy(x+y)$` : `$x^2+y^2=(x+y)^2-2xy=${s * s - 2 * p}$。$x^4+y^4=(x^2+y^2)^2-2(xy)^2$`,
        q: `x+y=${s},\\ xy=${p}`, ask: `のとき、$x^${k}+y^${k}$ の値を求めよ`, ans: `${v}`, a: `${v}` }; }),
    T('poly.square-range', '21131', 120, { req: ['square'], short: [], alt: [], ext: [] },
      () => { const h = ri(-2, 3), k = ri(-4, 4), p = ri(-3, 1), q = p + ri(2, 4);
      const f = (x) => (x - h) ** 2 + k, mn = h < p ? f(p) : h > q ? f(q) : k, mx = Math.max(f(p), f(q));
      return { look: `区間での最大値と最小値の差`, how: `平方完成して、軸と区間の位置を見る。最小は軸（区間の中にあれば）、最大は軸から遠い方の端`,
        step: `$y=${h === 0 ? 'x^2' : `(x${h > 0 ? '-' : '+'}${Math.abs(h)})^2`}${k === 0 ? '' : k > 0 ? `+${k}` : k}$。軸 $x=${h}$ と区間 $${p}\\le x\\le ${q}$ の両端からの距離を比べる`,
        q: `y=${poly([1, -2 * h, h * h + k])}\\quad(${p}\\le x\\le ${q})`, ask: '最大値と最小値の差を求めよ', ans: `${mx - mn}`, a: `${mx - mn}` }; }),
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
      return { look: `$15^\\circ$ の倍数の角`, how: `単位円で第1象限の角に直す（$15^\\circ,\\ 75^\\circ$ は加法定理）`, step: `$${radTeX}$ は $${deg}^\\circ$。第1象限の角と、$\\${fn}$ の符号を考える`,
        q: `\\${fn}${radTeX}`, ask: '値を求めよ', ans, a: tex(ans) };
    }),
    T('trig.double-angle', '11110', 50, { req: [], short: ['addition'], alt: [], ext: [] },
      () => { const [p, q, r] = pick([[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25]]);
      const which = pick(['sin', 'cos']);
      const s = frac(p, r), sin2 = frac(2 * p * q, r * r), cos2 = frac(q * q - p * p, r * r);
      return { look: `$\\sin\\theta$ から $2\\theta$ の値を求める`, how: `2倍角の公式`, step: which === 'sin' ? `$\\sin2\\theta=2\\sin\\theta\\cos\\theta$。$0<\\theta<\\dfrac{\\pi}{2}$ で $\\cos\\theta>0$ なので $\\cos\\theta=\\sqrt{1-\\sin^2\\theta}=${ftex(frac(q, r))}$` : `$\\cos2\\theta=1-2\\sin^2\\theta$`,
        q: `0<\\theta<\\dfrac{\\pi}{2},\\ \\sin\\theta=${ftex(s)}`, ask: `$\\${which} 2\\theta$ を求めよ`, ans: fplain(which === 'sin' ? sin2 : cos2), a: ftex(which === 'sin' ? sin2 : cos2) }; }),
    T('trig.synth-max', '01011', 40, { req: ['trig-synth'], short: [], alt: [], ext: [] },
      () => { const a = nz(-4, 4), b = nz(-4, 4), s = a * a + b * b;
      // √s を k√r（r に平方因子なし）に
      let kk = 1, rr = s; for (let f = 2; f * f <= rr; f++) while (rr % (f * f) === 0) { rr /= f * f; kk *= f; }
      const sq = rr === 1, r = kk, surdT = sq ? `${kk}` : `${kk === 1 ? '' : kk}\\sqrt{${rr}}`, surdP = sq ? `${kk}` : `${kk === 1 ? '' : `${kk}*`}sqrt(${rr})`;
      return { look: `$\\sin\\theta$ と $\\cos\\theta$ の1次式（角が同じ）`, how: `三角関数の合成：$a\\sin\\theta+b\\cos\\theta=\\sqrt{a^2+b^2}\\sin(\\theta+\\alpha)$`,
        step: `$\\sqrt{(${a})^2+(${b})^2}=${s === kk * kk * rr && !sq && kk > 1 ? `\\sqrt{${s}}=` : ''}${surdT}$。$\\sin(\\theta+\\alpha)$ の最大値は $1$`,
        q: `${co(a)}\\sin\\theta${b > 0 ? '+' : '-'}${co(Math.abs(b))}\\cos\\theta`, ask: '最大値を求めよ', ans: surdP, a: surdT }; }),
    T('trig.synth-min-interval', '11121', 75, { req: ['trig-synth'], short: [], alt: [], ext: [] },
      () => { const k = ri(1, 3), [A, B, al, m] = pick([['\\sqrt{3}', '', '\\dfrac{\\pi}{6}', ['1', '1']], ['\\sqrt{2}', '\\sqrt{2}', '\\dfrac{\\pi}{4}', ['sqrt(2)', '\\sqrt{2}']], ['', '\\sqrt{3}', '\\dfrac{\\pi}{3}', ['sqrt(3)', '\\sqrt{3}']]]);
      // k(A sinθ + B cosθ) = 2k sin(θ+α)（A=2cosα, B=2sinα）。0≦θ≦π で θ+α は α〜π+α、最小は 2k sin(π+α) = -2k sinα
      const cA = A === '' ? co(k) : `${k === 1 ? '' : k}${A}`, cB = B === '' ? co(k) : `${k === 1 ? '' : k}${B}`;
      const ansP = m[0] === '1' ? `${-k}` : `${-k}${'*' + m[0]}`, ansT = m[0] === '1' ? `${-k}` : `-${k === 1 ? '' : k}${m[1]}`;
      return { look: `合成できる式で、$\\theta$ の範囲に制限がある`, how: `三角関数の合成をして、$\\theta+\\alpha$ の範囲を求める`,
        step: `$${cA}\\sin\\theta+${cB}\\cos\\theta=${2 * k}\\sin\\left(\\theta+${al}\\right)$。$${al}\\le\\theta+${al}\\le\\pi+${al}$`,
        q: `${cA}\\sin\\theta+${cB}\\cos\\theta\\quad(0\\le\\theta\\le\\pi)`, ask: '最小値を求めよ', ans: ansP, a: ansT }; }),
    T('trig.sin-quadratic', '12221', 120, { req: ['addition'], short: ['square'], alt: [], ext: [] },
      () => { const b = nz(-6, 6), B = Math.abs(b), m = B <= 4 ? frac(8 + b * b, 8) : frac(B - 1, 1);
      return { look: `$\\cos2\\theta$ と $\\sin\\theta$ が混ざっている`, how: `2倍角で $\\sin\\theta$ だけの2次式にし、$-1\\le\\sin\\theta\\le1$ の範囲で最大を考える`,
        step: `$\\cos2\\theta=1-2\\sin^2\\theta$ より、$s=\\sin\\theta$ とすると $y=-2s^2${b > 0 ? '+' : '-'}${co(B)}s+1\\ (-1\\le s\\le1)$。軸は $s=${ftex(frac(b, 4))}$`,
        q: `y=\\cos2\\theta${b > 0 ? '+' : '-'}${co(B)}\\sin\\theta`, ask: '最大値を求めよ', ans: fplain(m), a: ftex(m) }; }),
    T('trig.sincos-symmetric', '22112', 120, { req: ['symmetry'], short: ['addition'], alt: [], ext: [] },
      () => { const [mm, d] = pick([[1, 2], [1, 3], [2, 3], [-1, 2], [1, 4], [3, 4], [-1, 3]]), k = pick([3, 4]), t = frac(mm, d), u = frac(mm * mm - d * d, 2 * d * d);
      const v = k === 3 ? frac(mm * (3 * d * d - mm * mm), 2 * d ** 3) : frac(2 * d ** 4 - (mm * mm - d * d) ** 2, 2 * d ** 4);
      return { look: `$\\sin\\theta+\\cos\\theta$ の値がわかっている`, how: `2乗して $\\sin\\theta\\cos\\theta$ を出し、対称式として計算する`,
        step: `両辺を2乗して $\\sin\\theta\\cos\\theta=${ftex(u)}$。${k === 3 ? '$\\sin^3\\theta+\\cos^3\\theta=(\\sin\\theta+\\cos\\theta)(1-\\sin\\theta\\cos\\theta)$' : '$\\sin^4\\theta+\\cos^4\\theta=1-2\\sin^2\\theta\\cos^2\\theta$'}`,
        q: `\\sin\\theta+\\cos\\theta=${ftex(t)}`, ask: `のとき、$\\sin^${k}\\theta+\\cos^${k}\\theta$ の値を求めよ`, ans: fplain(v), a: ftex(v) }; }),
    T('trig.sum-product-max', '22221', 150, { req: ['trig-synth'], short: ['symmetry'], alt: [], ext: [] },
      () => { const a = pick([1, 2]), b = nz(-3, 3), B = Math.abs(b);
      // t=sinθ+cosθ（-√2≦t≦√2）で y = a(t²-1)/2 + bt。下に凸なので、最大は b と同じ符号の端 t=±√2：a/2 + |b|√2
      return { look: `$\\sin\\theta\\cos\\theta$ と $\\sin\\theta+\\cos\\theta$ が混ざっている`, how: `$t=\\sin\\theta+\\cos\\theta$ と置いて $t$ の2次関数にする（$t$ の範囲は合成で求める）`,
        step: `$t=\\sin\\theta+\\cos\\theta=\\sqrt{2}\\sin\\left(\\theta+\\dfrac{\\pi}{4}\\right)$ より $-\\sqrt{2}\\le t\\le\\sqrt{2}$。$\\sin\\theta\\cos\\theta=\\dfrac{t^2-1}{2}$`,
        q: `y=${co(a)}\\sin\\theta\\cos\\theta${b > 0 ? '+' : '-'}${co(B)}(\\sin\\theta+\\cos\\theta)`, ask: '最大値を求めよ',
        ans: `${a}/2+${B}*sqrt(2)`, a: `${a === 2 ? '1' : '\\dfrac{1}{2}'}+${co(B)}\\sqrt{2}` }; }),
  ],
  explog: [
    T('explog.log-difference', '01100', 20, { req: [], short: [], alt: [], ext: [] },
      () => { const b = pick([2, 3, 5]), k = ri(1, 4), m = pick([3, 5, 6, 7, 10].filter(x => x % b !== 0));
      return { look: `底が同じ対数の差`, how: `$\\log_a M-\\log_a N=\\log_a\\dfrac{M}{N}$`, step: `$\\log_{${b}}\\dfrac{${b ** k * m}}{${m}}=\\log_{${b}}${b ** k}$`,
        q: `\\log_{${b}}${b ** k * m}-\\log_{${b}}${m}`, ask: '値を求めよ', ans: `${k}`, a: `${k}` }; }),
    T('explog.log-power-base', '01110', 30, { req: ['log-base'], short: [], alt: [], ext: [] },
      () => { const c = pick([2, 3]), p = ri(2, 3), q = nz(-4, 5);
      const f = frac(q, p);
      return { look: `底も真数も $${c}$ の累乗`, how: `底の変換：$\\log_{a}b=\\dfrac{\\log_{c}b}{\\log_{c}a}$`, step: `$\\log_{${c ** p}}${c}^{${q}}=\\dfrac{\\log_{${c}}${c}^{${q}}}{\\log_{${c}}${c}^{${p}}}$`,
        q: `\\log_{${c ** p}}${c}^{${q}}`.replace(`^{1}`, ''), ask: '値を求めよ', ans: fplain(f), a: ftex(f) }; }),
    T('explog.rational-exponent', '01010', 20, { req: [], short: [], alt: [], ext: [] },
      () => { const c = pick([2, 3]), p = ri(2, 3), q = nz(-3, 3), f = frac(q, p);
      const base = c ** p, val = q > 0 ? `${c ** q}` : `1/${c ** -q}`;
      return { look: `底 $${base}$ は $${c}$ の累乗`, how: `指数法則 $(a^p)^r=a^{pr}$`, step: `$${base}=${c}^{${p}}$`,
        q: `${base}^{${f.d === 1 ? f.n : `${f.n < 0 ? '-' : ''}\\frac{${Math.abs(f.n)}}{${f.d}}`}}`, ask: '値を求めよ', ans: val, a: tex(val) }; }),
    T('explog.change-of-base', '01101', 30, { req: ['log-base'], short: [], alt: [], ext: [] },
      () => { const a = pick([2, 3, 5]), b = pick([3, 5, 7].filter(x => x !== a)), k = ri(2, 4);
      return { look: `対数の積で、底と真数が入れかわっている`, how: `底の変換公式（底をそろえる）`, step: `$\\log_{${a}}${b}=\\dfrac{\\log ${b}}{\\log ${a}}$、$\\log_{${b}}${a ** k}=\\dfrac{${k}\\log ${a}}{\\log ${b}}$`,
        q: `\\log_{${a}}${b}\\cdot\\log_{${b}}${a ** k}`, ask: '値を求めよ', ans: `${k}`, a: `${k}` }; }),
    T('explog.exp-equation', '00000', 20, { req: ['exp-log-eq'], short: [], alt: [], ext: [] },
      () => { const b = pick([2, 3]), k = ri(2, 6), m = nz(-2, 3);
      return { look: `両辺を同じ底の累乗で表せる`, how: `指数を比べる`, step: `$${b ** k}=${b}^{${k}}$ なので $x${m > 0 ? '+' : '-'}${Math.abs(m)}=${k}$`,
        q: `${b}^{x${m > 0 ? '+' : '-'}${Math.abs(m)}}=${b ** k}`, ask: '$x$ を求めよ', ans: `${k - m}`, a: `x=${k - m}` }; }),
    T('explog.log-equation', '11121', 75, { req: ['exp-log-eq'], short: [], alt: [], ext: [] },
      () => { let i, j; do { i = ri(0, 3); j = ri(0, 3); } while (i >= j);
      const x0 = ri(1, 5), a = 2 ** i - x0, b = 2 ** j - x0, k = i + j;
      const lg2 = (c) => (c === 0 ? '\\log_2 x' : `\\log_2(${lin(1, c)})`);
      // 解は x0 だけ（もう一つの解 x1=-(a+b)-x0 は x1+a=-2^j<0 で真数条件をみたさない）
      return { look: `底が同じ対数の和が定数`, how: `真数条件を書いてから、$\\log_2 M+\\log_2 N=\\log_2 MN$ にまとめる`,
        step: `真数条件は $x>${Math.max(-a, -b)}$。$(${lin(1, a)})(${lin(1, b)})=${2 ** k}$ を解き、条件に合う解を選ぶ`,
        q: `${lg2(a)}+${lg2(b)}=${k}`, ask: '$x$ を求めよ', ans: `${x0}`, a: `x=${x0}` }; }),
    T('explog.exp-quadratic', '12121', 100, { req: ['exp-log-eq'], short: ['substitution'], alt: [], ext: [] },
      () => { let b, p, r, B; do { b = pick([2, 3]); p = ri(0, 3); r = ri(1, 4); B = r - b ** p; } while (B === 0);
      const C = r * b ** p, bt = Math.abs(B) === 1 ? `${b}^x` : `${Math.abs(B)}\\cdot ${b}^x`;
      return { look: `$${b * b}^x=(${b}^x)^2$ と $${b}^x$ がある`, how: `$t=${b}^x\\ (t>0)$ と置いて2次方程式`,
        step: `$t^2${B > 0 ? '+' : '-'}${co(Math.abs(B))}t-${C}=0$ より $(t-${b ** p})(t+${r})=0$。$t>0$ なので $t=${b ** p}$`,
        q: `${b * b}^x${B > 0 ? '+' : '-'}${bt}-${C}=0`, ask: '$x$ を求めよ', ans: `${p}`, a: `x=${p}` }; }),
    T('explog.log-ineq-count', '21131', 150, { req: ['exp-log-eq'], short: [], alt: [], ext: [] },
      () => { const a = ri(-3, 2), b = a + ri(1, 3), k = ri(2, 4);
      let cnt = 0; for (let x = b + 1; x <= b + 40; x++) if ((x - a) * (x - b) <= 2 ** k) cnt++;
      return { look: `底が $1$ より小さい対数の不等式`, how: `真数条件を書き、底をそろえてまとめる（底が $1$ より小さいので不等号の向きが変わる）`,
        step: `真数条件は $x>${b}$。$\\log_{\\frac{1}{2}}(${lin(1, -a)})(${lin(1, -b)})\\ge\\log_{\\frac{1}{2}}${2 ** k}$ で、底が $1$ より小さいので $(${lin(1, -a)})(${lin(1, -b)})\\le ${2 ** k}$`,
        q: `\\log_{\\frac{1}{2}}(${lin(1, -a)})+\\log_{\\frac{1}{2}}(${lin(1, -b)})\\ge -${k}`, ask: 'を満たす整数 $x$ の個数を求めよ', ans: `${cnt}`, a: `${cnt}` }; }),
    T('explog.exp-min', '12221', 120, { req: ['exp-log-eq'], short: ['square'], alt: [], ext: [] },
      () => { const B = pick([2, 3]), b = ri(1, 4), c = ri(-3, 8), m = c - b * b;
      return { look: `$${B * B}^x$ と $${B}^x$ の式の最小値`, how: `$t=${B}^x$ と置いて、$t>0$ での2次関数の最小値を考える`,
        step: `$t=${B}^x\\ (t>0)$ とすると $y=t^2-${2 * b}t${c === 0 ? '' : c > 0 ? `+${c}` : c}=(t-${b})^2${m === 0 ? '' : m > 0 ? `+${m}` : m}$。$t=${b}$ は $t>0$ の範囲にある`,
        q: `y=${B * B}^x-${2 * b}\\cdot ${B}^x${c === 0 ? '' : c > 0 ? `+${c}` : c}`, ask: '最小値を求めよ', ans: `${m}`, a: `${m}` }; }),
  ],
  seq: [
    T('seq.telescope-shift', '11112', 60, { req: ['telescope'], short: ['partial-frac'], alt: [], ext: [] },
      () => { const m = ri(0, 3), k0 = m === 0 ? 'k' : `k+${m}`, k1 = `k+${m + 1}`, d = m + 1;
      return { look: `分母が、1ずつ違う2つの1次式の積`, how: `部分分数分解して望遠鏡和：$\\dfrac{1}{A(A+1)}=\\dfrac{1}{A}-\\dfrac{1}{A+1}$`,
        step: `$\\dfrac{1}{${k0}}-\\dfrac{1}{${k1}}$ の和で、両端の $${d === 1 ? '1' : `\\dfrac{1}{${d}}`}$ と $-\\dfrac{1}{n+${d}}$ が残る`,
        q: `\\displaystyle\\sum_{k=1}^{n}\\dfrac{1}{${m === 0 ? 'k' : `(${k0})`}(${k1})}`, ask: '和を求めよ', ans: `n/(${d}*(n+${d}))`, a: `\\dfrac{n}{${d === 1 ? '' : d}(n+${d})}` }; }),
    T('seq.telescope-skip', '22122', 150, { req: ['telescope', 'partial-frac'], short: [], alt: [], ext: [] },
      () => { const c = pick([1, 2, 4]), f = frac(c, 4), h = frac(c, 2);
      return { look: `分母が、2ずつ違う2つの1次式の積（$k$ と $k+2$）`, how: `部分分数分解：$\\dfrac{1}{k(k+2)}=\\dfrac{1}{2}\\left(\\dfrac{1}{k}-\\dfrac{1}{k+2}\\right)$`,
        step: `1つおきに消えるので、両端に2項ずつ残る：$${h.n === 1 && h.d === 1 ? '' : ftex(h)}\\left(1+\\dfrac{1}{2}-\\dfrac{1}{n+1}-\\dfrac{1}{n+2}\\right)$`,
        q: `\\displaystyle\\sum_{k=1}^{n}\\dfrac{${c}}{k(k+2)}`, ask: '和を求めよ', ans: `${c}n(3n+5)/(4(n+1)(n+2))`,
        a: `\\dfrac{${f.n === 1 ? '' : f.n}n(3n+5)}{${f.d === 1 ? '' : f.d}(n+1)(n+2)}` }; }),
    T('seq.sigma-poly', '21010', 90, { req: [], short: ['telescope'], alt: [], ext: [] },
      () => { const a = ri(1, 3), b = ri(-4, 4), c = ri(-5, 5);
      const parts = `${co(a)}\\sum_{k=1}^{n}k^2${b ? `${b > 0 ? '+' : '-'}${co(Math.abs(b))}\\sum_{k=1}^{n}k` : ''}${c ? `${c > 0 ? '+' : '-'}${Math.abs(c)}n` : ''}`;
      return { look: `$k$ の2次式の和`, how: `和の公式：$\\sum_{k=1}^{n}k=\\dfrac{n(n+1)}{2}$、$\\sum_{k=1}^{n}k^2=\\dfrac{n(n+1)(2n+1)}{6}$`,
        step: `$${parts}$ と分けて、それぞれ公式を使う`,
        q: `\\displaystyle\\sum_{k=1}^{n}(${poly([a, b, c], 'k')})`, ask: '和を求めよ',
        ans: `${a}n(n+1)(2n+1)/6+(${b})n(n+1)/2+(${c})n`, a: fpoly([[frac(2 * a, 6), 'n^3'], [frac(3 * a + 3 * b, 6), 'n^2'], [frac(a + 3 * b + 6 * c, 6), 'n']]) }; }),
    T('seq.geometric-sum', '10110', 40, { req: [], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 5), r = pick([2, 3, -2, -3]), rr = r < 0 ? `(${r})` : `${r}`;
      // 和 = a(r^n-1)/(r-1)。係数 a/(r-1) を約分し、負なら (1-r^n) の形にする
      let cf = frac(a, r - 1), body = `${rr}^n-1`;
      if (cf.n < 0) { cf = { n: -cf.n, d: cf.d }; body = `1-${rr}^n`; }
      const aT = cf.n === 1 && cf.d === 1 ? body : `${ftex(cf)}\\left(${body}\\right)`;
      return { look: `公比 $${r}$ の等比数列の和`, how: `等比数列の和：$\\dfrac{a(r^n-1)}{r-1}\\ (r\\neq1)$`,
        step: `初項 $${a}$、公比 $${r}$、項数 $n$`,
        q: `\\displaystyle\\sum_{k=1}^{n}${a === 1 ? '' : `${a}\\cdot `}${rr}^{k-1}`, ask: '和を求めよ', ans: `${a}*((${r})^n-1)/(${r - 1})`, a: aT }; }),
    T('seq.recurrence-linear', '12111', 75, { req: ['recurrence'], short: [], alt: [], ext: [] },
      () => { const p = pick([2, 3]), al = ri(-4, 4), q = al * (1 - p); let c; do { c = ri(-3, 5); } while (c === al);
      const d = c - al, pn = `${p}^{n-1}`, lead = d === 1 ? pn : d === -1 ? `-${pn}` : `${d}\\cdot ${pn}`;
      const an = (s) => (al === 0 ? s : `${s}${al > 0 ? '-' : '+'}${Math.abs(al)}`);
      return { look: `$a_{n+1}=pa_n+q$ の形の漸化式`, how: `$\\alpha=p\\alpha+q$ の解 $\\alpha$ で $a_{n+1}-\\alpha=p(a_n-\\alpha)$ と変形`,
        step: `$\\alpha=${p}\\alpha${q === 0 ? '' : q > 0 ? `+${q}` : q}$ より $\\alpha=${al}$。$${an('a_{n+1}')}=${p}(${an('a_n')})$ で、$\\{${an('a_n')}\\}$ は公比 $${p}$ の等比数列`,
        q: `a_1=${c},\\ a_{n+1}=${p}a_n${q === 0 ? '' : q > 0 ? `+${q}` : q}`, ask: '一般項 $a_n$ を求めよ',
        ans: `${d}*${p}^(n-1)+(${al})`, a: `${lead}${al === 0 ? '' : al > 0 ? `+${al}` : al}` }; }),
    T('seq.arith-geo', '22212', 150, { req: [], short: [], alt: [], ext: [] },
      () => { const r = pick([2, 3]), c = ri(1, 3);
      const body = r === 2 ? '(n-1)2^n+1' : '(2n-1)3^n+1', f = r === 2 ? frac(c, 1) : frac(c, 4);
      return { look: `（等差数列）×（等比数列）の形の和`, how: `$S-${r}S$ を計算すると、等比数列の和が現れる`,
        step: `$S=${c === 1 ? '' : c}\\left(1+2\\cdot ${r}+3\\cdot ${r}^2+\\cdots+n\\cdot ${r}^{n-1}\\right)$ とし、$${r}S$ を1つずらして引く`,
        q: `\\displaystyle\\sum_{k=1}^{n}${c === 1 ? '' : c}k\\cdot ${r}^{k-1}`, ask: '和を求めよ',
        ans: `${c}*(1-(n+1)*${r}^n+n*${r}^(n+1))/${(r - 1) ** 2}`, a: f.n === 1 && f.d === 1 ? body : `${ftex(f)}\\left\\{${body}\\right\\}` }; }),
    T('seq.recurrence-diff', '21121', 120, { req: ['recurrence'], short: [], alt: [], ext: [] },
      () => { const r = pick([2, 3]), c = nz(-3, 3), d = ri(-3, 5), C = Math.abs(c);
      const coef = frac(c, r - 1), cst = frac(d * (r - 1) - c * r, r - 1);
      const lead = coef.n === coef.d ? `${r}^n` : coef.n === -coef.d ? `-${r}^n` : `${ftex(coef)}\\cdot ${r}^n`;
      const term = (e) => `${C === 1 ? '' : `${C}\\cdot `}${r}^{${e}}`;
      return { look: `階差 $a_{n+1}-a_n$ が等比数列`, how: `階差数列：$n\\ge2$ で $a_n=a_1+\\sum_{k=1}^{n-1}(a_{k+1}-a_k)$`,
        step: `$a_{k+1}-a_k=${c > 0 ? '' : '-'}${term('k')}$ より、$n\\ge2$ で $a_n=${d}${c > 0 ? '+' : '-'}\\sum_{k=1}^{n-1}${term('k')}$。最後に $n=1$ でも成り立つか確かめる`,
        q: `a_1=${d},\\ a_{n+1}=a_n${c > 0 ? '+' : '-'}${term('n')}`, ask: '一般項 $a_n$ を求めよ',
        ans: `${d}+(${c})*(${r}^n-${r})/${r - 1}`, a: `${lead}${cst.n === 0 ? '' : fsig(cst)}` }; }),
  ],
};
export { GEN, formOK };   // テスト（tests/drill_templates.test.mjs）用
const HINT_LABELS = ['着眼点', '技法', '変形の方向'];
export const TOPICS = [
  { id: 'diff', name: '微分', sub: '数III・積・商・合成関数', icon: 'd/dx' },
  { id: 'int', name: '積分', sub: '定積分・不定積分', icon: '∫' },
  { id: 'lim', name: '極限', sub: '数III・関数と数列', icon: 'lim' },
  { id: 'poly', name: '整式・2次関数', sub: '展開・因数分解・平方完成', icon: '( )' },
  { id: 'trig', name: '三角関数', sub: '値・2倍角・合成', icon: 'sin' },
  { id: 'explog', name: '指数・対数', sub: '数II・方程式', icon: 'log' },
  { id: 'seq', name: '数列', sub: '数B・和・漸化式', icon: 'Σ' },
  { id: 'mix', name: 'ミックス', sub: 'すべての分野から', icon: '∗' },
];
// ---------------------------------------------------------------- 計算帯（第5.3節）
// 上から順に判定する。level は画面に出す既存の段階、label はその名前（js/catalog.js の LEVELS：0 基礎・1 標準・2 入試基礎・3 入試標準）
export const BANDS = [
  { id: 'advanced', name: '発展', level: 3, label: LEVELS[3], desc: '技法を組み合わせ、新しい文字や補助の式を入れる計算' },
  { id: 'applied', name: '応用', level: 2, label: LEVELS[2], desc: '2つの技法や条件を組み合わせる計算（目安100秒以上）' },
  { id: 'standard', name: '標準', level: 1, label: LEVELS[1], desc: '書き換えを重ねる計算（目安50〜100秒）' },
  { id: 'basic', name: '基礎', level: 0, label: LEVELS[0], desc: '公式を1〜2回使う短い計算（目安45秒まで）' },
];
// v0.68.0：負荷（5軸の合計）で決める。最大の軸だけで決めると、1軸だけ高い短い問題が上の帯に入り、
//   帯どうしで手順の長さ・時間が重なっていた（docs/calculation-improvement-plan.md の「v0.68.0 の見直し」）
//   発展：合計 10 以上で、発想か技巧性が 3 ／ 応用：合計 7 以上 ／ 標準：合計 4〜6 ／ 基礎：合計 3 以下
export const LOAD = { standard: 4, applied: 7, advanced: 10 };
export const loadOf = (axes) => ['V', 'T', 'I', 'P', 'K'].reduce((a, k) => a + axes[k], 0);
export function bandOf(axes) {
  const L = loadOf(axes);
  if (L >= LOAD.advanced && (axes.I === 3 || axes.K === 3)) return BANDS[0];
  if (L >= LOAD.applied) return BANDS[1];
  if (L >= LOAD.standard) return BANDS[2];
  return BANDS[3];
}
// 帯ごとの目安の秒数の範囲（テストで守る）：帯が上がれば手順と時間がはっきり増えるように
export const SEC_RANGE = { 0: [15, 45], 1: [50, 100], 2: [100, 300], 3: [150, 400] };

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
    return { ...p, id, seed: seed >>> 0, topic: tpl.topic, field: f, tech: tpl.tech };
  } catch { return null; }
}

// 出題するテンプレートの範囲（v0.65.0）：分野（'mix' は全分野）・計算帯（既存の段階 0〜3。null はすべて）・解法カード
//   tech を指定したとき（集中練習）は分野を問わず、そのカードを req か short にもつテンプレート
export const BAND_MIN = 3;   // 計算帯で選ぶとき、テンプレートがこれより少ない分野は選べない
//   card：解法カード（req か short）のあるテンプレートだけ（混合モード C。v0.66.0）
export function poolFor(topic, { band = null, tech = null, card = false } = {}) {
  return TEMPLATES.filter(t => (tech ? [...t.tech.req, ...t.tech.short].includes(tech) : topic === 'mix' || t.topic === topic)
    && (band == null || bandOf(t.axes).level === band) && (!card || t.tech.req.length + t.tech.short.length > 0));
}

// 混合モード C の選択肢（v0.66.0）：正しいカード1枚と、紛らわしいカード3枚
//   正しいカード：問題ごとの指定（cards）か、テンプレートの req・short の最初。req・short・alt・cards はどれも誤りの選択肢にしない
//   誤りの選択肢：同じ分野のテンプレートで使うカードを先に、足りなければほかの分野から（乱数は rand）
export const DRILL_CARDS = [...new Set(TEMPLATES.flatMap(t => [...t.tech.req, ...t.tech.short]))];
export function cardChoices(p, n = 4) {
  const okSet = new Set([...(p.cards || []), ...p.tech.req, ...p.tech.short]);
  const answer = (p.cards || [...p.tech.req, ...p.tech.short])[0];
  const avoid = new Set([...okSet, ...p.tech.alt]);
  const same = [...new Set(TEMPLATES.filter(t => t.topic === p.topic).flatMap(t => [...t.tech.req, ...t.tech.short]))].filter(c => !avoid.has(c));
  const other = DRILL_CARDS.filter(c => !avoid.has(c) && !same.includes(c));
  const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const wrong = [...shuffle(same), ...shuffle(other)].slice(0, n - 1);
  return { answer, ok: okSet, options: shuffle([answer, ...wrong]) };
}
export function makeProblem(topic, opts = {}) {
  const pool = poolFor(topic, { band: opts.band, tech: opts.tech, card: opts.mode === 'C' });
  if (!pool.length) throw new Error('この条件の問題がありません');
  // ミックス（絞り込みなし）は、分野を先に選んでから（分野ごとのテンプレート数の差で偏らないように）。それ以外はテンプレートから
  const choose = () => (topic === 'mix' && opts.band == null && !opts.tech && opts.mode !== 'C' ? pick(GEN[pick(Object.keys(GEN))]) : pick(pool));
  for (let tries = 0; tries < 20; tries++) {
    const p = makeFromTemplate(choose().id, newSeed());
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

// 自己ベストの鍵：計算帯を選んだときは「分野@段階」（出題の範囲が違うので分ける。v0.65.0）
//   実戦モード D は「…:D」に分ける（時間の制限があるので。v0.66.0）。混合モード C・集中練習は自己ベストを付けない
const bestKey = (topic, band, mode = 'A') => (band == null ? topic : `${topic}@${band}`) + (mode === 'D' ? ':D' : '');
export const MODES = [
  { id: 'A', name: '通常', note: '分野を選んで解く。ヒントが使える。', rec: '1問ごとに記録し、自己ベストを付けます。' },
  { id: 'C', name: '混合', note: '全分野から交互に出す。解く前に「どの解法を使うか」を選ぶ。', rec: '解法の選択も記録します。自己ベストは付けません。' },
  { id: 'D', name: '実戦', note: '制限時間（目安の秒数の合計）の中で解く。ヒントは使えない。', rec: '時間内に解いた問題だけを記録し、実戦の自己ベストを付けます。' },
];

export function renderDrillHome(view, ctx, arg = '') {
  const st = ctx.state.drill || (ctx.state.drill = { size: 10, best: {} });
  // 解法カードからの集中練習：#drill=tech:<カードID>（v0.65.0）
  if (arg.startsWith('tech:')) {
    const tech = arg.slice(5);
    if (poolFor(null, { tech }).length) return runDrill(view, ctx, 'mix', { tech });
    ctx.toast('この解法カードの計算問題はまだありません');
  }
  const band = Number.isInteger(st.band) && BANDS.some(b => b.level === st.band) ? st.band : null;
  const mode = MODES.some(m => m.id === st.mode) ? st.mode : 'A';
  // 選べる計算帯：全体でテンプレートが BAND_MIN 以上あるもの（易しい順）
  const bands = [...BANDS].reverse().filter(b => poolFor('mix', { band: b.level }).length >= BAND_MIN);
  view.innerHTML = `
    <div class="fade-in">
      <div class="kicker">計算トレーニング</div>
      <h1>計算</h1>
      <p class="sub">その場で作る計算問題を、入力して自動採点します。正確さを優先して、慣れたら速さも。</p>
      ${nextHTML(ctx, st.log)}
      <h2 class="dstep"><span aria-hidden="true">1</span>練習のしかた</h2>
      <div class="segment dmode" role="group" aria-label="練習のしかた">${MODES.map(m => `<button data-m="${m.id}" class="${mode === m.id ? 'on' : ''}" aria-pressed="${mode === m.id}">${m.name}</button>`).join('')}</div>
      <p class="muted small dmode-note">${MODES.find(m => m.id === mode).note}<br><span class="drec">${MODES.find(m => m.id === mode).rec}</span></p>
      <h2 class="dstep"><span aria-hidden="true">2</span>難しさ</h2>
      <div class="segment dband" role="group" aria-label="難しさ"><button data-b="" class="${band == null ? 'on' : ''}" aria-pressed="${band == null}">すべて</button>${bands.map(b => `<button data-b="${b.level}" class="${band === b.level ? 'on' : ''}" aria-pressed="${band === b.level}">${b.label}</button>`).join('')}</div>
      <p class="muted small dband-note">${band == null ? `基礎・標準・入試基礎をまぜて出します。${bands.map(b => `${b.label}：${b.desc}`).join('。')}。` : `「${LEVELS[band]}」の問題だけを出します（${BANDS.find(b => b.level === band).desc}）。問題の種類が${BAND_MIN}つ未満の分野は選べません。`}</p>
      <h2 class="dstep"><span aria-hidden="true">3</span>${mode === 'C' ? '始める' : '分野を選んで始める'}</h2>
      <div class="toolbar"><span class="muted">1セット</span>
        <select id="dsize" aria-label="1セットの問題数">${[5, 10, 20].map(n => `<option value="${n}" ${n === st.size ? 'selected' : ''}>${n}問</option>`).join('')}</select></div>
      <div class="drill-grid">${(mode === 'C' ? TOPICS.filter(t => t.id === 'mix') : band == null ? TOPICS : [...TOPICS].sort((x, y) => (poolFor(y.id, { band }).length >= BAND_MIN) - (poolFor(x.id, { band }).length >= BAND_MIN))).map(t => {   // 計算帯を選んだときは選べる分野を先に。混合はミックスだけ
        const b = (st.best || {})[bestKey(t.id, band, mode)];
        const nT = band == null && mode !== 'C' ? Infinity : poolFor(t.id, { band, card: mode === 'C' }).length, off = nT < BAND_MIN;
        return `<button class="drill-card" data-t="${t.id}" ${off ? 'disabled aria-disabled="true"' : ''}>
          <span class="dicon">${t.icon}</span>
          <b>${t.name}</b><span>${t.sub}</span>
          <small>${off ? (nT ? `この難しさは${nT}種類だけ` : 'この難しさの問題はまだありません') : mode === 'C' ? `${nT}種類から交互に` : b ? `ベスト ${b.ok}/${b.n}・${fmtTime(b.ms)}` : 'まだ記録なし'}</small>
        </button>`;
      }).join('')}</div>
      ${feelHTML(ctx, st.log)}
    </div>`;
  view.querySelectorAll('.dfeel b, .dnext b').forEach(el => ctx.math(el));   // カード名に数式があるとき
  view.querySelector('#dsize').addEventListener('change', (e) => { (ctx.state.drill || (ctx.state.drill = { size: 10, best: {} })).size = +e.target.value; ctx.save(); });
  view.querySelectorAll('.dband button').forEach(b => b.addEventListener('click', () => {
    const d = ctx.state.drill || (ctx.state.drill = { size: 10, best: {} });
    if (b.dataset.b === '') delete d.band; else d.band = +b.dataset.b;
    ctx.save();
    keepScroll(() => renderDrillHome(view, ctx));
  }));
  view.querySelectorAll('.dmode button').forEach(b => b.addEventListener('click', () => {
    const d = ctx.state.drill || (ctx.state.drill = { size: 10, best: {} });
    if (b.dataset.m === 'A') delete d.mode; else d.mode = b.dataset.m;
    ctx.save();
    keepScroll(() => renderDrillHome(view, ctx));
  }));
  view.querySelectorAll('.drill-card:not([disabled])').forEach(b => b.addEventListener('click', () => runDrill(view, ctx, b.dataset.t, { band, mode })));
}

function fmtTime(ms) { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`; }

// ---------------------------------------------------------------- 計算の手応え（v0.67.0。js/drillfeel.js）
// 記録が数えられる解法カード：テンプレートの req・short。問題ごとの指定（cards。int.classic）があるテンプレートは、種から問題を作り直して使う
let perProblemCards = null;
const feelCache = new Map();
function entryCards(e) {
  const tpl = templateById(e.d);
  if (!tpl) return [];
  if (!perProblemCards) perProblemCards = new Set(TEMPLATES.filter(t => (makeFromTemplate(t.id, 1) || {}).cards).map(t => t.id));
  if (!perProblemCards.has(tpl.id)) return [...tpl.tech.req, ...tpl.tech.short];
  const k = `${e.d}|${e.s}`;
  if (!feelCache.has(k)) { const p = Number.isInteger(e.s) ? makeFromTemplate(e.d, e.s) : null; feelCache.set(k, p && p.cards ? p.cards : [...tpl.tech.req, ...tpl.tech.short]); }
  return feelCache.get(k);
}
export function drillFeel(log, now = Date.now()) {
  return cardFeel(log, { now, cardsOf: entryCards, secOf: (id) => (templateById(id) || {}).sec || null });
}
export { feelText, FEEL_LABELS };

// 切り替えで描き直しても、スクロール位置を保つ（v0.68.0）
function keepScroll(fn) { const y = window.scrollY; fn(); window.scrollTo(0, y); }

// 次の一手（v0.68.0）：手応えの「復習どき」「練習中」のうち先頭の1つを、計算トップの上に出す
function nextHTML(ctx, log) {
  const f = drillFeel(log).find(x => x.status === 'review' || x.status === 'practice');
  if (!f) return '';
  const name = (ctx.techName && ctx.techName(f.card)) || f.card;
  return `<div class="dnext"><div><span class="chip dfeel-st st-${f.status}">${FEEL_LABELS[f.status]}</span> <b>次の一手：${ctx.esc(name)}</b>
    <div class="muted small">${feelText(f)}。この解法だけを集中して練習できます。</div></div>
    <a class="btn primary small" href="#drill=tech:${ctx.esc(f.card)}">集中練習</a></div>`;
}

// 計算トップの「計算の手応え」：解法カードごと。カードのページ（問題バンクの問題が並ぶ）と集中練習へ
function feelHTML(ctx, log) {
  const fs = drillFeel(log);
  if (!fs.length) return '';
  const row = (f) => {
    const name = (ctx.techName && ctx.techName(f.card)) || f.card;
    return `<li class="dfeel-row"><div class="dfeel-main"><span class="chip dfeel-st st-${f.status}">${FEEL_LABELS[f.status]}</span> <b>${ctx.esc(name)}</b>
      <div class="muted small">${feelText(f)}</div></div>
      <div class="dfeel-go"><a class="btn small" href="#tech=${ctx.esc(f.card)}">カード</a><a class="btn small" href="#drill=tech:${ctx.esc(f.card)}">集中練習</a></div></li>`;
  };
  const head = fs.slice(0, 6), rest = fs.slice(6);
  return `<h2 class="dfeel-h">計算の手応え</h2>
    <p class="muted small">解法ごとに、直近${FEEL.window}回の計算の記録から出した目安です（解法カードの習熟の判定とは別の物差し）。記録が${FEEL.minN}回たまるまでは「記録が少ない」と出ます。カードには、その解法を使う問題集の問題が並んでいます。</p>
    <ul class="dfeel">${head.map(row).join('')}</ul>
    ${rest.length ? `<details class="dfeel-more"><summary>ほかの${rest.length}つの解法</summary><ul class="dfeel">${rest.map(row).join('')}</ul></details>` : ''}`;
}

// opts：{ band }（計算帯）・{ tech }（解法カードの集中練習。モード B）・{ mode: 'A'|'C'|'D' }（v0.66.0）
function runDrill(view, ctx, topic, opts = {}) {
  const mode = opts.tech ? 'B' : opts.mode || 'A';
  // state.drill は同期・別のタブとの合わせで別のオブジェクトに置き換わることがあるので、書くときに取り直す（v0.60.0）
  const drillState = () => ctx.state.drill || (ctx.state.drill = { size: 10, best: {} });
  const n = drillState().size || 10;
  const probs = [];
  for (let i = 0; i < n; i++) probs.push(makeProblem(topic, opts));
  const focus = opts.tech ? (ctx.techName && ctx.techName(opts.tech)) || opts.tech : null;
  // 集中練習は、終えたら（やめたら）カードへ戻る
  const leave = () => { ctx.setImmersive(false); if (opts.tech) ctx.go(`#tech=${opts.tech}`); else renderDrillHome(view, ctx); };
  const res = [], picks = [], rows = [];   // picks：混合 C で選んだ解法の正誤。rows：結果画面の1問ごとの行（v0.68.0）
  const t0 = Date.now();
  let i = 0;
  ctx.setImmersive(true);
  const T = TOPICS.find(t => t.id === topic);
  const title = focus ? `集中練習：${ctx.esc(focus)}` : `${mode === 'C' ? '混合（全分野）' : mode === 'D' ? `実戦・${T.name}` : T.name}${opts.band == null ? '' : `・${LEVELS[opts.band]}`}`;
  // 実戦 D：制限時間は、出す問題の目安の秒数の合計。時間切れなら、そのとき解いていた問題からあとは記録しない
  const limit = mode === 'D' ? probs.reduce((a, p) => a + templateById(p.id).sec, 0) * 1000 : 0;
  let timer = null, timedOut = false;
  if (mode === 'D') {
    timer = setInterval(() => {
      const tm = view.querySelector('#dtm');
      if (!tm || !document.body.contains(tm)) { clearInterval(timer); return; }   // 画面を離れた
      const left = limit - (Date.now() - t0);
      if (left <= 0) { clearInterval(timer); timedOut = true; finish(); return; }
      tm.textContent = `残り ${fmtTime(left)}`;
      tm.classList.toggle('low', left < 30000);
    }, 250);
  }

  function show() {
    const p = probs[i];
    const shownAt = Date.now();
    const choice = mode === 'C' ? cardChoices(p) : null;
    let picked = null;
    view.innerHTML = `
      <div class="fade-in drill">
        <div class="player-top"><button class="icon-btn" id="dquit" aria-label="やめる">×</button>
          <div class="progress"><div style="width:${Math.round(i / n * 100)}%"></div></div>
          <span class="count">${i + 1} / ${n}</span></div>
        ${mode === 'D' ? `<div class="dtimer" id="dtm" role="timer" aria-live="off">残り ${fmtTime(Math.max(0, limit - (Date.now() - t0)))}</div>` : ''}
        <div class="kicker">${title}</div>
        <div class="dmeta"><span class="chip dlv lv-${bandOf(templateById(p.id).axes).level}">${bandOf(templateById(p.id).axes).label}</span><span class="muted small">目安 ${templateById(p.id).sec}秒</span></div>
        <div class="dq"><div class="dask">${p.ask.replace(/\$([^$]+)\$/g, (_, m) => `<span class="m">$${m}$</span>`)}</div><div class="dexpr" id="dexpr"></div></div>
        <div class="dhints" id="dh"></div>
        ${choice ? `<div class="dchoice" id="dch"><p class="dch-q">どの解法を使う？</p><div class="dch-opts">${choice.options.map(c => `<button type="button" class="btn dch-opt" data-c="${ctx.esc(c)}">${ctx.esc((ctx.techName && ctx.techName(c)) || c)}</button>`).join('')}</div><div class="dch-fb" id="dchfb" aria-live="polite"></div></div>` : ''}
        <div id="dsolve" ${choice ? 'hidden' : ''}>
        <div class="answer-row"><input class="answer-input" id="dans" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="${p.form === 'factor' ? '例：(x+1)(2x-3)' : p.form === 'expand' ? '例：x^3+2x^2-x+5' : p.topic === 'seq' ? '例：n(n+1)/2' : '答えを入力'}"></div>
        <div class="preview" id="dpv"></div>
        <div class="keypad" id="dkp">${(p.topic === 'seq' ? KEYS.map(k => (k === 'y' ? 'n' : k)) : KEYS).map(k => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>
        <div class="btn-row">${mode === 'D' ? '' : '<button class="btn" id="dhint" aria-describedby="dhintnote">ヒント 1/3</button>'}<button class="btn primary" id="dgo">判定</button></div>
        ${mode === 'D' ? '' : '<p class="muted small dhint-note" id="dhintnote">ヒントを開いて正解しても記録に残ります（段数つき）。3段のあとは答えを見られます（不正解として記録）。</p>'}
        <div id="dfb"></div>
        </div>
      </div>`;
    ctx.tex(view.querySelector('#dexpr'), p.q, true);
    // 混合 C：先に解法を選ぶ。選ぶと正誤と正しいカードを出し、解く欄を開く
    if (choice) {
      ctx.math(view.querySelector('#dch'));
      view.querySelectorAll('.dch-opt').forEach(b => b.addEventListener('click', () => {
        if (picked) return;
        picked = b.dataset.c;
        const good = choice.ok.has(picked);
        view.querySelectorAll('.dch-opt').forEach(x => { x.disabled = true; if (choice.ok.has(x.dataset.c)) x.classList.add('ok'); else if (x === b) x.classList.add('ng'); });
        const names = [...choice.ok].map(c => (ctx.techName && ctx.techName(c)) || c);
        const fb = view.querySelector('#dchfb');
        fb.innerHTML = good ? 'その解法で解けます。計算しよう。' : `この問題は「${ctx.esc(names.join('」「'))}」で解きます。`;
        ctx.math(fb);
        view.querySelector('#dsolve').hidden = false;
        view.querySelector('#dans').focus({ preventScroll: true });
      }));
    }
    ctx.math(view.querySelector('.dask'));
    const inp = view.querySelector('#dans'), pv = view.querySelector('#dpv');
    if (!choice) inp.focus({ preventScroll: true });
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
    view.querySelector('#dquit').addEventListener('click', leave);

    // 4段のヒント（v0.62.0）：1 着眼点 → 2 技法 → 3 変形の方向 → 4 答え。開いた段数を記録する（4 は答えを見たので不正解）
    let hOpen = 0;
    const hintBtn = view.querySelector('#dhint');
    if (hintBtn) hintBtn.addEventListener('click', () => {
      if (hOpen === 3) { hOpen = 4; settle(false, '', true); return; }
      hOpen++;
      const box = document.createElement('div');
      box.className = 'dhint fade-in';
      // 解法カード：問題ごとの指定（cards。int.classic の6問）があればそれ、なければテンプレートの req・short・alt
      const cards = hOpen === 2 && ctx.techName ? (p.cards || [...p.tech.req, ...p.tech.short, ...p.tech.alt]).map(ctx.techName).filter(Boolean) : [];
      box.innerHTML = `<span class="dhint-l">${HINT_LABELS[hOpen - 1]}</span><div>${ctx.esc([p.look, p.how, p.step][hOpen - 1])}${cards.length ? `<div class="dhint-cards"><span class="muted small">解法カード</span>${cards.map(c => `<span class="chip tech">${ctx.esc(c)}</span>`).join('')}</div>` : ''}</div>`;
      view.querySelector('#dh').appendChild(box);
      ctx.math(box);
      // 3段まではヒント。4回目は答えを見る（不正解として記録する）ことを、押す前にボタンで示す
      hintBtn.textContent = hOpen === 3 ? '答えを見る（不正解として記録）' : `ヒント ${hOpen + 1}/3`;
      hintBtn.classList.toggle('dshow', hOpen === 3);
      inp.focus({ preventScroll: true });
    });

    // 判定のあと・答えを見たあと（viewed）：記録して、結果と「次へ」を出す
    function settle(ok, note, viewed = false) {
      if (timedOut) return;
      res.push(ok);
      rows.push({ p, ok, h: hOpen, ms: Date.now() - shownAt, viewed });
      if (picked) picks.push(choice.ok.has(picked));
      // 1問ごとの記録（v0.60.0）：テンプレートID・種で問題を作り直せる。時間は1時間で頭打ち（開いたまま離れた場合）。h は開いたヒントの段数（v0.62.0）
      const now = Date.now();
      addDrillLog(drillState(), { d: p.id, s: p.seed, t: now, ok: ok ? 1 : 0, ms: Math.min(now - shownAt, 3600000), ...(note ? { f: 1 } : {}), ...(hOpen ? { h: hOpen } : {}), ...(mode === 'A' ? {} : { md: mode }), ...(picked ? { pk: picked, pc: choice.ok.has(picked) ? 1 : 0 } : {}) });
      ctx.save();
      if (!viewed) ctx.play(ok ? 'correct' : 'wrong');
      inp.readOnly = true;
      view.querySelector('#dgo').remove();
      if (hintBtn) hintBtn.remove();
      const fb = view.querySelector('#dfb');
      const head = viewed ? '答えを見ました' : ok ? (hOpen ? `正解（ヒント ${hOpen}段）` : '正解') : '違います';
      fb.innerHTML = `<div class="result ${ok ? 'ok' : 'ng'} fade-in"><span class="mark">${ok ? ctx.ICON.ok : ctx.ICON.ng}</span><div>${head}${note ? `<small>${note}</small>` : ''}${viewed ? '<small>不正解として記録しました。次に出たときは、ヒントの段を少なくして解いてみよう。</small>' : ''}</div></div>
        ${ok ? '' : `<div class="solution"><div class="title">答</div><div class="dans" id="dkey"></div></div>`}
        <button class="btn primary block" id="dnext" style="margin-top:12px">${i + 1 < n ? '次へ' : '結果を見る'}</button>`;
      if (!ok) ctx.tex(fb.querySelector('#dkey'), p.a, true);
      const next = () => { i++; i < n ? show() : finish(); };
      fb.querySelector('#dnext').addEventListener('click', next);
      if (ok) setTimeout(() => { if (document.body.contains(fb) && fb.querySelector('#dnext')) next(); }, 650);
    }

    view.querySelector('#dgo').addEventListener('click', () => {
      const v = inp.value.trim();
      if (!v) return;
      const r = checkField(p.field, { mode: 'plain', text: v });
      if (r.syntax) { view.querySelector('#dfb').innerHTML = `<div class="inline-err">${ctx.esc(r.error || '書き方を確かめてください')}</div>`; return; }
      let ok = r.ok === true, note = '';
      if (ok && !formOK(v, p.form)) { ok = false; note = p.form === 'factor' ? '値は合っていますが、因数分解した形（積の形）で答えます。' : '値は合っていますが、展開した形（和の形）で答えます。'; }
      settle(ok, note);
    });
  }

  // 間違えた問題の解法（v0.67.0）：カードへのリンク。カードには、その解法を使う問題集の問題が並ぶ（問題バンクへの橋渡し）
  function missHTML() {
    const ids = [];
    res.forEach((ok, k) => {
      if (ok) return;
      const p = probs[k], c = (p.cards || [...p.tech.req, ...p.tech.short])[0];
      if (c && !ids.includes(c) && c !== opts.tech) ids.push(c);
    });
    if (!ids.length) return '';
    return `<div class="dmiss"><p class="small" style="margin:0 0 6px"><b>間違えた問題の解法</b>：カードで考え方と、この解法を使う問題集の問題を見られます。</p>
      <div class="dmiss-cards">${ids.slice(0, 4).map(c => `<a class="chip tech" href="#tech=${ctx.esc(c)}">${ctx.esc((ctx.techName && ctx.techName(c)) || c)}</a>`).join('')}</div></div>`;
  }

  function finish() {
    if (timer) clearInterval(timer);
    const ms = Math.min(Date.now() - t0, limit || Infinity), ok = res.filter(Boolean).length, left = n - res.length;
    const st = drillState();
    st.best = st.best || {};
    // 自己ベスト：集中練習（B）・混合（C）では付けない。計算帯を選んだときは「分野@段階」、実戦（D）は「…:D」に分けて付ける
    const key = bestKey(topic, opts.band, mode), noBest = mode === 'B' || mode === 'C', prev = noBest ? null : st.best[key];
    const better = !noBest && (!prev || ok / n > prev.ok / prev.n || (ok / n === prev.ok / prev.n && ms < prev.ms));
    if (better) st.best[key] = { ok, n, ms, at: Date.now() };
    ctx.save();
    ctx.play('finish');
    view.innerHTML = `
      <div class="fade-in">
        <div class="kicker">${title}</div>
        <h1>${ok} / ${n} 正解</h1>
        ${timedOut && left ? `<p class="sub">時間切れ：${left}問 解けませんでした（記録には残しません）。</p>` : ''}
        ${mode === 'C' ? `<p class="sub">解法の選択：${picks.filter(Boolean).length} / ${picks.length} 正解</p>` : ''}
        <div class="stat-row">
          <div class="stat"><b>${Math.round(ok / n * 100)}%</b><span>正答率</span></div>
          <div class="stat"><b>${fmtTime(ms)}</b><span>かかった時間</span></div>
          <div class="stat"><b>${Math.round(ms / Math.max(1, res.length) / 1000)}秒</b><span>1問あたり</span></div>
        </div>
        <p class="muted small dsum">${res.length}問の記録を残しました。${noBest ? `${mode === 'C' ? '混合' : '集中練習'}では自己ベストを付けません。` : better ? (prev ? '<b>自己ベストを更新しました。</b>' : 'この組み合わせの最初の記録を、自己ベストにしました。') : prev ? `自己ベストは ${prev.ok}/${prev.n}・${fmtTime(prev.ms)}（更新なし）。` : ''}手応えは、計算トップの「計算の手応え」に反映されます。</p>
        <ol class="drows">${rows.map((r, k) => `<li class="${r.ok ? 'ok' : 'ng'}"><span class="dr-mark" aria-label="${r.ok ? '正解' : '不正解'}">${r.ok ? '○' : '×'}</span><span class="dr-q" data-k="${k}"></span><span class="dr-meta"><span class="chip dlv lv-${bandOf(templateById(r.p.id).axes).level}">${bandOf(templateById(r.p.id).axes).label}</span> ${Math.round(r.ms / 1000)}秒${r.viewed ? '・答えを見た' : r.h ? `・ヒント${r.h}段` : ''}</span></li>`).join('')}</ol>
        ${missHTML()}
        <div class="btn-row"><button class="btn" id="dagain">もう一度</button><button class="btn primary" id="dhome">${opts.tech ? 'カードに戻る' : '計算トップへ'}</button></div>
      </div>`;
    ctx.setImmersive(false);
    if (view.querySelector('.dmiss')) ctx.math(view.querySelector('.dmiss'));
    view.querySelectorAll('.dr-q').forEach(el => ctx.tex(el, rows[+el.dataset.k].p.q, false));
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    ctx.birdSay(pick(ok === n
      ? ['全問正解！ 計算が安定してきました。', 'パーフェクト！ 手が覚えてきましたね。', '全問正解です。次は時間を少し縮めてみよう。']
      : ok >= n * 0.7
        ? ['いい調子です。間違えた形を、次はゆっくり確かめよう。', 'あと少しで全問正解！ 間違えた1問を見直そう。', 'だいぶ安定してきました。ミスの形をメモしておくと減らせます。']
        : ['計算はまず正確さから。符号と係数を1つずつ確認しよう。', '焦らなくて大丈夫。途中式を1行ずつ書くとミスが減ります。', 'ゆっくりでいいので、まずは全部合わせることを目指そう。']), { sound: false });
    view.querySelector('#dagain').addEventListener('click', () => runDrill(view, ctx, topic, opts));
    view.querySelector('#dhome').addEventListener('click', leave);
  }
  show();
}
