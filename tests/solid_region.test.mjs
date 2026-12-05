// 空間の断面：不等式で表す立体の数値の S(t)・体積（js/solid/ineq.js）
//   node tests/solid_region.test.mjs [--quick] [--verbose]
// 照合の相手：手で求めた式。多面体（立方体・直方体・三角柱を不等式で書いたもの。S(t) は区間ごとに定数か1次式）と、
//   曲面の立体（球・2つの円柱・放物面・円錐・回転体・くさび）。v0.49.0 までは多面体の相手に P1 の厳密な計算（profile.js）を使っていたが、
//   固定の立体をやめたので（v0.50.0）、同じ値を手で書いた式に置き換えた。
// 確かめること：方法 B の範囲が真の値を含む（どの例でも）、方法 A の真の誤差が見積もり以下、試作で見つかった見落とし（小さな球・細い輪）と
//   範囲の端での切り取りを見つけられる、読み込みの誤りの文、区間演算が点の値を含む（乱数）、同じ入力で同じ結果
import * as RG from '../js/solid/ineq.js';
import { parse, compile } from '../js/parser.js';

const QUICK = process.argv.includes('--quick'), VERBOSE = process.argv.includes('--verbose');
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('— ' + t);
const P = Math.PI;
// 決まった種の乱数（mulberry32）
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ---------------------------------------------------------------------------------------------
section('読み込み（parseSolid）');
{
  const good = [['x^2+y^2+z^2<=1', 1], ['x^2+y^2<=1, 0<=z<=x', 3], ['0<=x<=1, 0<=y<=1, 0<=z<=1', 6], ['y^2+z^2<=sin(x)^2, 0<=x<=pi', 3], ['sqrt(x^2+y^2)<=1-z, z>=0', 2], ['abs(x)+abs(y)+abs(z)<=1', 1], ['exp(z)<=2+x', 1], ['x^2+y^2 ≤ 1, z ≥ 0, z ≤ 1', 3]];
  for (const [src, n] of good) { const r = RG.parseSolid(src); ok(r.ok && r.conds.length === n, `「${src}」：条件 ${r.ok ? r.conds.length : r.error}`); }
  const bad = [
    ['', '条件を入れてください'], ['x^2+y^2=1', '「=」は使えません（立体は不等式で表します）'], ['x+a<=1', '文字の定数「a」の値がありません'], ['x+t<=1', '「t」は使えません（t は断面の位置に使います。ほかの文字にしてください）'], ['x<=a+b+c+d', '文字の定数は 3 つまでです（「a・b・c・d」）'],
    ['log(x)<=1', '関数「log」はまだ使えません（使えるのは sqrt・abs・sin・cos・exp）'], ['x<=1, y<=1, z<=1, x>=0, y>=0', '条件は 4 つまでです（カンマで区切った数）'],
    ['x^0.5<=1', '累乗の指数は 0〜64 の整数にしてください（平方根は sqrt）'], ['x+y', '「x+y」に不等号がありません'], ['0<=x<=y<=1', '「0<=x<=y<=1」は不等号が多すぎます（a ≤ b ≤ c まで）'], ['x<=', '「x<=」の不等号の両側に式が必要です'],
  ];
  for (const [src, msg] of bad) { const r = RG.parseSolid(src); ok(!r.ok && r.error === msg, `「${src}」→「${r.error}」`); }
}

// ---------------------------------------------------------------------------------------------
section('区間演算が点の値を含む（乱数。式 × 箱 × 点）');
{
  const R = rng(31);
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
// 多面体を不等式で書いたもの。S(t) は手で求めた式：[a, b] の中は f(t)、外は 0（端の点では、立体は閉じているので面の面積）
//   立方体 [0,1]³：どの軸も 1。直方体 [0,2]×[0,3]×[0,4]：x 12・y 8・z 6。
//   三角柱 x ≥ 0, y ≥ 0, x + y ≤ 2, 0 ≤ z ≤ 2：z = t は直角二等辺三角形で 2、x = t は y ∈ [0, 2−t]・z ∈ [0, 2] の長方形で 2(2−t)（y も同じ）
const POLY = [
  ['立方体', '0<=x<=1, 0<=y<=1, 0<=z<=1', 3, [[0, 1, () => 1], [0, 1, () => 1], [0, 1, () => 1]], 1],
  ['直方体', '0<=x<=2, 0<=y<=3, 0<=z<=4', 4.5, [[0, 2, () => 12], [0, 3, () => 8], [0, 4, () => 6]], 24],
  ['三角柱', 'x>=0, y>=0, x+y<=2, 0<=z<=2', 3, [[0, 2, (t) => 2 * (2 - t)], [0, 2, (t) => 2 * (2 - t)], [0, 2, () => 2]], 4],
];
section('多面体を不等式で書いたもの：手で求めた S(t)・体積と照合');
{
  let n = 0, rangeBad = 0, errBad = 0, overEst = 0, maxErr = 0, statusBad = 0, first = '';
  for (const [name, src, box, prof] of POLY) {
    const sol = RG.parseSolid(src);
    for (let c = 0; c < 3; c++) {
      const [lo, hi, f] = prof[c];
      const ks = []; for (let k = Math.round((lo - 0.3) * 100); k <= Math.round((hi + 0.3) * 100); k += QUICK ? 37 : 13) ks.push(k);
      ks.push(lo * 100, hi * 100);
      for (const k of ks) {
        const t = k / 100, ex = t >= lo && t <= hi ? f(t) : 0;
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
  for (const [name, src, box, , V] of POLY) {
    const sol = RG.parseSolid(src);
    const r = RG.volume(sol, 2, { box });
    ok(r.status === 'ok' && Math.abs(r.value - V) <= 1e-6 * V && r.lo <= V && V <= r.hi && !r.touches, `${name}の体積：数値 ${r.value}（厳密 ${V}、相対誤差 ${(Math.abs(r.value - V) / V).toExponential(1)}）・範囲 [${r.lo.toFixed(3)}, ${r.hi.toFixed(3)}]`);
    if (Math.abs(r.value - V) > r.est) console.log(`  〔実験〕${name}の体積：真の誤差 ${Math.abs(r.value - V).toExponential(2)} が見積もり ${r.est.toExponential(2)} を超えた（画面には見積もりを出さない）`);
  }
  // 範囲の端で切り取られる：直方体（z ≤ 4）を範囲 3 で計算すると、z ≤ 3 の部分（体積 18）になり、touches で知らせる
  const cut = RG.volume(RG.parseSolid(POLY[1][1]), 2, { box: 3 });
  ok(cut.touches && Math.abs(cut.value - 18) < 1e-9, `直方体を範囲 3 で：体積 ${cut.value}（範囲の中の部分 18）・端に触れる ${cut.touches}`);
  const cs = RG.sectionArea(RG.parseSolid(POLY[1][1]), 0, 1, { box: 3 });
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
  // v0.57.0（P4b-1）：見落としの確かめにも probe を使うようにして、どちらも 1 回目で「ok」（前は小さな球が refined、細い輪が range-only）
  ok(sm.status === 'ok' && Math.abs(sm.value - smEx) <= sm.est + 1e-9 && sm.lo <= smEx && smEx <= sm.hi, `小さな球（半径 0.02）：${sm.status}・数値 ${sm.value}（真 ${smEx}）・範囲 [${sm.lo}, ${sm.hi}]`);
  const ring = RG.sectionArea(RG.parseSolid('x^2+y^2>=1, x^2+y^2<=1.0001, -1<=z<=1'), 2, 0), rgEx = P * 0.0001;
  ok(ring.status === 'ok' && Math.abs(ring.value - rgEx) <= ring.est + 1e-12 && ring.lo <= rgEx && rgEx <= ring.hi && ring.missed === 0, `細い輪（幅 5e-5）：${ring.status}・数値 ${ring.value}（真 ${rgEx}・誤差の見積もり ${ring.est}）・範囲 [${ring.lo}, ${ring.hi}]・見落とした点 ${ring.missed}`);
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
  const inBB = b.bb && b.bb.every(([lo, hi]) => lo <= -1 && hi >= 1 && lo >= -1.001 && hi <= 1.001);
  ok(inBB && !b.touches, `球の箱：${JSON.stringify(b.bb && b.bb.map(([a, c]) => [+a.toFixed(5), +c.toFixed(5)]))}（[-1, 1] を含み、外へ 0.001 以内）・端に触れない`);
  // 面ごとに詰める（v0.50.0）：外側の箱のまま、範囲の 1/1000 程度まで
  for (const [src, box, want] of [['0<=x<=1, 0<=y<=1, 0<=z<=1', 3, [[0, 1], [0, 1], [0, 1]]], ['(x-0.03)^2+(y-0.03)^2+(z-0.03)^2<=0.0004', 3, [[0.01, 0.05], [0.01, 0.05], [0.01, 0.05]]], ['y^2+z^2<=sin(x)^2, 0<=x<=pi', 4, [[0, P], [-1, 1], [-1, 1]]], ['x^2+y^2+z^2<=1', 20, [[-1, 1], [-1, 1], [-1, 1]]]]) {
    const t0 = Date.now(), r = RG.solidBounds(RG.parseSolid(src), { box }), dt = Date.now() - t0, tol = 2 * box / 2 ** 15;
    const good = r.bb && r.bb.every(([lo, hi], k) => lo <= want[k][0] && hi >= want[k][1] && want[k][0] - lo <= tol && hi - want[k][1] <= tol);
    ok(good && !r.touches, `「${src}」範囲 ${box} の箱 ${JSON.stringify(r.bb && r.bb.map(([a, c]) => [+a.toFixed(5), +c.toFixed(5)]))}：真の箱を含み、外へ ${tol.toExponential(1)} 以内・${dt} ms`);
  }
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

// ---------------------------------------------------------------------------------------------
section('体積の積分（v0.51.0）：Gauss–Kronrod 15 点・典型例 11 個 × 3 軸・形の変わり目の安全弁');
{
  // 節点と重み：K15 は 22 次まで、G7 は 13 次まで厳密（[−1, 1] の x^k）
  const { XGK, WGK, WG7 } = RG.GK15;
  let kOk = true, gOk = true;
  for (let k = 0; k <= 22; k++) {
    const ex = k % 2 ? 0 : 2 / (k + 1), f = (y) => y ** k;
    let K = WGK[7] * f(0), G = WG7[3] * f(0);
    for (let i = 0; i < 7; i++) { const s2 = f(XGK[i]) + f(-XGK[i]); K += WGK[i] * s2; if (i % 2 === 1) G += WG7[(i - 1) / 2] * s2; }
    if (Math.abs(K - ex) > 1e-15) kOk = false;
    if (k <= 13 && Math.abs(G - ex) > 1e-15) gOk = false;
  }
  ok(kOk && gOk, 'Gauss–Kronrod 15 点は 22 次まで、7 点の Gauss は 13 次まで厳密');
  // 典型例：全軸で相対誤差 1e-6 以内・範囲が真の値を含む・時間（参考）
  const { PRESETS } = await import('../js/solid/presets.js');
  ok(PRESETS.length === 11 && new Set(PRESETS.map(p => p.id)).size === 11 && PRESETS.every(p => RG.parseSolid(p.src).ok && 'xyz'.includes(p.axis)), '典型例は 11 個（名前は重ならない、式が読める、軸は x・y・z）');
  let worst = 0, slow = 0, bad = [];
  for (const p of PRESETS) {
    const sol = RG.parseSolid(p.src), V = p.volume.value;
    for (let c = 0; c < 3; c++) {
      if (QUICK && 'xyz'[c] !== p.axis) continue;
      const t0 = Date.now(), r = RG.volume(sol, c, { box: p.box }), dt = Date.now() - t0;
      const e = r.value === null ? Infinity : Math.abs(r.value - V) / V;
      worst = Math.max(worst, e); slow = Math.max(slow, dt);
      if (!(e <= 1e-6 && r.lo <= V && V <= r.hi && !r.touches && r.status === 'ok')) bad.push(`${p.id} ${'xyz'[c]}：相対誤差 ${e.toExponential(1)}・範囲 [${r.lo}, ${r.hi}]・端 ${r.touches}`);
      if (VERBOSE) console.log(`    ${p.id} ${'xyz'[c]}：相対誤差 ${e.toExponential(1)}・${dt} ms・S ${r.evals}+${r.keyEvals}・切る所 ${r.cuts}`);
    }
  }
  ok(bad.length === 0, `典型例 11 個 × ${QUICK ? '1' : '3'} 軸：相対誤差 1e-6 以内・範囲が真の値を含む・端に触れない（最大の相対誤差 ${worst.toExponential(1)}）${bad.join('｜')}`);
  console.log(`  〔実験〕典型例の体積の計算時間：1つの軸で最大 ${(slow / 1000).toFixed(1)} 秒（この機械の node）`);
  // 形の変わり目で切る：3つの円柱の z は t = ±1/√2 と 0 の近く（細い部分が判定の幅を出入りする所。1つにまとめる）
  const c3 = RG.volume(RG.parseSolid(PRESETS[2].src), 2, { box: 3 });
  ok(!c3.kinkFallback && c3.cuts === 5, `3つの円柱 z：切る所 ${c3.cuts}（立体の両端 2 ＋ 変わり目 ±1/√2 と 0 の近く 3）・安全弁は働かない`);
  // 安全弁：変わり目を探す回数・切る数の上限を 0 にすると、切らずに二分だけで積む（それでも 1e-6 以内）
  for (const o of [{ kinkEvals: 0 }, { kinkMax: 0 }]) {
    const t0 = Date.now(), r = RG.volume(RG.parseSolid(PRESETS[2].src), 2, { box: 3, ...o }), dt = Date.now() - t0, V = PRESETS[2].volume.value;
    ok(r.kinkFallback && Math.abs(r.value - V) / V <= 1e-6 && r.lo <= V && V <= r.hi, `安全弁 ${JSON.stringify(o)}：切らずに積む・相対誤差 ${(Math.abs(r.value - V) / V).toExponential(1)}・${dt} ms`);
  }
  // 薄い断面が多い立体（z ≤ sin(8x)：sin = −1 の近くで断面がとても薄い）。値は 1e-6 を超えることがある（〔制約〕）が、
  //   見積もりは真の誤差より大きく、範囲は真の値を含む
  if (!QUICK) {
    const A = (s) => Math.PI - Math.acos(s) + s * Math.sqrt(1 - s * s);
    let V = 0; const N = 400000; for (let i = 0; i < N; i++) { const t = -1 + 2 * (i + 0.5) / N; V += A(Math.sin(8 * t)) * 2 / N; }
    const t0 = Date.now(), r = RG.volume(RG.parseSolid('y^2+z^2<=1, z<=sin(8*x), -1<=x<=1'), 0, { box: 3 }), dt = Date.now() - t0, e = Math.abs(r.value - V);
    ok(e <= r.est && r.lo <= V && V <= r.hi, `z ≤ sin(8x)：相対誤差 ${(e / V).toExponential(1)}・見積もり ${(r.est / V).toExponential(1)}（見積もりのほうが大きい）・範囲が真の値を含む・${(dt / 1000).toFixed(1)} 秒`);
  }
}

// ---------------------------------------------------------------------------------------------
section('体積の計算の上限（安全弁・v0.52.0）');
{
  // 回数の上限：球で 10 回にすると、値は出さずに範囲だけ（reason 'budget'）。範囲は真の値を含む
  const V = 4 * P / 3, r = RG.volume(RG.parseSolid('x^2+y^2+z^2<=1'), 2, { box: 3, maxEvals: 10 });
  ok(r.status === 'range-only' && r.reason === 'budget' && r.value === null && r.lo <= V && V <= r.hi && r.evals + r.keyEvals <= 10, `回数の上限 10：範囲だけ ${r.lo.toFixed(3)}〜${r.hi.toFixed(3)}（真 ${V.toFixed(3)}）・S を求めた回数 ${r.evals + r.keyEvals}`);
  // 時間の上限：5 秒で止まり、範囲は答えを含む。v0.54.0 で III-INT-343 は 4〜6 秒で求まるようになったので、まだ 20 秒ほどかかる
  //   III-INT-567 の立体に替えた（CI の速い機械で 343 が上限の前に終わり、このテストが落ちた）
  const V3 = 472 / 3, t0 = Date.now();
  const r3 = RG.volume(RG.parseSolid('1<=abs(abs(x)-1)+abs(abs(y)-1)+abs(abs(z)-1)<=3'), 2, { box: 5, maxMs: 5000 }), dt = Date.now() - t0;
  ok(r3.status === 'range-only' && r3.reason === 'budget' && r3.lo <= V3 && V3 <= r3.hi && dt < 25000, `時間の上限 5 秒（III-INT-567）：${(dt / 1000).toFixed(1)} 秒で止まる・範囲 ${r3.lo.toFixed(3)}〜${r3.hi.toFixed(3)} が答え ${V3.toFixed(4)} を含む`);
  // 終わる時刻を渡す（Worker の使い方）：もう過ぎていれば、すぐに範囲だけ
  const r4 = RG.volume(RG.parseSolid('x^2+y^2+z^2<=1'), 0, { box: 3, deadline: 0 });
  ok(r4.status === 'range-only' && r4.reason === 'budget' && r4.lo <= V && V <= r4.hi, '終わる時刻が過ぎていれば、すぐに範囲だけ');
  // ふつうの立体は上限に届かない（既定：3000 回・90 秒）
  const r5 = RG.volume(RG.parseSolid('x^2+y^2+z^2<=1'), 2, { box: 3 });
  ok(r5.status === 'ok' && r5.reason === null && r5.evals + r5.keyEvals < 3000, `既定の上限ではふつうに終わる（S を求めた回数 ${r5.evals + r5.keyEvals}）`);
}

// ---------------------------------------------------------------------------------------------
section('P3c-1：細い断面・立体を囲む箱・計算の途中の時間（v0.53.0）');
{
  // 細い輪（III-INT-188 の立体、端の近く）：x²+(ρ−1/√3)² ≤ 4/3 の x = t の断面は、1 < |t| ≤ 2/√3 で幅の細い輪（面積 4π c √(4/3 − t²)）。
  //   v0.52.0 までは標本の間に入って見落とし、x = −1.1547 で 35% 小さかった（見積もりは 3e-7 で、見落としに気づけなかった）
  const sol = RG.parseSolid('x^2+(sqrt(y^2+z^2)-1/sqrt(3))^2<=4/3'), c = 1 / Math.sqrt(3);
  const ex = (x) => { const w = Math.sqrt(4 / 3 - x * x); return Math.abs(x) > 1 ? 4 * P * c * w : P * (c + w) ** 2; };
  const sb = RG.solidBounds(sol, { box: 3 });
  const win = [1, 2].map(i => { const [a, b] = sb.bb[i], m = 0.02 * (b - a) + 1e-6; return [Math.max(-3, a - m), Math.min(3, b + m)]; });
  let worst = 0;
  for (const x of [-1.1547, -1.1545, -1.154, -1.15, -1.12, -0.5]) {
    const pb = RG.areaBounds(sol, 0, [x, x], { box: 3, depth: 7, probes: true });
    const r = RG.areaValue(sol, 0, x, { box: 3, NV: 40, NU: 40, cells: pb.leaves, win });
    worst = Math.max(worst, Math.abs(r.value - ex(x)) / ex(x));
  }
  ok(worst < 1e-9, `細い輪の断面（III-INT-188、x = −1.1547 など 6 か所）：最大の相対誤差 ${worst.toExponential(1)}`);
  // 回転放物面 x²+y² ≤ z ≤ 1 を x 軸で切る：端の近くの細い断面を見落として、v0.52.0 では体積が 3.3e-7 小さかった
  const rp = RG.volume(RG.parseSolid('x^2+y^2<=z<=1'), 0, { box: 3 }), ep = Math.abs(rp.value - P / 2) / (P / 2);
  ok(ep < 1e-9 && rp.status === 'ok', `回転放物面（x 軸）：相対誤差 ${ep.toExponential(1)}`);
  // 立体を囲む箱（III-INT-032 の立体）：深さ優先の上限を超える面は最良優先で。外側の箱（x：[0, 2]、y・z：最大の半径 32/27 を含む）で、
  //   幅の余りは小さい。v0.52.0 では 1 つの面に 40 秒以上かかった
  const t1 = Date.now(), b2 = RG.solidBounds(RG.parseSolid('y^2+z^2<=(x*(x-2)^2)^2, 0<=x<=2'), { box: 3 }).bb, d1 = Date.now() - t1, R = 32 / 27;
  const outer = b2[0][0] <= 0 && b2[0][1] >= 2 && [1, 2].every(k => b2[k][0] <= -R && b2[k][1] >= R);
  const tight = b2[0][1] - b2[0][0] < 2.01 && [1, 2].every(k => b2[k][1] - b2[k][0] < 2 * R + 0.02);
  ok(outer && tight && d1 < 30000, `立体を囲む箱（III-INT-032）：外側の箱で余りが小さい（${JSON.stringify(b2.map(a => a.map(v => +v.toFixed(4))))}）・${(d1 / 1000).toFixed(1)} 秒`);
  // 計算の途中の時間：上限 2 秒を超えるのは 1 秒まで（v0.52.0 では III-INT-535 で上限 90 秒に 227 秒かかった）。v0.54.0 で 535 は
  //   2〜3 秒で求まるので、まだ 20 秒ほどかかる III-INT-567 の立体に替えた（CI で 535 が上限の前に終わり、このテストが落ちた）
  const V5 = 472 / 3, t2 = Date.now(), r5 = RG.volume(RG.parseSolid('1<=abs(abs(x)-1)+abs(abs(y)-1)+abs(abs(z)-1)<=3'), 2, { box: 5, maxMs: 2000 }), d2 = Date.now() - t2;
  ok(r5.status === 'range-only' && r5.reason === 'budget' && r5.lo <= V5 && V5 <= r5.hi && d2 < 3000, `時間の上限 2 秒（III-INT-567）：${(d2 / 1000).toFixed(2)} 秒で止まる（超えるのは 1 秒まで）・範囲が答えを含む`);
  // 断面積に終わる時刻を渡す（Worker の点の計算）：過ぎたら値は出さず、方法 B の範囲だけ
  //   （v0.54.0：1 回の断面積が速くなった 535 の代わりに、1 回 50 ms ほどかかる 567 の立体で、時刻は 5 ms 後に）
  const t3 = Date.now(), s3 = RG.sectionArea(RG.parseSolid('1<=abs(abs(x)-1)+abs(abs(y)-1)+abs(abs(z)-1)<=3'), 2, -2.97, { box: 5, deadline: performance.now() + 5 }), d3 = Date.now() - t3;
  ok(s3.status === 'range-only' && s3.reason === 'budget' && s3.value === null && s3.lo < s3.hi && d3 < 1005, `断面積の終わる時刻（5 ms）：${d3} ms で範囲だけ`);
  ok(RG.sectionArea(RG.parseSolid('x^2+y^2+z^2<=1'), 2, 0, { box: 3, deadline: performance.now() + 60000 }).status === 'ok', '時刻に余裕があれば、断面積はふつうに求める');
}

// ---------------------------------------------------------------------------------------------
section('P3c-2：線の上の細い欠片・頂点の近く・abs の折れ目・形の判定・間の空の部分（v0.54.0）');
{
  // 体積と同じ断面の求め方（窓は立体を囲む箱を少し広げたもの・方法 B の区画を足す）
  const S = (sol, c, t, box) => {
    const sb = RG.solidBounds(sol, { box });
    const win = [0, 1, 2].filter(i => i !== c).map(i => { const [a, b] = sb.bb[i], m = 0.02 * (b - a) + 1e-6; return [Math.max(-box, a - m), Math.min(box, b + m)]; });
    const pb = RG.areaBounds(sol, c, [t, t], { box, depth: 7, probes: true });
    return RG.areaValue(sol, c, t, { box, NV: 40, NU: 40, cells: pb.leaves, win });
  };
  // (A) 細い輪（III-INT-033、x = 3.1e-4 で幅 3e-4）：v0.53.1 は区間演算で探す回数の上限を使い切り、真の値の 38% しか出なかった
  { const sol = RG.parseSolid('1<=y^2+z^2<=(1+sin(x))^2, 0<=x<=pi'), x = 3.1353e-4, ex = P * ((1 + Math.sin(x)) ** 2 - 1), r = S(sol, 0, x, 4);
    ok(Math.abs(r.value - ex) / ex < 1e-9, `細い輪（III-INT-033、x = 3.1e-4）：相対誤差 ${(Math.abs(r.value - ex) / ex).toExponential(1)}`); }
  // (B) 頂点の近く（III-INT-343、z = 0.0016）：正方形の辺と単位円の 2 つの交点が u の格子の同じすき間に入る。v0.53.1 は 5 つの部分しか
  //   見つけられず、誤差 1.8e-4（見積もりは 2e-12 で気づけなかった）
  { const sol = RG.parseSolid('z>=0, abs(x)+abs(y)<=sqrt(2)*(1-z/2), x^2+y^2>=1'), z = 0.001643488, a = Math.SQRT2 * (1 - z / 2), d = a / Math.SQRT2;
    const ex = 2 * a * a - (P - 4 * (Math.acos(d) - d * Math.sqrt(1 - d * d))), r = S(sol, 2, z, 3);
    ok(Math.abs(r.value - ex) / ex < 1e-9 && r.pieces >= 9, `頂点の近く（III-INT-343、z = 0.0016）：相対誤差 ${(Math.abs(r.value - ex) / ex).toExponential(1)}・部分 ${r.pieces}`); }
  // (D) abs の折れ目（III-INT-567、z = −2.97）：断面の正確な面積 4(D(3 − w) − D(1 − w))、w = ||z| − 1|
  { const D = (r) => (r <= 0 ? 0 : 2 * r * r - 2 * Math.max(0, r - 1) ** 2 + Math.max(0, r - 2) ** 2 / 2), z = -2.97, w = Math.abs(Math.abs(z) - 1);
    const ex = 4 * (D(3 - w) - D(1 - w)), r = S(RG.parseSolid('1<=abs(abs(x)-1)+abs(abs(y)-1)+abs(abs(z)-1)<=3'), 2, z, 5);
    ok(Math.abs(r.value - ex) / ex < 1e-12, `abs の折れ目（III-INT-567、z = −2.97）：相対誤差 ${(Math.abs(r.value - ex) / ex).toExponential(1)}（v0.53.1 は 8e-9 ほど）`); }
  // (C) 形だけを求める計算（III-INT-535 の下端の近く）：v0.53.1 は変わり目の二分が止まらず、1 回に 20 秒かかった
  { const sol = RG.parseSolid('sqrt(x^2+y^2)+abs(z-y)<=1'), t0 = Date.now();
    const sb = RG.solidBounds(sol, { box: 3 }), win = [0, 1].map(i => { const [a, b] = sb.bb[i], m = 0.02 * (b - a) + 1e-6; return [Math.max(-3, a - m), Math.min(3, b + m)]; });
    const pb = RG.areaBounds(sol, 2, [-0.9999999999958, -0.9999999999958], { box: 3, depth: 7, probes: true });
    const r = RG.areaValue(sol, 2, -0.9999999999958, { box: 3, NV: 40, NU: 40, cells: pb.leaves, win, shapeOnly: true, extraU: pb.candU }), dt = Date.now() - t0;
    ok(dt < 5000, `形だけの計算（III-INT-535、z = −1 + 4e-12）：${(dt / 1000).toFixed(2)} 秒・部分 ${r.pieces}`); }
  // (E) 間の空の部分も形に入れる（III-INT-343 を x 軸で）：|x| < 1 の断面は円柱の帯で 2 つに分かれ、|x| > 1 では 1 つ。v0.53.1 は同じ形と
  //   みなして x = ±1 の折れ目（S は √ の形）で切らず、相対誤差 2.7e-4 で「ok」になった
  { const V = 8 / 3 + 8 * Math.SQRT2 / 3 - 2 * P, r = RG.volume(RG.parseSolid('z>=0, abs(x)+abs(y)<=sqrt(2)*(1-z/2), x^2+y^2>=1'), 0, { box: 3 }), e = Math.abs(r.value - V) / V;
    ok(r.status === 'ok' && e < 1e-9, `間の空の部分（III-INT-343 を x 軸で）：相対誤差 ${e.toExponential(1)}`); }
}

// ---------------------------------------------------------------------------------------------
section('P4a：文字の定数（v0.55.0）');
{
  ok(JSON.stringify(RG.paramNames('x^2+y^2<=r^2, 0<=z<=h')) === '{"names":["h","r"],"error":null}', '文字の定数をアルファベット順に（h・r）');
  ok(RG.paramNames('x^2+y^2+z^2<=1').names.length === 0 && RG.paramNames('x^2<=pi*y').names.length === 0, '文字の無い式・π は定数ではない');
  ok(RG.PARAM_LETTERS === 'abcdfghijklmnopqrsuvw' && !RG.PARAM_LETTERS.includes('e') && !RG.PARAM_LETTERS.includes('t') && RG.MAX_PARAMS === 3, '使える文字は a〜w（e・t を除く）・3 つまで');
  ok(RG.paramNames('x<=e*a').names.join() === 'a' && RG.parseSolid('x^2+y^2<=e', {}).ok, 'e はネイピア数として読む（文字の定数ではない）');
  ok(RG.parseSolid('x^2+y^2<=r^2', { h: 1 }).error === '文字の定数「r」の値がありません' && RG.parseSolid('x^2+y^2<=r^2', { r: NaN }).ok === false, '値の無い文字・数でない値は断る');
  // 置き換えた式と、数を書き込んだ式で、断面積・体積・立体を囲む箱が同じ（ビットまで）
  for (const [src, pv, lit] of [['x^2+y^2<=r^2, 0<=z<=h', { r: 0.7, h: 1.3 }, 'x^2+y^2<=0.7^2, 0<=z<=1.3'],
    ['y^2+z^2<=x*exp(-2*x), a<=x<=a+1', { a: 0.16 }, 'y^2+z^2<=x*exp(-2*x), 0.16<=x<=0.16+1'],
    ['x^2+y^2+z^2<=a^2, x^2+z^2>=b^2+y^2', { a: 2, b: -1 }, 'x^2+y^2+z^2<=2^2, x^2+z^2>=(-1)^2+y^2']]) {
    const s1 = RG.parseSolid(src, pv), s2 = RG.parseSolid(lit);
    const v1 = RG.volume(s1, 2, { box: 3 }), v2 = RG.volume(s2, 2, { box: 3 });
    const b1 = JSON.stringify(RG.solidBounds(s1, { box: 3 })), b2 = JSON.stringify(RG.solidBounds(s2, { box: 3 }));
    ok(s1.ok && v1.value === v2.value && v1.lo === v2.lo && v1.hi === v2.hi && b1 === b2 && Object.keys(pv).every(k => s1.params[k] === pv[k]) && Object.keys(s1.params).length === Object.keys(pv).length, `${src}（${JSON.stringify(pv)}）：数を書き込んだ式と体積・範囲・箱が同じ（${v1.value}）`);
  }
  // 粗い箱（動かしている間）：詰めた箱を含む外側の箱
  for (const src of ['x^2+y^2<=1, 0<=z<=x', 'y^2+z^2<=(x*(x-2)^2)^2, 0<=x<=2', '1<=abs(abs(x)-1)+abs(abs(y)-1)+abs(abs(z)-1)<=3']) {
    const sol = RG.parseSolid(src), box = 5, c = RG.solidBounds(sol, { box, coarse: true }), f = RG.solidBounds(sol, { box });
    ok(c.coarse && c.bb.every(([a, b], k) => a <= f.bb[k][0] && f.bb[k][1] <= b), `粗い箱は詰めた箱を含む：${src}`);
  }
}

// ---------------------------------------------------------------------------------------------
section('P4b-1：斜めの平面（v0.57.0）');
{
  const s3 = Math.sqrt(3);
  ok(JSON.stringify(RG.tiltNormal([1, 2, 2])) === '[1,2,2]' && RG.tiltNormal([0, 0, 0]) === null && RG.tiltNormal([1, 1]) === null && RG.tiltNormal([1.5, 0, 0]) === null && RG.tiltNormal([10, 0, 0]) === null && RG.tiltNormal(['1', '-1', '0']).join() === '1,-1,0', '法線：−9〜9 の整数 3 つ（全部 0・小数・範囲の外・2 つは断る）');
  let orth = true;
  for (const n of [[1, 1, 1], [1, 1, 0], [1, 2, 2], [0, 0, 1], [0, 0, -1], [-3, 5, 9], [1, 0, 0]]) {
    const F = RG.tiltFrame(n), d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], [U, V, N] = F.E;
    if (!([d(U, U), d(V, V), d(N, N)].every(x => Math.abs(x - 1) < 1e-15) && [d(U, V), d(U, N), d(V, N)].every(x => Math.abs(x) < 1e-15) && N.every((x, k) => Math.abs(x - n[k] / Math.hypot(...n)) < 1e-15))) orth = false;
    // 右手系（U × V = n̂）
    const cr = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
    if (!cr.every((x, k) => Math.abs(x - N[k]) < 1e-15)) orth = false;
  }
  ok(orth, 'U・V・n̂ は正規直交で右手系、n̂ は法線の向き（7 通り）');
  ok(RG.tiltBox(3) === 5.301 && RG.tiltBox(1) >= Math.sqrt(3) * 1.02, `計算の範囲は √3·B·1.02 を切り上げ（B = 3 → ${RG.tiltBox(3)}）`);
  // 球：どの向きでも S(t) = π(1 − t²)。値は真の値に近く、範囲は真の値を含む
  const ball = RG.parseSolid('x^2+y^2+z^2<=1');
  for (const n of [[1, 1, 1], [1, 2, 2], [1, 1, 0]]) {
    const ts = RG.tiltSolid(ball, n, 3);
    for (const t of [0, 0.37, -0.81]) {
      const r = RG.sectionArea(ts, 2, t, { box: ts.tilt.box }), ex = P * (1 - t * t), e = Math.abs(r.value - ex);
      ok(r.status !== 'range-only' && e < 1e-9 && r.lo <= ex && ex <= r.hi, `球を法線 (${n}) の平面 t = ${t} で：${r.status}・誤差 ${e.toExponential(1)}・範囲 [${r.lo.toFixed(4)}, ${r.hi.toFixed(4)}]`);
    }
  }
  // 立方体 [−1, 1]³ を x + y + z = 0 で：正六角形 3√3。式は計算の範囲より大きい板で書き、元の立方体の条件で切り取る
  for (const [src, B, what] of [['-1<=x<=1, -1<=y<=1, -1<=z<=1', 3, '式の立方体'], ['-10<=x<=10', 1, '範囲 B = 1 の立方体の条件']]) {
    const ts = RG.tiltSolid(RG.parseSolid(src), [1, 1, 1], B), r = RG.sectionArea(ts, 2, 0, { box: ts.tilt.box }), ex = 3 * s3, e = Math.abs(r.value - ex);
    ok(r.status !== 'range-only' && e < 1e-9 && r.lo <= ex && ex <= r.hi, `${what}を x + y + z = 0 で：正六角形 3√3（誤差 ${e.toExponential(1)}・範囲 [${r.lo.toFixed(4)}, ${r.hi.toFixed(4)}]）`);
  }
  // 囲む箱：粗い箱は斜めの座標で、立方体を斜めに見た範囲 √3·B の中
  { const ts = RG.tiltSolid(RG.parseSolid('-10<=x<=10'), [1, 1, 1], 1), b = RG.solidBounds(ts, { box: ts.tilt.box, coarse: true });
    // 〔制約〕立体が元の立方体いっぱいのとき（元の範囲でも端に触れる立体）は、粗い箱の 1 区画（幅 2·√3·B·1.02/64）が斜めの範囲の端に届く
    ok(b.bb[2][0] <= -s3 && b.bb[2][1] >= s3 && b.bb[2][0] >= -ts.tilt.box && b.bb[2][1] <= ts.tilt.box, `立方体を斜めに見た t の範囲 ±√3 を含み、計算の範囲の中（[${b.bb[2].map(x => x.toFixed(4))}]・範囲 ${ts.tilt.box}）`); }
  { const ts = RG.tiltSolid(ball, [1, 2, 2], 3), b = RG.solidBounds(ts, { box: ts.tilt.box, coarse: true });
    ok(!b.touches && b.bb.every(([a, c]) => a <= -1 && c >= 1 && a > -2 && c < 2), `立方体の中の球：斜めの粗い箱は [−1, 1]³ を含み、端に触れない（${JSON.stringify(b.bb.map(r => r.map(x => +x.toFixed(3))))}）`); }
  // くさび（x^2+y^2<=1, 0<=z<=x）を (1, 1, 1) で：41 点の Simpson が体積 2/3 に近い（S(t) の値の確かめ。折れ目があるので 1e-3）
  { const ts = RG.tiltSolid(RG.parseSolid('x^2+y^2<=1, 0<=z<=x'), [1, 1, 1], 3), b = RG.solidBounds(ts, { box: ts.tilt.box, coarse: true }), [a0, a1] = b.bb[2];
    let sum = 0; const h = (a1 - a0) / 40;
    for (let k = 0; k <= 40; k++) { const r = RG.sectionArea(ts, 2, a0 + h * k, { box: ts.tilt.box }); sum += (r.value ?? NaN) * (k === 0 || k === 40 ? 1 : k % 2 ? 4 : 2); }
    const V = sum * h / 3, e = Math.abs(V / (2 / 3) - 1);
    ok(e < 1e-3, `くさびを (1, 1, 1) の平面で 41 点：Simpson ${V.toFixed(6)}（体積 2/3、相対差 ${e.toExponential(1)}。体積は向きによらない）`); }
  // 安全弁：区画・標本のヒントの上限を超えたら範囲だけ（reason 'size'）。範囲は真の値を含む
  { const ts = RG.tiltSolid(ball, [1, 1, 1], 3), ex = P;
    const a = RG.sectionArea(ts, 2, 0, { box: ts.tilt.box, leavesMax: 10 }), b = RG.sectionArea(ts, 2, 0, { box: ts.tilt.box, deadline: performance.now() + 60000, leavesMax: 10 });
    ok(RG.SA_LEAVES === 200000 && RG.SEED_MAX === 20000 && [a, b].every(r => r.status === 'range-only' && r.reason === 'size' && r.value === null && r.lo <= ex && ex <= r.hi), `区画が上限を超えたら範囲だけ（reason ${a.reason}・範囲 [${a.lo.toFixed(3)}, ${a.hi.toFixed(3)}]）`); }
  ok(RG.tiltSolid(RG.parseSolid('x<='), [1, 1, 1], 3) === null && RG.tiltSolid(ball, [0, 0, 0], 3) === null, '読めない式・使えない法線は null');
}

console.log(`solid_region: ${pass} OK, ${fail} FAIL（${((Date.now() - T0) / 1000).toFixed(1)}秒）`);
process.exit(fail ? 1 : 0);
