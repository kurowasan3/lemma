// 空間の断面 P3b：問題の解説から開く立体の対応表（js/solid/links.js）
//   node tests/solid_links.test.mjs [--verbose]
// 確かめること：ID が問題 ID の台帳（tests/golden/ids.txt）にある・典型例の名前がある・式が読める・小問の書き方・
//   体積が問題の答え（下の EXPECT。問題データの answer を値にしたもの）と相対誤差 1e-6 以内・範囲が含む・端に触れない・
//   問題データの答えの文字の並びが EXPECT を作ったときと同じ（問題データが変わったら気づくように）
import fs from 'node:fs';
import * as LK from '../js/solid/links.js';
import * as IQ from '../js/solid/ineq.js';
import * as PR from '../js/solid/presets.js';

const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const P = Math.PI, s2 = Math.SQRT2, s3 = Math.sqrt(3);
const F31 = (x) => -(2 * x + 1) * Math.exp(-2 * x) / 4;   // ∫ x e^{−2x} dx（III-INT-031・046）
// 問題 ID → [体積（答えの値）, 問題データの answer.tex（作ったときの文字の並び）]
const EXPECT = {
  'III-INT-041': [16 / 3, '$\\frac{16}3$'],
  'III-INT-035': [P * P / 2, '$\\frac{\\pi^2}2$'],
  'III-INT-040': [2 * s3 / 3, '$\\frac{2\\sqrt3}3$'],
  'III-INT-135': [2 * P / 9 + s3 / 4, '(1) $\\dfrac\\pi3+\\dfrac{\\sqrt3}8$　(2) $\\dfrac{2\\pi}9+\\dfrac{\\sqrt3}4$'],
  'III-INT-340': [16 / 3 + 4 * P / 3 - 3 * s3, '(1) $\\dfrac{16}3+\\dfrac43\\pi-3\\sqrt3$　(2) $8-4\\sqrt3+\\dfrac43\\pi$'],
  'III-INT-496': [8 * P / 3 + 3 * s3 - 16 / 3, '$\\dfrac{8}{3}\\pi+3\\sqrt3-\\dfrac{16}{3}$'],
  'III-INT-084': [(8 + 8 * s2) / 3 - 2 * P, '$\\frac{8+8\\sqrt2}3-2\\pi$'],
  'III-INT-302': [5 * P / 2, '(1) $4\\pi$　(2) $\\dfrac{5\\pi}2$'],
  'III-INT-624': [4, '(1) $4$　(2) $V=\\dfrac4{abc}$，最小値 $108$（$a=b=c=\\dfrac13$ のとき）'],
  'I-TRI-050': [2, '(1) $(0,0,0),(2,0,0),(0,2,0),(0,0,2),(1,1,1)，\\ 6，\\ 9，\\ 2，\\ 6+3\\sqrt2$　(2) $4，\\ 6，\\ \\dfrac23，\\ 2\\sqrt3+3\\sqrt2$'],
  'III-INT-443': [16 / 3, '$\\dfrac{16}{3}$'],
  'III-INT-039': [1 / 30, '$\\frac1{30}$'],
  'III-INT-095': [2 * P * (27 - 4 * s3 * P) / 27, '$\\frac{2\\pi(27-4\\sqrt3\\pi)}{27}$'],
  'III-INT-403': [8 * s2 - 32 / 3, '(1) $8\\sqrt2-\\dfrac{32}{3}$　(2) $16\\sqrt2-16$'],
  'III-INT-032': [128 * P / 105, '$\\frac{128\\pi}{105}$'],
  'III-INT-527': [5 * P / 16, '(1) $\\dfrac{5}{16}\\pi$　(2) $\\pi$'],
  'III-INT-188': [2 * P + 16 * s3 * P * P / 27, '(1) 2円 $x^2+\\left(y-\\dfrac1{\\sqrt3}\\right)^2=\\dfrac43$，$x^2+\\left(y+\\dfrac1{\\sqrt3}\\right)^2=\\dfrac43$ の内部の和集合（周を含む）　(2) $2\\pi+\\dfrac{16\\sqrt3}{27}\\pi^2$'],
  'III-INT-064': [P * (10 + 9 * P) / 3, '$\\frac{\\pi(10+9\\pi)}3$'],
  'III-INT-033': [P * P / 2 + 4 * P, '$\\frac{\\pi^2}2+4\\pi$'],
  'III-INT-262': [9 * s3 - 2 * P, '$9\\sqrt3-2\\pi$'],
  'III-INT-343': [8 / 3 + 8 * s2 / 3 - 2 * P, '$\\dfrac83+\\dfrac{8\\sqrt2}3-2\\pi$'],
  'III-INT-535': [2 * P / 3, '(1) 証明　(2) $S(c)=\\dfrac43\\sqrt{1-c^2}$　(3) $V=\\dfrac23\\pi$，$W=\\dfrac29\\pi-\\dfrac{\\sqrt3}6$'],
  'III-INT-567': [472 / 3, '(1) $21$　(2) $\\dfrac{472}3$'],
  // P4a（v0.55.0）：文字の定数のある問題は、開いたときの値での体積（答えの式に代入した値）
  'III-INT-031': [P / 4 * (1 - 3 / Math.E ** 2), "(1) $\\frac\\pi4(1-\\frac3{e^2})$　(2) $\\frac\\pi4$"],
  'III-INT-046': [P * (F31(1.16) - F31(0.16)), "(1) 極大値 $\\frac1{\\sqrt{2e}}$，変曲点 $x=\\frac{1+\\sqrt2}2$　(2) $a=\\frac1{e^2-1}$"],
  'III-INT-097': [6 * P - 8 / 3, "(1) $\\frac{12}r\\sqrt{r^2-t^2}-2(r^2-t^2)$　(2) $V=6\\pi r-\\frac83r^3$，最大 $2\\pi\\sqrt{3\\pi}$"],
  'III-INT-154': [2 * P * 0.89 - 8 / 3 * 0.89 ** 3, "(1) $\\dfrac{4\\sqrt{r^2-t^2}}r-2(r^2-t^2)$　(2) $2\\pi r-\\dfrac83r^3$　(3) $\\dfrac{2\\pi\\sqrt\\pi}3$"],
  'III-INT-202': [P * (1 - 1 / Math.E), "(1) $\\pi(1-e^{-a^2})$　(2) 証明　(3) 証明　(4) $\\sqrt\\pi$"],
  'III-INT-231': [2 * P * Math.log(2), "(1) $a=4$　(2) $\\dfrac{4\\pi}3-\\sqrt3$"],
  'III-INT-562': [P / 2, "(1) $V(a,b)=\\dfrac\\pi6(b-a)(\\sqrt b-\\sqrt a)^2$　(2) $\\dfrac{\\pi}{24}$"],
  'III-INT-652': [2 * P / 3 * (3 * 1.44 - 1 - 2 * 0.44 * Math.sqrt(0.44)), "(1) $V(r)=\\dfrac{2\\pi}{3}\\left\\{3r^2-1-2(r^2-1)\\sqrt{r^2-1}\\right\\}$　(2) $r=\\dfrac{2\\sqrt7-2}{3}$ のとき最小値 $\\dfrac{(56\\sqrt7-134)\\pi}{27}$"],
  'III-INT-670': [8 / 3 * P * 1.5 ** 1.5, "(1) $h=\\sqrt{\\dfrac{a^2-b^2}2}$，体積 $\\dfrac83\\pi h^3$　(2) $t=2h\\cos80^\\circ$"],
  'III-INT-672': [0.5 + 0.5 ** 3 / 6, "$0<k\\leqq1$ のとき $V(k)=\\dfrac{k^3}6$，$1<k<2$ のとき $V(k)=k-1+\\dfrac{(2-k)^3}6$，$k\\geqq2$ のとき $V(k)=k-1$"],
};

const golden = new Set(fs.readFileSync(new URL('./golden/ids.txt', import.meta.url), 'utf8').split('\n').map(s => s.trim()).filter(Boolean));
const answers = new Map();
for (const f of fs.readdirSync(new URL('../content/problems/', import.meta.url))) {
  if (!f.endsWith('.json')) continue;
  for (const p of JSON.parse(fs.readFileSync(new URL(`../content/problems/${f}`, import.meta.url), 'utf8'))) answers.set(p.id, p.answer && p.answer.tex);
}

const ids = Object.keys(LK.LINKS);
ok(ids.length === 33 && ids.every(id => id in EXPECT) && Object.keys(EXPECT).every(id => ids.includes(id)), `載せた問題は 33 問で、テストの期待値と同じ組（${ids.length}）`);
ok(ids.every(id => golden.has(id)), `ID はすべて問題 ID の台帳にある（無いもの：${ids.filter(id => !golden.has(id))}）`);
ok(LK.linkFor('A-COM-020') === null && LK.linkFor('nothing') === null, '載っていない問題は null');
let worst = 0, slow = 0;
for (const id of ids) {
  const L = LK.LINKS[id], r = LK.linkFor(id), [V, tex] = EXPECT[id];
  // 文字の定数（P4a）：式の文字と params の文字が同じ・開いたときの値が範囲の中・範囲が正しい向き
  const pv = r.params ? Object.fromEntries(Object.entries(r.params).map(([k, o]) => [k, o.value])) : null;
  const pn = IQ.paramNames(r.src);
  ok(!pn.error && pn.names.join() === Object.keys(r.params || {}).sort().join() && Object.values(r.params || {}).every(o => o.min < o.max && o.min <= o.value && o.value <= o.max),
    `${id}：文字の定数（${pn.names.join('・') || 'なし'}）と params が合う・開いたときの値が範囲の中`);
  ok(r && (L.preset ? PR.presetById(L.preset) !== null : true) && IQ.parseSolid(r.src, pv).ok && 'xyz'.includes(r.axis) && r.box >= 1 && r.box <= 20, `${id}：${L.preset ? `典型例 ${L.preset}` : r.src}（範囲 ${r.box}・${r.axis} 軸）が読める`);
  ok(L.part === undefined || /^\(\d\)$/.test(L.part), `${id}：小問の書き方（${L.part || 'なし'}）`);
  ok(answers.get(id) === tex, `${id}：問題データの答えの並びが、期待値を作ったときと同じ`);
  const t0 = Date.now(), v = IQ.volume(IQ.parseSolid(r.src, pv), 'xyz'.indexOf(r.axis), { box: r.box }), dt = Date.now() - t0;
  const e = v.value === null ? Infinity : Math.abs(v.value - V) / V;
  worst = Math.max(worst, e); slow = Math.max(slow, dt);
  ok(e <= 1e-6 && v.lo <= V && V <= v.hi && !v.touches && v.status === 'ok', `${id}：体積 ${v.value}（答え ${V.toPrecision(10)}、相対誤差 ${e.toExponential(1)}）・範囲が含む・${(dt / 1000).toFixed(1)} 秒`);
}
console.log(`  〔実験〕対応表の 33 問：体積の最大の相対誤差 ${worst.toExponential(1)}・1問で最大 ${(slow / 1000).toFixed(1)} 秒（この機械の node）`);
// 典型例と完全に同じ式になるのは 041（2つの円柱）と 035（回転体）だけ（この2問だけ「式で求めた値」が出る）
ok(ids.filter(id => { const r = LK.linkFor(id); return PR.presetFor(r.src, r.box); }).sort().join(',') === 'III-INT-035,III-INT-041', '典型例と完全に同じになるのは III-INT-035・041 だけ');

console.log(`solid_links: ${pass} OK, ${fail} NG`);
if (fail) process.exit(1);
