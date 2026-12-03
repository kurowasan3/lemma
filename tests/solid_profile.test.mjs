// 空間の断面 P1：座標平面の断面の厳密な点・面積・S(t) の区間ごとの2次式・∫S(t)dt（js/solid/exact.js・profile.js・panel.js）
//   node tests/solid_profile.test.mjs [--quick] [--verbose]
// 照合の相手：tests/solid_oracle.mjs（BigInt の Q・凸包の方法による断面・A²）と、独立に計算した体積（面の三角形分割と原点の四面体の和）、手計算の値
import * as G from '../js/solid/geom.js';
import * as PF from '../js/solid/profile.js';
import * as PN from '../js/solid/panel.js';
import { Fr, frFromShown, frFromDecimal, frFromDyadic } from '../js/solid/exact.js';
import { CUBE, CUBOID, PRISM } from '../js/solid/shapes.js';
import * as O from './solid_oracle.mjs';

const QUICK = process.argv.includes('--quick'), VERBOSE = process.argv.includes('--verbose');
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('— ' + t);
const errs = []; const realErr = console.error; console.error = (x) => errs.push(x);
const Q = O.Q;
const toQ = (f) => new Q(f.n, f.d);

// ---------------------------------------------------------------------------------------------
section('有理数（exact.js）');
{
  const R = O.rng(5);
  let bad = 0;
  for (let i = 0; i < 3000; i++) {
    const a = [BigInt(Math.floor(R() * 2001) - 1000), BigInt(1 + Math.floor(R() * 999))], b = [BigInt(Math.floor(R() * 2001) - 1000), BigInt(1 + Math.floor(R() * 999))];
    const fa = new Fr(...a), fb = new Fr(...b), qa = new Q(...a), qb = new Q(...b);
    const pairs = [[fa.add(fb), qa.add(qb)], [fa.sub(fb), qa.sub(qb)], [fa.mul(fb), qa.mul(qb)]];
    if (fb.sign()) pairs.push([fa.div(fb), qa.div(qb)]);
    for (const [f, q] of pairs) if (!toQ(f).eq(q)) bad++;
    if (fa.cmp(fb) !== qa.cmp(qb)) bad++;
  }
  ok(bad === 0, `四則と比較が照合用の Q と一致（3000 組、違い ${bad}）`);
  let shown = 0;
  for (let k = -500; k <= 500; k++) { const f = frFromShown(k / 100); if (!f || !f.eq(new Fr(BigInt(k), 100n))) shown++; }
  ok(shown === 0, 'k/100（k = −500〜500）の float は、10進の値 k/100 の有理数になる');
  ok(frFromShown(1 / 3) === null && frFromShown(0.1 + 0.2) === null && frFromShown(0.3333).eq(new Fr(3333n, 10000n)), '小数4桁で書けない float は null、0.3333 は 3333/10000');
  ok(frFromDecimal('−1.25').eq(new Fr(-5n, 4n)) && frFromDecimal('abc') === null && frFromDyadic(0.375).eq(new Fr(3n, 8n)), '10進の文字列・2進で正確な float');
  const D = (n, d) => new Fr(BigInt(n), BigInt(d));
  ok(D(101, 50).text() === '2.02' && D(1, 3).text() === '1/3（≈0.3333）' && D(-3, 4).text() === '−0.75' && D(7, 1).text() === '7' && D(1, 1024).text() === '1/1024（≈0.001）', `表示（2.02・1/3（≈0.3333）・−0.75・7・1/1024）`);
  ok(PF.quadText([D(-2, 1), D(3, 1), D(1, 2)]) === '−2t² + 3t + 0.5'.replace('0.5', '1/2') && PF.quadText([D(1, 2), D(0, 1), D(0, 1)]) === '(1/2)t²' && PF.quadText([D(0, 1), D(-1, 1), D(4, 1)]) === '−t + 4' && PF.quadText([D(0, 1), D(0, 1), D(0, 1)]) === '0',
    `2次式の表示（${PF.quadText([D(-2, 1), D(3, 1), D(1, 2)])}・${PF.quadText([D(1, 2), D(0, 1), D(0, 1)])}・${PF.quadText([D(0, 1), D(-1, 1), D(4, 1)])}）`);
}

// ---------------------------------------------------------------------------------------------
section('3つの立体（手計算の値）');
{
  const want = { cube: ['1', '1', '1', '1'], cuboid: ['12', '8', '6', '24'], prism: ['−2t + 4', '−2t + 4', '2', '4'] };
  for (const sh of [CUBE, CUBOID, PRISM]) {
    const s = G.loadSolid(sh);
    const pr = [0, 1, 2].map(c => PF.axisProfile(s, c));
    const got = [...pr.map(p => p.pieces.map(q => PF.quadText(q.coef)).join('|')), pr[0].volume.toString()];
    ok(pr.every(p => p.ok && p.volume.eq(pr[0].volume)) && JSON.stringify(got) === JSON.stringify(want[sh.id]), `${sh.name}：S(t)（x・y・z）と体積 ${JSON.stringify(got)}`);
  }
  // 三角柱・x = 0.99：断面は 1.01 × 2 の長方形、S = 2.02、x の小さい側の体積 ∫_0^0.99 (4 − 2t) dt = 3.96 − 0.9801 = 2.9799
  const p = G.loadSolid(PRISM), pr = PF.axisProfile(p, 0), t = frFromShown(0.99), sd = PF.exactSection(p, 0, t, 0.99);
  ok(sd.state === 'polygon' && sd.area.eq(new Fr(101n, 50n)) && PF.sAt(pr, t).eq(new Fr(101n, 50n)) && PF.integralTo(pr, t).eq(new Fr(29799n, 10000n)),
    `三角柱・x = 0.99：断面積 ${sd.area}・∫ ${PF.integralTo(pr, t)}`);
  ok(sd.uv.map(q => `(${q.join(', ')})`).sort().join(' ') === '(0, 0) (0, 2) (101/100, 0) (101/100, 2)', `三角柱・x = 0.99 の点 (y, z)：${sd.uv.map(q => `(${q.join(', ')})`).join(' ')}`);
  ok(PF.integralTo(pr, Fr.int(-1)).eq(0) && PF.integralTo(pr, Fr.int(2)).eq(4) && PF.integralTo(pr, Fr.int(5)).eq(4) && PF.sAt(pr, Fr.int(3)).eq(0), '範囲の外：∫ は 0 と体積、S は 0');
}

// ---------------------------------------------------------------------------------------------
section('ランダムな凸多面体（種 20261203）：体積・S(t)・点を独立な計算と照合');
{
  const R = O.rng(20261203);
  const NS = QUICK ? 40 : 200;
  let solids = 0, axes = 0, volBad = 0, sBad = 0, ptBad = 0, contBad = 0, notOk = 0, nT = 0, nPieces = 0, first = '';
  for (let si = 0; si < NS; si++) {
    const np = 5 + Math.floor(R() * 9), pts = [], seen = new Set();
    while (pts.length < np) { const p = [0, 1, 2].map(() => Math.floor(R() * 11) - 5); const k = p.join(); if (!seen.has(k)) { seen.add(k); pts.push(p); } }
    const h = O.convexHull3(pts);
    if (!h) continue;
    const v = G.validate(h);
    if (!v.ok) continue;
    const s = v.solid;
    solids++;
    // 独立な体積：面の扇形の三角形と原点の四面体の符号つき体積の和（Q）
    let vol6 = Q.of(0);
    for (const f of s.F) for (let k = 1; k + 1 < f.length; k++) {
      const [a, b, c] = [s.V[f[0]], s.V[f[k]], s.V[f[k + 1]]];
      const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      vol6 = vol6.add(det);
    }
    const vol = vol6.div(6);
    for (let c = 0; c < 3; c++) {
      axes++;
      const pr = PF.axisProfile(s, c);
      if (!pr.ok) { notOk++; if (!first) first = JSON.stringify(pr.error); continue; }
      nPieces += pr.pieces.length;
      if (!toQ(pr.volume).eq(vol)) { volBad++; if (!first) first = `体積 ${pr.volume} ≠ ${vol}`; }
      // 頂点の座標（区間の境目・両端）で、式の値と実際の断面積が一致（凸多面体の S は閉区間で連続）
      for (const b of pr.breaks) {
        const sd = PF.exactSection(s, c, Fr.int(b), b);
        if (!PF.sAt(pr, Fr.int(b)).eq(sd.area || 0)) { contBad++; if (!first) first = `境目 ${'xyz'[c]}=${b}：式 ${PF.sAt(pr, Fr.int(b))}・実際 ${sd.area}（${sd.state}）`; }
      }
      // ランダムな t（k/100）：断面積²を凸包の方法の A² と、点を凸包の方法の点と照合
      const lo = pr.breaks[0], hi = pr.breaks[pr.breaks.length - 1];
      for (let j = 0; j < 6; j++) {
        const k = Math.round((lo - 0.3 + R() * (hi - lo + 0.6)) * 100), t = new Fr(BigInt(k), 100n), tf = k / 100;
        nT++;
        const m = [0, 0, 0]; m[c] = 1;
        const plane = { kind: 'int', m, d: tf };
        const sd = PF.exactSection(s, c, t, tf), or = O.oracleSection(s.V, s.F, plane), S = PF.sAt(pr, t);
        // 照合の相手は float の d（= k/100 に最も近い float）の平面。k/100 との違いで頂点の側が変わるのは、頂点の座標が整数で k/100 が整数のときだけ（そのときは同じ値）
        const A2 = or.A2 ? or.A2 : Q.of(0);
        const myA = toQ(sd.area || new Fr(0n)), Sq = toQ(S);
        // A²（凸包の方法、float の d で厳密）と、10進の t での厳密な面積の2乗を比べる：差は float と 10進の値の差の分だけ。ここでは相対 1e-12 以内を確かめ、
        // 10進の t どうしでは、式の値と実際の断面の面積がちょうど一致することを確かめる
        if (!Sq.eq(myA)) { sBad++; if (!first) first = `S(${t}) 式 ${S}・断面 ${sd.area}`; }
        const rel = Math.abs(myA.mul(myA).sub(A2).n === 0n ? 0 : Number(myA.mul(myA).sub(A2).n) / Number(myA.mul(myA).sub(A2).d)) / Math.max(1, Number(A2.n) / Number(A2.d));
        if (!(rel < 1e-12)) { sBad++; if (!first) first = `A² ${myA.mul(myA)} と凸包 ${A2}`; }
        if (or.state !== sd.state && !(or.state === 'diagonal')) { ptBad++; if (!first) first = `種類 ${sd.state}・凸包 ${or.state}`; }
        if (sd.ids.length && or.ids && [...sd.ids].sort().join() !== [...or.ids].sort().join()) { ptBad++; if (!first) first = `識別子 ${sd.ids}・凸包 ${or.ids}`; }
      }
    }
  }
  ok(notOk === 0 && volBad === 0, `${solids} 立体 × 3 軸（区間 ${nPieces}）で、∫S(t)dt が独立に計算した体積とちょうど一致（違い ${volBad}・式を決められない ${notOk}）${first}`);
  ok(contBad === 0, `区間の境目と両端（頂点の座標）で、式の値が実際の断面積とちょうど一致（違い ${contBad}）`);
  ok(sBad === 0 && ptBad === 0, `ランダムな t ${nT} 点で、式の値＝断面の面積（ちょうど）・面積²が凸包の方法と一致・点の識別子が一致（違い ${sBad}・${ptBad}）`);
}

// ---------------------------------------------------------------------------------------------
section('描画（panel.js）：大きさ 0・色');
{
  const mock = (w, h) => { const calls = []; const ctx = { canvas: { width: w, height: h }, calls }; for (const k of ['strokeStyle', 'fillStyle', 'lineWidth', 'globalAlpha', 'font', 'textAlign', 'textBaseline', 'lineCap', 'lineJoin']) { let v; Object.defineProperty(ctx, k, { get: () => v, set: (x) => { v = x; calls.push(['set', k, x]); } }); } for (const m of ['beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'arc', 'closePath', 'fillText', 'strokeText', 'clearRect', 'setTransform', 'setLineDash']) ctx[m] = (...a) => calls.push([m, ...a]); return ctx; };
  const TH = { text: '#111', text3: '#555', primary: '#16c', primarySoft: '#eef', bg: '#fff', font: 'sans-serif' };
  const p = G.loadSolid(PRISM), pr = PF.axisProfile(p, 0), sd = PF.exactSection(p, 0, new Fr(1n), 1);
  for (const [w, h] of [[0, 200], [200, 0]]) {
    const c1 = mock(w, h), c2 = mock(w, h);
    ok(PN.drawSectionView(c1, sd, { width: w, height: h, dpr: 1, box: [[-1, 3], [-1, 3]], names: ['y', 'z'], labels: [] }, TH) === false && PN.drawProfile(c2, pr, 1, { width: w, height: h, dpr: 1, range: [-1, 3], name: 't' }, TH) === false && !c1.calls.length && !c2.calls.length, `大きさ ${w}×${h} では何もしない`);
  }
  const c1 = mock(300, 200), c2 = mock(300, 200);
  PN.drawSectionView(c1, sd, { width: 300, height: 200, dpr: 1, box: [[-1, 3], [-1, 3]], names: ['y', 'z'], labels: sd.ids.map(() => '') }, TH);
  PN.drawProfile(c2, pr, 1, { width: 300, height: 200, dpr: 1, range: [-1, 3], name: 't' }, TH);
  const colors = new Set([...c1.calls, ...c2.calls].filter(c => c[0] === 'set' && /Style$/.test(c[1])).map(c => c[2]));
  ok([...colors].every(c => Object.values(TH).includes(c)), `色は theme の値だけ（${[...colors].join(', ')}）`);
  ok(c1.calls.filter(c => c[0] === 'arc').length === 4, '断面図に断面の4点');
}

console.error = realErr;
ok(errs.length === 0, `console.error なし（${errs.length}）`);
console.log(`solid_profile: ${pass} OK, ${fail} FAIL（${((Date.now() - T0) / 1000).toFixed(1)}秒）`);
process.exit(fail ? 1 : 0);
