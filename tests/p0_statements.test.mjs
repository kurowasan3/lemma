// 問題文を明確にした2問（II-GEO-001(3)・II-EQ-030(2)）の回帰テスト
//   - 明確にした文言が問題文に入っている
//   - 答え・入力用の答え・解説は変えていない（解説と問題文が食い違わない）
//   - 正答と同値な表現は受理し、数学的に誤った答えは拒否する
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseSpec, checkField } from '../js/answer.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (field, id) => JSON.parse(fs.readFileSync(path.join(root, 'content/problems', `${field}.json`), 'utf8')).find(p => p.id === id);
let passed = 0;
const ok = (cond, msg) => { if (cond) passed++; else { console.log('FAIL', msg); process.exitCode = 1; } };
const field = (p, n) => parseSpec(p.grading.spec).parts.find(x => x.n == n).fields[0];
const judge = (f, text) => checkField(f, { mode: 'plain', text }).ok === true;

// ---- II-GEO-001(3)：直線 y=2x を原点のまわりに反時計回りに 45° 回転
{
  const p = load('II-09', 'II-GEO-001');
  ok(p.statement.tex.includes('原点のまわりに反時計回りに $45^\\circ$ 回転した直線'), 'II-GEO-001: 問題文に回転の向き');
  ok(p.grading.spec === '(1) 45°\n(2) $y$：{-3x+5, (1/3)x+5/3}\n(3) $y$：-3x', 'II-GEO-001: 入力用の答えは変えない');
  ok(p.answer.tex.includes('(3) $y=-3x$'), 'II-GEO-001: 答えは変えない');
  ok(p.solutions[0].tex.includes('\\tan(\\alpha+45^\\circ)'), 'II-GEO-001: 解説は反時計回り（α+45°）で計算している');
  // 向きによる答えの違い（回転行列で数値的に確かめる）
  const slope = th => { const [x, y] = [Math.cos(th) - 2 * Math.sin(th), Math.sin(th) + 2 * Math.cos(th)]; return y / x; };
  ok(Math.abs(slope(Math.PI / 4) + 3) < 1e-12, 'II-GEO-001: 反時計回りでは傾き -3');
  ok(Math.abs(slope(-Math.PI / 4) - 1 / 3) < 1e-12, 'II-GEO-001: 時計回りでは傾き 1/3（向きを明記する理由）');
  const f = field(p, 3);
  for (const s of ['-3x', 'y=-3x', 'y = -3x', '-3*x', '\u22123x', 'y=\u22123x', '-6x/2', '3x*(-1)', '-(3x)', '-3x+0'])
    ok(judge(f, s), `II-GEO-001(3): 受理すべき ${s}`);
  for (const s of ['x/3', 'y=x/3', '(1/3)x', '3x', '-x/3', '-3x+1', '2x', '-2x'])
    ok(!judge(f, s), `II-GEO-001(3): 拒否すべき ${s}`);
}

// ---- II-EQ-030(2)：①，②が（虚数解も含めて）2つの共通解をもつ実数 k
{
  const p = load('II-08', 'II-EQ-030');
  ok(p.statement.tex.includes('$x^2+kx+2=0$ …①，$x^2+2x+k=0$ …②'), 'II-EQ-030: 2つの方程式は変えない');
  ok(p.statement.tex.includes('2つの共通解をもつような実数 $k$ を求めよ．ただし，共通解は虚数解も含めて考える．'), 'II-EQ-030: 問題文に k の範囲と解の範囲');
  ok(p.grading.spec === '(1) 記述\n(2) $k$：2', 'II-EQ-030: 入力用の答えは変えない');
  ok(p.answer.tex.includes('(2) $k=2$'), 'II-EQ-030: 答えは変えない');
  ok(p.solutions[0].tex.includes('$-1\\pm i$'), 'II-EQ-030: 解説は虚数解 -1±i を共通解としている');
  // k=2 では①②が同じ方程式 x^2+2x+2=0 になり、判別式が負（実数解だけなら共通解は無い）
  ok(2 * 2 - 4 * 1 * 2 < 0, 'II-EQ-030: k=2 の判別式は負');
  // k=-3 では①=(x-1)(x-2)、②=(x-1)(x+3) で共通解は1つ（(1) の答え）
  const r1 = [1, 2], r2 = [1, -3];
  ok(r1.every(x => x * x - 3 * x + 2 === 0) && r2.every(x => x * x + 2 * x - 3 === 0), 'II-EQ-030: k=-3 の解');
  // (1) の解説の因数分解：k=-3 の①は (x-1)(x-2)（旧表記 (x-1)(x+2) は誤り）
  const sol = p.solutions[0].tex;
  ok(sol.includes('このとき ① $=(x-1)(x-2)$，② $=(x-1)(x+3)$ で共通解は1つ．'), 'II-EQ-030(1): 解説の因数分解は (x-1)(x-2)');
  ok(!sol.includes('$=(x-1)(x+2)$'), 'II-EQ-030(1): 誤った旧表記 (x-1)(x+2) が残っていない');
  ok(sol.includes('①$-$② より $(k-2)x-(k-2)=0$，$(k-2)(x-1)=0$．') && sol.includes('①に代入して $k=-3$'), 'II-EQ-030: 解説の前後の式は変えない');
  // 解説に書いた因数分解が、k=-3 の①・② と多項式として一致する（3次未満なので4点で一致すれば恒等的に等しい）
  const eq1 = x => x * x - 3 * x + 2, eq2 = x => x * x + 2 * x - 3;
  ok([-2, 0, 3, 5].every(x => (x - 1) * (x - 2) === eq1(x)), 'II-EQ-030(1): ①=(x-1)(x-2)');
  ok([-2, 0, 3, 5].some(x => (x - 1) * (x + 2) !== eq1(x)), 'II-EQ-030(1): 旧表記 (x-1)(x+2) は①と一致しない');
  ok([-2, 0, 3, 5].every(x => (x - 1) * (x + 3) === eq2(x)), 'II-EQ-030(1): ②=(x-1)(x+3)');
  // 係数でも比べる（係数は定数項から順。mul は多項式の積）
  const mul = (a, b) => a.reduce((r, x, i) => { b.forEach((y, j) => { r[i + j] = (r[i + j] || 0) + x * y; }); return r; }, []);
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const k = -3, eq1c = [2, k, 1], eq2c = [k, 2, 1];               // ① x^2+kx+2，② x^2+2x+k（k=-3）
  ok(same(mul([-1, 1], [-2, 1]), eq1c), 'II-EQ-030(1): 係数比較 (x-1)(x-2) = x^2-3x+2');
  ok(!same(mul([-1, 1], [2, 1]), eq1c), 'II-EQ-030(1): 係数比較 旧表記 (x-1)(x+2) = x^2+x-2 は①と異なる');
  ok(same(mul([-1, 1], [3, 1]), eq2c), 'II-EQ-030(1): 係数比較 (x-1)(x+3) = x^2+2x-3');
  ok(p.answer.tex.includes('(1) $k=-3$，共通解 $x=1$'), 'II-EQ-030(1): 正答は変えない');
  const f = field(p, 2);
  for (const s of ['2', 'k=2', 'k = 2', '2.0', '4/2', '{2}'])
    ok(judge(f, s), `II-EQ-030(2): 受理すべき ${s}`);
  for (const s of ['-3', '1', '0', '-2', '3', 'なし', 'k=-3'])
    ok(!judge(f, s), `II-EQ-030(2): 拒否すべき ${s}`);
}

console.log(`p0_statements.test: ${passed} 件 OK${process.exitCode ? '（失敗あり）' : ''}`);
