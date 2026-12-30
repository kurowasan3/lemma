// 横にはみ出す等号の連なりを縦にそろえる：分け方（js/solution.js の splitChain）
import { splitChain } from '../js/solution.js';
let fail = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log('FAIL', m); } };
const a = (t) => splitChain(t)?.[0], b = (t) => splitChain(t)?.[1];

ok(a('A=B=C') === '\\begin{aligned}A &= B \\\\ &= C\\end{aligned}', '案1：左辺の右に「= …」を縦にそろえる');
ok(b('A=B=C') === '\\begin{aligned}&A  \\\\ &\\quad = B \\\\ &\\quad = C\\end{aligned}', '案2：左辺を1行目、「= …」を字下げ');
ok(a('x\\leqq y=z<w')?.includes('&\\leqq y \\\\ &= z \\\\ &< w'), '≦・=・< を混ぜても、その記号のまま分ける');
ok(a('X=\\frac{a=b}{c}=d=e')?.startsWith('\\begin{aligned}X &= \\frac{a=b}{c}'), '{} の中の = では分けない');
ok(a('f(x=1)=2=3')?.startsWith('\\begin{aligned}f(x=1) &='), '() の中の = では分けない');
ok(a('\\left(a=b\\right)=c=d')?.startsWith('\\begin{aligned}\\left(a=b\\right) &='), '\\left..\\right の中の = では分けない');
ok(a('\\{a\\}=b=c')?.startsWith('\\begin{aligned}\\{a\\} &='), '\\{ \\} は文字として扱う');
ok(a('a\\neq b=c')?.includes('&\\neq b'), '\\neq で分ける（\\ne の誤認をしない）');
ok(a('a\\leftarrow b=c=d')?.startsWith('\\begin{aligned}a\\leftarrow b &='), '\\le で始まる別の命令（\\leftarrow）を関係記号と見ない');
// 分けない物
ok(splitChain('a=b') === null, '関係記号が1つだけ');
ok(splitChain('a=b=c,\\qquad d=e') === null, '\\qquad で2つの式を並べた物');
ok(splitChain('a=1, b=2, c=3') === null, 'カンマで式を並べた物');
ok(splitChain('S=\\text{面積}=ab=c') === null, '\\text を含む物');
ok(splitChain('\\begin{cases}a=b\\\\c=d\\end{cases}=e=f') === null, '環境を含む物');
ok(splitChain('a&=b\\\\&=c') === null, 'すでに整列した物');
ok(splitChain('=a=b') === null && splitChain('a=b=') === null, '空の辺がある物');
ok(splitChain('a=(b=c=d') === null, 'かっこの数が合わない物');
ok(splitChain('a\\geqq0\\iff b\\geqq0\\iff c=d') === null && splitChain('a=b\\Rightarrow c=d=e') === null, '⟺・⟹ でつないだ推論の列');
ok(a('O=\\{x\\mid |x|\\leqq1\\}=\\{y\\mid y<2\\}=A')?.startsWith('\\begin{aligned}O &= \\{x\\mid |x|\\leqq1\\} \\\\ &= \\{y'), '集合 \\{ … \\} の中の ≦・< では分けない');
ok(splitChain('K=\\{(U,V)\\mid |V|\\leqq U\\leqq 2\\}') === null, '集合の中にしか関係記号が無い物は分けない');
ok(a('\\langle a,b\\rangle=\\langle c=d\\rangle=e')?.startsWith('\\begin{aligned}\\langle a,b\\rangle &='), '\\langle \\rangle の中では分けない');
ok(a('g(x):=x^2=y=z')?.startsWith('\\begin{aligned}g(x) &:= x^2'), ':= を1つの記号として扱う（: と = の間で分けない）');
ok(a('a=b=c,') === '\\begin{aligned}a &= b \\\\ &= c,\\end{aligned}', '終わりのカンマは最後の行の後ろに付け直す');
ok(a('a=b=c\\ ，')?.endsWith('&= c，\\end{aligned}'), '全角のカンマ・前の空き \\  も同じ');
ok(splitChain('a=b=c, d=e') === null, '途中のカンマ（式を並べた物）は今までどおり分けない');
ok(a('\\boldsymbol{w=u=v}.') === '\\begin{aligned}\\boldsymbol{w} &\\boldsymbol{=} \\boldsymbol{u} \\\\ &\\boldsymbol{=} \\boldsymbol{v}.\\end{aligned}', '全体を太字にした答えは、各辺と記号を太字にして分ける（句点は太字にしない）');
ok(a('\\boldsymbol{a}=\\boldsymbol{b}=c')?.startsWith('\\begin{aligned}\\boldsymbol{a} &= \\boldsymbol{b}'), '\\boldsymbol{a}=\\boldsymbol{b} は全体の太字と見ない');
ok(splitChain('1<t<2:\\ S=\\pi a=\\pi b') === null && splitChain('\\boldsymbol{1<t<2:\\ S=a=b}.') === null, '「条件: 式」は分けない（条件の中で切らない）');
ok(a('a+b=c=:Q')?.endsWith('&=: Q\\end{aligned}'), '=: を1つの記号として扱う');
ok(splitChain('') === null && splitChain(null) === null, '空・null');
console.log(fail ? `等号の連なりの分け方：${n - fail} 件 OK、${fail} 件失敗` : `等号の連なりの分け方：${n} 件 OK`);
process.exitCode = fail ? 1 : 0;
