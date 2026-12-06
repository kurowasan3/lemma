// 計算トレーニング（js/drill.js）のテンプレートの回帰テスト（v0.58.2）
//   node tests/drill_templates.test.mjs
// 1. 全テンプレート：種を固定した乱数で多数回作り、どの問題も
//    ・答えの書式が「番号なしの1つの欄」として読める（先頭の「(2)」を小問の番号と読まれて係数が消えない）
//    ・自分の答えを判定器（checkField）に入れると正解になる
//    ・「因数分解せよ」「展開せよ」は、自分の答えが形の判定（formOK）も通る
//    ことを確かめる（作り直しが起きない＝捨てられる問題が無い）。
// 2. makeProblem：分野ごとに多数回呼び、以前は出なかった問題（tan の微分・展開せよ）が出題される。
// 3. 採点：v0.58.1 まで係数が消えていたテンプレートで、正しい答えが正解、係数の違う答えが不正解になる。
import { GEN, formOK, makeProblem } from '../js/drill.js';
import { parseSpec, checkField } from '../js/answer.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL', msg); } };

// 種つき乱数（mulberry32）で Math.random を差し替える
const realRandom = Math.random;
function seed(s) {
  let a = s >>> 0;
  Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// 決めた値の列を順に返す（テンプレートの値を固定するため）
function withRandom(seq, fn) {
  let i = 0;
  Math.random = () => { if (i >= seq.length) throw new Error('乱数の列が足りません'); return seq[i++]; };
  try { return fn(); } finally { Math.random = realRandom; }
}

function readAns(p) {
  const spec = parseSpec(p.ans);
  if (spec.parts.length !== 1 || spec.parts[0].n !== '' || spec.parts[0].fields.length !== 1) return { err: `番号つき・複数欄として読まれた（n=${spec.parts[0].n}）` };
  return { f: spec.parts[0].fields[0] };
}
const self = (f) => checkField(f, { mode: 'plain', text: f.kind === 'expr' ? f.value.src : f.src });

// ---------------------------------------------------------------- 1. 全テンプレート
const N = 500;
let templates = 0;
for (const [topic, list] of Object.entries(GEN)) {
  list.forEach((gen, i) => {
    templates++;
    seed(1000 * templates + 7);
    let bad = 0, firstErr = '';
    for (let k = 0; k < N; k++) {
      const p = gen();
      let why = '';
      try {
        const { f, err } = readAns(p);
        if (err) why = err;
        else if (self(f).ok !== true) why = '自分の答えが判定器を通らない';
        else if (p.form && !formOK(p.ans, p.form)) why = `自分の答えが形（${p.form}）の判定を通らない`;
      } catch (e) { why = `読めない：${e.message}`; }
      if (why) { bad++; if (!firstErr) firstErr = `${why}  ans=${p.ans}`; }
    }
    ok(bad === 0, `${topic}#${i}：${N}回中 ${bad}回 捨てられる（${firstErr}）`);
  });
}
Math.random = realRandom;
ok(templates === 39, `テンプレートの数 ${templates}（39 のはず。増減したらこのテストを直す）`);

// ---------------------------------------------------------------- 2. makeProblem で出題される
seed(42);
const served = (topic, pred, n = 1500) => { let c = 0; for (let k = 0; k < n; k++) if (pred(makeProblem(topic))) c++; return c; };
const tanCount = served('diff', (p) => p.q.includes('\\tan'));
ok(tanCount > 0, `tan の微分が出題されない（1500回中 ${tanCount}回）`);
const expCount = served('poly', (p) => p.ask === '展開せよ');
ok(expCount > 0, `「展開せよ」が出題されない（1500回中 ${expCount}回）`);
// テンプレートは同じ確率で選ばれるので、展開（poly 5つのうち2つ）は 4 割前後になるはず
ok(expCount > 1500 * 0.3, `「展開せよ」の割合が低い（1500回中 ${expCount}回）`);
Math.random = realRandom;

// ---------------------------------------------------------------- 3. 採点（係数が消えていたテンプレート）
function grade(p, user) { const { f } = readAns(p); return checkField(f, { mode: 'plain', text: user }).ok === true; }

// diff#1：y=sin2x cos x（a=2, b=1）
{
  const p = withRandom([0.3, 0.0], () => GEN.diff[1]());
  ok(p.q === 'y=\\sin 2x\\cos x', `diff#1 の問題が想定と違う：${p.q}`);
  ok(grade(p, '2cos(2x)cos(x)-sin(2x)sin(x)'), 'diff#1：正しい答えが不正解になる');
  ok(!grade(p, 'cos(2x)cos(x)-sin(2x)sin(x)'), 'diff#1：係数 2 の抜けた答えが正解になる');
}
// diff#3：y=(x+2)/(x+3)（a=1, b=2, c=1, d=3 → y'=1/(x+3)^2）
{
  const p = withRandom([0.6, 0.65, 0.0, 0.75], () => GEN.diff[3]());
  ok(p.q === 'y=\\dfrac{x+2}{x+3}', `diff#3 の問題が想定と違う：${p.q}`);
  ok(grade(p, '1/(x+3)^2'), 'diff#3：正しい答えが不正解になる');
  ok(!grade(p, '-1/(x+3)^2'), 'diff#3：符号の違う答えが正解になる');
}
// diff#4：y=√(2x^2+3)（a=2, b=3）
{
  const p = withRandom([0.3, 0.34], () => GEN.diff[4]());
  ok(p.q === 'y=\\sqrt{2x^2+3}', `diff#4 の問題が想定と違う：${p.q}`);
  ok(grade(p, '2x/sqrt(2x^2+3)'), 'diff#4：正しい答えが不正解になる');
  ok(!grade(p, 'x/sqrt(2x^2+3)'), 'diff#4：係数 2 の抜けた答えが正解になる');
}
// diff#8：y=tan2x（a=2）
{
  const p = withRandom([0.3], () => GEN.diff[8]());
  ok(p.q === 'y=\\tan 2x', `diff#8 の問題が想定と違う：${p.q}`);
  ok(grade(p, '2/cos(2x)^2'), 'diff#8：正しい答えが不正解になる');
  ok(grade(p, '2(1+tan(2x)^2)'), 'diff#8：同値な答え 2(1+tan^2 2x) が不正解になる');
  ok(!grade(p, '1/cos(2x)^2'), 'diff#8：係数 2 の抜けた答えが正解になる');
}
// poly#4：(2x-3)^3 を展開
{
  const p = withRandom([0.4, 0.12], () => GEN.poly[4]());
  ok(p.q === '(2x-3)^3', `poly#4 の問題が想定と違う：${p.q}`);
  ok(p.ans === '8x^3-36x^2+54x-27', `poly#4 の答えの書式：${p.ans}`);
  ok(grade(p, '8x^3-36x^2+54x-27') && formOK('8x^3-36x^2+54x-27', 'expand'), 'poly#4：展開した正しい答えが通らない');
  ok(!formOK('(2x-3)^3', 'expand'), 'poly#4：展開していない答えが形の判定を通る');
  ok(!grade(p, '8x^3-36x^2+54x+27'), 'poly#4：定数項の違う答えが正解になる');
}
// poly#3：係数 ±1 は 1 を書かず、符号つきの和の形で書く
{
  // a=1, b=-1, c=2：x^3+2x^2-x-2
  const p = withRandom([0.6, 0.34, 0.7], () => GEN.poly[3]());
  ok(p.q === '(x+1)(x-1)(x+2)', `poly#3 の問題が想定と違う：${p.q}`);
  ok(p.ans === 'x^3+2x^2-x-2', `poly#3 の答えの書式：${p.ans}`);
  ok(grade(p, 'x^3+2x^2-x-2'), 'poly#3：正しい答えが不正解になる');
  // a=1, b=-1, c=1：x^3+x^2-x-1（x^2 の係数 1、x の係数 -1 を省略して書く）
  const q = withRandom([0.6, 0.34, 0.6], () => GEN.poly[3]());
  ok(q.ans === 'x^3+x^2-x-1', `poly#3 の係数 ±1 の書式：${q.ans}`);
  // a=2, b=-2, c=1：(x+2)(x-2)(x+1) = x^3+x^2-4x-4
  const r = withRandom([0.7, 0.25, 0.6], () => GEN.poly[3]());
  ok(r.ans === 'x^3+x^2-4x-4', `poly#3 の書式：${r.ans}（${r.q}）`);
}

console.log(`drill_templates: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
