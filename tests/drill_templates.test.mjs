// 計算トレーニング（js/drill.js）のテンプレートの回帰テスト（v0.58.2・v0.59.0）
//   node tests/drill_templates.test.mjs
// 1. 全テンプレート：種を固定した乱数で多数回作り、どの問題も
//    ・答えの書式が「番号なしの1つの欄」として読める（先頭の「(2)」を小問の番号と読まれて係数が消えない）
//    ・自分の答えを判定器（checkField）に入れると正解になる
//    ・「因数分解せよ」「展開せよ」は、自分の答えが形の判定（formOK）も通る
//    ことを確かめる（作り直しが起きない＝捨てられる問題が無い）。
// 2. makeProblem：分野ごとに多数回呼び、以前は出なかった問題（tan の微分・展開せよ）が出題される。
// 3. 採点：v0.58.1 まで係数が消えていたテンプレートで、正しい答えが正解、係数の違う答えが不正解になる。
// 5. ヒント（v0.62.0）：全テンプレートの着眼点・技法・変形の方向が空でなく、数式（$…$）が KaTeX で描ける。
// 4. ID・種・メタデータ（v0.59.0）：ID の形と一意性・消えていないこと（tests/golden/drill-ids.txt）、
//    5軸・目安の秒数・解法カードの ID、同じ ID と種から同じ問題、計算帯の判定。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { GEN, TEMPLATES, formOK, makeProblem, makeFromTemplate, templateById, bandOf, loadOf, SEC_RANGE, poolFor, BAND_MIN, BANDS } from '../js/drill.js';
import { parseSpec, checkField } from '../js/answer.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
  list.forEach((tpl, i) => {
    templates++;
    seed(1000 * templates + 7);
    let bad = 0, firstErr = '';
    for (let k = 0; k < N; k++) {
      const p = tpl.gen();
      let why = '';
      try {
        const { f, err } = readAns(p);
        if (err) why = err;
        else if (self(f).ok !== true) why = '自分の答えが判定器を通らない';
        else if (p.form && !formOK(p.ans, p.form)) why = `自分の答えが形（${p.form}）の判定を通らない`;
      } catch (e) { why = `読めない：${e.message}`; }
      if (why) { bad++; if (!firstErr) firstErr = `${why}  ans=${p.ans}`; }
    }
    ok(bad === 0, `${tpl.id}（${topic}#${i}）：${N}回中 ${bad}回 捨てられる（${firstErr}）`);
  });
}
Math.random = realRandom;
ok(templates === 105, `テンプレートの数 ${templates}（105 のはず。増減したらこのテストを直す）`);

// ---------------------------------------------------------------- 2. makeProblem で出題される
seed(42);
const served = (topic, pred, n = 1500) => { let c = 0; for (let k = 0; k < n; k++) if (pred(makeProblem(topic))) c++; return c; };
const tanCount = served('diff', (p) => p.q.includes('\\tan'));
ok(tanCount > 0, `tan の微分が出題されない（1500回中 ${tanCount}回）`);
const expCount = served('poly', (p) => p.ask === '展開せよ');
ok(expCount > 0, `「展開せよ」が出題されない（1500回中 ${expCount}回）`);
// テンプレートは同じ確率で選ばれるので、展開の割合は（展開のテンプレート数）÷（poly のテンプレート数）前後になるはず
{
  const expect = GEN.poly.filter(t => /^poly\.expand-/.test(t.id)).length / GEN.poly.length;
  ok(expCount > 1500 * expect * 0.75, `「展開せよ」の割合が低い（1500回中 ${expCount}回。期待 ${Math.round(1500 * expect)}回前後）`);
}
Math.random = realRandom;

// ---------------------------------------------------------------- 3. 採点（係数が消えていたテンプレート）
function grade(p, user) { const { f } = readAns(p); return checkField(f, { mode: 'plain', text: user }).ok === true; }

// diff#1：y=sin2x cos x（a=2, b=1）
{
  const p = withRandom([0.3, 0.0], () => GEN.diff[1].gen());
  ok(p.q === 'y=\\sin 2x\\cos x', `diff#1 の問題が想定と違う：${p.q}`);
  ok(grade(p, '2cos(2x)cos(x)-sin(2x)sin(x)'), 'diff#1：正しい答えが不正解になる');
  ok(!grade(p, 'cos(2x)cos(x)-sin(2x)sin(x)'), 'diff#1：係数 2 の抜けた答えが正解になる');
}
// diff#3：y=(x+2)/(x+3)（a=1, b=2, c=1, d=3 → y'=1/(x+3)^2）
{
  const p = withRandom([0.6, 0.65, 0.0, 0.75], () => GEN.diff[3].gen());
  ok(p.q === 'y=\\dfrac{x+2}{x+3}', `diff#3 の問題が想定と違う：${p.q}`);
  ok(grade(p, '1/(x+3)^2'), 'diff#3：正しい答えが不正解になる');
  ok(!grade(p, '-1/(x+3)^2'), 'diff#3：符号の違う答えが正解になる');
}
// diff#4：y=√(2x^2+3)（a=2, b=3）
{
  const p = withRandom([0.3, 0.34], () => GEN.diff[4].gen());
  ok(p.q === 'y=\\sqrt{2x^2+3}', `diff#4 の問題が想定と違う：${p.q}`);
  ok(grade(p, '2x/sqrt(2x^2+3)'), 'diff#4：正しい答えが不正解になる');
  ok(!grade(p, 'x/sqrt(2x^2+3)'), 'diff#4：係数 2 の抜けた答えが正解になる');
}
// diff#8：y=tan2x（a=2）
{
  const p = withRandom([0.3], () => GEN.diff[8].gen());
  ok(p.q === 'y=\\tan 2x', `diff#8 の問題が想定と違う：${p.q}`);
  ok(grade(p, '2/cos(2x)^2'), 'diff#8：正しい答えが不正解になる');
  ok(grade(p, '2(1+tan(2x)^2)'), 'diff#8：同値な答え 2(1+tan^2 2x) が不正解になる');
  ok(!grade(p, '1/cos(2x)^2'), 'diff#8：係数 2 の抜けた答えが正解になる');
}
// poly#4：(2x-3)^3 を展開
{
  const p = withRandom([0.4, 0.12], () => GEN.poly[4].gen());
  ok(p.q === '(2x-3)^3', `poly#4 の問題が想定と違う：${p.q}`);
  ok(p.ans === '8x^3-36x^2+54x-27', `poly#4 の答えの書式：${p.ans}`);
  ok(grade(p, '8x^3-36x^2+54x-27') && formOK('8x^3-36x^2+54x-27', 'expand'), 'poly#4：展開した正しい答えが通らない');
  ok(!formOK('(2x-3)^3', 'expand'), 'poly#4：展開していない答えが形の判定を通る');
  // v0.70.0：先頭の係数が負の展開形も通す。負の数をかけた積の形は通さない
  ok(formOK('-2x^3-2x^2+5x+8', 'expand') && formOK('-3x^2+1', 'expand') && formOK('-x^2+4', 'expand'), '先頭が負の係数の展開形が通る');
  ok(!formOK('-2(x+1)^2', 'expand') && !formOK('-(x+1)(x-2)', 'expand') && !formOK('-3(x^2+1)', 'expand'), '負の数をかけた積の形は展開形として通らない');
  ok(!grade(p, '8x^3-36x^2+54x+27'), 'poly#4：定数項の違う答えが正解になる');
}
// poly#3：係数 ±1 は 1 を書かず、符号つきの和の形で書く
{
  // a=1, b=-1, c=2：x^3+2x^2-x-2
  const p = withRandom([0.6, 0.34, 0.7], () => GEN.poly[3].gen());
  ok(p.q === '(x+1)(x-1)(x+2)', `poly#3 の問題が想定と違う：${p.q}`);
  ok(p.ans === 'x^3+2x^2-x-2', `poly#3 の答えの書式：${p.ans}`);
  ok(grade(p, 'x^3+2x^2-x-2'), 'poly#3：正しい答えが不正解になる');
  // a=1, b=-1, c=1：x^3+x^2-x-1（x^2 の係数 1、x の係数 -1 を省略して書く）
  const q = withRandom([0.6, 0.34, 0.6], () => GEN.poly[3].gen());
  ok(q.ans === 'x^3+x^2-x-1', `poly#3 の係数 ±1 の書式：${q.ans}`);
  // a=2, b=-2, c=1：(x+2)(x-2)(x+1) = x^3+x^2-4x-4
  const r = withRandom([0.7, 0.25, 0.6], () => GEN.poly[3].gen());
  ok(r.ans === 'x^3+x^2-4x-4', `poly#3 の書式：${r.ans}（${r.q}）`);
}

// ---------------------------------------------------------------- 4. ID・種・メタデータ（v0.59.0）
const TOPICS_OF_GEN = Object.keys(GEN);
const MOVED_TO_CALC2 = ['int.quadratic-definite', 'int.one-sixth', 'diff.cubic-extremum', 'int.area-parabola-line'];
const ids = TEMPLATES.map(t => t.id);
ok(new Set(ids).size === ids.length, 'テンプレート ID が重複している');
for (const t of TEMPLATES) {
  ok(/^[a-z][a-z0-9]*\.[a-z0-9]+(-[a-z0-9]+)*$/.test(t.id), `ID の形（分野.名前、小文字・数字・ハイフン）：${t.id}`);
  // v0.70.0：数IIの微積分（calc2）に移した4つは、ID を変えずに置き場所だけ移した（以前の記録が ID で引けるように）
  ok((MOVED_TO_CALC2.includes(t.id) ? t.topic === 'calc2' : t.id.split('.')[0] === t.topic) && TOPICS_OF_GEN.includes(t.topic), `ID の分野と置き場所が違う：${t.id}（${t.topic}）`);
  ok(templateById(t.id) === templateById(t.id) && templateById(t.id).gen === t.gen, `templateById が引けない：${t.id}`);
  ok(['V', 'T', 'I', 'P', 'K'].every(k => Number.isInteger(t.axes[k]) && t.axes[k] >= 0 && t.axes[k] <= 3), `5軸は 0〜3 の整数：${t.id} ${JSON.stringify(t.axes)}`);
  ok(Number.isInteger(t.sec) && t.sec >= 10 && t.sec <= 600, `目安の秒数：${t.id} ${t.sec}`);
  ok(['req', 'short', 'alt', 'ext'].every(k => Array.isArray(t.tech[k])) && Object.keys(t.tech).length === 4, `tech は req・short・alt・ext の4つの並び：${t.id}`);
  ok(!/Math\.random/.test(String(t.gen)), `テンプレートの中で Math.random を直接呼んでいる（種で再現できない）：${t.id}`);
}
// 解法カードの ID が content/techniques.json にある・同じテンプレートで役割が重ならない
const cards = new Set(JSON.parse(fs.readFileSync(path.join(root, 'content/techniques.json'), 'utf8')).techniques.map(c => c.id));
for (const t of TEMPLATES) {
  const all = [...t.tech.req, ...t.tech.short, ...t.tech.alt, ...t.tech.ext];
  for (const c of all) ok(cards.has(c), `解法カードに無い ID：${t.id} → ${c}`);
  ok(new Set(all).size === all.length, `同じカードが複数の役割にある：${t.id}`);
}
// 一度出した ID は消さない・変えない。新しい ID は golden に足す
const golden = fs.readFileSync(path.join(root, 'tests/golden/drill-ids.txt'), 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
for (const g of golden) ok(ids.includes(g), `ID が消えた・変わった：${g}（一度出した ID は変えない。廃止するなら golden に残して理由を書く）`);
for (const i of ids) ok(golden.includes(i), `新しい ID が tests/golden/drill-ids.txt に無い：${i}`);

// 同じ ID と種から同じ問題・種が違えば（多くは）違う問題
for (const t of TEMPLATES) {
  const a = makeFromTemplate(t.id, 20261206), b = makeFromTemplate(t.id, 20261206);
  ok(a && b && a.q === b.q && a.ans === b.ans && a.ask === b.ask, `同じ種で同じ問題にならない：${t.id}`);
  ok(a && a.id === t.id && a.seed === 20261206 && a.topic === t.topic, `makeFromTemplate の id・seed・topic：${t.id}`);
}
ok(makeFromTemplate('no.such-template', 1) === null, '無い ID は null');
ok(makeFromTemplate('diff.tan', 2 ** 32 + 5).seed === 5, '種は 32 ビットに丸める');
{
  const qs = new Set(); for (let s = 0; s < 50; s++) qs.add(makeFromTemplate('int.quadratic-definite', s).q);
  ok(qs.size > 30, `種を変えても同じ問題ばかり：${qs.size}/50`);
}
// makeProblem が返す id・seed で、同じ問題を作り直せる（記録から問題を再現するため）
for (const topic of [...TOPICS_OF_GEN, 'mix']) for (let k = 0; k < 30; k++) {
  const p = makeProblem(topic);
  const r = makeFromTemplate(p.id, p.seed);
  ok(r && r.q === p.q && r.ans === p.ans, `makeProblem(${topic}) の問題を id・seed から作り直せない：${p.id} ${p.seed}`);
  ok(topic === 'mix' || p.topic === topic, `makeProblem(${topic}) が別の分野を出した：${p.id}`);
}

// 計算帯（v0.68.0・v0.70.0）：5軸の合計（負荷）で決める。発展は合計11以上で、T・I・P・K のどれかが3
const ax = (s) => ({ V: +s[0], T: +s[1], I: +s[2], P: +s[3], K: +s[4] });
const band = (s) => bandOf(ax(s)).name;
ok(band('00000') === '基礎' && band('11100') === '基礎' && band('00030') === '基礎', '合計3以下は基礎（1軸だけ3でも）');
ok(band('11110') === '標準' && band('22200') === '標準' && band('02020') === '標準', '合計4〜6は標準');
ok(band('11131') === '応用' && band('22111') === '応用' && band('22222') === '応用' && band('22330') === '応用', '合計7〜10は応用（合計10で3があっても応用）');
ok(band('22331') === '発展' && band('23222') === '発展' && band('22232') === '発展' && band('22223') === '発展', '合計11以上で T・I・P・K のどれかが3なら発展');
ok(band('32222') === '応用' && band('22222') === '応用', '合計11でも、3が V（計算量）だけなら応用（長いだけでは発展にしない）');
ok(band('11331') === '応用', '合計9なら、I=3 でも応用');
ok(['基礎', '標準', '応用', '発展'].map((n, i) => bandOf(ax(['00000', '22000', '22111', '22331'][i])).level).join() === '0,1,2,3', '計算帯 → 既存の段階 0〜3');

// 帯の差（v0.68.0）：目安の秒数は帯ごとの範囲に入り、上の帯ほど中央値がはっきり長い。どの分野にも応用が BAND_MIN 以上
{
  for (const t of TEMPLATES) {
    const b = bandOf(t.axes), [lo, hi] = SEC_RANGE[b.level];
    ok(t.sec >= lo && t.sec <= hi, `${t.id}：目安の秒数 ${t.sec} が${b.label}の範囲 ${lo}〜${hi} に入らない`);
  }
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
  const by = (lv, f) => TEMPLATES.filter(t => bandOf(t.axes).level === lv).map(f);
  const secM = [0, 1, 2, 3].map(lv => med(by(lv, t => t.sec))), loadM = [0, 1, 2, 3].map(lv => med(by(lv, t => loadOf(t.axes))));
  ok(secM[1] >= secM[0] * 2 && secM[2] >= secM[1] * 1.5 && secM[3] >= secM[2] * 1.5, `目安の秒数の中央値が帯ごとにはっきり違う（${secM.join(' → ')}）`);
  ok(loadM[0] < loadM[1] && loadM[1] < loadM[2] && loadM[2] < loadM[3] && loadM[2] - loadM[0] >= 5 && loadM[3] - loadM[2] >= 3, `負荷の中央値（${loadM.join(' → ')}）`);
  ok(Math.max(...by(0, t => t.sec)) < Math.min(...by(2, t => t.sec)), '基礎の最長より応用の最短が長い');
  ok(Math.max(...by(1, t => t.sec)) < Math.min(...by(3, t => t.sec)) && Math.max(...by(2, t => t.sec)) <= Math.min(...by(3, t => t.sec)), '標準・応用の最長より発展の最短が長い');
  ok(by(3, t => loadOf(t.axes)).every(L => L >= 11) && by(2, t => loadOf(t.axes)).every(L => L >= 7 && L <= 11), '発展は負荷11以上、応用は7〜11');
  for (const lv of [2, 3]) for (const topic of Object.keys(GEN)) ok(poolFor(topic, { band: lv }).length >= BAND_MIN, `${topic}：${BANDS.find(b => b.level === lv).label}が${BAND_MIN}種類以上（${poolFor(topic, { band: lv }).length}）`);
  // 数II・数IIIの分け方（v0.70.0）：数IIの微積分は整式だけ（e・log・三角関数・根号を含まない）、数IIIの微分・積分は数IIの整式だけの問題を持たない
  for (const t of poolFor('calc2')) for (let s = 0; s < 20; s++) { const p = makeFromTemplate(t.id, s); ok(!/\\(log|sin|cos|tan|sqrt)|e\^|\\pi/.test(p.q + p.a), `数IIの微積分に数IIIの関数：${t.id} ${p.q} → ${p.a}`); }
  for (const t of [...poolFor('diff'), ...poolFor('int')]) ok(!MOVED_TO_CALC2.includes(t.id) && !t.id.startsWith('calc2.'), `数IIIの分野に数IIのテンプレート：${t.id}`);
  for (const topic of ['calc2', 'diff', 'int']) for (const lv of [0, 1, 2, 3]) ok(poolFor(topic, { band: lv }).length >= 2, `${topic} の${BANDS.find(b => b.level === lv).label}が2種類以上（${poolFor(topic, { band: lv }).length}）`);
}

// ---------------------------------------------------------------- 5. ヒント（v0.62.0）
// アプリと同じ区切り（$…$）で数式を取り出し、KaTeX（vendor/katex.min.js）で描けるか確かめる。$$ は別表示の区切りになるので使わない
const katex = createRequire(import.meta.url)('../vendor/katex.min.js');
const texErr = (text) => {
  if (text.includes('$$')) return '$$ がある（別表示の数式の区切りになる）';
  const parts = text.split('$');
  if (parts.length % 2 === 0) return '$ が対になっていない';
  for (let k = 1; k < parts.length; k += 2) {
    try { katex.renderToString(parts[k], { throwOnError: true }); } catch (e) { return `KaTeX：${e.message.slice(0, 80)}（${parts[k]}）`; }
  }
  return '';
};
const seenClassic = new Set();
let hintChecked = 0;
for (const t of TEMPLATES) {
  let firstErr = '';
  for (let s = 0; s < 200; s++) {
    const p = makeFromTemplate(t.id, s * 7919 + 13);
    for (const [k, label] of [['look', '着眼点'], ['how', '技法'], ['step', '変形の方向']]) {
      const v = p[k];
      const err = typeof v !== 'string' || !v.trim() ? '空' : texErr(v);
      if (err && !firstErr) firstErr = `${label}：${err}「${v}」（種 ${p.seed}）`;
      hintChecked++;
    }
    if (t.id === 'int.classic') seenClassic.add(p.q);
    if (s === 0 || t.id === 'int.classic') for (const c of p.cards || []) ok(cards.has(c) && [...p.tech.req, ...p.tech.short, ...p.tech.alt].includes(c), `${t.id}：問題ごとの解法カード ${c} がカードにあり、テンプレートの tech にも含まれる`);
    for (const k of ['look', 'how', 'step']) if (/\\displaystyle/.test(p[k] || '')) { firstErr = firstErr || `${k} に \\displaystyle（文中では大きすぎる）`; }
  }
  ok(!firstErr, `${t.id} のヒント：${firstErr}`);
  ok(Array.isArray(makeFromTemplate(t.id, 1).tech.req), `${t.id}：問題に解法カードの ID（tech）が付く`);
}
ok(seenClassic.size === 6, `int.classic の6問すべてのヒントを確かめた（${seenClassic.size}）`);
console.log(`  ヒントの文章 ${hintChecked} 件を KaTeX で確かめた`);
// ヒントが値に合っている（例）
{
  const p = withRandom([0.3, 0.34], () => GEN.diff[4].gen());   // y=√(2x^2+3)
  ok(p.step === '$f=2x^2+3$ とすると $f\'=4x$', `diff.sqrt-quadratic の変形の方向：${p.step}`);
  const q = withRandom([0.6, 0.65, 0.0, 0.75], () => GEN.diff[3].gen());   // y=(x+2)/(x+3)
  ok(q.step.includes('f=x+2') && q.step.includes('g=x+3'), `diff.quotient-linear の変形の方向：${q.step}`);
}

// ---------------------------------------------------------------- 6. 出題の範囲（v0.65.0）：計算帯・解法カード（集中練習）
{
  for (const b of BANDS) {
    const pool = poolFor('mix', { band: b.level });
    ok(pool.every(t => bandOf(t.axes).level === b.level), `poolFor の計算帯の絞り込み：${b.label}`);
    if (pool.length) {
      const ps = Array.from({ length: 60 }, () => makeProblem('mix', { band: b.level }));
      ok(ps.every(p => bandOf(templateById(p.id).axes).level === b.level), `makeProblem が計算帯（${b.label}）の外の問題を出した`);
    }
    for (const topic of Object.keys(GEN)) ok(poolFor(topic, { band: b.level }).every(t => t.topic === topic), `poolFor(${topic}) が別の分野を含む`);
  }
  ok(poolFor('mix', { band: 2 }).length >= BAND_MIN, `入試基礎（応用帯）は ミックスで選べる（${poolFor('mix', { band: 2 }).length}種類）`);
  // 解法カードの集中練習：テンプレートの req・short にあるカードは、どれも1種類以上で練習でき、出る問題はそのカードを使う
  const used = new Set(TEMPLATES.flatMap(t => [...t.tech.req, ...t.tech.short]));
  for (const c of used) {
    const pool = poolFor(null, { tech: c });
    ok(pool.length >= 1, `集中練習：${c} の問題が無い`);
    const ps = Array.from({ length: 20 }, () => makeProblem('mix', { tech: c }));
    ok(ps.every(p => [...p.tech.req, ...p.tech.short].includes(c)), `集中練習（${c}）でカードを使わない問題が出た`);
  }
  ok(poolFor(null, { tech: 'no-such-card' }).length === 0, '無いカードは空');
  let threw = false; try { makeProblem('mix', { tech: 'no-such-card' }); } catch { threw = true; }
  ok(threw, '範囲が空なら makeProblem は例外');
  // 絞り込みなしのミックスは、分野を先に選ぶ（今までどおり、分野ごとのテンプレート数で偏らない）
  const cnt = {}; for (let k = 0; k < 2100; k++) { const t = makeProblem('mix').topic; cnt[t] = (cnt[t] || 0) + 1; }
  const per = 2100 / Object.keys(GEN).length;
  ok(Object.values(cnt).every(c => c > per * 0.7 && c < per * 1.3), `ミックスの分野の偏り：${JSON.stringify(cnt)}`);
}

// ---------------------------------------------------------------- 7. モードを外した（v0.69.0）
{
  const D = await import('../js/drill.js');
  ok(!('MODES' in D) && !('cardChoices' in D), '混合・実戦のモード（MODES・cardChoices）は無い');
  ok(D.bestKey('int', null) === 'int' && D.bestKey('int', 2) === 'int@2', '自己ベストの鍵は「分野」か「分野@段階」');
  ok(Array.from({ length: 200 }, () => makeProblem('mix', { mode: 'C' })).every(p => TEMPLATES.some(t => t.id === p.id)), '古い mode を渡しても、ふつうに出題する');
}

// ---------------------------------------------------------------- 8. 数IIの微積分を分けた（v0.70.0）：以前の記録との互換
{
  const D = await import('../js/drill.js');
  ok(D.TOPICS.map(t => t.id).slice(0, 3).join() === 'calc2,diff,int' && D.TOPICS.every(t => t.id === 'mix' || GEN[t.id]), '分野は 数IIの微積分・数IIIの微分・数IIIの積分 の順で、どれも出題できる');
  for (const id of MOVED_TO_CALC2) {
    const p = makeFromTemplate(id, 7);
    ok(p && p.id === id && p.topic === 'calc2' && templateById(id).topic === 'calc2', `移したテンプレート ${id} は同じ ID で引けて、数IIの微積分に入る`);
  }
  // 以前の記録（移したテンプレートの ID）も、解法カードの手応えに数える
  const T0 = 1_800_000_000_000;
  const old = ['int.one-sixth', 'int.area-parabola-line', 'diff.cubic-extremum'].flatMap((d, j) => Array.from({ length: 5 }, (_, k) => ({ d, s: 10 * j + k, t: T0 + 10 * j + k, ok: 1, ms: 30000 })));
  const f = D.drillFeel(old, T0 + 1e6);
  ok(f.find(x => x.card === 'area') && f.find(x => x.card === 'area').n === 10 && f.find(x => x.card === 'monotonic'), `移したテンプレートの古い記録もカードに数える（${f.map(x => `${x.card}:${x.n}`)}）`);
  ok(D.bestKey('diff', 3) === 'diff@3' && D.bestKey('calc2', null) === 'calc2', '自己ベストの鍵（数IIIの微分・積分は以前と同じ鍵）');
}

console.log(`drill_templates: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
