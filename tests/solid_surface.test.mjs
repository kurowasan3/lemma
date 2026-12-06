// 空間の断面「曲面」（P4d-1・v0.58.0）：js/solid/surface.js と、解説から開く曲面の対応表（links.js の SURFACE_LINKS）・曲面のリンク（url.js）
//   node tests/solid_surface.test.mjs [--verbose]
// 確かめること：読み込みの決まり（z は使えない・定義域は 3 つまで・文字の定数）・D の細い切り口を見落とさない（区間演算で探す）・
//   切り口の最小・最大と全体の最小・最大（予選決勝法）が答えと合う・必ず含む範囲が答えを含む・等高線・対応表の ID と答えの並び・リンク
import fs from 'node:fs';
import * as SF from '../js/solid/surface.js';
import * as LK from '../js/solid/links.js';
import * as UL from '../js/solid/url.js';

const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const s2 = Math.SQRT2, s5 = Math.sqrt(5), s7 = Math.sqrt(7);
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));

// ---------- 読み込み
{
  ok(SF.parseSurface('x^2-y^2').ok && SF.parseSurface('x*y', 'x>=0, y>=0, x+y<=1').ok, '曲面の式と定義域を読む');
  const why = (f, d = '', p = null) => SF.parseSurface(f, d, p).error || '';
  ok(/z は使えません/.test(why('x+z')) && /z は使えません/.test(why('x', 'z>=0')), `z は使えない（${why('x+z')}）`);
  ok(/不等号・等号/.test(why('x<=1')) && /3 つまで/.test(why('x', 'x>=0, y>=0, x<=1, y<=1')), `曲面の式に不等号は書かない・定義域は 3 つまで（${why('x', 'x>=0, y>=0, x<=1, y<=1')}）`);
  ok(/文字の定数「a」の値がありません/.test(why('a*x')) && SF.parseSurface('a*x', '', { a: 2 }).ok, '文字の定数は値が要る（立体と同じ）');
  ok(/x\^\+/.test(why('x^+')) || why('x^+') !== '', `読めない式は理由を出す（${why('x^+')}）`);
  const S = SF.parseSurface('1/x', '');
  ok(Number.isNaN(S.F(0, 1)) && !S.inD(0, 1) && S.inD(1, 1), 'F が計算できない点（0 で割る）は D の外');
  const pn = SF.surfaceParamNames('x*y+x-a*y', 'x<=b');
  ok(pn.names.join() === 'a,b', `文字の定数は曲面の式と定義域を合わせて数える（${pn.names}）`);
}

// ---------- D の細い切り口（頂点の近く）：区間演算で探して見落とさない
{
  const S = SF.parseSurface('2*x+y', '1<=x-y<=3, 2<=x+2*y<=5');
  // 頂点 (4/3, 1/3) のすぐ右の x = 4/3 + 1e-6：切り口の幅は 2e-6 ほど（標本の間隔 0.02 よりずっと細い）
  const t = 4 / 3 + 1e-6, I = SF.domainT(S, 0, t, 5), w = I.length ? I[0][1] - I[0][0] : 0;
  ok(I.length === 1 && w > 1e-6 && w < 3e-6 && I[0][0] <= 1 / 3 + 1e-5 && I[0][1] >= 1 / 3 - 1e-5, `頂点のすぐ近くの細い切り口を見つける（幅 ${w.toExponential(2)}）`);
  const E = SF.extentT(S, 0, 5);
  ok(near(E[0], 4 / 3, 1e-9) && near(E[1], 11 / 3, 1e-9), `切り口が空でない x の範囲は [4/3, 11/3]（${E}）`);
  const r = SF.slice(S, 0, 2, 5);
  ok(near(r.min.v, 2 * 2 + 0, 1e-12) && near(r.max.v, 2 * 2 + 1, 1e-12) && near(r.min.u, 0) && near(r.max.u, 1), `x = 2 の切り口：y ∈ [0, 1] で 4 ≤ z ≤ 5（${r.min.v}, ${r.max.v}）`);
  const b = SF.sliceBounds(S, 0, 2, 5, r);
  ok(b.lo <= 4 && b.hi >= 5 && b.lo > 4 - 1e-6 && b.hi < 5 + 1e-6, `x = 2 の必ず含む範囲 [${b.lo}, ${b.hi}]`);
}

// ---------- 対応表（SURFACE_LINKS）：答えと合う・必ず含む範囲が答えを含む
const EXPECT = {
  'I-QF-014': ['最大値 $2\\ (a\\geqq0)$，$2+\\frac{a^2}{8}\\ (-4\\leqq a\\leqq0)$，$-a\\ (a\\leqq-4)$'],
  'I-EXP-008': ['(1) $3\\leqq 2x+y\\leqq 8$　(2) $-\\dfrac89\\leqq xy\\leqq\\dfrac{25}{8}$', -8 / 9, 25 / 8],
  'II-GEO-023': ['最大 $2\\sqrt5$，最小 $2$', 2, 2 * s5],
  'II-GEO-127': ['(1) 最小値 $21-12\\sqrt2$，最大値 $21+12\\sqrt2$　(2) 最小値 $42-8\\sqrt{13}$，最大値 $42+8\\sqrt{13}$', 21 - 12 * s2, 21 + 12 * s2],
  'II-GEO-128': ['最小値 $\\dfrac{7-\\sqrt7}3$，最大値 $\\dfrac{7+\\sqrt7}3$', (7 - s7) / 3, (7 + s7) / 3],
  'II-GEO-240': ['(1) 最大値 $\\dfrac12$（$(x,y)=(2,1)$），最小値 $\\dfrac1{25}$（$(x,y)=(5,0)$）　(2) 最大値 $\\dfrac{641}{100}$（$(x,y)=(5,0)$），最小値 $2$', 1 / 25, 1 / 2],
  'III-INT-609': ['(1) $z=1-x^2+2xy-3y^2$　(2) 切り口 $\\dfrac{\\pi(1-t)}{\\sqrt2}$，体積 $\\dfrac{\\sqrt2}{4}\\pi$　(3) $A(\\varphi)=\\dfrac{4}{3\\sqrt{2-\\cos2\\varphi-\\sin2\\varphi}}$，最大値 $\\dfrac23\\sqrt{4+2\\sqrt2}$（$\\varphi=\\frac\\pi8$）', 0, 1],
};
const golden = new Set(fs.readFileSync(new URL('./golden/ids.txt', import.meta.url), 'utf8').split('\n').map(s => s.trim()).filter(Boolean));
const answers = new Map();
for (const f of fs.readdirSync(new URL('../content/problems/', import.meta.url))) {
  if (!f.endsWith('.json')) continue;
  for (const p of JSON.parse(fs.readFileSync(new URL(`../content/problems/${f}`, import.meta.url), 'utf8'))) answers.set(p.id, p.answer && p.answer.tex);
}
const ids = Object.keys(LK.SURFACE_LINKS);
ok(ids.length === 7 && ids.every(id => id in EXPECT) && Object.keys(EXPECT).every(id => ids.includes(id)), `曲面の対応表は 7 問で、テストの期待値と同じ組（${ids.length}）`);
ok(ids.every(id => golden.has(id)) && ids.every(id => !(id in LK.LINKS)), 'ID はすべて問題 ID の台帳にあり、立体の対応表（LINKS）と重ならない');
let worstErr = 0, slow = 0;
for (const id of ids) {
  const L = LK.SURFACE_LINKS[id], r = LK.linkFor(id), [tex, mn, mx] = EXPECT[id];
  ok(r && r.surface && r.surface.f === L.f && r.src === null && (L.part === undefined || /^\(\d\)$/.test(L.part)), `${id}：linkFor は曲面（${L.f}・小問 ${L.part || 'なし'}）`);
  ok(answers.get(id) === tex, `${id}：問題データの答えの並びが、期待値を作ったときと同じ`);
  const pn = SF.surfaceParamNames(L.f, L.d);
  ok(!pn.error && pn.names.join() === Object.keys(L.params || {}).sort().join() && Object.values(L.params || {}).every(o => o.min < o.max && o.min <= o.value && o.value <= o.max), `${id}：文字の定数（${pn.names.join('・') || 'なし'}）と params が合う`);
  ok('xyz'.includes(L.axis) && L.box >= 1 && L.box <= 20, `${id}：軸 ${L.axis}・範囲 ${L.box}`);
  // 文字の定数がある問題（I-QF-014）は、いくつかの値で答えの式と比べる
  const cases = id === 'I-QF-014' ? [-6, -4, -2, -1, 0, 1, 2].map(a => [{ a }, null, a >= 0 ? 2 : a >= -4 ? 2 + a * a / 8 : -a]) : [[null, mn, mx]];
  for (const [p, emin, emax] of cases) {
    const S = SF.parseSurface(L.f, L.d, p);
    for (const c of [0, 1]) {
      const t0 = Date.now(), P = SF.profile(S, c, L.box), G = SF.globalBounds(S, L.box, P), dt = Date.now() - t0;
      slow = Math.max(slow, dt);
      const e = Math.max(emin === null ? 0 : Math.abs(P.min.v - emin), Math.abs(P.max.v - emax));
      worstErr = Math.max(worstErr, e);
      // 必ず含む範囲は答えを含む。幅（甘さ）は 1e-2 まで（III-INT-609 の最小は D の端 F = 0 の上にあり、端の箱が甘く 4.5e-3）
      const enc = (emin === null || (G.lo <= emin + 1e-12 && emin - G.lo < 1e-2)) && G.hi >= emax - 1e-12 && G.hi - emax < 1e-2;
      ok(e < 1e-9 && enc, `${id}${p ? `（a = ${p.a}）` : ''}・${'xy'[c]} = t：最小 ${P.min.v}・最大 ${P.max.v}（答え ${emin ?? '—'}・${emax}、誤差 ${e.toExponential(1)}）・必ず含む範囲 [${G.lo.toPrecision(8)}, ${G.hi.toPrecision(8)}]・${dt} ms`);
    }
  }
}
console.log(`  〔実験〕曲面の対応表 7 問：最小・最大の最大の誤差 ${worstErr.toExponential(1)}・1 つの向きの m(t)・M(t) と全体の範囲で最大 ${slow} ms（この機械の node）`);
// II-GEO-240：最大は (2, 1)、最小は (5, 0)（答えの点）
{
  const L = LK.SURFACE_LINKS['II-GEO-240'], P = SF.profile(SF.parseSurface(L.f, L.d), 0, L.box);
  ok(near(P.max.x, 2, 1e-6) && near(P.max.y, 1, 1e-6) && near(P.min.x, 5, 1e-9) && near(P.min.y, 0, 1e-9), `II-GEO-240：最大の点 (${P.max.x}, ${P.max.y})・最小の点 (${P.min.x}, ${P.min.y})`);
}
// III-INT-609：等高線 z = t（0 < t < 1）は楕円（閉じた線）、1 より上には無い
{
  const L = LK.SURFACE_LINKS['III-INT-609'], S = SF.parseSurface(L.f, L.d);
  const a = SF.level(S, 0.5, [[-2, 2], [-2, 2]]), b = SF.level(S, 1.01, [[-2, 2], [-2, 2]]);
  // 線分の端点の出現回数がすべて偶数（閉じた曲線）
  const cnt = new Map(); for (const [x1, y1, x2, y2] of a.segs) for (const k of [`${x1.toFixed(9)},${y1.toFixed(9)}`, `${x2.toFixed(9)},${y2.toFixed(9)}`]) cnt.set(k, (cnt.get(k) || 0) + 1);
  ok(a.segs.length > 20 && [...cnt.values()].every(n => n % 2 === 0) && b.segs.length === 0, `III-INT-609：z = 0.5 の等高線は閉じた線（${a.segs.length} 本）、z = 1.01 には無い`);
  // 等高線の点は F = 0.5（線形補間の誤差の程度）
  const err = Math.max(...a.segs.map(([x, y]) => Math.abs(S.F(x, y) - 0.5)));
  ok(err < 0.01, `III-INT-609：等高線の点の F の誤差 ${err.toExponential(1)}`);
}
// 面の格子：D の外は NaN
{
  const S = SF.parseSurface('x*y', 'x>=0, y>=0, x+y<=1'), M = SF.mesh(S, [[0, 1], [0, 1]], 10);
  ok(M.z.length === 121 && Number.isNaN(M.z[10 * 11 + 10]) && M.z[0] === 0 && near(M.z[1 * 11 + 1], 0.01), '面の格子：D の外の点は NaN');
}
// 例（SURFACE_PRESETS）はすべて読めて、D が空でない
for (const p of SF.SURFACE_PRESETS) {
  const S = SF.parseSurface(p.f, p.d);
  ok(S.ok && SF.extentT(S, 0, p.box) && 'xyz'.includes(p.axis), `例「${p.name}」が読めて、定義域が空でない`);
}

// ---------- リンク（#solid=f=…）
{
  const frag = UL.surfaceLink({ f: 'x*y+x-a*y', d: 'x>=0, y>=0, x+2*y<=2', box: 3, axis: 'y', params: { a: -2 }, pspec: { a: { min: -6, max: 2 } } });
  ok(frag === 'solid=f=x*y%2Bx-a*y&d=x%3E%3D0%2C%20y%3E%3D0%2C%20x%2B2*y%3C%3D2&box=3&axis=y&a=-2~-6~2', `曲面のリンクを作る（${frag}）`);
  const back = UL.parseSurfaceLink(frag.slice('solid='.length));
  ok(back.f === 'x*y+x-a*y' && back.d === 'x>=0, y>=0, x+2*y<=2' && back.box === 3 && back.axis === 'y' && JSON.stringify(back.params) === '{"a":{"value":-2,"min":-6,"max":2}}' && back.notes.length === 0, '読み戻すと元どおり');
  const hand = UL.parseSurfaceLink('f=x^2-y^2&axis=w&box=99&q=1&zz=3');
  ok(hand.f === 'x^2-y^2' && hand.d === '' && hand.axis === 'x' && hand.box === 20 && hand.notes.length === 4, `手で書いたリンク：直した所を知らせる（${hand.notes.join('・')}）`);
  ok(UL.parseSurfaceLink('src=x<=1') === null && UL.parseSolidLink('f=x') === null, '立体のリンク（src=）と曲面のリンク（f=）は混ざらない');
  ok(UL.surfaceLink({ f: 'x', d: '', box: 2, axis: 'z' }) === 'solid=f=x&box=2&axis=z', '定義域が無ければ d を書かない');
}

console.log(`solid_surface: ${pass} OK, ${fail} NG`);
if (fail) process.exit(1);
