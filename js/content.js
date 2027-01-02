// 教材データ：科目・単元・解法カード・問題
// 難易度の目安：2 = 標準 / 3 = 入試標準 / 4 = 数学探究
// 文章中の数式は $...$（KaTeX）。String.raw でバックスラッシュをそのまま書く。
// type: num（数値）/ expr（文字式・vars の範囲で乱数代入して判定。[lo, hi, 'int'] は整数のみ）
//       nums（数の組・順不同）/ choice（choices[0] が正解）/ sketch（概形を描いて自己評価）

const T = String.raw;
export const FILE_VERSION = '0.71.1';

export const SUBJECTS = [
  { id: 'I', name: '数学I' },
  { id: 'A', name: '数学A' },
  { id: 'II', name: '数学II' },
  { id: 'B', name: '数学B' },
  { id: 'III', name: '数学III' },
  { id: 'C', name: '数学C' },
];

export const UNITS = [
  { id: 'i-quad', subject: 'I', name: '2次関数' },
  { id: 'i-geo', subject: 'I', name: '図形と計量' },
  { id: 'i-data', subject: 'I', name: 'データの分析' },
  { id: 'a-prob', subject: 'A', name: '場合の数と確率' },
  { id: 'a-int', subject: 'A', name: '整数の性質' },
  { id: 'a-geo', subject: 'A', name: '図形の性質' },
  { id: 'ii-eq', subject: 'II', name: '式と証明・複素数と方程式' },
  { id: 'ii-coord', subject: 'II', name: '図形と方程式' },
  { id: 'ii-trig', subject: 'II', name: '三角関数' },
  { id: 'ii-exp', subject: 'II', name: '指数・対数' },
  { id: 'ii-calc', subject: 'II', name: '微分・積分' },
  { id: 'b-seq', subject: 'B', name: '数列' },
  { id: 'b-stat', subject: 'B', name: '統計的な推測' },
  { id: 'iii-lim', subject: 'III', name: '極限' },
  { id: 'iii-diff', subject: 'III', name: '微分法' },
  { id: 'iii-int', subject: 'III', name: '積分法' },
  { id: 'c-vec', subject: 'C', name: 'ベクトル' },
  { id: 'c-cplx', subject: 'C', name: '複素数平面' },
  { id: 'c-conic', subject: 'C', name: '2次曲線・極座標' },
];

export const LEVELS = { 2: '標準', 3: '入試標準', 4: '数学探究' };

export const CARDS = [
  // ---- 数学I ----
  { id: 'qe-loc', unit: 'i-quad', name: '解の配置', pre: [],
    point: T`$f(x)=0$ の解が区間 $p<x<q$ に2つある条件は **判別式・軸の位置・端点の符号** の3つ。グラフを描いてから条件を書く。`,
    graph: ['y=x^2-2ax+a+6', 'a=3.1', 'x=1', 'x=4'] },
  { id: 'qf-max', unit: 'i-quad', name: '文字を含む2次関数の最大・最小', pre: [],
    point: T`軸 $x=a$ が区間の左・中・右のどこにあるかで場合分け。最小値 $m(a)$ のような「関数の関数」は、$a$ を横軸にしたグラフで考える。` },
  { id: 'trig-tri', unit: 'i-geo', name: '三角形・四角形の計量', pre: [],
    point: T`角の二等分線の長さは **面積を2通りに** 表して求める。円に内接する四角形は対角の和が $180^\circ$ なので、対角線を2通りの余弦定理で表すと $\cos$ が決まる。` },
  { id: 'data', unit: 'i-data', name: '平均と分散', pre: [],
    point: T`分散 $=\overline{x^2}-\left(\overline{x}\right)^2$（2乗の平均 − 平均の2乗）。データの追加・変更は「総和」と「2乗の総和」で管理する。` },
  // ---- 数学A ----
  { id: 'prob-comp', unit: 'a-prob', name: '余事象と倍数の確率', pre: [],
    point: T`「〜の倍数になる」は余事象「ならない」の方が数えやすいことが多い。素因数の個数で場合を分ける。` },
  { id: 'prob-rec', unit: 'a-prob', name: '確率漸化式', pre: [],
    point: T`$n$ 回後の状態から $n+1$ 回後への推移を式にする。$p_{n+1}=ap_n+b$ 型は特性方程式 $\alpha=a\alpha+b$ の解を引いて等比数列にする。` },
  { id: 'count', unit: 'a-prob', name: '場合の数の数え方', pre: [],
    point: T`取り出す順番の問題は「並べ方全体」を同様に確からしいとみる。全員がずれる並べ方（攪乱順列）は $W_n=(n-1)(W_{n-1}+W_{n-2})$。` },
  { id: 'int-bound', unit: 'a-int', name: '大小関係で範囲を絞る', pre: [],
    point: T`対称な不定方程式は $x\le y\le z$ と仮定し、最小の文字の範囲を不等式で有限個に絞ってから調べる。` },
  { id: 'int-factor', unit: 'a-int', name: '積の形に直す', pre: [],
    point: T`$m^2-n^2=N$ のような方程式は $(m-n)(m+n)=N$ と **積 = 定数** の形にして約数の組を調べる。偶奇の一致にも注意。` },
  { id: 'int-mod', unit: 'a-int', name: '合同式と周期', pre: [],
    point: T`余りは合同式で計算する。累乗の余りは周期を探す。$n^p-n$ が $p$ で割り切れる（フェルマーの小定理）は、$n$ を $p$ で割った余りで場合分けしても示せる。` },
  { id: 'geo-ratio', unit: 'a-geo', name: '線分比と面積比', pre: [],
    point: T`角の二等分線は $BD:DC=AB:AC$。交点の比はメネラウスの定理か、ベクトルで2通りに表して係数比較する。面積比は底辺比・高さ比に分解する。` },
  // ---- 数学II ----
  { id: 'poly-rem', unit: 'ii-eq', name: '剰余の定理', pre: [],
    point: T`2次式で割った余りは $ax+b$ とおき、割る式の根を代入して $a,b$ を決める。$x^n$ の割り算でも同じ。` },
  { id: 'cplx-root', unit: 'ii-eq', name: '共役な解と解と係数の関係', pre: [],
    point: T`実数係数の方程式が $p+qi$ を解にもてば $p-qi$ も解。2つの積・和から2次の因数が決まる。` },
  { id: 'amgm', unit: 'ii-eq', name: '相加・相乗平均', pre: [],
    point: T`$a+b\ge2\sqrt{ab}$。条件式で1文字にまとめてから使い、等号が成り立つことを必ず確認する。` },
  { id: 'dist', unit: 'ii-coord', name: '点と直線の距離', pre: [],
    point: T`点 $(x_0,y_0)$ と直線 $ax+by+c=0$ の距離は $\dfrac{|ax_0+by_0+c|}{\sqrt{a^2+b^2}}$。曲線上の点なら1変数の関数の最小値になる。` },
  { id: 'sweep', unit: 'ii-coord', name: '通過領域（ファクシミリ論法）', pre: [],
    point: T`パラメータ $t$ を含む直線の通過領域は、$x$ を固定して $y$ を $t$ の関数とみて、その値域を求める。または $t$ の方程式が範囲内に解をもつ条件（逆像法）。`,
    graph: ['y=2sx-s^2', 's=0.5', 'y=x^2'] },
  { id: 'cheb', unit: 'ii-trig', name: '倍角の公式とチェビシェフ多項式', pre: [],
    point: T`$\cos n\theta=T_n(\cos\theta)$ となる多項式 $T_n$ は $T_{n+1}(x)=2xT_n(x)-T_{n-1}(x)$ で作れる（和積公式から）。$\cos\frac{2\pi}{5}$ などはこれで方程式に帰着する。` },
  { id: 'trig-sub', unit: 'ii-trig', name: T`$\sin\theta+\cos\theta=t$ の置き換え`, pre: [],
    point: T`$t=\sin\theta+\cos\theta$ とおくと $\sin\theta\cos\theta=\frac{t^2-1}{2}$、$-\sqrt2\le t\le\sqrt2$。**置き換えたら $t$ の範囲** を忘れない。` },
  { id: 'exp-sub', unit: 'ii-exp', name: '置き換えと解の個数', pre: [],
    point: T`$t=2^x$ とおくと $t>0$ で、$x$ と $t$ は1対1に対応する。$t$ の2次方程式が **正の解** を何個もつかに言い換える。` },
  { id: 'log-digit', unit: 'ii-exp', name: '桁数と最高位の数字', pre: [],
    point: T`$\log_{10}N=n+\alpha\ (0\le\alpha<1)$ なら $N$ は $n+1$ 桁で、最高位の数字は $10^\alpha$ の整数部分。$\alpha$ を $\log_{10}k$ と比べる。` },
  { id: 'tangent-count', unit: 'ii-calc', name: '接線の本数', pre: [],
    point: T`3次関数では接点が異なれば接線も異なる。接点を $t$ とおき、通る条件を $t$ の3次方程式にして実数解の個数を数える。`,
    graph: ['y=x^3-x', 'y=-x'] },
  { id: 'param-int', unit: 'ii-calc', name: '絶対値を含む定積分', pre: [],
    point: T`被積分関数の符号が変わる点で区間を分ける。分け目が文字を含むときは、その文字の範囲で場合分けしてから関数として最小値を求める。` },
  { id: 'maxmin-case', unit: 'ii-calc', name: '文字を含む3次関数の最大・最小', pre: [],
    point: T`極値をとる $x$ が区間の内か外かで場合分けし、端点の値と比べる。` },
  { id: 'sixth', unit: 'ii-calc', name: '1/6公式', pre: [],
    point: T`$\displaystyle\int_\alpha^\beta(x-\alpha)(x-\beta)\,dx=-\frac{(\beta-\alpha)^3}{6}$。交点を直接求めず、解と係数の関係で $(\beta-\alpha)^2$ を出すのが定石。` },
  // ---- 数学B ----
  { id: 'recur', unit: 'b-seq', name: '漸化式の変形', pre: [],
    point: T`$a_{n+1}=pa_n+(n\text{ の式})$ は $a_n+(\text{1次式})$ を等比にする。分数型 $a_{n+1}=\frac{pa_n+q}{ra_n+s}$ は不動点 $\alpha,\beta$ を使い $\frac{a_n-\alpha}{a_n-\beta}$ を考える。` },
  { id: 'sum-shift', unit: 'b-seq', name: '（等差）×（等比）の和', pre: [],
    point: T`$S=\sum k r^k$ は $S-rS$ を計算すると等比数列の和に帰着する。` },
  { id: 'group-seq', unit: 'b-seq', name: '群数列', pre: [],
    point: T`第 $k$ 群までの項数の和で「第何群の何番目か」を決める。和は群ごとの和を足してから端数を加える。` },
  { id: 'stat', unit: 'b-stat', name: '二項分布と正規分布', pre: [],
    point: T`$X\sim B(n,p)$ なら $E(X)=np,\ V(X)=np(1-p)$、$E(X^2)=V(X)+\{E(X)\}^2$。$n$ が大きいとき $N(np,\,np(1-p))$ で近似し、標準化 $Z=\frac{X-np}{\sqrt{np(1-p)}}$。` },
  // ---- 数学III ----
  { id: 'squeeze', unit: 'iii-lim', name: 'はさみうちの原理', pre: [],
    point: T`直接求めにくい極限は、両側から同じ値に収束する式ではさむ。累乗根なら最大の項でくくる。` },
  { id: 'lim-std', unit: 'iii-lim', name: '関数の極限と不等式評価', pre: [],
    point: T`$e^x$ の多項式による評価 $1+x+\frac{x^2}{2}\le e^x$（$x\ge0$）などを微分で示し、はさみうちに使う。` },
  { id: 'riemann', unit: 'iii-int', name: '区分求積法', pre: [],
    point: T`$\displaystyle\lim_{n\to\infty}\frac1n\sum_{k=1}^{n}f\!\left(\frac kn\right)=\int_0^1f(x)\,dx$。積の形の極限は **対数をとって和** にしてから使う。` },
  { id: 'sep', unit: 'iii-diff', name: '定数分離', pre: [],
    point: T`文字定数 $a$ を分離して $g(x)=a$ の形にし、$y=g(x)$ と直線 $y=a$ の位置関係で解の個数や不等式の成立条件を読む。`,
    graph: ['y=e^x/x', 'y=k', 'k=3'] },
  { id: 'ineq', unit: 'iii-diff', name: '微分と不等式・大小比較', pre: [],
    point: T`$f(x)>g(x)$ は差の関数の最小値で示す。$a^b$ と $b^a$ の大小は対数をとって $\frac{\log x}{x}$ の増減に帰着させる。` },
  { id: 'shape', unit: 'iii-diff', name: 'グラフの概形', pre: [],
    point: T`①定義域 ②$y'$ で増減 ③$y''$ で凹凸 ④端や定義されない点での極限（漸近線）の順に調べる。` },
  { id: 'king', unit: 'iii-int', name: T`置換 $x\to a-x$ の対称性`, pre: [],
    point: T`$\displaystyle\int_0^a f(x)\,dx=\int_0^a f(a-x)\,dx$。$\sin$ と $\cos$ が入れ替わる、$x$ が消えるなど、元の積分と足すと簡単になる形を探す。` },
  { id: 'wallis', unit: 'iii-int', name: '三角関数のべきの積分', pre: [],
    point: T`$I_n=\displaystyle\int_0^{\frac\pi2}\sin^nx\,dx$ は部分積分で $I_n=\frac{n-1}{n}I_{n-2}$、$I_0=\frac\pi2,\ I_1=1$。` },
  { id: 'volume', unit: 'iii-int', name: '回転体の体積', pre: [],
    point: T`$x$ 軸まわりは $\pi\int(f^2-g^2)dx$（$\pi\int(f-g)^2dx$ ではない）。$y$ 軸まわりは **バウムクーヘン型** $2\pi\int x\,f(x)\,dx$ が速い。` },
  { id: 'arc', unit: 'iii-int', name: '曲線の長さ', pre: [],
    point: T`$L=\displaystyle\int_a^b\sqrt{1+\{f'(x)\}^2}\,dx$。媒介変数なら $\displaystyle\int\sqrt{\dot x^2+\dot y^2}\,dt$。根号が外れるよう作られていることが多い。` },
  // ---- 数学C ----
  { id: 'vec-perp', unit: 'c-vec', name: 'ベクトルの内積と垂線・距離', pre: [],
    point: T`基準のベクトルを決め、すべてを1次結合で表す。長さは2乗して内積で計算。垂線の足は「直線上にある」＋「内積が0」の2条件。` },
  { id: 'vec-plane', unit: 'c-vec', name: '平面の方程式と距離', pre: [],
    point: T`3軸を $a,b,c$ で切る平面は $\frac xa+\frac yb+\frac zc=1$。点と平面の距離は点と直線の距離の公式の空間版。` },
  { id: 'cplx-poly', unit: 'c-cplx', name: '1の $n$ 乗根', pre: [],
    point: T`$z^n=1$ の解 $1,\omega,\dots,\omega^{n-1}$ について $z^n-1=(z-1)(z-\omega)\cdots(z-\omega^{n-1})$。$z^{n-1}+\dots+z+1$ の因数分解として使う。` },
  { id: 'cplx-geo', unit: 'c-cplx', name: '複素数と図形・条件', pre: [],
    point: T`$w$ が実数 $\iff\overline w=w$。$|z|=1$ なら $\overline z=\frac1z$、$z=\cos\theta+i\sin\theta$ とおくと式がまとまる。` },
  { id: 'conic-param', unit: 'c-conic', name: '2次曲線の媒介変数表示', pre: [],
    point: T`楕円 $\frac{x^2}{a^2}+\frac{y^2}{b^2}=1$ 上の点は $(a\cos\theta,\,b\sin\theta)$。距離や面積は三角関数の合成で最大・最小を求める。` },
  { id: 'conic-tangent', unit: 'c-conic', name: '2次曲線の接線', pre: [],
    point: T`点 $(x_0,y_0)$ での接線は $\frac{x_0x}{a^2}\pm\frac{y_0y}{b^2}=1$。楕円の直交する2接線の交点は円 $x^2+y^2=a^2+b^2$（準円）上。` },
  { id: 'polar-area', unit: 'c-conic', name: '極座標と面積', pre: [],
    point: T`極方程式 $r=f(\theta)$ で囲まれた面積は $\dfrac12\displaystyle\int r^2\,d\theta$（扇形の和）。`,
    graph: ['r=1+cos(θ)'] },
];

export const PROBLEMS = [
  // ================= 数学I =================
  { id: 'q01', cards: ['qe-loc'], level: 2, type: 'choice',
    q: T`2次方程式 $x^2-2ax+a+6=0$ が $1<x<4$ の範囲に異なる2つの実数解をもつような定数 $a$ の値の範囲を求めよ。`,
    choices: [T`$3<a<\dfrac{22}{7}$`, T`$3<a<4$`, T`$-2<a<\dfrac{22}{7}$`, T`$3<a<7$`],
    hints: [T`$f(x)=x^2-2ax+a+6$ のグラフが $1<x<4$ で $x$ 軸と2回交わる条件を考える。`, T`判別式・軸の位置・区間の両端での符号の3つ。`, T`$D/4=a^2-a-6>0$、$1<a<4$、$f(1)=7-a>0$、$f(4)=22-7a>0$。`],
    sol: T`$f(x)=x^2-2ax+a+6$ とおく．\\
$y=f(x)$ のグラフは下に凸で，軸は $x=a$ である．\\
$f(x)=0$ が $1<x<4$ に異なる2つの実数解をもつ条件は，次の (ア)〜(エ) がすべて成り立つことである．

(ア) 判別式が正\\
\[\begin{aligned}\dfrac D4&=a^2-(a+6)\\&=(a-3)(a+2)>0\end{aligned}\]
よって $a<-2$ または $3<a$．

(イ) 軸が $1<x<4$ の中にある\\
\[1<a<4\]

(ウ) $f(1)>0$\\
\[\begin{aligned}f(1)&=1-2a+a+6\\&=7-a>0\end{aligned}\]
よって $a<7$．

(エ) $f(4)>0$\\
\[\begin{aligned}f(4)&=16-8a+a+6\\&=22-7a>0\end{aligned}\]
よって $a<\dfrac{22}{7}$．

(ア)〜(エ) の共通部分をとる．\\
$\dfrac{22}{7}<4<7$ に注意すると，求める範囲は $\boldsymbol{3<a<\dfrac{22}{7}}$．`,
    graph: ['y=x^2-2ax+a+6', 'a=3.1', 'x=1', 'x=4'] },
  { id: 'q02', cards: ['qf-max'], level: 2, type: 'num',
    q: T`$0\le x\le2$ における $f(x)=x^2-2ax+a$ の最小値を $m(a)$ とする。$a$ が実数全体を動くとき、$m(a)$ の最大値を求めよ。`,
    ans: '1/4',
    hints: [T`軸 $x=a$ と区間 $[0,2]$ の位置関係で場合分け。`, T`$a<0$ で $m=a$、$0\le a\le2$ で $m=-a^2+a$、$a>2$ で $m=4-3a$。`, T`$m(a)$ を $a$ の関数としてグラフに描く。`],
    sol: T`$f(x)$ を平方完成すると
\[f(x)=(x-a)^2-a^2+a\]
グラフは下に凸で，軸は $x=a$ である．\\
軸と区間 $0\leqq x\leqq2$ の位置関係で場合分けする．

(i) $a<0$ のとき\\
区間で $f(x)$ は増加するので，最小値は
\[m(a)=f(0)=a\]

(ii) $0\leqq a\leqq2$ のとき\\
軸が区間の中にあるので，最小値は
\[m(a)=f(a)=-a^2+a\]

(iii) $a>2$ のとき\\
区間で $f(x)$ は減少するので，最小値は
\[\begin{aligned}m(a)&=f(2)\\&=4-4a+a\\&=4-3a\end{aligned}\]

次に，$m(a)$ の最大値を調べる．\\
(i) では $m(a)=a<0$ である．\\
(iii) では $m(a)=4-3a<4-6=-2$ である．\\
(ii) では
\[\begin{aligned}m(a)&=-a^2+a\\&=-\Bigl(a-\dfrac12\Bigr)^2+\dfrac14\end{aligned}\]
なので，$a=\dfrac12$ で最大値 $\dfrac14$ をとる．\\
以上より，$m(a)$ の最大値は $\boldsymbol{\dfrac14}$．`,
    graph: ['y=x^2-2ax+a', 'a=0.5', 'x=0', 'x=2'] },
  { id: 'q03', cards: ['trig-tri'], level: 2, type: 'num',
    q: T`$\triangle ABC$ において $AB=5,\ AC=3,\ \angle A=120^\circ$ とする。$\angle A$ の二等分線と辺 $BC$ の交点を $D$ とするとき、$AD$ の長さを求めよ。`,
    ans: '15/8',
    hints: [T`面積を2通りに表す：$\triangle ABC=\triangle ABD+\triangle ACD$。`, T`$AD=x$ とおくと $\frac12\cdot5\cdot3\sin120^\circ=\frac12\cdot5x\sin60^\circ+\frac12\cdot3x\sin60^\circ$。`, T`$\sin120^\circ=\sin60^\circ$ なので $15=8x$。`],
    sol: T`$AD=x$ とおく．\\
$AD$ は $\angle A$ の二等分線なので
\[\angle BAD=\angle CAD=60^\circ\]
$\triangle ABC=\triangle ABD+\triangle ACD$ を面積で書くと
\[\dfrac12\cdot5\cdot3\sin120^\circ=\dfrac12\cdot5\cdot x\sin60^\circ+\dfrac12\cdot3\cdot x\sin60^\circ\]
右辺をまとめると
\[\dfrac12\cdot5\cdot3\sin120^\circ=\dfrac12(5+3)x\sin60^\circ\]
$\sin120^\circ=\sin60^\circ$ なので，両辺を $\dfrac12\sin60^\circ$ で割って
\[\begin{aligned}15&=8x\\x&=\dfrac{15}{8}\end{aligned}\]
よって $AD=\boldsymbol{\dfrac{15}{8}}$．` },
  { id: 'q04', cards: ['trig-tri'], level: 2, type: 'num',
    q: T`円に内接する四角形 $ABCD$ において $AB=2,\ BC=3,\ CD=4,\ DA=5$ である。四角形 $ABCD$ の面積を求めよ。`,
    ans: '2sqrt(30)',
    hints: [T`対角線 $AC$ を $\triangle ABC$ と $\triangle ACD$ で2通りの余弦定理で表す。$\angle D=180^\circ-\angle B$。`, T`$13-12\cos B=41+40\cos B$ より $\cos B=-\frac{7}{13}$。`, T`$\sin B=\frac{2\sqrt{30}}{13}$、面積 $=\frac12(2\cdot3+4\cdot5)\sin B$。`],
    sol: T`四角形が円に内接するので
\[B+D=180^\circ\]
よって $\cos D=-\cos B$，$\sin D=\sin B$ である．\\
対角線 $AC$ の長さを，$\triangle ABC$ と $\triangle ACD$ で余弦定理を使って2通りに表す．\\
$\triangle ABC$ では
\[\begin{aligned}AC^2&=2^2+3^2-2\cdot2\cdot3\cos B\\&=13-12\cos B\end{aligned}\]
$\triangle ACD$ では
\[\begin{aligned}AC^2&=4^2+5^2-2\cdot4\cdot5\cos D\\&=41+40\cos B\end{aligned}\]
2つを等しいとおいて
\[\begin{aligned}13-12\cos B&=41+40\cos B\\-52\cos B&=28\\\cos B&=-\dfrac7{13}\end{aligned}\]
$\sin B>0$ なので
\[\begin{aligned}\sin B&=\sqrt{1-\dfrac{49}{169}}\\&=\dfrac{\sqrt{120}}{13}\\&=\dfrac{2\sqrt{30}}{13}\end{aligned}\]
四角形の面積は $\triangle ABC+\triangle ACD$ で，$\sin D=\sin B$ なので
\[\begin{aligned}S&=\dfrac12\cdot2\cdot3\sin B+\dfrac12\cdot4\cdot5\sin D\\&=\dfrac12(6+20)\cdot\dfrac{2\sqrt{30}}{13}\\&=2\sqrt{30}\end{aligned}\]
よって 面積は $\boldsymbol{2\sqrt{30}}$．` },
  { id: 'q05', cards: ['data'], level: 2, type: 'num',
    q: T`5個のデータの平均値が $6$、分散が $4$ である。ここに値 $12$ のデータを1個加えた6個のデータの分散を求めよ。`,
    ans: '25/3',
    hints: [T`分散 =（2乗の平均）−（平均の2乗）。`, T`元の5個について、2乗の和は $5\times(4+6^2)=200$。`, T`6個では和 $42$、2乗の和 $344$。`],
    sol: T`元の5個のデータの和は
\[5\times6=30\]
分散 $=$（2乗の平均）$-$（平均）$^2$ なので，2乗の平均は
\[4+6^2=40\]
よって 2乗の和は
\[5\times40=200\]
$12$ を加えた6個のデータでは，和と2乗の和は
\[\begin{aligned}30+12&=42\\200+12^2&=344\end{aligned}\]
平均は $\dfrac{42}{6}=7$ である．\\
よって 分散は
\[\begin{aligned}\dfrac{344}{6}-7^2&=\dfrac{172}{3}-49\\&=\dfrac{25}{3}\end{aligned}\]
求める分散は $\boldsymbol{\dfrac{25}{3}}$．` },
  // ================= 数学A =================
  { id: 'q06', cards: ['prob-comp'], level: 3, type: 'expr', vars: { n: [1, 15, 'int'] },
    q: T`さいころを $n$ 回投げるとき、出た目の積が $4$ の倍数となる確率を $n$ の式で表せ。`,
    ans: '1-(2n+3)/(3*2^n)',
    hints: [T`余事象「積が4の倍数でない」を考える。`, T`4の倍数でない ⇔ すべて奇数、または「2か6がちょうど1回」で残りはすべて奇数。`, T`$\left(\frac12\right)^n+n\cdot\frac13\left(\frac12\right)^{n-1}$ を1から引く。`],
    sol: T`余事象「積が $4$ の倍数でない」を考える．\\
積に含まれる素因数 $2$ の個数が $1$ 個以下になる場合である．\\
各回の目について，確率は次のとおり．\\
・奇数（$1,3,5$）：$\dfrac12$\\
・$2$ または $6$（素因数 $2$ を1個含む）：$\dfrac13$\\
・$4$（素因数 $2$ を2個含む）：$\dfrac16$

(i) すべて奇数のとき\\
確率は
\[\Bigl(\dfrac12\Bigr)^n\]

(ii) $2$ か $6$ がちょうど1回で，他はすべて奇数のとき\\
その1回の選び方が $n$ 通りなので，確率は
\[\begin{aligned}n\cdot\dfrac13\Bigl(\dfrac12\Bigr)^{n-1}&=\dfrac{2n}{3}\Bigl(\dfrac12\Bigr)^n\end{aligned}\]

(i)(ii) は同時に起こらない．\\
よって 求める確率は
\[\begin{aligned}1-\Bigl(\dfrac12\Bigr)^n-\dfrac{2n}{3}\Bigl(\dfrac12\Bigr)^n&=1-\dfrac{3+2n}{3}\cdot\dfrac1{2^n}\\&=1-\dfrac{2n+3}{3\cdot2^n}\end{aligned}\]
答えは $\boldsymbol{1-\dfrac{2n+3}{3\cdot2^n}}$．` },
  { id: 'q07', cards: ['prob-rec'], level: 3, type: 'expr', vars: { n: [1, 15, 'int'] },
    q: T`正四面体の頂点 $A,B,C,D$ がある。点 $P$ は $A$ を出発し、1秒ごとに今いる頂点以外の3頂点のいずれかへ等確率で移る。$n$ 秒後に $P$ が $A$ にいる確率 $p_n$ を求めよ。`,
    ans: '1/4+(3/4)(-1/3)^n', prefix: 'p_n =',
    ansTex: T`$\dfrac14+\dfrac34\left(-\dfrac13\right)^n$`,
    hints: [T`$n+1$ 秒後に $A$ にいるのは、$n$ 秒後に $A$ 以外にいて、そこから $A$ に移るとき。`, T`$p_{n+1}=\frac13(1-p_n)$。`, T`$p_{n+1}-\frac14=-\frac13\left(p_n-\frac14\right)$、$p_0=1$。`],
    sol: T`$n+1$ 秒後に $A$ にいるのは，$n$ 秒後に $A$ 以外の頂点にいて，次に $A$ へ移るときである．\\
$A$ 以外にいる確率は $1-p_n$，そこから $A$ へ移る確率は $\dfrac13$ なので
\[p_{n+1}=\dfrac13(1-p_n)\]
$\alpha=\dfrac13(1-\alpha)$ を解くと $\alpha=\dfrac14$．\\
これを使って変形すると
\[p_{n+1}-\dfrac14=-\dfrac13\Bigl(p_n-\dfrac14\Bigr)\]
数列 $\Bigl\{p_n-\dfrac14\Bigr\}$ は公比 $-\dfrac13$ の等比数列である．\\
$P$ は $A$ を出発するので $p_0=1$ で，初項は
\[p_0-\dfrac14=\dfrac34\]
よって
\[p_n-\dfrac14=\dfrac34\Bigl(-\dfrac13\Bigr)^n\]
したがって $\boldsymbol{p_n=\dfrac14+\dfrac34\Bigl(-\dfrac13\Bigr)^n}$．` },
  { id: 'q08', cards: ['count'], level: 2, type: 'num',
    q: T`赤玉4個と白玉6個が入った袋から、玉を1個ずつ戻さずに取り出していく。赤玉をすべて取り出し終えるのが、ちょうど7回目である確率を求めよ。`,
    ans: '2/21',
    hints: [T`10個の取り出し順のうち、赤玉が入る4つの位置の選び方 $\binom{10}{4}$ 通りが同様に確からしい。`, T`最後の赤玉が7番目 ⇔ 7番目が赤で、残り3個の赤が1〜6番目にある。`, T`$\binom{6}{3}\Big/\binom{10}{4}$。`],
    sol: T`10個の玉を取り出す順に並べたとき，赤玉4個が何番目にあるかだけを考える．\\
赤玉の位置の選び方は，どれも同様に確からしく
\[\binom{10}{4}=210\ \text{通り}\]
赤玉をすべて取り出し終えるのがちょうど7回目である条件は，次の2つである．\\
・7番目が赤玉\\
・残りの赤玉3個が1〜6番目にある\\
その選び方は
\[\binom63=20\ \text{通り}\]
よって 求める確率は
\[\dfrac{20}{210}=\dfrac2{21}\]
答えは $\boldsymbol{\dfrac2{21}}$．` },
  { id: 'q09', cards: ['count'], level: 2, type: 'num',
    q: T`5人がプレゼントを1つずつ持ち寄り、無作為に1つずつ受け取る。全員が自分以外の人のプレゼントを受け取る確率を求めよ。`,
    ans: '11/30',
    hints: [T`全員が他人のものを受け取る並べ方（攪乱順列）の数 $W_n$ を数える。`, T`漸化式 $W_n=(n-1)(W_{n-1}+W_{n-2})$、$W_2=1,\ W_3=2$。`, T`$W_4=9,\ W_5=44$。`],
    sol: T`$n$ 人の誰もが自分のプレゼントを受け取らない受け取り方（完全順列）の数を $W_n$ とする．\\
$W_n$ には次の漸化式が成り立つ．
\[W_n=(n-1)(W_{n-1}+W_{n-2})\]
（1人目が受け取る相手の選び方が $n-1$ 通りある．その相手が1人目のものを受け取る場合が $W_{n-2}$ 通り，受け取らない場合が $W_{n-1}$ 通りである．）\\
$W_2=1$，$W_3=2$ から順に求めると
\[\begin{aligned}W_4&=3(W_3+W_2)=3(2+1)=9\\W_5&=4(W_4+W_3)=4(9+2)=44\end{aligned}\]
受け取り方は全部で $5!=120$ 通りで，どれも同様に確からしい．\\
よって 求める確率は
\[\dfrac{44}{120}=\dfrac{11}{30}\]
答えは $\boldsymbol{\dfrac{11}{30}}$．` },
  { id: 'q10', cards: ['int-bound'], level: 2, type: 'num',
    q: T`$\dfrac1x+\dfrac1y+\dfrac1z=1$ を満たす正の整数の組 $(x,y,z)$ のうち、$x\le y\le z$ を満たすものは何組あるか。`,
    ans: '3',
    hints: [T`$x\le y\le z$ なら $\frac1x$ が最大なので $1\le\frac3x$。`, T`$x=2$ または $3$（$x=1$ は不可）。`, T`$x=2$ のとき $\frac1y+\frac1z=\frac12$ で、同様に $y$ を絞る。`],
    sol: T`$x\leqq y\leqq z$ なので $\dfrac1x\geqq\dfrac1y\geqq\dfrac1z$ である．\\
よって
\[1=\dfrac1x+\dfrac1y+\dfrac1z\leqq\dfrac3x\]
となり，$x\leqq3$．\\
また $x=1$ だと $\dfrac1y+\dfrac1z=0$ となり不適なので，$x\geqq2$．\\
したがって $x=2,3$ である．

(i) $x=3$ のとき\\
\[\dfrac1y+\dfrac1z=\dfrac23\]
$y\leqq z$ より $\dfrac23\leqq\dfrac2y$ なので $y\leqq3$．\\
$y\geqq x=3$ と合わせて $y=3$ で，このとき $z=3$．

(ii) $x=2$ のとき\\
\[\dfrac1y+\dfrac1z=\dfrac12\]
$\dfrac1y<\dfrac12$ なので $y>2$．\\
$y\leqq z$ より $\dfrac12\leqq\dfrac2y$ なので $y\leqq4$．\\
$y=3$ のとき $\dfrac1z=\dfrac16$ で $z=6$．\\
$y=4$ のとき $\dfrac1z=\dfrac14$ で $z=4$．

以上より，$(x,y,z)=(3,3,3),\ (2,4,4),\ (2,3,6)$ である．\\
よって $\boldsymbol{3}$ 組．` },
  { id: 'q11', cards: ['int-factor'], level: 3, type: 'nums',
    q: T`$n^2+2024$ が平方数となるような正の整数 $n$ をすべて求めよ（カンマ区切り）。`,
    ans: '1, 35, 251, 505',
    hints: [T`$n^2+2024=m^2$ とおくと $(m-n)(m+n)=2024$。`, T`$m-n$ と $m+n$ は偶奇が一致するので、どちらも偶数。`, T`$m-n=2a,\ m+n=2b$ とすると $ab=506=2\cdot11\cdot23$、$n=b-a$。`],
    sol: T`$n^2+2024=m^2$（$m$ は正の整数）とおく．\\
移項して因数分解すると
\[\begin{aligned}m^2-n^2&=2024\\(m-n)(m+n)&=2024\end{aligned}\]
$m-n$ と $m+n$ は和が $2m$ で偶数なので，偶奇が一致する．\\
積 $2024$ は偶数なので，両方とも偶数である．\\
$m-n=2a$，$m+n=2b$ とおくと，$n>0$ より $0<a<b$ で
\[\begin{aligned}4ab&=2024\\ab&=506\end{aligned}\]
$506=2\cdot11\cdot23$ なので，$a<b$ となる組は
\[(a,b)=(1,506),\ (2,253),\ (11,46),\ (22,23)\]
$n=\dfrac{(m+n)-(m-n)}{2}=b-a$ なので，順に
\[n=505,\ 251,\ 35,\ 1\]
よって $\boldsymbol{n=1,\ 35,\ 251,\ 505}$．` },
  { id: 'q12', cards: ['int-mod'], level: 2, type: 'num',
    q: T`$7^{2026}$ を $100$ で割った余りを求めよ。`,
    ans: '49',
    hints: [T`$7^n$ を $100$ で割った余りの周期を探す。`, T`$7^4=2401\equiv1\pmod{100}$。`, T`$2026=4\cdot506+2$。`],
    sol: T`$7^2=49$ なので
\[\begin{aligned}7^4&=49^2\\&=2401\\&\equiv1\pmod{100}\end{aligned}\]
$2026=4\cdot506+2$ なので
\[\begin{aligned}7^{2026}&=(7^4)^{506}\cdot7^2\\&\equiv1^{506}\cdot49\\&\equiv49\pmod{100}\end{aligned}\]
よって 余りは $\boldsymbol{49}$．` },
  { id: 'q13', cards: ['int-mod'], level: 3, type: 'num',
    q: T`すべての正の整数 $n$ に対して $n^5-n$ を割り切る正の整数のうち、最大のものを求めよ。`,
    ans: '30',
    hints: [T`$n^5-n=(n-1)n(n+1)(n^2+1)$。`, T`連続3整数の積から $6$ で割り切れる。$5$ は $n\equiv0,\pm1,\pm2\pmod5$ で場合分け。`, T`$n=2$ のとき $n^5-n=30$ なので、答えは $30$ 以下。`],
    sol: T`因数分解すると
\[\begin{aligned}n^5-n&=n(n^2-1)(n^2+1)\\&=(n-1)n(n+1)(n^2+1)\end{aligned}\]
$(n-1)n(n+1)$ は連続する3整数の積なので，$6$ の倍数である．\\
次に，$5$ で割った余りで場合分けする．

(i) $n\equiv0,\ \pm1\pmod5$ のとき\\
$n-1,\ n,\ n+1$ のどれかが $5$ の倍数なので，$(n-1)n(n+1)$ が $5$ の倍数．

(ii) $n\equiv\pm2\pmod5$ のとき\\
\[n^2+1\equiv4+1\equiv0\pmod5\]
なので，$n^2+1$ が $5$ の倍数．

よって $n^5-n$ はつねに $6\cdot5=30$ で割り切れる．\\
一方，$n=2$ のとき
\[2^5-2=30\]
なので，すべての $n$ について割り切る数は $30$ の約数に限られる．\\
したがって 最大のものは $\boldsymbol{30}$．` },
  { id: 'q14', cards: ['geo-ratio'], level: 2, type: 'num',
    q: T`$\triangle ABC$ で $AB=6,\ BC=7,\ CA=5$ とし、内心を $I$、直線 $AI$ と辺 $BC$ の交点を $D$ とする。$\dfrac{AI}{ID}$ を求めよ。`,
    ans: '11/7',
    hints: [T`角の二等分線の性質で $BD:DC=AB:AC$。`, T`$BD=\frac{6}{11}\cdot7=\frac{42}{11}$。`, T`$\triangle ABD$ で $BI$ も角の二等分線なので $AI:ID=BA:BD$。`],
    sol: T`$AD$ は $\angle A$ の二等分線なので
\[BD:DC=AB:AC=6:5\]
よって
\[\begin{aligned}BD&=7\cdot\dfrac6{11}\\&=\dfrac{42}{11}\end{aligned}\]
内心 $I$ は $\angle B$ の二等分線上にもある．\\
$\triangle ABD$ で $BI$ は $\angle B$ の二等分線なので
\[\begin{aligned}AI:ID&=BA:BD\\&=6:\dfrac{42}{11}\\&=66:42\\&=11:7\end{aligned}\]
よって $\dfrac{AI}{ID}=\boldsymbol{\dfrac{11}{7}}$．` },
  { id: 'q15', cards: ['geo-ratio', 'vec-perp'], level: 2, type: 'num',
    q: T`$\triangle ABC$ の辺 $AB$ を $2:1$ に内分する点を $P$、辺 $AC$ を $3:1$ に内分する点を $Q$ とし、$BQ$ と $CP$ の交点を $R$ とする。$\dfrac{\triangle RBC}{\triangle ABC}$ を求めよ。`,
    ans: '1/6',
    hints: [T`$\overrightarrow{AR}$ を「$BQ$ 上」「$CP$ 上」の2通りに表す。`, T`$\overrightarrow{AR}=(1-s)\overrightarrow{AB}+\frac{3s}{4}\overrightarrow{AC}=\frac{2t}{3}\overrightarrow{AB}+(1-t)\overrightarrow{AC}$。`, T`$\overrightarrow{AR}=\frac13\overrightarrow{AB}+\frac12\overrightarrow{AC}$。`],
    sol: T`$\overrightarrow{AB}=\vec b$，$\overrightarrow{AC}=\vec c$ とおく．\\
条件より
\[\overrightarrow{AP}=\dfrac23\vec b,\qquad\overrightarrow{AQ}=\dfrac34\vec c\]
$R$ は線分 $BQ$ 上にあるので，$BR:RQ=s:(1-s)$ とおくと
\[\overrightarrow{AR}=(1-s)\vec b+\dfrac34s\vec c\]
$R$ は線分 $CP$ 上にもあるので，$PR:RC=t:(1-t)$ とおくと
\[\overrightarrow{AR}=\dfrac23(1-t)\vec b+t\vec c\]
$\vec b,\ \vec c$ は1次独立なので，係数を比べて
\[1-s=\dfrac23(1-t),\qquad\dfrac34s=t\]
2つ目を1つ目に代入すると
\[\begin{aligned}1-s&=\dfrac23-\dfrac12s\\\dfrac12s&=\dfrac13\\s&=\dfrac23\end{aligned}\]
よって
\[\overrightarrow{AR}=\dfrac13\vec b+\dfrac12\vec c\]
これを変形すると
\[\overrightarrow{AR}=\dfrac56\cdot\dfrac{2\vec b+3\vec c}{5}\]
$\overrightarrow{AE}=\dfrac{2\vec b+3\vec c}{5}$ とおくと，$E$ は辺 $BC$ を $3:2$ に内分する点で，直線 $AR$ と $BC$ の交点である．\\
$AR:AE=5:6$ なので
\[RE:AE=1:6\]
$\triangle RBC$ と $\triangle ABC$ は底辺 $BC$ が共通で，高さの比は $RE:AE$ に等しい．\\
よって $\dfrac{\triangle RBC}{\triangle ABC}=\boldsymbol{\dfrac16}$．\\
（これは $\overrightarrow{AR}$ の係数を使って $1-\dfrac13-\dfrac12$ と計算した値に一致する．）` },
  // ================= 数学II =================
  { id: 'q16', cards: ['poly-rem'], level: 2, type: 'expr', vars: { x: [-2, 3] },
    q: T`$x^{100}$ を $x^2-3x+2$ で割った余りを求めよ。`,
    ans: '(2^100-1)x+2-2^100',
    hints: [T`余りを $ax+b$ とおく。$x^{100}=(x-1)(x-2)Q(x)+ax+b$。`, T`$x=1,\,2$ を代入。`, T`$a+b=1,\ 2a+b=2^{100}$。`],
    sol: T`$x^2-3x+2=(x-1)(x-2)$ は2次式なので，余りは1次以下である．\\
商を $Q(x)$，余りを $ax+b$ とおくと
\[x^{100}=(x-1)(x-2)Q(x)+ax+b\]
$x=1,\ 2$ を代入すると
\[\begin{aligned}a+b&=1\\2a+b&=2^{100}\end{aligned}\]
2式の差をとって
\[a=2^{100}-1\]
これを1式目に代入して
\[\begin{aligned}b&=1-(2^{100}-1)\\&=2-2^{100}\end{aligned}\]
よって 余りは $\boldsymbol{(2^{100}-1)x+2-2^{100}}$．` },
  { id: 'q17', cards: ['cplx-root'], level: 2, type: 'num',
    q: T`実数 $a,b$ に対し、3次方程式 $x^3+ax^2+bx+10=0$ が $1+2i$ を解にもつ。残りの実数解を求めよ。`,
    ans: '-2',
    hints: [T`実数係数なので $1-2i$ も解。`, T`$1\pm2i$ を解にもつ2次式は $x^2-2x+5$。`, T`定数項を比べると、実数解を $\gamma$ として $5\gamma=-10$。`],
    sol: T`係数が実数なので，$1+2i$ が解なら共役な $1-2i$ も解である．\\
この2つを解にもつ2次式は，和 $2$，積 $5$ より
\[x^2-2x+5\]
残りの実数解を $\gamma$ とおくと
\[x^3+ax^2+bx+10=(x^2-2x+5)(x-\gamma)\]
定数項を比べると
\[\begin{aligned}-5\gamma&=10\\\gamma&=-2\end{aligned}\]
このとき右辺を展開すると
\[(x^2-2x+5)(x+2)=x^3+x+10\]
なので，$a=0$，$b=1$ である．\\
よって 残りの実数解は $\boldsymbol{-2}$．` },
  { id: 'q18', cards: ['amgm'], level: 2, type: 'num',
    q: T`$x>0,\ y>0,\ x+y=1$ のとき、$\left(1+\dfrac1x\right)\left(1+\dfrac1y\right)$ の最小値を求めよ。`,
    ans: '9',
    hints: [T`展開して $x+y=1$ を使う。`, T`$\left(1+\frac1x\right)\left(1+\frac1y\right)=1+\frac{2}{xy}$。`, T`$1=x+y\ge2\sqrt{xy}$ より $xy\le\frac14$。`],
    sol: T`展開すると
\[\begin{aligned}\Bigl(1+\dfrac1x\Bigr)\Bigl(1+\dfrac1y\Bigr)&=1+\dfrac1x+\dfrac1y+\dfrac1{xy}\\&=1+\dfrac{x+y+1}{xy}\\&=1+\dfrac2{xy}\end{aligned}\]
（最後に $x+y=1$ を使った．）\\
$x>0$，$y>0$ なので，相加平均・相乗平均の関係より
\[\dfrac12=\dfrac{x+y}{2}\geqq\sqrt{xy}\]
よって
\[xy\leqq\dfrac14\]
等号は $x=y=\dfrac12$ のときに成り立つ．\\
$xy$ が最大のとき $\dfrac2{xy}$ は最小なので，最小値は
\[1+\dfrac2{\frac14}=1+8=9\]
よって 最小値は $\boldsymbol{9}$．` },
  { id: 'q19', cards: ['dist'], level: 2, type: 'num',
    q: T`放物線 $y=x^2$ 上の点と直線 $y=x-2$ との距離の最小値を求めよ。`,
    ans: '7sqrt(2)/8',
    hints: [T`点 $(t,t^2)$ と直線 $x-y-2=0$ の距離を $t$ で表す。`, T`距離 $=\frac{|t^2-t+2|}{\sqrt2}$。`, T`$t^2-t+2=\left(t-\frac12\right)^2+\frac74$。`],
    sol: T`放物線上の点を $(t,\ t^2)$ とおく．\\
直線は $x-y-2=0$ と書けるので，点と直線の距離の公式より，距離は
\[d=\dfrac{|t-t^2-2|}{\sqrt2}\]
ここで
\[\begin{aligned}t^2-t+2&=\Bigl(t-\dfrac12\Bigr)^2+\dfrac74>0\end{aligned}\]
なので，絶対値をはずして
\[d=\dfrac{t^2-t+2}{\sqrt2}\]
これは $t=\dfrac12$ で最小となり，最小値は
\[\begin{aligned}\dfrac{\frac74}{\sqrt2}&=\dfrac7{4\sqrt2}\\&=\dfrac{7\sqrt2}{8}\end{aligned}\]
よって 最小値は $\boldsymbol{\dfrac{7\sqrt2}{8}}$．`,
    graph: ['y=x^2', 'y=x-2', 'y=x-1/4'] },
  { id: 'q20', cards: ['sweep'], level: 3, type: 'num',
    q: T`実数 $t$ が $0\le t\le1$ の範囲を動くとき、直線 $y=2tx-t^2$ が通過する領域のうち、$0\le x\le1$ の部分の面積を求めよ。`,
    ans: '7/12',
    hints: [T`$x$ を固定し、$y=-t^2+2tx$ を $t$ の関数とみて値域を求める（ファクシミリ論法）。`, T`$0\le x\le1$ では最大値は $x^2$（$t=x$）、最小値は $t=0,1$ での値の小さい方 $\min(0,\,2x-1)$。`, T`面積 $=\displaystyle\int_0^1x^2dx-\int_0^{\frac12}(2x-1)\,dx$。`],
    sol: T`$x$ を固定して，$t$ を $0\leqq t\leqq1$ で動かしたときの $y$ の範囲を調べる．\\
$t$ について平方完成すると
\[\begin{aligned}y&=-t^2+2xt\\&=-(t-x)^2+x^2\end{aligned}\]
$0\leqq x\leqq1$ のとき，頂点 $t=x$ は $0\leqq t\leqq1$ の中にある．\\
よって $y$ の最大値は $t=x$ のときの
\[y=x^2\]
最小値は端点 $t=0,\ 1$ のうち小さい方で
\[t=0\ \text{のとき}\ y=0,\qquad t=1\ \text{のとき}\ y=2x-1\]
よって，$y$ のとりうる範囲は
\[\min(0,\ 2x-1)\leqq y\leqq x^2\]

(i) $0\leqq x\leqq\dfrac12$ のとき\\
$2x-1\leqq0$ なので，$2x-1\leqq y\leqq x^2$．

(ii) $\dfrac12\leqq x\leqq1$ のとき\\
$2x-1\geqq0$ なので，$0\leqq y\leqq x^2$．

求める面積は，$y=x^2$ と $x$ 軸の間の部分に，$x$ 軸と $y=2x-1$ の間の三角形を加えたものなので
\[\begin{aligned}S&=\int_0^1x^2\,dx+\int_0^{\frac12}\bigl\{0-(2x-1)\bigr\}\,dx\\&=\Bigl[\dfrac{x^3}{3}\Bigr]_0^1+\Bigl[x-x^2\Bigr]_0^{\frac12}\\&=\dfrac13+\dfrac14\\&=\dfrac7{12}\end{aligned}\]
よって 面積は $\boldsymbol{\dfrac7{12}}$．`,
    graph: ['y=2sx-s^2', 's=0.5', 'y=x^2', 'y=2x-1'] },
  { id: 'q21', cards: ['cheb'], level: 2, type: 'expr', vars: { x: [-1, 1] },
    q: T`$\cos5\theta=f(\cos\theta)$ がすべての $\theta$ で成り立つような多項式 $f(x)$ を求めよ。`,
    ans: '16x^5-20x^3+5x', prefix: 'f(x) =',
    hints: [T`和積公式から $\cos(n+1)\theta+\cos(n-1)\theta=2\cos\theta\cos n\theta$。`, T`$T_{n+1}(x)=2xT_n(x)-T_{n-1}(x)$、$T_0=1,\ T_1=x$。`, T`$T_3=4x^3-3x,\ T_4=8x^4-8x^2+1$。`],
    sol: T`$T_n(x)$ を，$\cos n\theta=T_n(\cos\theta)$ を満たす多項式とする．\\
和積の公式より
\[\cos(n+1)\theta+\cos(n-1)\theta=2\cos\theta\cos n\theta\]
なので，$x=\cos\theta$ として
\[T_{n+1}=2xT_n-T_{n-1}\]
$T_1=x$，$T_2=2x^2-1$ から順に求める．
\[\begin{aligned}T_3&=2x(2x^2-1)-x\\&=4x^3-3x\end{aligned}\]
\[\begin{aligned}T_4&=2x(4x^3-3x)-(2x^2-1)\\&=8x^4-8x^2+1\end{aligned}\]
\[\begin{aligned}T_5&=2x(8x^4-8x^2+1)-(4x^3-3x)\\&=16x^5-16x^3+2x-4x^3+3x\\&=16x^5-20x^3+5x\end{aligned}\]
よって $\boldsymbol{f(x)=16x^5-20x^3+5x}$．` },
  { id: 'q22', cards: ['cheb'], level: 3, type: 'num',
    q: T`$\cos\dfrac{2\pi}{5}$ の値を求めよ。`,
    ans: '(sqrt(5)-1)/4',
    hints: [T`$\theta=\frac{2\pi}{5}$ とすると $3\theta=2\pi-2\theta$ なので $\cos3\theta=\cos2\theta$。`, T`$c=\cos\theta$ として $4c^3-3c=2c^2-1$。`, T`$(c-1)(4c^2+2c-1)=0$ で、$0<c<1$。`],
    sol: T`$\theta=\dfrac{2\pi}{5}$，$c=\cos\theta$ とおく．\\
$5\theta=2\pi$ なので
\[3\theta=2\pi-2\theta\]
両辺の $\cos$ をとると
\[\cos3\theta=\cos2\theta\]
3倍角・2倍角の公式で $c$ の式にすると
\[\begin{aligned}4c^3-3c&=2c^2-1\\4c^3-2c^2-3c+1&=0\\(c-1)(4c^2+2c-1)&=0\end{aligned}\]
$0<\theta<\dfrac\pi2$ なので $0<c<1$ であり，$c\neq1$．\\
よって
\[4c^2+2c-1=0\]
これを解くと
\[c=\dfrac{-1\pm\sqrt5}{4}\]
$c>0$ なので
\[c=\dfrac{-1+\sqrt5}{4}\]
よって $\cos\dfrac{2\pi}{5}=\boldsymbol{\dfrac{\sqrt5-1}{4}}$．` },
  { id: 'q23', cards: ['trig-sub'], level: 2, type: 'num',
    q: T`$\sin\theta+\cos\theta+\sin\theta\cos\theta$ の最大値を求めよ。`,
    ans: 'sqrt(2)+1/2',
    hints: [T`$t=\sin\theta+\cos\theta$ とおく。範囲は？`, T`$\sin\theta\cos\theta=\frac{t^2-1}{2}$、$-\sqrt2\le t\le\sqrt2$。`, T`$g(t)=\frac12(t+1)^2-1$ は $t\ge-1$ で増加。`],
    sol: T`$t=\sin\theta+\cos\theta$ とおく．\\
合成すると
\[t=\sqrt2\sin\Bigl(\theta+\dfrac\pi4\Bigr)\]
なので，$-\sqrt2\leqq t\leqq\sqrt2$．\\
また，$t^2=1+2\sin\theta\cos\theta$ より
\[\sin\theta\cos\theta=\dfrac{t^2-1}{2}\]
与えられた式を $g(t)$ とおくと
\[\begin{aligned}g(t)&=t+\dfrac{t^2-1}{2}\\&=\dfrac12(t^2+2t+1)-1\\&=\dfrac12(t+1)^2-1\end{aligned}\]
$-\sqrt2\leqq t\leqq\sqrt2$ では，軸 $t=-1$ から最も遠い $t=\sqrt2$ で最大となる．\\
最大値は
\[\begin{aligned}g(\sqrt2)&=\dfrac12(\sqrt2+1)^2-1\\&=\dfrac12(3+2\sqrt2)-1\\&=\sqrt2+\dfrac12\end{aligned}\]
よって 最大値は $\boldsymbol{\sqrt2+\dfrac12}$．` },
  { id: 'q24', cards: ['exp-sub'], level: 2, type: 'choice',
    q: T`$x$ の方程式 $4^x-2^{x+2}+a=0$ が異なる2つの実数解をもつような定数 $a$ の値の範囲を求めよ。`,
    choices: [T`$0<a<4$`, T`$a<4$`, T`$0<a\le4$`, T`$a>0$`],
    hints: [T`$t=2^x$ とおくと $t>0$ で、$x$ と $t$ は1対1に対応する。`, T`$t^2-4t+a=0$ が異なる2つの **正の** 解をもつ条件。`, T`判別式 $>0$、2解の和 $>0$、積 $>0$。`],
    sol: T`$t=2^x$ とおくと $t>0$ で
\[4^x=t^2,\qquad2^{x+2}=4t\]
なので，方程式は
\[t^2-4t+a=0\]
となる．\\
$t>0$ の各値に対して $x$ がちょうど1つ決まる．\\
よって，$t$ の方程式が異なる2つの正の解をもてばよい．\\
条件は次の3つである．
\[\begin{aligned}\dfrac D4&=4-a>0\\(\text{解の和})&=4>0\\(\text{解の積})&=a>0\end{aligned}\]
1つ目から $a<4$，3つ目から $a>0$ である．\\
よって $\boldsymbol{0<a<4}$．` },
  { id: 'q25', cards: ['log-digit'], level: 2, type: 'num',
    q: T`$\log_{10}2=0.3010,\ \log_{10}3=0.4771$ とする。$3^{100}$ の最高位の数字を求めよ。`,
    ans: '5',
    hints: [T`$\log_{10}3^{100}=47.71$。`, T`最高位の数字は小数部分 $0.71$ で決まる。`, T`$\log_{10}5=1-\log_{10}2=0.699$、$\log_{10}6=0.7781$。`],
    sol: T`常用対数をとると
\[\begin{aligned}\log_{10}3^{100}&=100\log_{10}3\\&=47.71\end{aligned}\]
よって
\[3^{100}=10^{47.71}=10^{0.71}\cdot10^{47}\]
$10^{0.71}$ の整数部分を調べる．
\[\begin{aligned}\log_{10}5&=1-\log_{10}2=0.6990\\\log_{10}6&=\log_{10}2+\log_{10}3=0.7781\end{aligned}\]
なので
\[\log_{10}5<0.71<\log_{10}6\]
したがって $5<10^{0.71}<6$ となり
\[5\cdot10^{47}<3^{100}<6\cdot10^{47}\]
$3^{100}$ は48桁で，最高位の数字は $\boldsymbol{5}$．` },
  { id: 'q26', cards: ['tangent-count'], level: 4, type: 'choice',
    q: T`点 $(a,b)$ から曲線 $y=x^3-x$ に異なる3本の接線が引けるための、$a,b$ の条件を求めよ。`,
    choices: [T`$(a+b)(a^3-a-b)>0$`, T`$(a+b)(a^3-a-b)<0$`, T`$b<a^3-a$`, T`$a\ne0$ かつ $b>-a$`],
    hints: [T`接点を $(t,\,t^3-t)$ とおき、接線が $(a,b)$ を通る条件を $t$ の方程式にする。`, T`$2t^3-3at^2+a+b=0$。3次関数では接点が異なれば接線も異なる。`, T`$g(t)=2t^3-3at^2+a+b$ が異なる3実解 ⇔ 極値の積 $g(0)\,g(a)<0$。`],
    sol: T`$y=x^3-x$ より $y'=3x^2-1$．\\
点 $(t,\ t^3-t)$ における接線は
\[\begin{aligned}y&=(3t^2-1)(x-t)+t^3-t\\&=(3t^2-1)x-2t^3\end{aligned}\]
これが点 $(a,b)$ を通る条件は
\[b=(3t^2-1)a-2t^3\]
整理すると
\[2t^3-3at^2+a+b=0\]
左辺を $g(t)$ とおく．\\
3次関数のグラフでは，接点が異なれば接線も異なる．\\
よって，$g(t)=0$ が異なる3つの実数解をもつ条件を求めればよい．\\
微分すると
\[\begin{aligned}g'(t)&=6t^2-6at\\&=6t(t-a)\end{aligned}\]
異なる3つの実数解をもつのは，$g(t)$ が極値をもち，極大値と極小値が異符号のときである．\\
すなわち $a\neq0$ かつ $g(0)g(a)<0$ である．\\
（$a=0$ のときは $g(0)g(a)=g(0)^2\geqq0$ なので，条件 $g(0)g(a)<0$ だけでよい．）\\
ここで
\[\begin{aligned}g(0)&=a+b\\g(a)&=2a^3-3a^3+a+b\\&=-a^3+a+b\end{aligned}\]
なので
\[\begin{aligned}(a+b)(-a^3+a+b)&<0\\(a+b)(a^3-a-b)&>0\end{aligned}\]
よって 求める条件は $\boldsymbol{(a+b)(a^3-a-b)>0}$．

図示すると，曲線 $y=x^3-x$ と直線 $y=-x$（変曲点 $(0,0)$ での接線）に挟まれた部分（境界を除く）である．`,
    graph: ['y=x^3-x', 'y=-x', '(x+y)(x^3-x-y)>0'] },
  { id: 'q27', cards: ['param-int'], level: 3, type: 'num',
    q: T`$a\ge0$ に対して $f(a)=\displaystyle\int_0^1|x^2-a^2|\,dx$ とする。$f(a)$ の最小値を求めよ。`,
    ans: '1/4',
    hints: [T`$0\le a\le1$ と $a>1$ で場合分け。`, T`$0\le a\le1$ のとき $f(a)=\frac43a^3-a^2+\frac13$。`, T`$f'(a)=4a^2-2a=0$ より $a=\frac12$。`],
    sol: T`$|x^2-a^2|$ の符号は $x$ と $a$ の大小で変わるので，$a$ で場合分けする．

(i) $a>1$ のとき\\
$0\leqq x\leqq1$ で $x^2-a^2<0$ なので
\[\begin{aligned}f(a)&=\int_0^1(a^2-x^2)\,dx\\&=a^2-\dfrac13\end{aligned}\]
$a>1$ なので $f(a)>\dfrac23$．

(ii) $0\leqq a\leqq1$ のとき\\
$x=a$ で区間を分けると
\[f(a)=\int_0^a(a^2-x^2)\,dx+\int_a^1(x^2-a^2)\,dx\]
それぞれ計算すると
\[\begin{aligned}\int_0^a(a^2-x^2)\,dx&=a^3-\dfrac{a^3}3\\&=\dfrac23a^3\end{aligned}\]
\[\begin{aligned}\int_a^1(x^2-a^2)\,dx&=\dfrac{1-a^3}{3}-a^2(1-a)\\&=\dfrac23a^3-a^2+\dfrac13\end{aligned}\]
よって
\[f(a)=\dfrac43a^3-a^2+\dfrac13\]
微分すると
\[\begin{aligned}f'(a)&=4a^2-2a\\&=2a(2a-1)\end{aligned}\]
$0\leqq a\leqq\dfrac12$ で減少，$\dfrac12\leqq a\leqq1$ で増加する．\\
よって $a=\dfrac12$ で最小となり
\[\begin{aligned}f\Bigl(\dfrac12\Bigr)&=\dfrac43\cdot\dfrac18-\dfrac14+\dfrac13\\&=\dfrac16-\dfrac14+\dfrac13\\&=\dfrac14\end{aligned}\]

(i) の値はすべて $\dfrac23$ より大きいので，$\dfrac14$ より大きい．\\
以上より，最小値は $\boldsymbol{\dfrac14}$．` },
  { id: 'q28', cards: ['maxmin-case'], level: 3, type: 'expr', vars: { a: [0.1, 4] },
    q: T`$0<a\le4$ とする。$f(x)=x^3-3ax\ \ (0\le x\le2)$ の最小値を $a$ の式で表せ。`,
    ans: '-2a*sqrt(a)',
    ansTex: T`$-2a\sqrt{a}$`,
    hints: [T`$f'(x)=3(x^2-a)$。極小となる $x$ は？`, T`$x=\sqrt a$ で極小。$0<a\le4$ なら $\sqrt a\le2$。`, T`$f(\sqrt a)=a\sqrt a-3a\sqrt a$。`],
    sol: T`微分すると
\[\begin{aligned}f'(x)&=3x^2-3a\\&=3(x+\sqrt a)(x-\sqrt a)\end{aligned}\]
$0<a\leqq4$ なので $0<\sqrt a\leqq2$ であり，$x=\sqrt a$ は区間 $0\leqq x\leqq2$ の中にある．\\
$0\leqq x\leqq2$ では $x+\sqrt a>0$ なので\\
$0\leqq x<\sqrt a$ で $f'(x)<0$（減少），$\sqrt a<x\leqq2$ で $f'(x)>0$（増加）．\\
よって $x=\sqrt a$ で最小となる．\\
最小値は
\[\begin{aligned}f(\sqrt a)&=a\sqrt a-3a\sqrt a\\&=-2a\sqrt a\end{aligned}\]
よって 最小値は $\boldsymbol{-2a\sqrt a}$．\\
（なお $a>4$ なら区間で減少するので，最小値は $f(2)=8-6a$ となる．）`,
    graph: ['y=x^3-3ax', 'a=1', 'x=2'] },
  { id: 'q29', cards: ['sixth'], level: 3, type: 'num',
    q: T`放物線 $y=x^2$ と直線 $y=mx+1$ で囲まれた部分の面積 $S$ の最小値を求めよ。`,
    ans: '4/3',
    hints: [T`交点の $x$ 座標を $\alpha<\beta$ とおくと $S=\frac{(\beta-\alpha)^3}{6}$。`, T`解と係数の関係から $(\beta-\alpha)^2=m^2+4$。`, T`$S=\frac{(m^2+4)^{3/2}}{6}$。`],
    sol: T`交点の $x$ 座標は
\[x^2-mx-1=0\]
の解である．\\
判別式 $m^2+4>0$ なので，つねに異なる2つの実数解 $\alpha<\beta$ をもつ．\\
解と係数の関係 $\alpha+\beta=m$，$\alpha\beta=-1$ より
\[\begin{aligned}(\beta-\alpha)^2&=(\alpha+\beta)^2-4\alpha\beta\\&=m^2+4\end{aligned}\]
放物線と直線で囲まれた部分の面積は
\[\begin{aligned}S&=\int_\alpha^\beta\bigl\{(mx+1)-x^2\bigr\}\,dx\\&=-\int_\alpha^\beta(x-\alpha)(x-\beta)\,dx\\&=\dfrac{(\beta-\alpha)^3}{6}\\&=\dfrac{(m^2+4)^{\frac32}}{6}\end{aligned}\]
$m^2+4\geqq4$ なので
\[\begin{aligned}S&\geqq\dfrac{4^{\frac32}}{6}\\&=\dfrac86=\dfrac43\end{aligned}\]
等号は $m=0$ のときに成り立つ．\\
よって 最小値は $\boldsymbol{\dfrac43}$．`,
    graph: ['y=x^2', 'y=mx+1', 'm=1', 'x^2<=y<=mx+1'] },
  // ================= 数学B =================
  { id: 'q30', cards: ['recur'], level: 2, type: 'expr', vars: { n: [1, 12, 'int'] },
    q: T`$a_1=1,\ a_{n+1}=2a_n+n$ で定まる数列の一般項を求めよ。`,
    ans: '3*2^(n-1)-n-1', prefix: 'a_n =',
    hints: [T`$a_n+pn+q$ が公比2の等比数列になるような $p,q$ を探す。`, T`$a_{n+1}+(n+1)+1=2(a_n+n+1)$ を確かめる。`, T`$a_n+n+1=3\cdot2^{n-1}$。`],
    sol: T`漸化式 $a_{n+1}=2a_n+n$ の両辺に $(n+1)+1$ を加えると
\[\begin{aligned}a_{n+1}+(n+1)+1&=2a_n+2n+2\\&=2(a_n+n+1)\end{aligned}\]
$b_n=a_n+n+1$ とおくと
\[b_{n+1}=2b_n\]
初項は
\[b_1=a_1+1+1=3\]
なので，$\{b_n\}$ は初項 $3$，公比 $2$ の等比数列で
\[b_n=3\cdot2^{n-1}\]
よって
\[a_n=b_n-n-1\]
したがって $\boldsymbol{a_n=3\cdot2^{n-1}-n-1}$．` },
  { id: 'q31', cards: ['sum-shift'], level: 2, type: 'expr', vars: { n: [1, 12, 'int'] },
    q: T`$\displaystyle\sum_{k=1}^{n}k\cdot2^k$ を求めよ。`,
    ans: '(n-1)*2^(n+1)+2',
    hints: [T`$S=\sum k2^k$ とおいて $2S-S$ を計算。`, T`$-S=2+2^2+\dots+2^n-n2^{n+1}$。`, T`$2+\dots+2^n=2^{n+1}-2$。`],
    sol: T`求める和を $S$ とおく．
\[\begin{aligned}S&=1\cdot2+2\cdot2^2+3\cdot2^3+\cdots+n\cdot2^n\\2S&=\phantom{1\cdot2+{}}1\cdot2^2+2\cdot2^3+\cdots+(n-1)\cdot2^n+n\cdot2^{n+1}\end{aligned}\]
上の式から下の式を引くと，$2^k$ の係数はどれも $1$ になるので
\[\begin{aligned}S-2S&=2+2^2+2^3+\cdots+2^n-n\cdot2^{n+1}\\&=\sum_{k=1}^n2^k-n\cdot2^{n+1}\end{aligned}\]
等比数列の和は
\[\begin{aligned}\sum_{k=1}^n2^k&=\dfrac{2(2^n-1)}{2-1}\\&=2^{n+1}-2\end{aligned}\]
なので
\[-S=2^{n+1}-2-n\cdot2^{n+1}\]
よって
\[\begin{aligned}S&=n\cdot2^{n+1}-2^{n+1}+2\\&=(n-1)2^{n+1}+2\end{aligned}\]
答えは $\boldsymbol{(n-1)2^{n+1}+2}$．` },
  { id: 'q32', cards: ['group-seq'], level: 3, type: 'num',
    q: T`数列 $1\,|\,1,2\,|\,1,2,3\,|\,1,2,3,4\,|\,\cdots$ の初項から第100項までの和を求めよ。`,
    ans: '500',
    hints: [T`第 $k$ 群は $k$ 項、第 $k$ 群までの項数は $\frac{k(k+1)}{2}$。`, T`$\frac{13\cdot14}{2}=91$ なので第100項は第14群の9番目。`, T`第 $k$ 群の和は $\frac{k(k+1)}{2}$。`],
    sol: T`数列を
\[1\,|\,1,2\,|\,1,2,3\,|\,\cdots\]
のように群に分ける．\\
第 $k$ 群は $1,2,\cdots,k$ の $k$ 項からなる．

第1群から第 $m$ 群までの項数は
\[1+2+\cdots+m=\dfrac{m(m+1)}{2}\]
$m=13$ のとき $\dfrac{13\cdot14}{2}=91$，$m=14$ のとき $105$ である．\\
よって第100項は第14群の
\[100-91=9\]
番目の項である．

第 $k$ 群の項の和は
\[1+2+\cdots+k=\dfrac{k(k+1)}{2}\]
なので，第13群までの和は
\[\begin{aligned}\sum_{k=1}^{13}\dfrac{k(k+1)}{2}&=\dfrac12\Bigl(\sum_{k=1}^{13}k^2+\sum_{k=1}^{13}k\Bigr)\\&=\dfrac12(819+91)\\&=455\end{aligned}\]
第14群の初めの9項の和は
\[1+2+\cdots+9=45\]
よって求める和は
\[455+45=500\]
答えは $\boldsymbol{500}$．` },
  { id: 'q33', cards: ['recur'], level: 3, type: 'expr', vars: { n: [1, 12, 'int'] },
    q: T`$a_1=2,\ a_{n+1}=\dfrac{3a_n+1}{a_n+3}$ で定まる数列の一般項を求めよ。`,
    ans: '(3*2^(n-1)+1)/(3*2^(n-1)-1)', prefix: 'a_n =',
    hints: [T`不動点 $\alpha=\frac{3\alpha+1}{\alpha+3}$ は $\alpha=\pm1$。`, T`$b_n=\frac{a_n-1}{a_n+1}$ とおくと $b_{n+1}=\frac12b_n$。`, T`$b_1=\frac13$、$a_n=\frac{1+b_n}{1-b_n}$。`],
    sol: T`$a_1=2>0$ で，$a_n>0$ ならば $a_{n+1}>0$ なので，すべての $n$ で $a_n>0$ である．\\
特に $a_n+1\neq0$，$a_n+3\neq0$ である．

漸化式から
\[\begin{aligned}a_{n+1}-1&=\dfrac{3a_n+1-(a_n+3)}{a_n+3}=\dfrac{2a_n-2}{a_n+3}\\a_{n+1}+1&=\dfrac{3a_n+1+(a_n+3)}{a_n+3}=\dfrac{4a_n+4}{a_n+3}\end{aligned}\]
辺々割ると
\[\begin{aligned}\dfrac{a_{n+1}-1}{a_{n+1}+1}&=\dfrac{2a_n-2}{4a_n+4}\\&=\dfrac12\cdot\dfrac{a_n-1}{a_n+1}\end{aligned}\]
$b_n=\dfrac{a_n-1}{a_n+1}$ とおくと
\[b_{n+1}=\dfrac12b_n,\qquad b_1=\dfrac{2-1}{2+1}=\dfrac13\]
よって
\[b_n=\dfrac13\Bigl(\dfrac12\Bigr)^{n-1}=\dfrac1{3\cdot2^{n-1}}\]
$b_n=\dfrac{a_n-1}{a_n+1}$ を $a_n$ について解くと
\[a_n=\dfrac{1+b_n}{1-b_n}\]
これに代入し，分母・分子に $3\cdot2^{n-1}$ を掛けて
\[a_n=\boldsymbol{\dfrac{3\cdot2^{n-1}+1}{3\cdot2^{n-1}-1}}\]` },
  { id: 'q34', cards: ['stat'], level: 2, type: 'num',
    q: T`確率変数 $X$ が二項分布 $B\!\left(100,\,\frac15\right)$ に従うとき、$E(X^2)$ を求めよ。`,
    ans: '416',
    hints: [T`$E(X)=np$、$V(X)=np(1-p)$。`, T`$E(X)=20$、$V(X)=16$。`, T`$E(X^2)=V(X)+\{E(X)\}^2$。`],
    sol: T`$X$ は二項分布 $B\Bigl(100,\,\dfrac15\Bigr)$ に従うので
\[\begin{aligned}E(X)&=100\cdot\dfrac15=20\\V(X)&=100\cdot\dfrac15\cdot\dfrac45=16\end{aligned}\]
$V(X)=E(X^2)-\{E(X)\}^2$ なので
\[\begin{aligned}E(X^2)&=V(X)+\{E(X)\}^2\\&=16+20^2\\&=416\end{aligned}\]
よって $\boldsymbol{E(X^2)=416}$．` },
  { id: 'q35', cards: ['stat'], level: 2, type: 'choice',
    q: T`硬貨を400回投げて表が出る回数を $X$ とする。$P(X\ge220)$ の近似値として最も適切なものはどれか。ただし、標準正規分布に従う $Z$ について $P(Z\ge2)=0.0228$ とする。`,
    choices: [T`約 $0.023$`, T`約 $0.16$`, T`約 $0.046$`, T`約 $0.48$`],
    hints: [T`$X\sim B(400,\frac12)$ を正規分布で近似する。`, T`$E(X)=200$、標準偏差 $\sqrt{100}=10$。`, T`$Z=\frac{X-200}{10}$ で $X=220$ は $Z=2$。`],
    sol: T`$X$ は二項分布 $B\Bigl(400,\,\dfrac12\Bigr)$ に従う．\\
平均と標準偏差は
\[\begin{aligned}E(X)&=400\cdot\dfrac12=200\\\sigma(X)&=\sqrt{400\cdot\dfrac12\cdot\dfrac12}=10\end{aligned}\]
$400$ は十分大きいので，$X$ は近似的に正規分布 $N(200,\,10^2)$ に従う．\\
$Z=\dfrac{X-200}{10}$ とおくと，$Z$ は近似的に標準正規分布に従う．\\
$X\geqq220$ は $Z\geqq\dfrac{220-200}{10}=2$ と同じなので
\[P(X\geqq220)\fallingdotseq P(Z\geqq2)=0.0228\]
よって 約 $\boldsymbol{0.023}$．` },
  // ================= 数学III =================
  { id: 'q36', cards: ['squeeze'], level: 3, type: 'num',
    q: T`$\displaystyle\lim_{n\to\infty}(3^n+5^n)^{\frac1n}$ を求めよ。`,
    ans: '5',
    hints: [T`大きい方の項 $5^n$ に注目。`, T`$5^n<3^n+5^n<2\cdot5^n$。`, T`各辺を $\frac1n$ 乗し、$2^{\frac1n}\to1$。`],
    sol: T`$0<3^n<5^n$ なので
\[5^n<3^n+5^n<2\cdot5^n\]
各辺を $\dfrac1n$ 乗すると
\[5<(3^n+5^n)^{\frac1n}<5\cdot2^{\frac1n}\]
$n\to\infty$ のとき $2^{\frac1n}\to1$ なので，右辺は $5$ に近づく．\\
はさみうちの原理より
\[\lim_{n\to\infty}(3^n+5^n)^{\frac1n}=\boldsymbol{5}\]` },
  { id: 'q37', cards: ['lim-std', 'squeeze'], level: 3, type: 'num',
    q: T`$\displaystyle\lim_{x\to0}\frac{e^x-1-x}{x^2}$ を求めよ。`,
    ans: '1/2',
    hints: [T`$e^x$ を多項式ではさむ不等式を作れないか。`, T`$x>0$ で $1+x+\frac{x^2}{2}\le e^x\le1+x+\frac{x^2}{2}e^x$（いずれも微分で示せる）。`, T`$1+x$ を引いて $x^2$ で割り、はさみうち（$x<0$ も同様）。`],
    sol: T`$f(x)=e^x-1-x$ とおく．\\
$f(0)=0$，$f'(x)=e^x-1$ なので
\[f(x)=\int_0^x(e^t-1)\,dt\]
と書ける．右極限と左極限を別々に調べる．

(i) $x>0$ のとき\\
$0<t<x$ のとき，$e^t-1=\displaystyle\int_0^te^s\,ds$ で，$0<s<t$ では $1<e^s<e^x$ なので
\[t<e^t-1<e^xt\]
$0$ から $x$ まで積分すると
\[\dfrac{x^2}{2}<f(x)<\dfrac{e^xx^2}{2}\]
$x^2$ で割って
\[\dfrac12<\dfrac{e^x-1-x}{x^2}<\dfrac{e^x}{2}\]
$x\to+0$ で右辺 $\to\dfrac12$ なので，右極限は $\dfrac12$ である．

(ii) $x<0$ のとき\\
$x<t<0$ のとき，$1-e^t=\displaystyle\int_t^0e^s\,ds$ で，$t<s<0$ では $e^x<e^s<1$ なので
\[-t\cdot e^x<1-e^t<-t\]
$f(x)=\displaystyle\int_x^0(1-e^t)\,dt$ なので，$x$ から $0$ まで積分すると
\[\dfrac{e^xx^2}{2}<f(x)<\dfrac{x^2}{2}\]
$x^2$ で割って
\[\dfrac{e^x}{2}<\dfrac{e^x-1-x}{x^2}<\dfrac12\]
$x\to-0$ で左辺 $\to\dfrac12$ なので，左極限も $\dfrac12$ である．

以上より
\[\lim_{x\to0}\dfrac{e^x-1-x}{x^2}=\boldsymbol{\dfrac12}\]`,
    graph: ['y=(e^x-1-x)/x^2', 'y=1/2'] },
  { id: 'q38', cards: ['riemann', 'squeeze'], level: 4, type: 'num',
    q: T`$\displaystyle\lim_{n\to\infty}\frac{\sqrt[n]{n!}}{n}$ を求めよ。`,
    ans: '1/e',
    hints: [T`対数をとって和の形にする。`, T`$\log\frac{\sqrt[n]{n!}}{n}=\frac1n\sum_{k=1}^n\log\frac kn$。`, T`$\displaystyle\int_0^1\log x\,dx=-1$（広義積分）。`],
    sol: T`$a_n=\dfrac{\sqrt[n]{n!}}{n}$ とおき，対数をとる．
\[\begin{aligned}\log a_n&=\dfrac1n\log n!-\log n\\&=\dfrac1n\sum_{k=1}^{n}\log k-\dfrac1n\sum_{k=1}^{n}\log n\\&=\dfrac1n\sum_{k=1}^{n}\log\dfrac kn\end{aligned}\]
これは区分求積法の形なので，$n\to\infty$ のとき
\[\log a_n\to\int_0^1\log x\,dx\]
$x\to+0$ のとき $x\log x\to0$ なので
\[\begin{aligned}\int_0^1\log x\,dx&=\Bigl[x\log x-x\Bigr]_{+0}^{1}\\&=(0-1)-0\\&=-1\end{aligned}\]
よって $\log a_n\to-1$ なので
\[\lim_{n\to\infty}\dfrac{\sqrt[n]{n!}}{n}=e^{-1}=\boldsymbol{\dfrac1e}\]` },
  { id: 'q39', cards: ['sep', 'ineq'], level: 4, type: 'num',
    q: T`すべての正の実数 $x$ に対して $\log x\le ax$ が成り立つような定数 $a$ の最小値を求めよ。`,
    ans: '1/e',
    hints: [T`$a$ を分離して $\frac{\log x}{x}\le a$。`, T`$g(x)=\frac{\log x}{x}$ の最大値を求める。`, T`$g'(x)=\frac{1-\log x}{x^2}$。`],
    sol: T`$x>0$ なので，両辺を $x$ で割ると，条件は
\[\dfrac{\log x}{x}\leqq a\quad(\text{すべての }x>0)\]
となる．\\
$g(x)=\dfrac{\log x}{x}$ とおくと
\[g'(x)=\dfrac{1-\log x}{x^2}\]
$0<x<e$ で $g'(x)>0$，$x>e$ で $g'(x)<0$ である．\\
よって $g(x)$ は $x=e$ で最大値
\[g(e)=\dfrac1e\]
をとる．\\
条件は $a\geqq\dfrac1e$ なので，$a$ の最小値は $\boldsymbol{\dfrac1e}$．`,
    graph: ['y=log(x)/x', 'y=a', 'a=0.5'] },
  { id: 'q40', cards: ['sep'], level: 4, type: 'choice',
    q: T`方程式 $e^x=kx$ がちょうど2つの実数解をもつような実数 $k$ の値の範囲を求めよ。`,
    choices: [T`$k>e$`, T`$k>1$`, T`$0<k<e$`, T`$k<0$ または $k>e$`],
    hints: [T`$x=0$ は解でないので $\frac{e^x}{x}=k$。`, T`$g(x)=\frac{e^x}{x}$ を $x>0$ と $x<0$ に分けて描く。`, T`$x>0$ で最小値 $g(1)=e$、$x<0$ では負で単調減少。`],
    sol: T`$x=0$ は $e^0=1\neq0$ より解ではない．\\
$x\neq0$ で両辺を $x$ で割ると
\[k=\dfrac{e^x}{x}\]
よって，$y=g(x)=\dfrac{e^x}{x}$ のグラフと直線 $y=k$ の共有点の個数を調べる．
\[g'(x)=\dfrac{e^x\cdot x-e^x}{x^2}=\dfrac{(x-1)e^x}{x^2}\]

(i) $x<0$ のとき\\
$g'(x)<0$ で単調減少する．\\
$x\to-\infty$ で $g(x)\to-0$，$x\to-0$ で $g(x)\to-\infty$．\\
よって値域は $g(x)<0$ で，各値を1回ずつとる．

(ii) $x>0$ のとき\\
$0<x<1$ で減少，$x>1$ で増加し，最小値は $g(1)=e$．\\
$x\to+0$ でも $x\to\infty$ でも $g(x)\to+\infty$．\\
よって $k>e$ の値を2回，$k=e$ を1回とる．

以上より，共有点がちょうど2個になるのは
\[\boldsymbol{k>e}\]
のときである．`,
    graph: ['y=e^x/x', 'y=k', 'k=3'] },
  { id: 'q41', cards: ['sep'], level: 3, type: 'num',
    q: T`すべての正の実数 $x$ に対して $e^x\ge ax^2$ が成り立つような定数 $a$ の最大値を求めよ。`,
    ans: 'e^2/4',
    hints: [T`$a\le\frac{e^x}{x^2}$ がすべての $x>0$ で成り立つ条件。`, T`$h(x)=\frac{e^x}{x^2}$ の最小値を求める。`, T`$h'(x)=\frac{(x-2)e^x}{x^3}$。`],
    sol: T`$x>0$ なので，両辺を $x^2$ で割ると，条件は
\[a\leqq\dfrac{e^x}{x^2}\quad(\text{すべての }x>0)\]
となる．\\
$h(x)=\dfrac{e^x}{x^2}$ とおくと
\[\begin{aligned}h'(x)&=\dfrac{e^x\cdot x^2-e^x\cdot2x}{x^4}\\&=\dfrac{(x-2)e^x}{x^3}\end{aligned}\]
$0<x<2$ で $h'(x)<0$，$x>2$ で $h'(x)>0$ である．\\
よって $h(x)$ は $x=2$ で最小値
\[h(2)=\dfrac{e^2}{4}\]
をとる．\\
条件は $a\leqq\dfrac{e^2}{4}$ なので，$a$ の最大値は $\boldsymbol{\dfrac{e^2}{4}}$．`,
    graph: ['y=e^x/x^2', 'y=a', 'a=1.8'] },
  { id: 'q42', cards: ['ineq'], level: 3, type: 'choice',
    q: T`$e^\pi$ と $\pi^e$ の大小を判定せよ。`,
    choices: [T`$e^\pi>\pi^e$`, T`$e^\pi<\pi^e$`, T`$e^\pi=\pi^e$`, T`与えられた情報だけでは決まらない`],
    hints: [T`両辺の自然対数をとる。`, T`$\pi$ と $e\log\pi$ の比較 → $\frac{\log e}{e}$ と $\frac{\log\pi}{\pi}$ の比較。`, T`$\frac{\log x}{x}$ は $x>e$ で減少。`],
    sol: T`両辺の対数を比べる．\\
$\log e^\pi=\pi$，$\log\pi^e=e\log\pi$ なので，$\dfrac{\log x}{x}$ の形に直して比べる．

$g(x)=\dfrac{\log x}{x}$ とおくと
\[g'(x)=\dfrac{1-\log x}{x^2}\]
$x>e$ で $g'(x)<0$ なので，$g(x)$ は $x\geqq e$ で減少する．\\
$\pi>e$ なので $g(\pi)<g(e)$，すなわち
\[\dfrac{\log\pi}{\pi}<\dfrac{\log e}{e}=\dfrac1e\]
両辺に $e\pi\ (>0)$ を掛けて
\[\begin{aligned}e\log\pi&<\pi\\\log\pi^e&<\log e^\pi\end{aligned}\]
$\log$ は増加関数なので $\pi^e<e^\pi$．\\
よって $\boldsymbol{e^\pi>\pi^e}$．`,
    graph: ['y=log(x)/x', '(e, 1/e)', '(π, log(π)/π)'] },
  { id: 'q43', cards: ['shape'], level: 2, type: 'sketch',
    q: T`$y=x^2e^{-x}$ のグラフの概形を予想して、下に指で描いてみよう。描けたら「答え合わせ」。`,
    graph: ['y=x^2e^(-x)'], view: { xmin: -2, xmax: 8, ymin: -1, ymax: 3 },
    hints: [T`$y\ge0$ であることに注目。`, T`$y'=x(2-x)e^{-x}$。`, T`$x\to\infty$ では $e^{-x}$ が勝って $0$ に近づく。`],
    sol: T`$y=x^2e^{-x}$ を微分すると
\[\begin{aligned}y'&=2xe^{-x}-x^2e^{-x}\\&=x(2-x)e^{-x}\end{aligned}\]
$e^{-x}>0$ なので，$y'$ の符号は $x(2-x)$ の符号と同じである．\\
$x<0$ で $y'<0$，$0<x<2$ で $y'>0$，$x>2$ で $y'<0$．

よって\\
$x=0$ で極小値 $0$，\\
$x=2$ で極大値
\[y=4e^{-2}=\dfrac4{e^2}\fallingdotseq0.54\]
をとる．\\
また，$x\to\infty$ で $y\to0$，$x\to-\infty$ で $y\to\infty$ である．\\
常に $y\geqq0$ で，グラフは原点で $x$ 軸に接する．\\
よって概形は $\textbf{答えの図のとおり}$ である．` },
  { id: 'q44', cards: ['shape'], level: 2, type: 'sketch',
    q: T`$y=\dfrac{\log x}{x}$ のグラフの概形を予想して描いてみよう。`,
    graph: ['y=log(x)/x'], view: { xmin: -0.5, xmax: 10, ymin: -2, ymax: 1 },
    hints: [T`定義域はどこか。`, T`$y'=\frac{1-\log x}{x^2}$。`, T`$x\to+0$ と $x\to\infty$ での振る舞い。`],
    sol: T`定義域は $x>0$ である．\\
微分すると
\[\begin{aligned}y'&=\dfrac{\dfrac1x\cdot x-\log x}{x^2}\\&=\dfrac{1-\log x}{x^2}\end{aligned}\]
$0<x<e$ で $y'>0$，$x>e$ で $y'<0$．\\
よって $x=e$ で極大値 $\dfrac1e$ をとる．

さらに微分すると
\[\begin{aligned}y''&=\dfrac{-\dfrac1x\cdot x^2-(1-\log x)\cdot2x}{x^4}\\&=\dfrac{2\log x-3}{x^3}\end{aligned}\]
$x=e^{\frac32}$ の前後で $y''$ の符号が負から正に変わる．\\
よって変曲点は
\[\Bigl(e^{\frac32},\ \dfrac32e^{-\frac32}\Bigr)\]
また，$x\to+0$ で $y\to-\infty$，$x\to\infty$ で $y\to0$ である．\\
$x=1$ で $y=0$ となり，$x$ 軸と交わる．\\
よって概形は $\textbf{答えの図のとおり}$ である．` },
  { id: 'q45', cards: ['volume'], level: 3, type: 'num',
    q: T`曲線 $y=x^2$ と直線 $y=x$ で囲まれた部分を、$x$ 軸のまわりに1回転してできる立体の体積を求めよ。`,
    ans: '2pi/15',
    hints: [T`外側の円板から内側の円板をくり抜いた形。`, T`$0\le x\le1$ では $x\ge x^2$。`, T`$V=\pi\int_0^1(x^2-x^4)\,dx$。`],
    sol: T`$x^2=x$ を解くと $x=0,\,1$．\\
$0\leqq x\leqq1$ では $0\leqq x^2\leqq x$ である．\\
よって，$x$ 軸のまわりに回転すると，断面は外側の半径 $x$，内側の半径 $x^2$ の円環（ドーナツ形）になる．\\
断面積は
\[\pi x^2-\pi(x^2)^2=\pi(x^2-x^4)\]
なので
\[\begin{aligned}V&=\pi\int_0^1(x^2-x^4)\,dx\\&=\pi\Bigl[\dfrac{x^3}{3}-\dfrac{x^5}{5}\Bigr]_0^1\\&=\pi\Bigl(\dfrac13-\dfrac15\Bigr)\\&=\dfrac{2\pi}{15}\end{aligned}\]
よって $\boldsymbol{V=\dfrac{2\pi}{15}}$．\\
注意：$\pi\displaystyle\int_0^1(x-x^2)^2\,dx$ とするのは誤りである（半径の差を2乗しても円環の面積にならない）．`,
    graph: ['y=x^2', 'y=x', 'x^2<=y<=x'] },
  { id: 'q46', cards: ['riemann'], level: 3, type: 'num',
    q: T`$\displaystyle\lim_{n\to\infty}\sum_{k=1}^{n}\frac{n}{n^2+k^2}$ を求めよ。`,
    ans: 'pi/4',
    hints: [T`$\frac1n\sum f\!\left(\frac kn\right)$ の形を作る。`, T`$\frac{n}{n^2+k^2}=\frac1n\cdot\frac{1}{1+(k/n)^2}$。`, T`$\int_0^1\frac{dx}{1+x^2}$ は $x=\tan\theta$。`],
    sol: T`和を $\dfrac1n\displaystyle\sum f\Bigl(\dfrac kn\Bigr)$ の形に変形する．
\[\begin{aligned}\sum_{k=1}^{n}\dfrac{n}{n^2+k^2}&=\sum_{k=1}^{n}\dfrac{n}{n^2\Bigl\{1+\Bigl(\dfrac kn\Bigr)^2\Bigr\}}\\&=\dfrac1n\sum_{k=1}^{n}\dfrac{1}{1+\Bigl(\dfrac kn\Bigr)^2}\end{aligned}\]
区分求積法より，$n\to\infty$ のとき
\[\dfrac1n\sum_{k=1}^{n}\dfrac{1}{1+\Bigl(\dfrac kn\Bigr)^2}\to\int_0^1\dfrac{dx}{1+x^2}\]
$x=\tan\theta$ とおくと，$dx=\dfrac{d\theta}{\cos^2\theta}$，$1+x^2=\dfrac1{\cos^2\theta}$．\\
$x:0\to1$ のとき $\theta:0\to\dfrac\pi4$ なので
\[\begin{aligned}\int_0^1\dfrac{dx}{1+x^2}&=\int_0^{\frac\pi4}d\theta\\&=\dfrac\pi4\end{aligned}\]
よって 求める極限は $\boldsymbol{\dfrac\pi4}$．`,
    graph: ['y=1/(1+x^2)', '0<=y<=1/(1+x^2)', 'x=1'] },
  { id: 'q47', cards: ['king'], level: 3, type: 'num',
    q: T`$\displaystyle\int_0^{\frac\pi2}\frac{\sin x}{\sin x+\cos x}\,dx$ を求めよ。`,
    ans: 'pi/4',
    hints: [T`$x=\frac\pi2-t$ と置換すると？`, T`$\int_0^{\frac\pi2}\frac{\sin x}{\sin x+\cos x}dx=\int_0^{\frac\pi2}\frac{\cos x}{\sin x+\cos x}dx$。`, T`2つを足すと $\int_0^{\frac\pi2}1\,dx$。`],
    sol: T`求める積分を $I$ とする．\\
$x=\dfrac\pi2-t$ とおくと，$dx=-dt$ で，$x:0\to\dfrac\pi2$ のとき $t:\dfrac\pi2\to0$．\\
$\sin x=\cos t$，$\cos x=\sin t$ なので
\[\begin{aligned}I&=\int_{\frac\pi2}^{0}\dfrac{\cos t}{\cos t+\sin t}\cdot(-dt)\\&=\int_0^{\frac\pi2}\dfrac{\cos t}{\sin t+\cos t}\,dt\end{aligned}\]
これともとの式を足すと
\[\begin{aligned}2I&=\int_0^{\frac\pi2}\dfrac{\sin x+\cos x}{\sin x+\cos x}\,dx\\&=\int_0^{\frac\pi2}dx\\&=\dfrac\pi2\end{aligned}\]
よって $\boldsymbol{I=\dfrac\pi4}$．` },
  { id: 'q48', cards: ['king'], level: 4, type: 'num',
    q: T`$\displaystyle\int_0^{\pi}\frac{x\sin x}{1+\cos^2x}\,dx$ を求めよ。`,
    ans: 'pi^2/4',
    hints: [T`$x=\pi-t$ と置換する。`, T`$I=\int_0^\pi\frac{(\pi-t)\sin t}{1+\cos^2t}dt$ より $2I=\pi\int_0^\pi\frac{\sin t}{1+\cos^2t}dt$。`, T`$u=\cos t$ とおくと $\int_{-1}^1\frac{du}{1+u^2}$。`],
    sol: T`求める積分を $I$ とする．\\
$x=\pi-t$ とおくと，$dx=-dt$ で，$x:0\to\pi$ のとき $t:\pi\to0$．\\
$\sin x=\sin t$，$\cos^2x=\cos^2t$ なので
\[\begin{aligned}I&=\int_0^{\pi}\dfrac{(\pi-t)\sin t}{1+\cos^2t}\,dt\\&=\pi\int_0^{\pi}\dfrac{\sin t}{1+\cos^2t}\,dt-I\end{aligned}\]
よって
\[2I=\pi\int_0^{\pi}\dfrac{\sin t}{1+\cos^2t}\,dt\]
$u=\cos t$ とおくと，$du=-\sin t\,dt$ で，$t:0\to\pi$ のとき $u:1\to-1$．
\[\begin{aligned}\int_0^{\pi}\dfrac{\sin t}{1+\cos^2t}\,dt&=\int_1^{-1}\dfrac{-du}{1+u^2}\\&=\int_{-1}^{1}\dfrac{du}{1+u^2}\\&=\dfrac\pi4-\Bigl(-\dfrac\pi4\Bigr)=\dfrac\pi2\end{aligned}\]
（$u=\tan\theta$ とおくと，$\displaystyle\int_0^1\dfrac{du}{1+u^2}=\dfrac\pi4$ である．）\\
したがって
\[2I=\pi\cdot\dfrac\pi2=\dfrac{\pi^2}{2}\]
よって $\boldsymbol{I=\dfrac{\pi^2}{4}}$．` },
  { id: 'q49', cards: ['wallis'], level: 2, type: 'num',
    q: T`$\displaystyle\int_0^{\frac\pi2}\sin^6x\,dx$ を求めよ。`,
    ans: '5pi/32',
    hints: [T`$I_n=\int_0^{\frac\pi2}\sin^nx\,dx$ の漸化式を作る。`, T`$I_n=\frac{n-1}{n}I_{n-2}$、$I_0=\frac\pi2$。`, T`$I_6=\frac56\cdot\frac34\cdot\frac12\cdot\frac\pi2$。`],
    sol: T`$I_n=\displaystyle\int_0^{\frac\pi2}\sin^nx\,dx$ とおく．\\
部分積分により，$n\geqq2$ で
\[I_n=\dfrac{n-1}{n}I_{n-2}\]
が成り立つ．また $I_0=\dfrac\pi2$ である．\\
これをくり返し使うと
\[\begin{aligned}I_6&=\dfrac56I_4\\&=\dfrac56\cdot\dfrac34I_2\\&=\dfrac56\cdot\dfrac34\cdot\dfrac12\cdot I_0\\&=\dfrac56\cdot\dfrac34\cdot\dfrac12\cdot\dfrac\pi2\\&=\dfrac{5\pi}{32}\end{aligned}\]
よって 求める値は $\boldsymbol{\dfrac{5\pi}{32}}$．` },
  { id: 'q50', cards: ['volume'], level: 3, type: 'num',
    q: T`曲線 $y=\sin x\ (0\le x\le\pi)$ と $x$ 軸で囲まれた部分を、$y$ 軸のまわりに1回転してできる立体の体積を求めよ。`,
    ans: '2pi^2',
    hints: [T`$y$ 軸まわりは、幅 $dx$ の縦の帯が作る円筒の側面を足し合わせる（バウムクーヘン型）。`, T`$V=2\pi\int_0^\pi x\sin x\,dx$。`, T`$\int_0^\pi x\sin x\,dx=\pi$。`],
    sol: T`$y$ 軸のまわりの回転なので，バウムクーヘン型（円筒の殻）で考える．\\
$x$ から $x+dx$ の細い帯を回転させると，半径 $x$，高さ $\sin x$，厚さ $dx$ の円筒の殻になる．\\
その体積は $2\pi x\sin x\,dx$ なので
\[V=2\pi\int_0^\pi x\sin x\,dx\]
部分積分をすると
\[\begin{aligned}\int_0^\pi x\sin x\,dx&=\Bigl[-x\cos x\Bigr]_0^\pi+\int_0^\pi\cos x\,dx\\&=\Bigl[-x\cos x+\sin x\Bigr]_0^\pi\\&=(\pi+0)-0\\&=\pi\end{aligned}\]
よって
\[V=2\pi\cdot\pi=2\pi^2\]
答えは $\boldsymbol{2\pi^2}$．`,
    graph: ['y=sin(x)', '0<=y<=sin(x)'] },
  { id: 'q51', cards: ['arc'], level: 2, type: 'num',
    q: T`曲線 $y=\dfrac{e^x+e^{-x}}{2}\ (0\le x\le1)$ の長さを求めよ。`,
    ans: '(e-1/e)/2',
    ansTex: T`$\dfrac12\left(e-\dfrac1e\right)$`,
    hints: [T`$L=\int_0^1\sqrt{1+y'^2}\,dx$。`, T`$1+y'^2=\left(\frac{e^x+e^{-x}}{2}\right)^2$。`, T`根号が外れて $\int_0^1\frac{e^x+e^{-x}}{2}dx$。`],
    sol: T`$y=\dfrac{e^x+e^{-x}}{2}$ を微分すると
\[y'=\dfrac{e^x-e^{-x}}{2}\]
なので
\[\begin{aligned}1+(y')^2&=1+\dfrac{e^{2x}-2+e^{-2x}}{4}\\&=\dfrac{e^{2x}+2+e^{-2x}}{4}\\&=\Bigl(\dfrac{e^x+e^{-x}}{2}\Bigr)^2\end{aligned}\]
$\dfrac{e^x+e^{-x}}{2}>0$ なので，曲線の長さは
\[\begin{aligned}L&=\int_0^1\sqrt{1+(y')^2}\,dx\\&=\int_0^1\dfrac{e^x+e^{-x}}{2}\,dx\\&=\Bigl[\dfrac{e^x-e^{-x}}{2}\Bigr]_0^1\\&=\dfrac{e-e^{-1}}{2}\end{aligned}\]
よって $\boldsymbol{L=\dfrac{e-e^{-1}}{2}}$．` },
  // ================= 数学C =================
  { id: 'q52', cards: ['vec-perp'], level: 2, type: 'num',
    q: T`$\triangle OAB$ で $|\overrightarrow{OA}|=2,\ |\overrightarrow{OB}|=3,\ \overrightarrow{OA}\cdot\overrightarrow{OB}=2$ とする。$O$ から直線 $AB$ に下ろした垂線の足を $H$ とするとき、$|\overrightarrow{OH}|^2$ を求めよ。`,
    ans: '32/9',
    hints: [T`$\overrightarrow{OH}=(1-u)\vec a+u\vec b$ とおく。`, T`$\overrightarrow{OH}\cdot(\vec b-\vec a)=0$ から $u=\frac29$。`, T`または面積：$\triangle OAB=\frac12\sqrt{|\vec a|^2|\vec b|^2-(\vec a\cdot\vec b)^2}$。`],
    sol: T`$\vec a=\overrightarrow{OA}$，$\vec b=\overrightarrow{OB}$ とおく．\\
$\triangle OAB$ の面積を $S$ とすると
\[\begin{aligned}S&=\dfrac12\sqrt{|\vec a|^2|\vec b|^2-(\vec a\cdot\vec b)^2}\\&=\dfrac12\sqrt{4\cdot9-2^2}\\&=\dfrac12\sqrt{32}\end{aligned}\]
また
\[\begin{aligned}|\overrightarrow{AB}|^2&=|\vec b-\vec a|^2\\&=|\vec b|^2-2\vec a\cdot\vec b+|\vec a|^2\\&=9-4+4=9\end{aligned}\]
なので $|\overrightarrow{AB}|=3$．\\
$OH$ は辺 $AB$ を底辺とみたときの高さなので
\[|\overrightarrow{OH}|\cdot|\overrightarrow{AB}|=2S=\sqrt{32}\]
よって
\[\begin{aligned}|\overrightarrow{OH}|^2&=\dfrac{(2S)^2}{|\overrightarrow{AB}|^2}\\&=\dfrac{32}{9}\end{aligned}\]
答えは $\boldsymbol{\dfrac{32}{9}}$．` },
  { id: 'q53', cards: ['vec-plane'], level: 2, type: 'num',
    q: T`3点 $A(1,0,0),\ B(0,2,0),\ C(0,0,3)$ を通る平面と原点 $O$ との距離を求めよ。`,
    ans: '6/7',
    hints: [T`平面の方程式は $\frac x1+\frac y2+\frac z3=1$。`, T`$6x+3y+2z=6$。`, T`距離 $=\frac{|{-6}|}{\sqrt{36+9+4}}$。`],
    sol: T`3点 $A(1,0,0)$，$B(0,2,0)$，$C(0,0,3)$ を通る平面の方程式は
\[\dfrac x1+\dfrac y2+\dfrac z3=1\]
両辺を6倍して
\[6x+3y+2z-6=0\]
原点との距離は，点と平面の距離の公式より
\[\begin{aligned}\dfrac{|6\cdot0+3\cdot0+2\cdot0-6|}{\sqrt{6^2+3^2+2^2}}&=\dfrac{6}{\sqrt{49}}\\&=\dfrac67\end{aligned}\]
よって $\boldsymbol{\dfrac67}$．`,
    graph3: ['6x+3y+2z=6', '(0,0,0)', '(36/49, 18/49, 12/49)', '(1,0,0)', '(0,2,0)', '(0,0,3)'] },
  { id: 'q54', cards: ['vec-perp'], level: 2, type: 'num',
    q: T`1辺の長さが1の正四面体 $OABC$ において、辺 $OA$ の中点を $M$、辺 $BC$ 上の点を $P$ とする。$MP$ の長さの最小値を求めよ。`,
    ans: 'sqrt(2)/2',
    hints: [T`$\vec a,\vec b,\vec c$ は長さ1、互いの内積は $\frac12$。`, T`$\overrightarrow{MP}=(1-t)\vec b+t\vec c-\frac12\vec a$。`, T`$|\overrightarrow{MP}|^2=t^2-t+\frac34$。`],
    graph3: ['(0,0,0)', '(1,0,0)', '(1/2, sqrt(3)/2, 0)', '(1/2, sqrt(3)/6, sqrt(2/3))', '(1/2,0,0)', '((1-s)/2+s/2, (1-s)sqrt(3)/2+s*sqrt(3)/6, s*sqrt(2/3))', 's=0.5'],
    sol: T`$\vec a=\overrightarrow{OA}$，$\vec b=\overrightarrow{OB}$，$\vec c=\overrightarrow{OC}$ とおく．\\
正四面体の1辺は1，各面は正三角形なので
\[|\vec a|=|\vec b|=|\vec c|=1,\qquad\vec a\cdot\vec b=\vec b\cdot\vec c=\vec c\cdot\vec a=\dfrac12\]
$P$ は辺 $BC$ 上にあるので，$0\leqq t\leqq1$ を用いて
\[\overrightarrow{OP}=(1-t)\vec b+t\vec c\]
と書ける．$\overrightarrow{OM}=\dfrac12\vec a$ なので
\[\overrightarrow{MP}=(1-t)\vec b+t\vec c-\dfrac12\vec a\]
2乗すると
\[\begin{aligned}|\overrightarrow{MP}|^2&=(1-t)^2+t^2+\dfrac14+2t(1-t)\cdot\dfrac12-(1-t)\cdot\dfrac12-t\cdot\dfrac12\\&=(1-t)^2+t^2+t(1-t)-\dfrac14\\&=t^2-t+\dfrac34\\&=\Bigl(t-\dfrac12\Bigr)^2+\dfrac12\end{aligned}\]
$0\leqq t\leqq1$ なので，$t=\dfrac12$ で最小値 $\dfrac12$ をとる．\\
よって $MP$ の最小値は
\[\sqrt{\dfrac12}=\dfrac{\sqrt2}{2}\]
答えは $\boldsymbol{\dfrac{\sqrt2}{2}}$．\\
（$P$ が $BC$ の中点のときで，ねじれの位置にある2辺の中点間の距離である．）` },
  { id: 'q55', cards: ['cplx-poly'], level: 3, type: 'num',
    q: T`$\omega=\cos\dfrac{2\pi}{7}+i\sin\dfrac{2\pi}{7}$ とするとき、$(1-\omega)(1-\omega^2)(1-\omega^3)(1-\omega^4)(1-\omega^5)(1-\omega^6)$ の値を求めよ。`,
    ans: '7',
    hints: [T`$\omega^k\ (k=1,\dots,6)$ は $z^6+z^5+\dots+z+1=0$ の解。`, T`$z^6+\dots+1=(z-\omega)(z-\omega^2)\cdots(z-\omega^6)$。`, T`$z=1$ を代入。`],
    sol: T`$\omega^7=1$，$\omega\neq1$ なので，$1,\omega,\omega^2,\cdots,\omega^6$ は $z^7=1$ の異なる7個の解である．\\
$z^7-1=(z-1)(z^6+z^5+\cdots+z+1)$ なので，$\omega,\omega^2,\cdots,\omega^6$ は
\[z^6+z^5+\cdots+z+1=0\]
の6個の解である．よって
\[z^6+z^5+\cdots+z+1=\prod_{k=1}^{6}(z-\omega^k)\]
この式に $z=1$ を代入すると
\[\begin{aligned}(1-\omega)(1-\omega^2)\cdots(1-\omega^6)&=1+1+\cdots+1\\&=7\end{aligned}\]
よって 求める値は $\boldsymbol{7}$．` },
  { id: 'q56', cards: ['cplx-geo'], level: 3, type: 'choice',
    q: T`$z\ne0$ とする。$z+\dfrac1z$ が実数となるような複素数 $z$ の全体はどれか。`,
    choices: [T`実軸（原点を除く）と、原点中心の半径1の円`, T`原点中心の半径1の円`, T`実軸（原点を除く）`, T`虚軸（原点を除く）と、原点中心の半径1の円`],
    hints: [T`$w$ が実数 $\iff\overline w=w$。`, T`$z+\frac1z=\overline z+\frac1{\overline z}$ を整理。`, T`$(z-\overline z)\left(1-\frac{1}{|z|^2}\right)=0$。`],
    sol: T`$z+\dfrac1z$ が実数であることは，その共役複素数と等しいことと同じである．
\[z+\dfrac1z=\overline z+\dfrac1{\overline z}\]
移項して整理すると
\[\begin{aligned}(z-\overline z)+\dfrac{\overline z-z}{z\overline z}&=0\\(z-\overline z)\Bigl(1-\dfrac1{z\overline z}\Bigr)&=0\end{aligned}\]
よって
\[z=\overline z\quad\text{または}\quad z\overline z=1\]
$z=\overline z$ は $z$ が実数であること，$z\overline z=|z|^2=1$ は $|z|=1$ であることを表す．\\
$z\neq0$ に注意すると，求める全体は\\
$\textbf{実軸（原点を除く）と，原点中心の半径1の円}$ である．` },
  { id: 'q57', cards: ['cplx-geo'], level: 3, type: 'num',
    q: T`$|z|=1$ を満たす複素数 $z$ に対して、$|z^2-z+1|$ の最大値を求めよ。`,
    ans: '3',
    hints: [T`$|z|=1$ なら $\frac1z=\overline z$。$z$ でくくってみる。`, T`$z^2-z+1=z\left(z+\frac1z-1\right)$。`, T`$z=\cos\theta+i\sin\theta$ なら $z+\frac1z=2\cos\theta$。`],
    sol: T`$|z|=1$ なので，$z=\cos\theta+i\sin\theta$ とおける．\\
このとき $\dfrac1z=\overline z$ なので
\[z+\dfrac1z=z+\overline z=2\cos\theta\]
$z$ でくくると
\[\begin{aligned}z^2-z+1&=z\Bigl(z-1+\dfrac1z\Bigr)\\&=z(2\cos\theta-1)\end{aligned}\]
$|z|=1$ なので
\[\begin{aligned}|z^2-z+1|&=|z|\cdot|2\cos\theta-1|\\&=|2\cos\theta-1|\end{aligned}\]
$-1\leqq\cos\theta\leqq1$ より $-3\leqq2\cos\theta-1\leqq1$．\\
よって最大値は $\theta=\pi$（$z=-1$）のときの $\boldsymbol{3}$．` },
  { id: 'q58', cards: ['conic-param'], level: 2, type: 'num',
    q: T`楕円 $\dfrac{x^2}{4}+y^2=1$ 上の点と直線 $x+2y=4$ との距離の最大値を求めよ。`,
    ans: '(4+2sqrt(2))/sqrt(5)',
    hints: [T`楕円上の点を $(2\cos\theta,\,\sin\theta)$ とおく。`, T`距離 $=\frac{|2\cos\theta+2\sin\theta-4|}{\sqrt5}$。`, T`$2\cos\theta+2\sin\theta=2\sqrt2\sin\!\left(\theta+\frac\pi4\right)$。`],
    sol: T`楕円上の点を
\[P(2\cos\theta,\ \sin\theta)\]
とおく．\\
$P$ と直線 $x+2y-4=0$ の距離を $d$ とすると
\[d=\dfrac{|2\cos\theta+2\sin\theta-4|}{\sqrt{1^2+2^2}}\]
三角関数の合成により
\[2\cos\theta+2\sin\theta=2\sqrt2\sin\Bigl(\theta+\dfrac\pi4\Bigr)\]
これは $2\sqrt2<4$ 以下なので，絶対値の中は常に負である．よって
\[d=\dfrac{4-2\sqrt2\sin\Bigl(\theta+\dfrac\pi4\Bigr)}{\sqrt5}\]
$\sin\Bigl(\theta+\dfrac\pi4\Bigr)=-1$ のとき最大となる．\\
よって最大値は $\boldsymbol{\dfrac{4+2\sqrt2}{\sqrt5}}$．`,
    graph: ['x^2/4+y^2=1', 'x+2y=4'] },
  { id: 'q59', cards: ['conic-tangent'], level: 3, type: 'num',
    q: T`楕円 $\dfrac{x^2}{4}+y^2=1$ に外接する長方形（4辺がすべて楕円に接する）の面積の最大値を求めよ。`,
    ans: '10',
    hints: [T`長方形の頂点では、楕円の直交する2接線が交わっている。`, T`直交する2接線の交点は円 $x^2+y^2=5$（準円）上。`, T`長方形は半径 $\sqrt5$ の円に内接する。面積が最大になるのは？`],
    sol: T`まず，楕円の互いに垂直な2本の接線の交点がどこにあるかを調べる．

(i) 接線が座標軸に平行なとき\\
接線は $x=\pm2$，$y=\pm1$ で，交点は $(\pm2,\pm1)$．\\
これらは $x^2+y^2=4+1=5$ を満たす．

(ii) それ以外のとき\\
傾き $m$ の直線 $y=mx+n$ が楕円 $\dfrac{x^2}{4}+y^2=1$ に接する条件は $n^2=4m^2+1$ である．\\
点 $(X,Y)$ を通る傾き $m$ の接線があるとき，$n=Y-mX$ なので
\[\begin{aligned}(Y-mX)^2&=4m^2+1\\(X^2-4)m^2-2XYm+Y^2-1&=0\end{aligned}\]
2本の接線の傾きはこの $m$ の2次方程式の2解で，垂直なので積が $-1$．\\
解と係数の関係より
\[\begin{aligned}\dfrac{Y^2-1}{X^2-4}&=-1\\X^2+Y^2&=5\end{aligned}\]

以上より，外接する長方形の4頂点はすべて円 $x^2+y^2=5$ 上にある．\\
つまり長方形はこの円に内接し，対角線は直径で，長さ $2\sqrt5$ は一定である．\\
2本の対角線のなす角を $\varphi$ とすると，面積は
\[\begin{aligned}S&=\dfrac12\cdot(2\sqrt5)^2\sin\varphi\\&=10\sin\varphi\leqq10\end{aligned}\]
等号は $\varphi=\dfrac\pi2$，すなわち正方形のときである．\\
（例えば $y=\pm x\pm\sqrt5$ の4本で囲まれる正方形がこれにあたる．）\\
よって面積の最大値は $\boldsymbol{10}$．`,
    graph: ['x^2/4+y^2=1', 'x^2+y^2=5'] },
  { id: 'q60', cards: ['conic-tangent'], level: 3, type: 'num',
    q: T`双曲線 $x^2-y^2=1$ 上の点 $P$ における接線と、2本の漸近線との交点を $A,B$ とする。$\triangle OAB$ の面積を求めよ（$O$ は原点）。`,
    ans: '1',
    hints: [T`$P(x_0,y_0)$ での接線は $x_0x-y_0y=1$。`, T`漸近線 $y=x$ との交点は $A\left(\frac{1}{x_0-y_0},\frac{1}{x_0-y_0}\right)$。`, T`$\triangle OAB=\frac12|x_Ay_B-x_By_A|$、$x_0^2-y_0^2=1$。`],
    sol: T`$P(x_0,y_0)$ とおくと
\[x_0^2-y_0^2=1\]
$P$ における接線は
\[x_0x-y_0y=1\]
漸近線は $y=x$ と $y=-x$ である．\\
$x_0^2-y_0^2=(x_0-y_0)(x_0+y_0)=1$ なので，$x_0-y_0\neq0$，$x_0+y_0\neq0$．

$y=x$ との交点 $A$ は，$(x_0-y_0)x=1$ より
\[A\Bigl(\dfrac1{x_0-y_0},\ \dfrac1{x_0-y_0}\Bigr)\]
$y=-x$ との交点 $B$ は，$(x_0+y_0)x=1$ より
\[B\Bigl(\dfrac1{x_0+y_0},\ -\dfrac1{x_0+y_0}\Bigr)\]
$\triangle OAB$ の面積は
\[\begin{aligned}S&=\dfrac12\left|\dfrac1{x_0-y_0}\cdot\Bigl(-\dfrac1{x_0+y_0}\Bigr)-\dfrac1{x_0+y_0}\cdot\dfrac1{x_0-y_0}\right|\\&=\dfrac12\cdot\dfrac{2}{|x_0^2-y_0^2|}\\&=1\end{aligned}\]
よって面積は $P$ によらず一定で，$\boldsymbol{1}$．`,
    graph: ['x^2-y^2=1', 'y=x', 'y=-x'] },
  { id: 'q61', cards: ['polar-area'], level: 2, type: 'num',
    q: T`極方程式 $r=1+\cos\theta$ で表される曲線（カージオイド）で囲まれた部分の面積を求めよ。`,
    ans: '3pi/2',
    hints: [T`面積 $=\frac12\int_0^{2\pi}r^2d\theta$。`, T`$(1+\cos\theta)^2=1+2\cos\theta+\cos^2\theta$。`, T`$\int_0^{2\pi}\cos^2\theta\,d\theta=\pi$。`],
    sol: T`極方程式 $r=f(\theta)$ で囲まれた部分の面積は $\dfrac12\displaystyle\int r^2\,d\theta$ である．\\
$\theta$ が $0$ から $2\pi$ まで動くと曲線を1周するので
\[\begin{aligned}S&=\dfrac12\int_0^{2\pi}(1+\cos\theta)^2\,d\theta\\&=\dfrac12\int_0^{2\pi}(1+2\cos\theta+\cos^2\theta)\,d\theta\end{aligned}\]
各項を積分すると
\[\int_0^{2\pi}d\theta=2\pi,\qquad\int_0^{2\pi}\cos\theta\,d\theta=0\]
\[\int_0^{2\pi}\cos^2\theta\,d\theta=\int_0^{2\pi}\dfrac{1+\cos2\theta}{2}\,d\theta=\pi\]
よって
\[\begin{aligned}S&=\dfrac12(2\pi+0+\pi)\\&=\dfrac{3\pi}{2}\end{aligned}\]
答えは $\boldsymbol{\dfrac{3\pi}{2}}$．`,
    graph: ['r=1+cos(θ)'] },
];

export const cardById = Object.fromEntries(CARDS.map(c => [c.id, c]));
export const problemById = Object.fromEntries(PROBLEMS.map(p => [p.id, p]));
export const unitById = Object.fromEntries(UNITS.map(u => [u.id, u]));
export const subjectById = Object.fromEntries(SUBJECTS.map(s => [s.id, s]));
export function problemsFor(cardId) { return PROBLEMS.filter(p => p.cards.includes(cardId)); }
export function unitOf(p) { return cardById[p.cards[0]].unit; }
export function subjectOf(p) { return unitById[unitOf(p)].subject; }
