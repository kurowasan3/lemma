// 空間の断面 P2a：不等式で表す立体の数値の S(t)・体積（js/solid/ineq.js）
//   node tests/solid_region.test.mjs [--quick] [--verbose]
// 照合の相手：P1 の多面体の厳密な S(t)・体積（js/solid/profile.js。BigInt の有理数）と、手で求めた式（球・2つの円柱・放物面・円錐・回転体・くさび）。
// 確かめること：方法 B の範囲が真の値を含む（どの例でも）、方法 A の真の誤差が見積もり以下、試作で見つかった見落とし（小さな球・細い輪）と
//   範囲の端での切り取りを見つけられる、読み込みの誤りの文、区間演算が点の値を含む（乱数）、同じ入力で同じ結果
import * as RG from '../js/solid/ineq.js';
import * as G from '../js/solid/geom.js';
import * as PF from '../js/solid/profile.js';
import { Fr } from '../js/solid/exact.js';
import { CUBE, CUBOID, PRISM } from '../js/solid/shapes.js';
import { parse, compile } from '../js/parser.js';
import * as O from './solid_oracle.mjs';

const QUICK = process.argv.includes('--quick'), VERBOSE = process.argv.includes('--verbose');
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('— ' + t);
const P = Math.PI;

// ---------------------------------------------------------------------------------------------
section('読み込み（parseSolid）');
{
  const good = [['x^2+y^2+z^2<=1', 1], ['x^2+y^2<=1, 0<=z<=x', 3], ['0<=x<=1, 0<=y<=1, 0<=z<=1', 6], ['y^2+z^2<=sin(x)^2, 0<=x<=pi', 3], ['sqrt(x^2+y^2)<=1-z, z>=0', 2], ['abs(x)+abs(y)+abs(z)<=1', 1], ['exp(z)<=2+x', 1], ['x^2+y^2 ≤ 1, z ≥ 0, z ≤ 1', 3]];
  for (const [src, n] of good) { const r = RG.parseSolid(src); ok(r.ok && r.conds.length === n, `「${src}」：条件 ${r.ok ? r.conds.length : r.error}`); }
  const bad = [
    ['', '条件を入れてください'], ['x^2+y^2=1', '「=」は使えません（立体は不等式で表します）'], ['x+a<=1', '使える文字は x・y・z だけです（「a」）'],
    ['log(x)<=1', '関数「log」はまだ使えません（使えるのは sqrt・abs・sin・cos・exp）'], ['x<=1, y<=1, z<=1, x>=0, y>=0', '条件は 4 つまでです（カンマで区切った数）'],
    ['x^0.5<=1', '累乗の指数は 0〜64 の整数にしてください（平方根は sqrt）'], ['x+y', '「x+y」に不等号がありません'], ['0<=x<=y<=1', '「0<=x<=y<=1」は不等号が多すぎます（a ≤ b ≤ c まで）'], ['x<=', '「x<=」の不等号の両側に式が必要です'],
  ];
  for (const [src, msg] of bad) { const r = RG.parseSolid(src); ok(!r.ok && r.error === msg, `「${src}」→「${r.error}」`); }
}

// ---------------------------------------------------------------------------------------------
section('区間演算が点の値を含む（乱数。式 × 箱 × 点）');
{
  const R = O.rng(31);
  const atoms = ['x', 'y', 'z', '2', '0.3', 'pi', 'e'];
  const gen = (d) => {
    if (d <= 0 || R() < 0.25) return atoms[Math.floor(R() * atoms.length)];
    const k = Math.floor(R() * 10);
    const a = gen(d - 1), b = gen(d - 1);
    return [`(${a}+${b})`, `(${a}-${b})`, `(${a}*${b})`, `(${a}/(${b}))`, `(${a})^${Math.floor(R() * 5)}`, `sin(${a})`, `cos(${a})`, `exp((${a})/4)`, `sqrt(abs(${a}))`, `-(${a})`][k];
  };
  let cases = 0, pts = 0, bad = 0, first = '';
  for (let i = 0; i < (QUICK ? 400 : 3000); i++) {
    const src = gen(4), ast = parse(src);
    const box = {}; for (const v of 'xyz') { const a = -4 + 8 * R(), w = R() < 0.3 ? 0 : R() * (R() < 0.5 ? 0.1 : 3); box[v] = [a, a + w]; }
    let iv; try { iv = RG.ival(ast, box); } catch (e) { continue; }
    cases++;
    const cf = compile(ast), f = (x, y, z) => cf({ x, y, z });   // 方法 A と同じ float の計算
    for (let j = 0; j < 20; j++) {
      const p = 'xyz'.split('').map(v => box[v][0] + (box[v][1] - box[v][0]) * (j === 0 ? 0 : j === 1 ? 1 : R()));
      const val = f(...p); pts++;
      if (!Number.isFinite(val)) continue;
      if (!(val >= iv[0] && val <= iv[1])) { bad++; if (!first) first = `${src} 箱 ${JSON.stringify(box)} 点 ${p}：値 ${val}・区間 ${iv}`; }
    }
  }
  ok(bad === 0, `${cases} 式 × 20 点（${pts} 点）で、点の値が区間に入る（外 ${bad}）${first}`);
  // sin・cos の山・谷をまたぐ区間
  const s1 = RG.ival(parse('sin(x)'), { x: [1.5, 1.6] }), c1 = RG.ival(parse('cos(x)'), { x: [3.1, 3.2] });
  ok(s1[1] === 1 && c1[0] === -1 && s1[0] < Math.sin(1.5) && c1[1] > Math.cos(3.2), `sin の山 [1.5,1.6]→[${s1}]、cos の谷 [3.1,3.2]→[${c1}]`);
}

// ---------------------------------------------------------------------------------------------
// 多面体（P1 の厳密な値）を不等式で書いたもの
const POLY = [
  ['立方体', CUBE, '0<=x<=1, 0<=y<=1, 0<=z<=1', 3],
  ['直方体', CUBOID, '0<=x<=2, 0<=y<=3, 0<=z<=4', 4.5],
  ['三角柱', PRISM, 'x>=0, y>=0, x+y<=2, 0<=z<=2', 3],
];
section('多面体を不等式で書いたもの：P1 の厳密な S(t)・体積と照合');
{
  let n = 0, rangeBad = 0, errBad = 0, overEst = 0, maxErr = 0, statusBad = 0, first = '';
  for (const [name, shape, src, box] of POLY) {
    const sol = RG.parseSolid(src), exact = G.loadSolid(shape);
    for (let c = 0; c < 3; c++) {
      const prof = PF.axisProfile(exact, c), lo = prof.breaks[0], hi = prof.breaks[prof.breaks.length - 1];
      const ks = []; for (let k = Math.round((lo - 0.3) * 100); k <= Math.round((hi + 0.3) * 100); k += QUICK ? 37 : 13) ks.push(k);
      for (const b of prof.breaks) ks.push(b * 100);
      for (const k of ks) {
        const t = k / 100, ex = PF.sAt(prof, new Fr(BigInt(k), 100n)).toNumber();
        const r = RG.sectionArea(sol, c, t, { box });
        n++;
        if (!(r.lo <= ex && ex <= r.hi)) { rangeBad++; if (!first) first = `${name} ${'xyz'[c]}=${t}：範囲 [${r.lo}, ${r.hi}]・厳密 ${ex}`; }
        if (r.status !== 'ok') { statusBad++; if (!first) first = `${name} ${'xyz'[c]}=${t}：${r.status}`; continue; }
        const e = Math.abs(r.value - ex); maxErr = Math.max(maxErr, e);
        if (e > r.est) overEst++;
        if (e > 1e-9) { errBad++; if (!first) first = `${name} ${'xyz'[c]}=${t}：数値 ${r.value}・厳密 ${ex}`; }
      }
    }
  }
  ok(rangeBad === 0, `${n} 点で、方法 B の範囲が厳密な S(t) を含む（外 ${rangeBad}）${first}`);
  ok(statusBad === 0 && errBad === 0 && overEst === 0, `方法 A：真の誤差の最大 ${maxErr.toExponential(2)}・見積もりを超えた ${overEst}・ok でない ${statusBad}`);
  for (const [name, shape, src, box] of POLY) {
    const sol = RG.parseSolid(src), V = PF.axisProfile(G.loadSolid(shape), 0).volume.toNumber();
    const r = RG.volume(sol, 2, { box });
    ok(r.status === 'ok' && Math.abs(r.value - V) <= 1e-6 * V && r.lo <= V && V <= r.hi && !r.touches, `${name}の体積：数値 ${r.value}（厳密 ${V}、相対誤差 ${(Math.abs(r.value - V) / V).toExponential(1)}）・範囲 [${r.lo.toFixed(3)}, ${r.hi.toFixed(3)}]`);
    if (Math.abs(r.value - V) > r.est) console.log(`  〔実験〕${name}の体積：真の誤差 ${Math.abs(r.value - V).toExponential(2)} が見積もり ${r.est.toExponential(2)} を超えた（画面には見積もりを出さない）`);
  }
  // 範囲の端で切り取られる：直方体（z ≤ 4）を範囲 3 で計算すると、z ≤ 3 の部分（体積 18）になり、touches で知らせる
  const cut = RG.volume(RG.parseSolid(POLY[1][2]), 2, { box: 3 });
  ok(cut.touches && Math.abs(cut.value - 18) < 1e-9, `直方体を範囲 3 で：体積 ${cut.value}（範囲の中の部分 18）・端に触れる ${cut.touches}`);
  const cs = RG.sectionArea(RG.parseSolid(POLY[1][2]), 0, 1, { box: 3 });
  ok(cs.touches, '直方体を範囲 3 で：x = 1 の断面も端に触れると知らせる');
}

// ---------------------------------------------------------------------------------------------
section('手で求めた式（球・2つの円柱・放物面・円錐・回転体・くさび）');
const ANA = [
  ['球', 'x^2+y^2+z^2<=1', 3, [[2, (t) => (Math.abs(t) <= 1 ? P * (1 - t * t) : 0)], [0, (t) => (Math.abs(t) <= 1 ? P * (1 - t * t) : 0)]], 4 * P / 3],
  ['2つの円柱', 'x^2+y^2<=1, x^2+z^2<=1', 3, [[0, (t) => (Math.abs(t) <= 1 ? 4 * (1 - t * t) : 0)], [2, (t) => { if (Math.abs(t) > 1) return 0; const a = Math.sqrt(1 - t * t); return 2 * (a * Math.sqrt(1 - a * a) + Math.asin(a)); }]], 16 / 3],
  ['放物面', 'x^2+y^2<=z<=1', 3, [[2, (t) => (t >= 0 && t <= 1 ? P * t : 0)], [0, (t) => (Math.abs(t) <= 1 ? (4 / 3) * (1 - t * t) ** 1.5 : 0)]], P / 2],
  ['円錐', 'x^2+y^2<=(1-z)^2, 0<=z<=1', 3, [[2, (t) => (t >= 0 && t <= 1 ? P * (1 - t) ** 2 : 0)]], P / 3],
  ['回転体', 'y^2+z^2<=sin(x)^2, 0<=x<=pi', 3.5, [[0, (t) => (t >= 0 && t <= P ? P * Math.sin(t) ** 2 : 0)]], P * P / 2],
  ['くさび', 'x^2+y^2<=1, 0<=z<=x', 3, [[0, (t) => (t >= 0 && t <= 1 ? 2 * t * Math.sqrt(1 - t * t) : 0)], [2, (t) => (t >= 0 && t <= 1 ? Math.acos(t) - t * Math.sqrt(1 - t * t) : 0)]], 2 / 3],
];
{
  let n = 0, rangeBad = 0, overEst = 0, statusBad = 0, maxRatio = 0, maxErr = 0, first = '', ms = 0;
  for (const [name, src, box, secs] of ANA) {
    const sol = RG.parseSolid(src);
    for (const [c, f] of secs) for (let k = 0; k <= (QUICK ? 10 : 40); k++) {
      const t = (name === '回転体' ? -0.3 : -1.25) + (name === '回転体' ? P + 0.6 : 2.5) * k / (QUICK ? 10 : 40) + 0.0031;
      const ex = f(t), t0 = Date.now(), r = RG.sectionArea(sol, c, t, { box }); ms += Date.now() - t0;
      n++;
      if (!(r.lo <= ex && ex <= r.hi)) { rangeBad++; if (!first) first = `${name} ${'xyz'[c]}=${t}：範囲 [${r.lo}, ${r.hi}]・真 ${ex}`; }
      if (r.status !== 'ok') { statusBad++; if (!first) first = `${name} ${'xyz'[c]}=${t}：${r.status}`; continue; }
      const e = Math.abs(r.value - ex); maxErr = Math.max(maxErr, e); maxRatio = Math.max(maxRatio, e / r.est);
      if (e > r.est) { overEst++; if (!first) first = `${name} ${'xyz'[c]}=${t}：誤差 ${e}・見積もり ${r.est}`; }
    }
  }
  ok(rangeBad === 0, `${n} 点で、方法 B の範囲が真の S(t) を含む（外 ${rangeBad}）${first}`);
  ok(overEst === 0 && statusBad === 0, `方法 A：真の誤差が見積もり以下（超えた ${overEst}・ok でない ${statusBad}）。真の誤差の最大 ${maxErr.toExponential(2)}・真/見積もりの最大 ${maxRatio.toExponential(2)}`);
  console.log(`  1つの S(t)：平均 ${(ms / n).toFixed(1)} ms`);
  for (const [name, src, box, secs, V] of ANA) {
    const t0 = Date.now(), r = RG.volume(RG.parseSolid(src), secs[0][0], { box }), dt = Date.now() - t0;
    ok(r.status === 'ok' && Math.abs(r.value - V) <= 1e-6 * V && r.lo <= V && V <= r.hi && !r.touches,
      `${name}の体積：数値 ${r.value}（真 ${V}、相対誤差 ${(Math.abs(r.value - V) / V).toExponential(1)}）・範囲 [${r.lo.toFixed(3)}, ${r.hi.toFixed(3)}]・${dt} ms`);
    if (Math.abs(r.value - V) > r.est) console.log(`  〔実験〕${name}の体積：真の誤差 ${Math.abs(r.value - V).toExponential(2)} が見積もり ${r.est.toExponential(2)} を超えた（画面には見積もりを出さない）`);
  }
  // 別の軸で積む体積（見積もりが真の誤差より小さくなる例。〔実験〕として値を残す）
  for (const [name, src, c, V] of [['くさび（z で積む）', ANA[5][1], 2, 2 / 3], ['放物面（x で積む）', ANA[2][1], 0, P / 2]]) {
    const r = RG.volume(RG.parseSolid(src), c, { box: 3 }), e = Math.abs(r.value - V);
    ok(r.status === 'ok' && e <= 1e-6 * V && r.lo <= V && V <= r.hi, `${name}の体積：数値 ${r.value}（真 ${V}、相対誤差 ${(e / V).toExponential(1)}）・範囲 [${r.lo.toFixed(3)}, ${r.hi.toFixed(3)}]`);
    console.log(`  〔実験〕${name}：真の誤差 ${e.toExponential(2)}・見積もり ${r.est.toExponential(2)}${e > r.est ? '（見積もりを超えた。画面には見積もりを出さない）' : ''}`);
  }
  // 回転体を範囲 3 で：x ≤ 3 で切り取られる → touches
  const rv = RG.volume(RG.parseSolid(ANA[4][1]), 0, { box: 3 });
  ok(rv.touches && Math.abs(rv.value - P * (1.5 - Math.sin(6) / 4)) < 1e-8, `回転体を範囲 3 で：体積 ${rv.value}（x ≤ 3 の部分 ${P * (1.5 - Math.sin(6) / 4)}）・端に触れると知らせる`);
}

// ---------------------------------------------------------------------------------------------
section('見落とし（試作で見つけた例）と、ほかの場合');
{
  const sm = RG.sectionArea(RG.parseSolid('(x-0.03)^2+(y-0.03)^2+(z-0.03)^2<=0.0004'), 2, 0.03), smEx = P * 0.0004;
  ok(sm.status === 'refined' && Math.abs(sm.value - smEx) <= sm.est + 1e-9 && sm.lo <= smEx && smEx <= sm.hi, `小さな球（半径 0.02）：${sm.status}・数値 ${sm.value}（真 ${smEx}）・範囲 [${sm.lo}, ${sm.hi}]`);
  const ring = RG.sectionArea(RG.parseSolid('x^2+y^2>=1, x^2+y^2<=1.0001, -1<=z<=1'), 2, 0), rgEx = P * 0.0001;
  ok(ring.status === 'range-only' && ring.value === null && ring.lo <= rgEx && rgEx <= ring.hi, `細い輪（幅 5e-5）：${ring.status}・範囲 [${ring.lo}, ${ring.hi}]（真 ${rgEx}）・見落とした点 ${ring.missed}`);
  // もっと細い輪（幅 5e-10）：方法 B の範囲は真の値を含む。方法 A の値は見落としを見つけられないことがある（〔制約〕を記録）
  const th = RG.sectionArea(RG.parseSolid('x^2+y^2>=1, x^2+y^2<=1.000000001, -1<=z<=1'), 2, 0), thEx = P * 1e-9;
  ok(th.lo <= thEx && thEx <= th.hi, `ごく細い輪（幅 5e-10）：範囲 [${th.lo}, ${th.hi}] は真の値 ${thEx.toExponential(2)} を含む（状態 ${th.status}・数値 ${th.value}）`);
  console.log(`  〔制約〕ごく細い輪：状態 ${th.status}、数値 ${th.value}（真 ${thEx.toExponential(2)}）。見落としの点が無いときは「ok」のまま。保証は範囲だけ`);
  const em = RG.sectionArea(RG.parseSolid('x^2+y^2+z^2<=-1'), 2, 0), out = RG.sectionArea(RG.parseSolid('x>=5'), 2, 0);
  ok(em.value === 0 && em.lo === 0 && em.hi === 0 && !em.touches && out.value === 0 && out.hi === 0, '空の立体・範囲の外の立体：0・範囲 [0, 0]');
  const ev = RG.volume(RG.parseSolid('x^2+y^2+z^2<=-1'), 2);
  ok(ev.value === 0 && ev.hi === 0, '空の立体の体積：0');
  // 同じ入力で同じ結果
  const s = RG.parseSolid('x^2+y^2<=1, 0<=z<=x'), a1 = RG.sectionArea(s, 2, 0.4), a2 = RG.sectionArea(RG.parseSolid('x^2+y^2<=1, 0<=z<=x'), 2, 0.4);
  ok(JSON.stringify(a1) === JSON.stringify(a2), '同じ入力で同じ結果');
}

// ---------------------------------------------------------------------------------------------
section('立体の大きさ（solidBounds）と断面の輪郭（contours）');
{
  const b = RG.solidBounds(RG.parseSolid('x^2+y^2+z^2<=1'), { box: 3 });
  const inBB = b.bb && b.bb.every(([lo, hi]) => lo <= -1 && hi >= 1 && lo >= -1.2 && hi <= 1.2);
  ok(inBB && !b.touches, `球の箱：${JSON.stringify(b.bb && b.bb.map(([a, c]) => [+a.toFixed(3), +c.toFixed(3)]))}（[-1, 1] を含み、少し広いだけ）・端に触れない`);
  const bw = RG.solidBounds(RG.parseSolid('x^2+y^2<=1, 0<=z<=x'), { box: 3 });
  ok(bw.bb && bw.bb[0][0] <= 0 && bw.bb[0][0] >= -0.2 && bw.bb[2][0] <= 0 && bw.bb[2][1] >= 1, `くさびの箱：x は 0 付近から、z は [0, 1] を含む`);
  const be = RG.solidBounds(RG.parseSolid('x^2+y^2+z^2<=-1'), { box: 3 });
  ok(be.bb === null && !be.touches, '空の立体：箱なし');
  const bt = RG.solidBounds(RG.parseSolid('x^2+y^2<=1'), { box: 2 });
  ok(bt.bb && bt.touches, '上下に限りのない円柱：範囲の端に触れると知らせる');
  // 輪郭：z = 0 の球の断面は単位円 1 本。折れ線の面積（靴ひも公式）は π に近い
  const area = (L) => { let a = 0; for (let i = 0; i < L.length; i++) { const [x1, y1] = L[i], [x2, y2] = L[(i + 1) % L.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a) / 2; };
  const c1 = RG.contours(RG.parseSolid('x^2+y^2+z^2<=1'), 2, 0, [-1.5, 1.5], [-1.5, 1.5]);
  ok(c1.loops.length === 1 && Math.abs(area(c1.loops[0]) - P) < 0.01, `球 z = 0：輪 ${c1.loops.length} 本・面積 ${area(c1.loops[0] || []).toFixed(4)}（π との差 0.01 未満）`);
  const c2 = RG.contours(RG.parseSolid('x^2+y^2>=0.25, x^2+y^2<=1, -1<=z<=1'), 2, 0, [-1.5, 1.5], [-1.5, 1.5]);
  const a2 = c2.loops.map(area).sort((p, q) => q - p);
  ok(c2.loops.length === 2 && Math.abs(a2[0] - a2[1] - 0.75 * P) < 0.02, `穴あき円 z = 0：輪 ${c2.loops.length} 本・外 − 内 ${(a2[0] - a2[1]).toFixed(4)}（0.75π との差 0.02 未満）`);
  const c3 = RG.contours(RG.parseSolid('x^2+y^2+z^2<=1'), 2, 1.5, [-1.5, 1.5], [-1.5, 1.5]);
  ok(c3.loops.length === 0, '球 z = 1.5：輪なし');
}

console.log(`solid_region: ${pass} OK, ${fail} FAIL（${((Date.now() - T0) / 1000).toFixed(1)}秒）`);
process.exit(fail ? 1 : 0);
