// 計算トレーニング：テンプレートから問題をその場で作り、入力した答えを自動採点する
import { parse, toTeX } from './parser.js';
import { parseSpec, checkField } from './answer.js';
import { addDrillLog } from './store.js';
import { LEVELS } from './catalog.js';
import { cardFeel, feelText, FEEL_LABELS, FEEL } from './drillfeel.js';

export const FILE_VERSION = '0.70.15';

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
  calc2: [
    // ---- 数IIの微積分（v0.70.0）。移した4つ（int.quadratic-definite・int.one-sixth・diff.cubic-extremum・int.area-parabola-line）は ID を変えずに上に置く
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
    T('diff.cubic-extremum', '21121', 120, { req: ['monotonic'], short: [], alt: [], ext: [] },
      () => { const p = ri(-3, 2), q = p + 2 * ri(1, 2), b2 = -3 * (p + q) / 2, b1 = 3 * p * q, c = ri(-5, 5);
      const v = p ** 3 + b2 * p * p + b1 * p + c;   // 極大は小さい方の解 x=p
      return { look: `3次関数の極値`, how: `$f'(x)=0$ の解を求め、増減表で極大と極小を決める`,
        step: `$f'(x)=${poly([3, 2 * b2, b1])}=3(${lin(1, -p)})(${lin(1, -q)})$。$x=${p}$ の前後で $f'(x)$ は正から負に変わる`,
        q: `f(x)=${poly([1, b2, b1, c])}`, ask: '極大値を求めよ', ans: `${v}`, a: `${v}` }; }),
    T('int.area-parabola-line', '21212', 150, { req: ['area'], short: [], alt: [], ext: [] },
      () => { const al = ri(-3, 1), be = al + ri(1, 4), m = nz(-3, 3), k = ri(-4, 4), b = m - (al + be), c = k + al * be, d = be - al, S = frac(d ** 3, 6);
      return { look: `放物線と直線で囲まれた部分の面積`, how: `交点を求め、$\\int_\\alpha^\\beta(x-\\alpha)(x-\\beta)\\,dx=-\\dfrac{(\\beta-\\alpha)^3}{6}$ を使う`,
        step: `交点の $x$ 座標は、$${poly([1, b - m, c - k])}=0$ を解いて $x=${al},\\ ${be}$。区間では直線が上にある`,
        q: `y=${poly([1, b, c])},\\quad y=${poly([m, k])}`, ask: 'で囲まれた部分の面積を求めよ', ans: fplain(S), a: ftex(S) }; }),
    T('calc2.deriv-value', '00000', 20, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 3), b = ri(-5, 5), c = ri(-6, 6), d = ri(-5, 5), k = nz(-3, 3), v = 3 * a * k * k + 2 * b * k + c;
      return { look: `整式の関数の微分係数`, how: `$(x^n)'=nx^{n-1}$ で $f'(x)$ を求め、$x=${k}$ を代入する`, step: `$f'(x)=${poly([3 * a, 2 * b, c])}$`,
        q: `f(x)=${poly([a, b, c, d])}`, ask: `$f'(${k})$ を求めよ`, ans: `${v}`, a: `${v}` }; }),
    T('calc2.definite-poly', '10010', 35, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 3), b = ri(-4, 4), c = ri(-5, 5), k = ri(1, 3), S = frac(2 * a * k ** 3 + 3 * b * k * k + 6 * c * k, 6);
      return { look: `整式の定積分`, how: `項ごとに原始関数を求め、上端の値から下端の値を引く`, step: `原始関数は $${fpoly([[frac(a, 3), 'x^{3}'], [frac(b, 2), 'x^{2}'], [frac(c, 1), 'x']])}$。下端 $0$ では $0$`,
        q: `\\displaystyle\\int_0^{${k}}(${poly([a, b, c])})\\,dx`, ask: '値を求めよ', ans: fplain(S), a: ftex(S) }; }),
    T('calc2.antideriv', '10011', 40, { req: [], short: [], alt: [], ext: [] },
      () => { const a = nz(-2, 2), b = ri(-3, 3), c = ri(-5, 5), k = nz(-2, 2), m = ri(-6, 6), d = m - (a * k ** 3 + b * k * k + c * k);
      return { look: `導関数と1点での値から、もとの関数を求める`, how: `不定積分して、積分定数 $C$ を条件で決める`, step: `$f(x)=${poly([a, b, c, 0])}+C$。$f(${k})=${m}$ を代入して $C$ を求める`,
        q: `f'(x)=${poly([3 * a, 2 * b, c])},\\quad f(${k})=${m}`, ask: '$f(x)$ を求めよ', ans: pplain([a, b, c, d]), a: poly([a, b, c, d]), form: 'expand' }; }),
    T('calc2.tangent-intercept', '11110', 60, { req: ['tangent'], short: [], alt: [], ext: [] },
      () => { const a = nz(-2, 2), b = ri(-3, 3), c = ri(-4, 4), d = ri(-5, 5), t = nz(-2, 2);
      const ft = a * t ** 3 + b * t * t + c * t + d, m = 3 * a * t * t + 2 * b * t + c, v = ft - m * t;
      return { look: `曲線上の点における接線`, how: `接線は $y=f'(t)(x-t)+f(t)$。$x=0$ とおけば $y$ 切片`, step: `$f'(x)=${poly([3 * a, 2 * b, c])}$ で $f'(${t})=${m}$、$f(${t})=${ft}$。接線は $y=${m}(${lin(1, -t)})${ft < 0 ? '' : '+'}${ft}$`,
        q: `f(x)=${poly([a, b, c, d])}`, ask: `曲線 $y=f(x)$ 上の点 $(${t},\\ f(${t}))$ における接線の $y$ 切片を求めよ`, ans: `${v}`, a: `${v}` }; }),
    T('calc2.integral-equation', '11111', 75, { req: ['integral-func'], short: [], alt: [], ext: [] },
      () => { const a = pick([3, -3, 6, -6]), c = ri(-3, 3), K = 2 * a / 3 + 2 * c;
      return { look: `$\\int_0^1 f(t)\\,dt$ は定数`, how: `$\\int_0^1 f(t)\\,dt=K$ とおき、$f(x)$ を $K$ で表してから、$0$ から $1$ まで積分して $K$ の方程式を作る`,
        step: `$f(x)=${poly([a, 0, c])}+Kx$ を積分すると $K=${ftex(frac(a, 3))}${c ? (c > 0 ? '+' : '') + c : ''}+\\dfrac{K}{2}$`,
        q: `f(x)=${poly([a, 0, c])}+x\\displaystyle\\int_0^1 f(t)\\,dt`, ask: '関数 $f(x)$ を求めよ', ans: pplain([a, K, c]), a: poly([a, K, c]), form: 'expand' }; }),
    T('calc2.cubic-max-interval', '21221', 150, { req: ['monotonic'], short: [], alt: [], ext: [] },
      () => { let p, q, b2, b1, c, lo, hi, f, fp, fh;
      do { p = ri(-2, 0); q = p + 2 * ri(1, 2); b2 = -3 * (p + q) / 2; b1 = 3 * p * q; c = ri(-5, 5); lo = p - ri(1, 2); hi = q + ri(1, 2);
        f = (x) => x ** 3 + b2 * x * x + b1 * x + c; fp = f(p); fh = f(hi); } while (fp === fh);
      const v = Math.max(fp, fh);
      return { look: `区間での3次関数の最大値`, how: `増減表を作り、極大値と区間の端の値を比べる`,
        step: `$f'(x)=3(${lin(1, -p)})(${lin(1, -q)})$。極大値 $f(${p})=${fp}$ と、右端の値 $f(${hi})=${fh}$ を比べる（左端は極大値より小さい）`,
        q: `f(x)=${poly([1, b2, b1, c])}\\quad(${lo}\\le x\\le ${hi})`, ask: '最大値を求めよ', ans: `${v}`, a: `${v}` }; }),
    T('calc2.cubic-tangent-area', '22232', 240, { req: ['tangent', 'area'], short: [], alt: [], ext: [] },
      () => { let p, t, u; do { p = ri(-3, 3); t = ri(-2, 2); u = -2 * t - p; } while (u === t || Math.abs(u - t) > 6);
      const q = ri(-3, 3), r = ri(-3, 3), f = (x) => x ** 3 + p * x * x + q * x + r, m = 3 * t * t + 2 * p * t + q, S = frac((u - t) ** 4, 12);
      return { look: `3次関数のグラフと、その接線で囲まれた部分`, how: `$f(x)-(\\text{接線})=(x-t)^2(x-u)$ と因数分解できる。面積は $\\int|x-t|^2|x-u|\\,dx=\\dfrac{|u-t|^4}{12}$`,
        step: `接線は $y=${lin(m, f(t) - m * t)}$。$f(x)-(\\text{接線})=(${lin(1, -t)})^2(x-u)$ の $x^2$ の係数を比べて $2\\cdot(${t})+u=${-p}$、$u=${u}$`,
        q: `C:\\ y=${poly([1, p, q, r])}`, ask: `曲線 $C$ 上の点 $(${t},\\ ${f(t)})$ における接線と、$C$ で囲まれた部分の面積を求めよ`, ans: fplain(S), a: ftex(S) }; }),
    T('calc2.abs-integral', '22331', 240, { req: ['abs-value', 'case-split'], short: [], alt: [], ext: [] },
      () => { let r, b; do { r = ri(1, 4); b = ri(1, 5); } while (b === r);
      const F6 = (x) => 2 * x ** 3 - 3 * r * x * x, S = b <= r ? frac(-F6(b), 6) : frac(F6(b) - 2 * F6(r), 6), rx = `${co(r)}x`;
      return { look: `絶対値の中の符号が区間の途中で変わるか`, how: `$x^2-${rx}=x(x-${r})$ の符号で区間を分け、絶対値をはずして積分する`,
        step: b > r ? `$0\\le x\\le ${r}$ では $x^2-${rx}\\le 0$、$${r}\\le x\\le ${b}$ では $x^2-${rx}\\ge 0$。$\\int_0^{${r}}(${rx}-x^2)\\,dx+\\int_{${r}}^{${b}}(x^2-${rx})\\,dx$`
          : `$0\\le x\\le ${b}$ では $x^2-${rx}\\le 0$（$x=${r}$ までは負）なので、$|x^2-${rx}|=${rx}-x^2$`,
        q: `\\displaystyle\\int_0^{${b}}\\left|x^2-${rx}\\right|dx`, ask: '値を求めよ', ans: fplain(S), a: ftex(S) }; }),
    T('calc2.extremum-diff-param', '22322', 240, { req: ['vieta', 'monotonic'], short: [], alt: [], ext: [] },
      () => { let a, d, k; do { a = ri(2, 4); d = pick([2, 4]); k = a * a - d * d / 4; } while (k === 0);
      const b = 3 * k, D = d ** 3 / 2;
      return { look: `極大値と極小値の差`, how: `$f'(x)=0$ の2解を $\\alpha<\\beta$ とすると、差は $\\int_\\alpha^\\beta|f'(x)|\\,dx=\\dfrac{(\\beta-\\alpha)^3}{2}$。$\\beta-\\alpha$ を解と係数の関係で $a$ で表す`,
        step: `$\\dfrac{(\\beta-\\alpha)^3}{2}=${D}$ から $\\beta-\\alpha=${d}$。$(\\beta-\\alpha)^2=(\\alpha+\\beta)^2-4\\alpha\\beta=4a^2${-4 * k < 0 ? '' : '+'}${-4 * k}$`,
        q: `f(x)=x^3-3ax^2${b < 0 ? '' : '+'}${b}x`, ask: `$f(x)$ の極大値と極小値の差が $${D}$ となるような、正の定数 $a$ の値を求めよ`, ans: `${a}`, a: `${a}` }; }),
  ],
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
    T('diff.log-sqrt', '11311', 120, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = pick([1, 2, 3, 4, 5, 9]), r = `\\sqrt{x^2+${a}}`;
      if (rand() < 0.5) return { look: `$\\log$ の中に $x+\\sqrt{x^2+a}$ がある`, how: `合成関数の微分のあと、通分して式をまとめる`,
        step: `$y'=\\dfrac{1}{x+${r}}\\left(1+\\dfrac{x}{${r}}\\right)$。かっこの中を通分すると、分子が $x+${r}$ になって約分できる`,
        q: `y=\\log\\left(x+${r}\\right)`, ask: `$y'$ を求めよ（できるだけ簡単に）`, ans: `1/sqrt(x^2+${a})`, a: `\\dfrac{1}{${r}}` };
      return { look: `積 $x\\sqrt{x^2+a}$ と $\\log\\left(x+\\sqrt{x^2+a}\\right)$ の和`, how: `項ごとに微分（積の微分・合成関数の微分）して、通分してまとめる`,
        step: `第1項は $${r}+\\dfrac{x^2}{${r}}$、第2項は $\\dfrac{${a}}{${r}}$。分母を $${r}$ にそろえる`,
        q: `y=x${r}+${a}\\log\\left(x+${r}\\right)`, ask: `$y'$ を求めよ（できるだけ簡単に）`, ans: `2sqrt(x^2+${a})`, a: `2${r}` }; }),
    T('diff.second-derivative', '11111', 60, { req: ['chain-rule'], short: [], alt: [], ext: [] },
      () => { const a = nz(-3, 3), ea = a === 1 ? '' : a === -1 ? '-' : a;
      return { look: `$x$ と $e^{ax}$ の積を2回微分する`, how: `積の微分を2回。毎回 $e^{${ea}x}$ でくくって整理する`, step: `$y'=e^{${ea}x}(${lin(a, 1)})$。もう一度、積の微分をする`,
        q: `y=xe^{${ea}x}`, ask: `$y''$ を求めよ`, ans: `e^((${a})x)*((${a * a})x+(${2 * a}))`, a: `e^{${ea}x}(${lin(a * a, 2 * a)})` }; }),
    T('diff.tangent-origin', '12211', 120, { req: ['tangent'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 3), ex = rand() < 0.5;
      if (ex) return { look: `原点から曲線に引いた接線`, how: `接点を $(t,\\ f(t))$ とおき、接線が原点を通る条件 $f(t)=tf'(t)$ から $t$ を決める`,
        step: `$y=e^{${co(a)}x}$ で $f(t)=tf'(t)$ は $e^{${co(a)}t}=${co(a)}te^{${co(a)}t}$、$t=${ftex(frac(1, a))}$`,
        q: `y=e^{${co(a)}x}`, ask: '原点を通る接線の傾きを求めよ', ans: `${a}e`, a: `${co(a)}e` };
      return { look: `原点から曲線に引いた接線`, how: `接点を $(t,\\ f(t))$ とおき、接線が原点を通る条件 $f(t)=tf'(t)$ から $t$ を決める`,
        step: `$y=\\log ${co(a)}x$ で $f(t)=tf'(t)$ は $\\log ${co(a)}t=1$、$t=${a === 1 ? 'e' : `\\dfrac{e}{${a}}`}$`,
        q: `y=\\log ${co(a)}x`, ask: '原点を通る接線の傾きを求めよ', ans: `${a}/e`, a: `\\dfrac{${a}}{e}` }; }),
    T('diff.log-power-max', '23222', 210, { req: ['chain-rule', 'monotonic'], short: [], alt: [], ext: [] },
      () => { const n = ri(1, 3), m = ri(1, 3), F = frac(n ** n, m ** n);
      const num = n === 1 ? '\\log x' : `(\\log x)^{${n}}`, den = m === 1 ? 'x' : `x^{${m}}`;
      return { look: `$\\log x$ の累乗と $x$ の累乗の商`, how: `商の微分で $f'(x)$ を求め、$\\log x$ の式でくくって符号を調べる（$x>1$ では $\\log x>0$）`,
        step: `$f'(x)=\\dfrac{${n === 1 ? '' : n === 2 ? '\\log x\\,' : `(\\log x)^{${n - 1}}`}(${n}-${co(m)}\\log x)}{x^{${m + 1}}}$。$\\log x=${ftex(frac(n, m))}$ の前後で正から負に変わる`,
        q: `f(x)=\\dfrac{${num}}{${den}}`, ask: '$x>1$ における $f(x)$ の最大値を求めよ', ans: `${F.n}/(${F.d}*e^${n})`, a: `\\dfrac{${F.n}}{${F.d === 1 ? '' : F.d}e^{${n}}}`.replace('e^{1}', 'e') }; }),
    T('diff.xlogx-count', '12332', 200, { req: ['sep-const', 'monotonic'], short: [], alt: [], ext: [] },
      () => { const [kT, kv] = pick([['-\\dfrac{1}{2}', -0.5], ['-\\dfrac{1}{3}', -1 / 3], ['-\\dfrac{1}{4}', -0.25], ['-\\dfrac{1}{e}', -1 / Math.E], ['0', 0], ['1', 1], ['-1', -1], ['-\\dfrac{2}{5}', -0.4]]);
      const c = Math.abs(kv + 1 / Math.E) < 1e-12 ? 1 : kv < -1 / Math.E ? 0 : kv < 0 ? 2 : 1;
      return { look: `$f(x)=x\\log x$ のグラフと直線 $y=k$ の共有点`, how: `定数を分離して、$y=x\\log x\\ (x>0)$ の増減と、$x\\to+0$ での様子を調べる`,
        step: `$f'(x)=\\log x+1$ で、最小値は $f\\!\\left(\\dfrac{1}{e}\\right)=-\\dfrac{1}{e}$。$x\\to+0$ で $f(x)\\to 0$（$0$ にはならない）、$x\\to\\infty$ で $f(x)\\to\\infty$`,
        q: `x\\log x=${kT}`, ask: '実数解の個数を求めよ', ans: `${c}`, a: `${c}` }; }),
    T('diff.inverse-deriv', '12323', 210, { req: ['chain-rule', 'monotonic'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 4), b = ri(-4, 4), t = nz(-2, 2), c = t ** 3 + a * t + b, F = frac(1, 3 * t * t + a);
      return { look: `逆関数の微分係数`, how: `$f(x)$ は単調に増加するので逆関数がある。$g(c)=t$ となる $t$（$f(t)=c$）を見つけ、$g'(c)=\\dfrac{1}{f'(t)}$`,
        step: `$f'(x)=3x^2${a ? '+' + a : ''}>0$。$f(${t})=${c}$ なので $g(${c})=${t}$、$g'(${c})=\\dfrac{1}{f'(${t})}$`,
        q: `f(x)=${poly([1, 0, a, b])}`, ask: `$f(x)$ の逆関数を $g(x)$ とするとき、$g'(${c})$ を求めよ`, ans: fplain(F), a: ftex(F) }; }),
  ],
  int: [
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
      { q: '\\int_0^{\\pi}x\\sin x\\,dx', cards: ['parts'], look: '$x$ と $\\sin x$ の積', how: '部分積分（$x$ を微分する側に）', step: '$\\left[-x\\cos x\\right]_0^{\\pi}+\\int_0^{\\pi}\\cos x\\,dx$', ask: '値を求めよ', ans: 'π', a: '\\pi' },
      { q: '\\int_0^{\\frac{\\pi}{2}}x\\cos x\\,dx', cards: ['parts'], look: '$x$ と $\\cos x$ の積', how: '部分積分（$x$ を微分する側に）', step: '$\\left[x\\sin x\\right]_0^{\\frac{\\pi}{2}}-\\int_0^{\\frac{\\pi}{2}}\\sin x\\,dx$', ask: '値を求めよ', ans: 'π/2-1', a: '\\dfrac{\\pi}{2}-1' },
      { q: '\\int_0^{\\frac{\\pi}{4}}\\tan x\\,dx', cards: ['subst-int'], look: '$\\tan x=\\dfrac{\\sin x}{\\cos x}$ の分子は、分母の微分の $-1$ 倍', how: '置換積分（$\\dfrac{f^{\\prime}}{f}$ 型）', step: '$\\int\\tan x\\,dx=-\\log|\\cos x|+C$。$0\\le x\\le\\dfrac{\\pi}{4}$ で $\\cos x>0$', ask: '値を求めよ', ans: 'log(2)/2', a: '\\dfrac{1}{2}\\log 2' },
      { q: '\\int_0^{1}\\dfrac{dx}{1+x^2}', cards: ['trig-subst'], look: '$\\dfrac{1}{1+x^2}$ の積分', how: '置換積分（$x=\\tan\\theta$ と置く）', step: '$dx=\\dfrac{d\\theta}{\\cos^2\\theta}$、$1+\\tan^2\\theta=\\dfrac{1}{\\cos^2\\theta}$。$x$ が $0\\to1$ のとき $\\theta$ は $0\\to\\dfrac{\\pi}{4}$', ask: '値を求めよ', ans: 'π/4', a: '\\dfrac{\\pi}{4}' },
      { q: '\\int_0^{\\pi}\\sin^2 x\\,dx', cards: ['addition'], look: '$\\sin x$ の2乗', how: '半角の公式で次数を下げる', step: '$\\sin^2x=\\dfrac{1-\\cos2x}{2}$', ask: '値を求めよ', ans: 'π/2', a: '\\dfrac{\\pi}{2}' },
      { q: '\\int_1^{e}\\dfrac{\\log x}{x}\\,dx', cards: ['subst-int'], look: '$\\dfrac{1}{x}$ は $\\log x$ の微分', how: '置換積分（$t=\\log x$ と置く）', step: '$dt=\\dfrac{dx}{x}$。$x$ が $1\\to e$ のとき $t$ は $0\\to1$', ask: '値を求めよ', ans: '1/2', a: '\\dfrac12' },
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
    T('int.parts-twice', '22222', 180, { req: ['parts'], short: [], alt: [], ext: [] },
      () => { const a = pick([1, 2, -1, -2]), d = a * a + 1;
      const look = `$e^{ax}$ と三角関数の積の定積分`, how = `部分積分を2回して、元の積分 $I$ についての方程式を作って解く`;
      const step = `2回とも $e^{${co(a)}x}$ を同じ側（微分する側か積分する側）にそろえると、$${d}I=(\\text{端の値})$ の形になる`;
      if (rand() < 0.5) return { look, how, step,
        q: `\\displaystyle\\int_0^{\\pi}e^{${co(a)}x}\\sin x\\,dx`, ask: '値を求めよ', ans: `(e^(${a}π)+1)/${d}`, a: `\\dfrac{e^{${co(a)}\\pi}+1}{${d}}` };
      const eT = a === 2 ? '\\pi' : a === -2 ? '-\\pi' : a === 1 ? '\\frac{\\pi}{2}' : '-\\frac{\\pi}{2}';
      return { look, how, step,
        q: `\\displaystyle\\int_0^{\\frac{\\pi}{2}}e^{${co(a)}x}\\cos x\\,dx`, ask: '値を求めよ', ans: `(e^(${a}π/2)-(${a}))/${d}`, a: `\\dfrac{e^{${eT}}${a > 0 ? '-' : '+'}${Math.abs(a)}}{${d}}` }; }),
    T('int.subst-cubic', '22112', 120, { req: ['subst-int'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 3), L = a === 1 ? '\\log 2' : `\\log\\dfrac{${a + 1}}{${a}}`;
      return { look: `分子の次数が分母より高い分数関数`, how: `分子を $x(x^2+${a})-${co(a)}x$ と分けて、$\\dfrac{x}{x^2+${a}}$ は $\\dfrac{1}{2}\\log(x^2+${a})$ で積分する`,
        step: `$\\dfrac{x^3}{x^2+${a}}=x-\\dfrac{${co(a)}x}{x^2+${a}}$。$\\int_0^1\\dfrac{x}{x^2+${a}}\\,dx=\\dfrac{1}{2}${L}$`,
        q: `\\displaystyle\\int_0^1\\dfrac{x^3}{x^2+${a}}\\,dx`, ask: '値を求めよ', ans: `1/2-(${a}/2)log(${a + 1}/${a})`, a: `\\dfrac{1}{2}-\\dfrac{${a === 1 ? 1 : a}}{2}${L}` }; }),
    T('int.king', '22322', 240, { req: ['substitution', 'symmetry'], short: [], alt: [], ext: [] },
      () => { const v = pick([
        { q: 'x\\sin x', ans: 'π', a: '\\pi', w: '\\int_0^\\pi\\sin x\\,dx=2' },
        { q: 'x\\sin^2 x', ans: 'π^2/4', a: '\\dfrac{\\pi^2}{4}', w: '\\int_0^\\pi\\sin^2 x\\,dx=\\dfrac{\\pi}{2}' },
        { q: 'x\\sin^3 x', ans: '2π/3', a: '\\dfrac{2\\pi}{3}', w: '\\int_0^\\pi\\sin^3 x\\,dx=\\dfrac{4}{3}' },
        { q: 'x\\sin^4 x', ans: '3π^2/16', a: '\\dfrac{3\\pi^2}{16}', w: '\\int_0^\\pi\\sin^4 x\\,dx=\\dfrac{3\\pi}{8}' },
        { q: '\\dfrac{x\\sin x}{1+\\cos^2 x}', ans: 'π^2/4', a: '\\dfrac{\\pi^2}{4}', w: '\\int_0^\\pi\\dfrac{\\sin x}{1+\\cos^2 x}\\,dx=\\dfrac{\\pi}{2}', n: '（$\\cos x=\\tan u$ とおく）' }]);
      return { look: `$x$ と $\\sin x$ の式の積を $0$ から $\\pi$ まで積分する`, how: `$x=\\pi-t$ と置き換えると、同じ積分 $I$ について $I=\\pi\\int_0^\\pi(\\cdots)\\,dt-I$ が出る`,
        step: `$2I=\\pi\\int_0^\\pi(x\\text{ を除いた式})\\,dx$。$${v.w}$${v.n || ''}`,
        q: `\\displaystyle\\int_0^\\pi ${v.q}\\,dx`, ask: '値を求めよ', ans: v.ans, a: v.a }; }),
    T('int.abs-trig', '22332', 240, { req: ['trig-synth', 'abs-value'], short: [], alt: [], ext: [] },
      () => { const v = pick([
        { f: '\\sin x-\\cos x', s: '\\sqrt{2}\\sin\\left(x-\\dfrac{\\pi}{4}\\right)', z: '\\dfrac{\\pi}{4}', U: '\\dfrac{\\pi}{2}', ans: '2√2-2', a: '2\\sqrt{2}-2' },
        { f: '\\sin x-\\sqrt{3}\\cos x', s: '2\\sin\\left(x-\\dfrac{\\pi}{3}\\right)', z: '\\dfrac{\\pi}{3}', U: '\\dfrac{\\pi}{2}', ans: '3-√3', a: '3-\\sqrt{3}' },
        { f: '\\sqrt{3}\\sin x-\\cos x', s: '2\\sin\\left(x-\\dfrac{\\pi}{6}\\right)', z: '\\dfrac{\\pi}{6}', U: '\\dfrac{\\pi}{2}', ans: '3-√3', a: '3-\\sqrt{3}' },
        { f: '\\sin x-\\cos x', s: '\\sqrt{2}\\sin\\left(x-\\dfrac{\\pi}{4}\\right)', z: '\\dfrac{\\pi}{4}', U: '\\pi', ans: '2√2', a: '2\\sqrt{2}' },
        { f: '\\sqrt{3}\\sin x-\\cos x', s: '2\\sin\\left(x-\\dfrac{\\pi}{6}\\right)', z: '\\dfrac{\\pi}{6}', U: '\\pi', ans: '4', a: '4' }]);
      return { look: `絶対値の中が $\\sin$ と $\\cos$ の和`, how: `合成して $${v.s}$ にし、符号が変わる $x=${v.z}$ で区間を分ける`,
        step: `$0\\le x\\le ${v.z}$ では中が負、$${v.z}\\le x\\le ${v.U}$ では中が正。それぞれ絶対値をはずして積分する`,
        q: `\\displaystyle\\int_0^{${v.U}}\\left|${v.f}\\right|dx`, ask: '値を求めよ', ans: v.ans, a: v.a }; }),
    T('int.tan-subst-square', '32213', 240, { req: ['trig-subst'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 3), a2 = a * a, A = a === 1 ? '' : a;
      return { look: `$(x^2+a^2)^2$ が分母にある`, how: `$x=${A}\\tan\\theta$ と置換し、$\\cos^2\\theta$ の積分を半角の公式で計算する`,
        step: `$dx=\\dfrac{${a}}{\\cos^2\\theta}\\,d\\theta$、$x^2+${a2}=\\dfrac{${a2}}{\\cos^2\\theta}$。積分は $\\dfrac{1}{${a ** 3}}\\int_0^{\\frac{\\pi}{4}}\\cos^2\\theta\\,d\\theta$`.replace('\\dfrac{1}{1}', ''),
        q: `\\displaystyle\\int_0^{${a}}\\dfrac{dx}{(x^2+${a2})^2}`, ask: '値を求めよ', ans: `(π+2)/${8 * a ** 3}`, a: `\\dfrac{\\pi+2}{${8 * a ** 3}}` }; }),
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
    T('lim.riemann-product', '23322', 240, { req: ['riemann'], short: [], alt: [], ext: [] },
      () => { const a = ri(1, 3), N = (1 + a) ** (1 + a), top = `${a + 1}n`;
      return { look: `積の $\\dfrac{1}{n}$ 乗の極限`, how: `対数をとって和に直し、区分求積法で $\\int_0^{${a}}\\log(1+x)\\,dx$ にする`,
        step: `対数は $\\dfrac{1}{n}\\sum_{k=1}^{${co(a)}n}\\log\\left(1+\\dfrac{k}{n}\\right)\\to\\int_0^{${a}}\\log(1+x)\\,dx=${a + 1}\\log ${a + 1}-${a}$`,
        q: `\\displaystyle\\lim_{n\\to\\infty}\\dfrac{1}{${a === 1 ? 'n' : `n^{${a}}`}}\\left\\{(n+1)(n+2)\\cdots(${top})\\right\\}^{\\frac{1}{n}}`, ask: '極限値を求めよ',
        ans: `${N}/e^${a}`, a: `\\dfrac{${N}}{e^{${a}}}`.replace('e^{1}', 'e') }; }),
    T('lim.neg-infinity-root', '12332', 200, { req: ['rationalize'], short: [], alt: [], ext: [] },
      () => { const p = nz(-6, 6), q = ri(1, 9), F = frac(-p, 2);
      return { look: `$x\\to-\\infty$ での $\\sqrt{\\ \\ }+x$`, how: `$x=-t$ とおいて $t\\to\\infty$ にし、有理化する（$\\sqrt{x^2}=|x|=-x$ に注意）`,
        step: `$x=-t$ で $\\sqrt{t^2${-p < 0 ? '' : '+'}${co(-p)}t+${q}}-t=\\dfrac{${co(-p)}t+${q}}{\\sqrt{t^2${-p < 0 ? '' : '+'}${co(-p)}t+${q}}+t}$。分母分子を $t$ で割る`,
        q: `\\displaystyle\\lim_{x\\to-\\infty}\\left(\\sqrt{x^2${p < 0 ? '' : '+'}${co(p)}x+${q}}+x\\right)`, ask: '極限値を求めよ', ans: fplain(F), a: ftex(F) }; }),
    T('lim.n-integral', '22332', 260, { req: ['squeeze', 'parts'], short: [], alt: [], ext: [] },
      () => { const v = pick([['e^{x}', 'e', 'e'], ['e^{2x}', 'e^2', 'e^{2}'], ['\\dfrac{1}{1+x}', '1/2', '\\dfrac{1}{2}'], ['\\dfrac{1}{1+x^2}', '1/2', '\\dfrac{1}{2}'], ['\\sqrt{1+3x}', '2', '2'], ['\\cos\\dfrac{\\pi x}{3}', '1/2', '\\dfrac{1}{2}']]);
      return { look: `$n\\int_0^1 x^nf(x)\\,dx$ の極限`, how: `部分積分で $x^n$ を積分する側にし、残る積分をはさみうちで $0$ に送る`,
        step: `$n\\int_0^1x^nf(x)\\,dx=\\dfrac{n}{n+1}f(1)-\\dfrac{n}{n+1}\\int_0^1x^{n+1}f'(x)\\,dx$。$|f'(x)|\\le M$ なら残りは $\\dfrac{M}{n+2}$ 以下`,
        q: `\\displaystyle\\lim_{n\\to\\infty}n\\int_0^1x^n${v[0]}\\,dx`, ask: '極限値を求めよ', ans: v[1], a: v[2] }; }),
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
    T('poly.moving-interval-min', '22332', 240, { req: ['max-min-param', 'case-split'], short: [], alt: [], ext: [] },
      () => { let k, c; do { k = ri(1, 5); c = ri(2, 3); } while (k >= 2 * c);
      const M = frac(k * k, 4), K = k === 1 ? '' : k;
      return { look: `区間 $0\\le x\\le ${c}$ と軸 $x=a$ の位置で、最小値の式が変わる`, how: `軸が区間の左・中・右のどこにあるかで場合分けして $m(a)$ を求め、$a$ の関数として最大値を調べる`,
        step: `$a\\le 0$ のとき $m(a)=f(0)=${K}a$、$0<a<${c}$ のとき $m(a)=f(a)=-a^2+${K}a$、$a\\ge ${c}$ のとき $m(a)=f(${c})=${c * c}${k - 2 * c < 0 ? '' : '+'}${co(k - 2 * c)}a$。$m(a)$ は $a\\le ${ftex(frac(k, 2))}$ で増加、それ以後は減少`,
        q: `f(x)=x^2-2ax+${K}a\\quad(0\\le x\\le ${c})`, ask: `$f(x)$ の最小値を $m(a)$ とするとき、$m(a)$ の最大値を求めよ`, ans: fplain(M), a: ftex(M) }; }),
    T('poly.remainder-cubic', '22332', 240, { req: ['remainder'], short: [], alt: [], ext: [] },
      () => { let a, b; do { a = pick([1, -1, 2]); b = pick([-2, -1, 0, 1, 2, 3]); } while (a === b);
      const c = nz(-3, 3), p = nz(-4, 4), r = ri(-5, 5), s = c * (b - a) ** 2 + p * b + r, R = [c, p - 2 * a * c, c * a * a + r];
      return { look: `$(x-a)^2(x-b)$ で割った余り`, how: `余りは2次以下。$(x-a)^2$ で割った余りが分かっているので、余りを $k(x-a)^2+(${lin(p, r)})$ とおく`,
        step: `$P(x)=(${lin(1, -a)})^2(${lin(1, -b)})Q(x)+k(${lin(1, -a)})^2+${lin(p, r)}$。$x=${b}$ を代入して $k$ を求める`,
        q: `P(x)`, ask: `を $(${lin(1, -a)})^2(${lin(1, -b)})$ で割った余りを求めよ。ただし、$P(x)$ を $(${lin(1, -a)})^2$ で割った余りは $${lin(p, r)}$、$${lin(1, -b)}$ で割った余りは $${s}$ とする`,
        ans: pplain(R), a: poly(R), form: 'expand' }; }),
    T('poly.cubic-root-sym', '22322', 210, { req: ['vieta'], short: [], alt: [], ext: [] },
      () => { const p = ri(-3, 3), q = ri(-4, 4), r = nz(-4, 4), e1 = -p, e2 = q, e3 = -r, k = ri(0, 2);
      const asks = ['\\alpha^3+\\beta^3+\\gamma^3', '(\\alpha+\\beta)(\\beta+\\gamma)(\\gamma+\\alpha)', '\\dfrac{1}{\\alpha}+\\dfrac{1}{\\beta}+\\dfrac{1}{\\gamma}'];
      const V = [frac(e1 ** 3 - 3 * e1 * e2 + 3 * e3, 1), frac(e1 * e2 - e3, 1), frac(e2, e3)][k];
      const st = [`$\\alpha^3+\\beta^3+\\gamma^3-3\\alpha\\beta\\gamma=(\\alpha+\\beta+\\gamma)\\{(\\alpha+\\beta+\\gamma)^2-3(\\alpha\\beta+\\beta\\gamma+\\gamma\\alpha)\\}$`,
        `$\\alpha+\\beta=${e1}-\\gamma$ などと書き換えると $(${e1}-\\gamma)(${e1}-\\alpha)(${e1}-\\beta)$。これは $x=${e1}$ での $x^3$ の式の値`,
        `通分すると $\\dfrac{\\alpha\\beta+\\beta\\gamma+\\gamma\\alpha}{\\alpha\\beta\\gamma}$`][k];
      return { look: `3次方程式の3つの解の対称式`, how: `解と係数の関係：$\\alpha+\\beta+\\gamma=${e1}$、$\\alpha\\beta+\\beta\\gamma+\\gamma\\alpha=${e2}$、$\\alpha\\beta\\gamma=${e3}$`, step: st,
        q: `${poly([1, p, q, r])}=0`, ask: `3つの解を $\\alpha,\\ \\beta,\\ \\gamma$ とするとき、$${asks[k]}$ の値を求めよ`, ans: fplain(V), a: ftex(V) }; }),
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
    T('trig.t-subst-range', '22332', 240, { req: ['substitution', 'trig-synth'], short: [], alt: [], ext: [] },
      () => { const a = pick([1, 2, 3, 4, -1, -2, -3]), wantMax = rand() < 0.5;
      const vert = frac(-(1 + a * a), 2 * a), half = frac(a, 2);
      // a>0：最小は頂点、最大は t=√2 ／ a<0：最大は頂点、最小は t=-√2
      const atVert = (a > 0) !== wantMax;
      const ans = atVert ? fplain(vert) : `${wantMax ? '' : '-'}√2+(${fplain(half)})`;
      const aT = atVert ? ftex(vert) : `${wantMax ? '' : '-'}\\sqrt{2}${fsig(half)}`;
      const A = a === 1 ? '' : a === -1 ? '-' : a;
      return { look: `$\\sin\\theta+\\cos\\theta$ と $\\sin\\theta\\cos\\theta$ が両方ある`, how: `$t=\\sin\\theta+\\cos\\theta$ とおくと $\\sin\\theta\\cos\\theta=\\dfrac{t^2-1}{2}$。合成から $-\\sqrt{2}\\le t\\le\\sqrt{2}$`,
        step: `$f=t+${a < 0 ? `\\left(${ftex(half)}\\right)` : ftex(half)}(t^2-1)$ の、$-\\sqrt{2}\\le t\\le\\sqrt{2}$ での${wantMax ? '最大' : '最小'}。軸は $t=${ftex(frac(-1, a))}$`,
        q: `f(\\theta)=\\sin\\theta+\\cos\\theta${a < 0 ? '' : '+'}${A}\\sin\\theta\\cos\\theta`, ask: `$f(\\theta)$ の${wantMax ? '最大値' : '最小値'}を求めよ`, ans, a: aT }; }),
    T('trig.cos2-count', '22233', 240, { req: ['addition', 'case-split'], short: [], alt: [], ext: [] },
      () => { let s1, s2, a, b; do { s1 = pick([-2, -1, 0, 1, 2]); s2 = pick([-1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2]); a = 2 * (s1 + s2); b = -2 * s1 * s2 - 1; } while (s1 === s2 || a === 0);
      const cnt = [s1, s2].reduce((c, s) => c + (Math.abs(s) < 1 ? 2 : Math.abs(s) === 1 ? 1 : 0), 0);
      const sT = (s) => (Number.isInteger(s) ? `${s}` : `${s < 0 ? '-' : ''}\\dfrac{${Math.abs(2 * s)}}{2}`);
      return { look: `$\\cos 2\\theta$ と $\\sin\\theta$ の方程式`, how: `$\\cos 2\\theta=1-2\\sin^2\\theta$ で $s=\\sin\\theta$ の2次方程式にする。$-1<s<1$ の解は $\\theta$ が2つ、$s=\\pm1$ は1つ`,
        step: `$${poly([2, -a, -(1 + b)], 's')}=0$ から $s=${sT(Math.min(s1, s2))},\\ ${sT(Math.max(s1, s2))}$`,
        q: `\\cos 2\\theta${term(a, '\\sin\\theta')}${b === 0 ? '' : (b > 0 ? '+' : '') + b}=0\\quad(0\\le\\theta<2\\pi)`, ask: '解の個数を求めよ', ans: `${cnt}`, a: `${cnt}` }; }),
    T('trig.ineq-length', '22332', 240, { req: ['trig-synth'], short: [], alt: [], ext: [] },
      () => { const V = [
        { f: '\\sin\\theta-\\sqrt{3}\\cos\\theta', R: 2, ph: -60, s: '2\\sin\\left(\\theta-\\dfrac{\\pi}{3}\\right)' },
        { f: '\\sin\\theta+\\sqrt{3}\\cos\\theta', R: 2, ph: 60, s: '2\\sin\\left(\\theta+\\dfrac{\\pi}{3}\\right)' },
        { f: '\\sqrt{3}\\sin\\theta-\\cos\\theta', R: 2, ph: -30, s: '2\\sin\\left(\\theta-\\dfrac{\\pi}{6}\\right)' },
        { f: '\\sqrt{3}\\sin\\theta+\\cos\\theta', R: 2, ph: 30, s: '2\\sin\\left(\\theta+\\dfrac{\\pi}{6}\\right)' },
        { f: '\\sin\\theta-\\cos\\theta', R: Math.SQRT2, ph: -45, s: '\\sqrt{2}\\sin\\left(\\theta-\\dfrac{\\pi}{4}\\right)' },
        { f: '\\sin\\theta+\\cos\\theta', R: Math.SQRT2, ph: 45, s: '\\sqrt{2}\\sin\\left(\\theta+\\dfrac{\\pi}{4}\\right)' }];
      let v, c, cT, n;
      do { v = pick(V); [cT, c] = v.R === 2 ? pick([['-1', -1], ['0', 0], ['1', 1], ['\\sqrt{3}', Math.sqrt(3)]]) : pick([['-1', -1], ['0', 0], ['1', 1]]);
        n = 0; for (let k = 0; k < 24; k++) { const th = (k + 0.5) * Math.PI / 24; if (v.R * Math.sin(th + v.ph * Math.PI / 180) >= c) n++; }
      } while (n === 0 || n === 24);
      const F = frac(n, 24), num = F.n === 1 ? '\\pi' : `${F.n}\\pi`;
      return { look: `$\\sin$ と $\\cos$ の1次式の不等式`, how: `合成して $${v.s}$ にし、角 $\\theta${v.ph < 0 ? '-' : '+'}\\cdots$ の動く範囲を単位円で見る`,
        step: `$${v.s}\\ge ${cT}$。$0\\le\\theta\\le\\pi$ のとき、合成した角 $\\theta${v.ph < 0 ? '-' : '+'}\\dfrac{\\pi}{${180 / Math.abs(v.ph)}}$ は $${v.ph < 0 ? '-' : ''}\\dfrac{\\pi}{${180 / Math.abs(v.ph)}}$ から $\\pi${v.ph < 0 ? '-' : '+'}\\dfrac{\\pi}{${180 / Math.abs(v.ph)}}$ まで動く`,
        q: `${v.f}\\ge ${cT}\\quad(0\\le\\theta\\le\\pi)`, ask: '不等式を満たす $\\theta$ の範囲の長さを求めよ', ans: `${F.n}π/${F.d}`, a: F.d === 1 ? num : `\\dfrac{${num}}{${F.d}}` }; }),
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
    T('explog.top-digit', '22332', 240, { req: [], short: [], alt: [], ext: [] },
      () => { const LG = { 2: 0.3010, 3: 0.4771, 7: 0.8451 }; LG[4] = 2 * LG[2]; LG[5] = 1 - LG[2]; LG[6] = LG[2] + LG[3]; LG[8] = 3 * LG[2]; LG[9] = 2 * LG[3];
      let a, n, d, L;
      do { a = pick([2, 3, 6]); n = ri(15, 60); L = n * LG[a]; const f = L - Math.floor(L);
        d = 1; for (let k = 2; k <= 9; k++) if (f >= LG[k]) d = k;
        const tf = n * Math.log10(a) - Math.floor(n * Math.log10(a));
        var ok = Math.floor(L) === Math.floor(n * Math.log10(a)) && Math.floor(10 ** tf) === d && f > 0.004 && f < 0.996 && [2, 3, 4, 5, 6, 7, 8, 9].every(k => Math.abs(f - LG[k]) > 0.004);
      } while (!ok);
      return { look: `$${a}^{${n}}$ の常用対数の小数部分`, how: `$\\log_{10}${a}^{${n}}$ の小数部分を $\\log_{10}k\\ (k=1,2,\\ldots,9)$ と比べる。$\\log_{10}4=2\\log_{10}2$、$\\log_{10}5=1-\\log_{10}2$ なども使う`,
        step: `$\\log_{10}${a}^{${n}}=${n}\\times${LG[a].toFixed(4)}=${L.toFixed(4)}$。小数部分 $${(L - Math.floor(L)).toFixed(4)}$ は $\\log_{10}${d}$ 以上、$\\log_{10}${d + 1}$ 未満`,
        q: `${a}^{${n}}`, ask: `の最高位の数字を求めよ（$\\log_{10}2=0.3010$、$\\log_{10}3=0.4771$、$\\log_{10}7=0.8451$ とする）`, ans: `${d}`, a: `${d}` }; }),
    T('explog.decimal-first', '22322', 210, { req: [], short: [], alt: [], ext: [] },
      () => { const LG = { 2: 0.3010, 3: 0.4771, 5: 0.6990, 4: 0.6020 };
      let b, c, n, L, place;
      do { [b, c] = pick([[2, 3], [3, 4], [2, 5], [3, 5], [4, 5]]); n = ri(10, 40); L = n * (LG[b] - LG[c]);
        place = Math.floor(-L) + 1; var ok = Math.floor(-n * Math.log10(b / c)) + 1 === place && Math.abs(-L - Math.round(-L)) > 0.01;
      } while (!ok);
      return { look: `小さい数の常用対数`, how: `$\\log_{10}\\left(\\dfrac{${b}}{${c}}\\right)^{${n}}=-k+(\\text{小数部分})$ の形にすると、$10^{-k}$ の位に初めて $0$ でない数字が出る`,
        step: `$\\log_{10}\\left(\\dfrac{${b}}{${c}}\\right)^{${n}}=${n}(\\log_{10}${b}-\\log_{10}${c})=${L.toFixed(4)}$。$${-place}\\le ${L.toFixed(4)}<${-place + 1}$`,
        q: `\\left(\\dfrac{${b}}{${c}}\\right)^{${n}}`, ask: `を小数で表すと、小数第何位に初めて $0$ でない数字が現れるか（$\\log_{10}2=0.3010$、$\\log_{10}3=0.4771$ とする）`, ans: `${place}`, a: `${place}` }; }),
    T('explog.exp-eq-sum', '12332', 200, { req: ['exp-log-eq', 'substitution'], short: [], alt: [], ext: [] },
      () => { let t1, t2; do { t1 = pick([1, 2, 4, 8]); t2 = pick([1, 2, 4, 8, 16, -1, -2, -4]); } while (t1 === t2);
      const k = t1 + t2, m = t1 * t2, S = Math.log2(t1) + (t2 > 0 ? Math.log2(t2) : 0);
      const kT = k === 0 ? '' : k === 1 ? '-2^x' : k === -1 ? '+2^x' : `${-k > 0 ? '+' : ''}${-k}\\cdot 2^x`;
      return { look: `$4^x$ と $2^x$ の方程式`, how: `$t=2^x\\ (t>0)$ とおいて $t$ の2次方程式にする。$t>0$ の解だけが $x$ の解になる`,
        step: `$${poly([1, -k, m], 't')}=0$ から $t=${t1},\\ ${t2}$。${t2 > 0 ? `$x=\\log_2${t1},\\ \\log_2${t2}$` : `$t=${t2}<0$ は不適`}`,
        q: `4^x${kT}${m < 0 ? '' : '+'}${m}=0`, ask: '実数解をすべて求め、その和を答えよ', ans: `${S}`, a: `${S}` }; }),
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
    T('seq.recurrence-linear-n', '22322', 210, { req: ['recurrence'], short: [], alt: [], ext: [] },
      () => { let p, q, r, A, al, be;
      do { p = pick([2, 3]); q = nz(-3, 3); r = ri(-3, 3); A = ri(-2, 4); al = q / (1 - p); be = (r - al) / (1 - p); } while (!Number.isInteger(al) || !Number.isInteger(be));
      const C = A - al - be;
      return { look: `$a_{n+1}=pa_n+(n\\text{ の1次式})$`, how: `$a_n=b_n+(\\alpha n+\\beta)$ とおき、$b_{n+1}=${p}b_n$ となるように $\\alpha,\\ \\beta$ を決める`,
        step: `$\\alpha(n+1)+\\beta=${p}(\\alpha n+\\beta)+${lin(q, r, 'n')}$ を恒等式として解くと $\\alpha=${al},\\ \\beta=${be}$。$b_1=a_1-(${al + be})=${C}$`,
        q: `a_1=${A},\\quad a_{n+1}=${p}a_n${q < 0 ? '' : '+'}${lin(q, r, 'n')}`, ask: '一般項 $a_n$ を求めよ',
        ans: `${C}*${p}^(n-1)+(${al})n+(${be})`, a: (() => { const head = C === 0 ? '' : `${C === 1 ? '' : C === -1 ? '-' : `${C}\\cdot `}${p}^{n-1}`, tail = lin(al, be, 'n');
          return head ? head + (tail === '0' ? '' : (tail.startsWith('-') ? '' : '+') + tail) : tail; })() }; }),
    T('seq.telescope-three', '22223', 210, { req: ['telescope'], short: [], alt: [], ext: [] },
      () => { const c = ri(0, 2), P = (c + 1) * (c + 2), k1 = c ? `k+${c}` : 'k';
      const nn = (j) => `n+${c + j}`;
      return { look: `連続する3つの1次式の積の逆数の和`, how: `$\\dfrac{1}{m(m+1)(m+2)}=\\dfrac{1}{2}\\left\\{\\dfrac{1}{m(m+1)}-\\dfrac{1}{(m+1)(m+2)}\\right\\}$ と差に分けて、望遠鏡のように消す`,
        step: `$m=${k1}$ として差に分けると、和は $\\dfrac{1}{2}\\left\\{\\dfrac{1}{${P}}-\\dfrac{1}{(${nn(1)})(${nn(2)})}\\right\\}$`,
        q: `\\displaystyle\\sum_{k=1}^{n}\\dfrac{1}{(${k1})(k+${c + 1})(k+${c + 2})}`, ask: '和を求めよ',
        ans: `1/${2 * P}-1/(2(${nn(1)})(${nn(2)}))`, a: `\\dfrac{1}{${2 * P}}-\\dfrac{1}{2(${nn(1)})(${nn(2)})}` }; }),
    T('seq.group-sum', '22322', 210, { req: [], short: [], alt: [], ext: [] },
      () => { const d = ri(1, 3), e = ri(-d + 1, 2), m = ri(6, 15), t = (k) => d * k + e, v = m * (d * (m * m + 1) + 2 * e) / 2;
      const g = [[1], [2, 3], [4, 5, 6]].map(ks => ks.map(t).join(',\\ ')).join('\\ \\big|\\ ');
      return { look: `群数列：第 $k$ 群に $k$ 個の項`, how: `第 $m$ 群の最初の項が数列の何番目かを求める（第 $m-1$ 群までに $\\dfrac{(m-1)m}{2}$ 項）。群の中は等差数列`,
        step: `第 $${m}$ 群は、もとの数列の第 $${(m - 1) * m / 2 + 1}$ 項から第 $${m * (m + 1) / 2}$ 項まで。初項 $${t((m - 1) * m / 2 + 1)}$、末項 $${t(m * (m + 1) / 2)}$、項数 $${m}$`,
        q: `${g}\\ \\big|\\ \\cdots`, ask: `等差数列を、第 $k$ 群が $k$ 個の項になるように区切った。第 $${m}$ 群の項の和を求めよ`, ans: `${v}`, a: `${v}` }; }),
  ],
};
export { GEN, formOK };   // テスト（tests/drill_templates.test.mjs）用
const HINT_LABELS = ['着眼点', '技法', '変形の方向'];
export const TOPICS = [
  // v0.70.0：数IIの微積分（calc2）を分けた。diff・int は数IIIとして ID を変えずに使う（以前の自己ベストの鍵 diff・int を残すため）
  { id: 'calc2', name: '微積分（数II）', sub: '整式の微分・接線・面積', icon: 'x³' },
  { id: 'diff', name: '微分（数III）', sub: '積・商・合成関数・逆関数', icon: 'd/dx' },
  { id: 'int', name: '積分（数III）', sub: '置換・部分積分・定積分', icon: '∫' },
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
  { id: 'advanced', name: '発展', level: 3, label: LEVELS[3], desc: '技法を重ね、定義域・区間・場合分けなどの条件も処理する計算（目安200秒以上）' },
  { id: 'applied', name: '応用', level: 2, label: LEVELS[2], desc: '2つの技法や条件を組み合わせる計算（目安100〜200秒）' },
  { id: 'standard', name: '標準', level: 1, label: LEVELS[1], desc: '書き換えを重ねる計算（目安50〜100秒）' },
  { id: 'basic', name: '基礎', level: 0, label: LEVELS[0], desc: '公式を1〜2回使う短い計算（目安45秒まで）' },
];
// v0.68.0：負荷（5軸の合計）で決める。最大の軸だけで決めると、1軸だけ高い短い問題が上の帯に入り、
//   帯どうしで手順の長さ・時間が重なっていた（docs/calculation-improvement-plan.md の「v0.68.0 の見直し」）
//   発展：合計 11 以上で、変形・発想・精度・技巧性のどれかが 3（v0.70.0）／ 応用：合計 7〜10 ／ 標準：合計 4〜6 ／ 基礎：合計 3 以下
//     発展は「長いだけ」でなく、見通しのきかない変形・新しい文字・条件で答えが変わる・技法の組み合わせのどれかを最大にもつ
export const LOAD = { standard: 4, applied: 7, advanced: 11 };
export const loadOf = (axes) => ['V', 'T', 'I', 'P', 'K'].reduce((a, k) => a + axes[k], 0);
export function bandOf(axes) {
  const L = loadOf(axes);
  if (L >= LOAD.advanced && Math.max(axes.T, axes.I, axes.P, axes.K) === 3) return BANDS[0];
  if (L >= LOAD.applied) return BANDS[1];
  if (L >= LOAD.standard) return BANDS[2];
  return BANDS[3];
}
// 帯ごとの目安の秒数の範囲（テストで守る）：帯が上がれば手順と時間がはっきり増えるように
export const SEC_RANGE = { 0: [15, 45], 1: [50, 100], 2: [100, 200], 3: [200, 480] };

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
export function poolFor(topic, { band = null, tech = null } = {}) {
  return TEMPLATES.filter(t => (tech ? [...t.tech.req, ...t.tech.short].includes(tech) : topic === 'mix' || t.topic === topic)
    && (band == null || bandOf(t.axes).level === band));
}

export function makeProblem(topic, opts = {}) {
  const pool = poolFor(topic, { band: opts.band, tech: opts.tech });
  if (!pool.length) throw new Error('この条件の問題がありません');
  // ミックス（絞り込みなし）は、分野を先に選んでから（分野ごとのテンプレート数の差で偏らないように）。それ以外はテンプレートから
  const choose = () => (topic === 'mix' && opts.band == null && !opts.tech ? pick(GEN[pick(Object.keys(GEN))]) : pick(pool));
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
      // 先頭の係数が負（-2x^3）は「(-2)・x^3」と読まれるので、負の数も係数として認める（v0.70.0）
      (a.t === 'bin' && a.op === '*' && (a.a.t === 'num' || (a.a.t === 'neg' && a.a.a.t === 'num') || a.a.t === 'var' || a.a.t === 'bin' && a.a.op === '^') && (a.b.t === 'var' || a.b.t === 'bin' && a.b.op === '^' && a.b.a.t === 'var' || a.b.t === 'num'));
    const terms = (a) => a.t === 'bin' && (a.op === '+' || a.op === '-') ? [...terms(a.a), ...terms(a.b)] : [a];
    return terms(ast).every(noProd);
  }
  return true;
}

// ---------------------------------------------------------------- 画面
const KEYS = ['^', '(', ')', '/', '√', 'π', 'e', 'sin', 'cos', 'log', 'x', 'y', '+C'];

// 自己ベストの鍵：計算帯を選んだときは「分野@段階」（出題の範囲が違うので分ける。v0.65.0）。集中練習は自己ベストを付けない
//   v0.69.0 で混合・実戦のモードを外した。以前の実戦の自己ベスト（「…:D」）と state.drill.mode は消さずに残し、読まない
export const bestKey = (topic, band) => (band == null ? topic : `${topic}@${band}`);

export function renderDrillHome(view, ctx, arg = '') {
  const st = ctx.state.drill || (ctx.state.drill = { size: 10, best: {} });
  // 解法カードからの集中練習：#drill=tech:<カードID>（v0.65.0）
  if (arg.startsWith('tech:')) {
    const tech = arg.slice(5);
    if (poolFor(null, { tech }).length) return runDrill(view, ctx, 'mix', { tech });
    ctx.toast('この解法カードの計算問題はまだありません');
  }
  const band = Number.isInteger(st.band) && BANDS.some(b => b.level === st.band) ? st.band : null;
  // 選べる計算帯：全体でテンプレートが BAND_MIN 以上あるもの（易しい順）
  const bands = [...BANDS].reverse().filter(b => poolFor('mix', { band: b.level }).length >= BAND_MIN);
  view.innerHTML = `
    <div class="fade-in">
      <div class="kicker">計算トレーニング</div>
      <h1>計算</h1>
      <p class="sub">その場で作る計算問題を、入力して自動採点します。正確さを優先して、慣れたら速さも。</p>
      ${nextHTML(ctx, st.log)}
      <h2 class="dstep"><span aria-hidden="true">1</span>難しさ</h2>
      <div class="segment dband" role="group" aria-label="難しさ"><button data-b="" class="${band == null ? 'on' : ''}" aria-pressed="${band == null}">すべて</button>${bands.map(b => `<button data-b="${b.level}" class="${band === b.level ? 'on' : ''}" aria-pressed="${band === b.level}">${b.label}</button>`).join('')}</div>
      <p class="muted small dband-note">${band == null ? `${bands.map(b => b.label).join('・')}をまぜて出します。難しさを選ぶと、どういう計算か、目安の秒数が出ます。` : `「${LEVELS[band]}」の問題だけを出します（${BANDS.find(b => b.level === band).desc}）。問題の種類が${BAND_MIN}つ未満の分野は選べません。`}</p>
      <h2 class="dstep"><span aria-hidden="true">2</span>分野を選んで始める</h2>
      <p class="muted small dset-note">1問ごとに記録し、分野と難しさの組み合わせごとに自己ベストを付けます。ヒントは3段まで開けて、そのあと答えを見られます。</p>
      <div class="toolbar"><span class="muted">1セット</span>
        <select id="dsize" aria-label="1セットの問題数">${[5, 10, 20].map(n => `<option value="${n}" ${n === st.size ? 'selected' : ''}>${n}問</option>`).join('')}</select></div>
      <div class="drill-grid">${(band == null ? TOPICS : [...TOPICS].sort((x, y) => (poolFor(y.id, { band }).length >= BAND_MIN) - (poolFor(x.id, { band }).length >= BAND_MIN))).map(t => {   // 計算帯を選んだときは選べる分野を先に
        const b = (st.best || {})[bestKey(t.id, band)];
        const nT = band == null ? Infinity : poolFor(t.id, { band }).length, off = nT < BAND_MIN;
        return `<button class="drill-card" data-t="${t.id}" ${off ? 'disabled aria-disabled="true"' : ''}>
          <span class="dicon">${t.icon}</span>
          <b>${t.name}</b><span>${t.sub}</span>
          <small>${off ? (nT ? `この難しさは${nT}種類だけ` : 'この難しさの問題はまだありません') : b ? `ベスト ${b.ok}/${b.n}・${fmtTime(b.ms)}` : 'まだ記録なし'}</small>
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
  view.querySelectorAll('.drill-card:not([disabled])').forEach(b => b.addEventListener('click', () => runDrill(view, ctx, b.dataset.t, { band })));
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

// opts：{ band }（計算帯）・{ tech }（解法カードの集中練習。記録に md:'B'）
function runDrill(view, ctx, topic, opts = {}) {
  const focusMode = !!opts.tech;
  // state.drill は同期・別のタブとの合わせで別のオブジェクトに置き換わることがあるので、書くときに取り直す（v0.60.0）
  const drillState = () => ctx.state.drill || (ctx.state.drill = { size: 10, best: {} });
  const n = drillState().size || 10;
  const probs = [];
  for (let i = 0; i < n; i++) probs.push(makeProblem(topic, opts));
  const focus = opts.tech ? (ctx.techName && ctx.techName(opts.tech)) || opts.tech : null;
  // 集中練習は、終えたら（やめたら）カードへ戻る
  const leave = () => { ctx.setImmersive(false); if (opts.tech) ctx.go(`#tech=${opts.tech}`); else renderDrillHome(view, ctx); };
  const res = [], rows = [];   // rows：結果画面の1問ごとの行（v0.68.0）
  const t0 = Date.now();
  let i = 0;
  ctx.setImmersive(true);
  const T = TOPICS.find(t => t.id === topic);
  const title = focus ? `集中練習：${ctx.esc(focus)}` : `${T.name}${opts.band == null ? '' : `・${LEVELS[opts.band]}`}`;

  function show() {
    const p = probs[i];
    const shownAt = Date.now();
    view.innerHTML = `
      <div class="fade-in drill">
        <div class="player-top"><button class="icon-btn" id="dquit" aria-label="やめる">×</button>
          <div class="progress"><div style="width:${Math.round(i / n * 100)}%"></div></div>
          <span class="count">${i + 1} / ${n}</span></div>
        <div class="kicker">${title}</div>
        <div class="dmeta"><span class="chip dlv lv-${bandOf(templateById(p.id).axes).level}">${bandOf(templateById(p.id).axes).label}</span><span class="muted small">目安 ${templateById(p.id).sec}秒</span></div>
        <div class="dq"><div class="dask">${p.ask.replace(/\$([^$]+)\$/g, (_, m) => `<span class="m">$${m}$</span>`)}</div><div class="dexpr" id="dexpr"></div></div>
        <div class="dhints" id="dh" aria-live="polite"></div>
        <div class="answer-row"><input class="answer-input" id="dans" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="${p.form === 'factor' ? '例：(x+1)(2x-3)' : p.form === 'expand' ? '例：x^3+2x^2-x+5' : p.topic === 'seq' ? '例：n(n+1)/2' : '答えを入力'}"></div>
        <div class="preview" id="dpv"></div>
        <div class="keypad" id="dkp">${(p.topic === 'seq' ? KEYS.map(k => (k === 'y' ? 'n' : k)) : KEYS).map(k => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>
        <div class="btn-row"><button class="btn" id="dhint" aria-describedby="dhintnote">ヒント 1/3</button><button class="btn primary" id="dgo">判定</button></div>
        <p class="muted small dhint-note" id="dhintnote">ヒントを開いて正解しても記録に残ります（段数つき）。3段のあとは答えを見られます（不正解として記録）。</p>
        <div id="dfb" aria-live="polite"></div>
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
      res.push(ok);
      rows.push({ p, ok, h: hOpen, ms: Date.now() - shownAt, viewed });
      // 1問ごとの記録（v0.60.0）：テンプレートID・種で問題を作り直せる。時間は1時間で頭打ち（開いたまま離れた場合）。h は開いたヒントの段数（v0.62.0）
      const now = Date.now();
      addDrillLog(drillState(), { d: p.id, s: p.seed, t: now, ok: ok ? 1 : 0, ms: Math.min(now - shownAt, 3600000), ...(note ? { f: 1 } : {}), ...(hOpen ? { h: hOpen } : {}), ...(focusMode ? { md: 'B' } : {}) });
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
    const ms = Date.now() - t0, ok = res.filter(Boolean).length;
    const st = drillState();
    st.best = st.best || {};
    // 自己ベスト：集中練習では付けない。計算帯を選んだときは「分野@段階」に付ける
    const key = bestKey(topic, opts.band), noBest = focusMode, prev = noBest ? null : st.best[key];
    const better = !noBest && (!prev || ok / n > prev.ok / prev.n || (ok / n === prev.ok / prev.n && ms < prev.ms));
    if (better) st.best[key] = { ok, n, ms, at: Date.now() };
    ctx.save();
    ctx.play('finish');
    // 読み上げ：結果を知らせる（画面全体は読み上げないので）
    { const el = document.getElementById('sr-say'); if (el) { el.textContent = ''; setTimeout(() => { el.textContent = `${ok} / ${n} 正解`; }, 60); } }
    view.innerHTML = `
      <div class="fade-in">
        <div class="kicker">${title}</div>
        <h1>${ok} / ${n} 正解</h1>
        <div class="stat-row">
          <div class="stat"><b>${Math.round(ok / n * 100)}%</b><span>正答率</span></div>
          <div class="stat"><b>${fmtTime(ms)}</b><span>かかった時間</span></div>
          <div class="stat"><b>${Math.round(ms / Math.max(1, res.length) / 1000)}秒</b><span>1問あたり</span></div>
        </div>
        <p class="muted small dsum">${res.length}問の記録を残しました。${noBest ? '集中練習では自己ベストを付けません。' : better ? (prev ? '<b>自己ベストを更新しました。</b>' : 'この組み合わせの最初の記録を、自己ベストにしました。') : prev ? `自己ベストは ${prev.ok}/${prev.n}・${fmtTime(prev.ms)}（更新なし）。` : ''}手応えは、計算トップの「計算の手応え」に反映されます。</p>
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
