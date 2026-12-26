// 解説の場合分けの改行（js/solution.js の formatSolution）：文章は変えず，改行だけを足す
import fs from 'node:fs';
const { formatSolution } = await import('../js/solution.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const lines = (s) => formatSolution(s).split(/<br[^>]*>/).map(x => x.trim());

let L = lines('つながらないのは，(i) 辺がない場合（4通り），(ii) 分かれる場合で，不適．(i) より 4通り．');
ok(L[1].startsWith('(i) 辺がない') && L[2].startsWith('(ii) 分かれる'), '文の途中の (i)(ii) の前で改行する');
ok(L.includes('(i) より 4通り．'), '前の場合を指す「(i) より」では改行しない');

L = lines('(i) $a<0$ のとき，$f(x)=-x$ である．<br>(ii) $a\\geqq0$ のとき，$f(x)=x$ である．');
ok(L[0] === '(i) $a<0$ のとき，' && L[1] === '$f(x)=-x$ である．', '番号の付いた場合は「のとき，」で条件と計算を分ける');
ok(L[2] === '(ii) $a\\geqq0$ のとき，', '2つ目の場合も同じ');

L = lines('CDが通すとき，確率 $p$ である．CDが通さないとき，確率 $q$ である．');
ok(L[0] === 'CDが通すとき，' && L[2] === 'CDが通さないとき，', '番号の無い「…とき，」も，同じ段落に2つ並べば改行する');
ok(lines('$x=1$ のとき，最大値 $3$ をとる．').length === 1, '「…のとき，」が1つだけなら改行しない');
ok(lines('このとき，$a=1$ と $b=2$ である．そのとき，$c=3$ である．').every(l => !/^(この|その)とき，$/.test(l)), '「このとき，」「そのとき，」では改行しない');

L = lines('よって $a=1$．<br>以上より，答えは $1$ である．');
ok(L.includes('以上より，') && L.includes('答えは $1$ である．'), '行の頭の「以上より，」は1行にする');

ok(lines('入れ方のうち，(ア) または (イ) をみたす．').length === 1, '「(ア) または (イ)」では改行しない');
ok(lines('よって，(ア)〜(ウ) は正しい．').length === 1, '「(ア)〜(ウ)」では改行しない');
L = lines('$n$ が偶数のとき，(3) より $a=1$．$n$ が奇数のとき，(3) より $a=2$．');
ok(L.every(l => !/^\(3\)/.test(l)), '改行の後が小問の番号「(3) より」なら改行しない');

// 全データで：改行のほかは文章が変わらない
let n = 0, bad = [];
for (const f of fs.readdirSync(new URL('../data/b/', import.meta.url))) {
  const d = JSON.parse(fs.readFileSync(new URL('../data/b/' + f, import.meta.url)));
  for (const [id, p] of Object.entries(d)) {
    if (typeof p?.s !== 'string') continue; n++;
    const out = formatSolution(p.s);
    if (/<br>\s*<br>/.test(out)) bad.push(id + '（空の行）');
  }
}
ok(n > 1000 && bad.length === 0, `全 ${n} 問の解説で空の行ができない（${bad.slice(0, 3).join('，')}）`);
console.log(`解説の場合分けの改行: ${pass} 件 OK${fail ? `, ${fail} 件 失敗` : ''}`);
if (fail) process.exit(1);
