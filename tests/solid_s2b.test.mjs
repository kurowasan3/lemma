// 立体の切断（S2b 工程1）：直方体・三角柱の計算の単体テスト（S1・v3 §D-1 の S2b の完了条件のうち計算の部分）
//   node tests/solid_s2b.test.mjs [--quick] [--verbose]
// 確かめること：
//   検査 V1〜V16 に合格、§C-14〜16 の期待値（整数の道・小数の道。BigInt の凸包の方法と照合）、
//   UI の全向き（整数の度・小数の法線の道）× 全頂点の吸い付きの数え上げ（その float の平面に対する厳密な符号・意図した平面との食い違い）、
//   整数の法線の道（18 方向 × 全頂点 × いくつかの d）の照合、ランダムな平面の照合、X1（0 でない |s| と、交点と頂点の距離の最小）、
//   描く物の一覧の不変条件（座標軸あり・なし）と、視点の刻みでの面の符号の単調さ（三角柱の斜めの面を含む X2）
import * as G from '../js/solid/geom.js';
import * as SC from '../js/solid/scene.js';
import { CUBOID, PRISM } from '../js/solid/shapes.js';
import * as O from './solid_oracle.mjs';

const QUICK = process.argv.includes('--quick');
const VERBOSE = process.argv.includes('--verbose');
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (title) => console.log('— ' + title);
const logs = { error: [], warn: [] };
const realErr = console.error, realWarn = console.warn;
console.error = (x) => logs.error.push(x); console.warn = (x) => logs.warn.push(x);
const takeLogs = () => ({ error: logs.error.splice(0), warn: logs.warn.splice(0) });
const Q = O.Q;
const areaOk = (r, exactA2) => {
  const A = Q.of(r.area), dA = Q.of(r.dA), lo = A.sub(dA), hi = A.add(dA);
  return (lo.sign() <= 0 || lo.mul(lo).cmp(exactA2) <= 0) && hi.mul(hi).cmp(exactA2) >= 0;
};
const sameIds = (a, b) => [...a].sort().join() === [...b].sort().join();

const cuboid = G.loadSolid(CUBOID), prism = G.loadSolid(PRISM);
const SOLIDS = [['直方体', cuboid, CUBOID], ['三角柱', prism, PRISM]];

// =====================================================================================================
section('検査（V1〜V16）');
{
  for (const [name, s, shape] of SOLIDS) {
    const r = G.validate(shape);
    ok(r.ok && s, `${name}：検査に合格（頂点 ${shape.V.length}・辺 ${r.ok ? r.solid.edges.length : '?'}・面 ${shape.F.length}）`);
  }
  ok(JSON.stringify(cuboid.normals) === JSON.stringify([[0, 0, -12], [0, 0, 12], [0, -16, 0], [24, 0, 0], [0, 16, 0], [-24, 0, 0]]), '直方体の外向きの法線（Newell・整数）');
  ok(JSON.stringify(prism.normals) === JSON.stringify([[0, 0, -4], [0, 0, 4], [0, -8, 0], [8, 8, 0], [-8, 0, 0]]), '三角柱の外向きの法線（斜めの面は (8,8,0)）');
  // 壊した形は落ちる（V9 の向き・V3 の重複）
  const flip = { ...PRISM, F: PRISM.F.map((f, i) => (i === 3 ? f.slice().reverse() : f)) };
  ok(!G.validate(flip).ok, '三角柱の斜めの面だけ向きを逆にすると不合格');
  const dup = { ...CUBOID, V: CUBOID.V.map((v, i) => (i === 6 ? [2, 3, 0] : v)) };
  ok(G.validate(dup).error && G.validate(dup).error.code === 'E_DUP_VERTEX', '直方体の G を C と同じ位置にすると E_DUP_VERTEX');
  takeLogs();
}

// =====================================================================================================
section('期待値（S1・v3 §C-14〜16）と凸包の方法との照合');
{
  const cases = [
    // [名前, 立体, 平面, 種類, 頂点の数, A²（厳密）, 期待する識別子（なければ null）]
    ['C-14 三角柱・x+y+z=2（整数の道）', prism, PRISM, { kind: 'int', m: [1, 1, 1], d: 2 }, 'polygon', 3, new Q(12n), ['v:1', 'v:2', 'v:3']],
    ['C-14 三角柱・x+y+z=2（小数の道 n=(1,1,1)/2・d=1）', prism, PRISM, { kind: 'float', n: [0.5, 0.5, 0.5], d: 1 }, 'polygon', 3, new Q(12n), ['v:1', 'v:2', 'v:3']],
    ['C-15 三角柱・x=1（整数の道）', prism, PRISM, { kind: 'int', m: [1, 0, 0], d: 1 }, 'polygon', 4, new Q(4n), ['e:0-1', 'e:1-2', 'e:3-4', 'e:4-5']],
    ['C-15 三角柱・x=1（小数の道）', prism, PRISM, { kind: 'float', n: [1, 0, 0], d: 1 }, 'polygon', 4, new Q(4n), ['e:0-1', 'e:1-2', 'e:3-4', 'e:4-5']],
    ['C-16 直方体・6x+4y+3z=12（小数の道 n=(6,4,3)/8・d=1.5）', cuboid, CUBOID, { kind: 'float', n: [0.75, 0.5, 0.375], d: 1.5 }, 'polygon', 3, new Q(61n), ['v:1', 'v:3', 'v:4']],
  ];
  for (const [name, s, shape, plane, state, nv, A2, ids] of cases) {
    const r = G.section(s, plane), c = O.compareSection(shape.V, shape.F, plane, r);
    ok(r.state === state && r.vertexCount === nv && areaOk(r, A2) && (!ids || sameIds(r.ids, ids)) && c.diffs.length === 0,
      `${name}：${r.state}・${r.vertexCount} 点・面積 ${r.area}（±${r.dA.toExponential(2)}、表示 ${r.digits} 桁）・${r.polygonName}・識別子 ${r.ids.join(' ')}${c.diffs.length ? '・照合 ' + c.diffs : ''}`);
  }
  // 種類 B の輪郭：C-14 の三角形の辺 BC は斜めの面と下の面の共通の辺 → 種類 B（元の辺と一致）
  const r = G.section(prism, { kind: 'int', m: [1, 1, 1], d: 2 });
  const kinds = r.segs.map(sg => `${sg.ids.join('')}:${sg.type}`).sort().join(' ');
  ok(kinds === 'v:1v:2:B v:1v:3:A v:2v:3:A', `C-14 の輪郭の種類（BC は種類 B、BD・CD は種類 A）：${kinds}`);
  // 面と一致・線分・点（三角柱の斜めの面 x+y=2、辺 AD、頂点 A）
  const f = G.section(prism, { kind: 'int', m: [1, 1, 0], d: 2 });
  ok(f.state === 'face' && f.face === 3 && areaOk(f, new Q(32n)), `三角柱・x+y=2：斜めの面 BCFE と一致（面積 ${f.area}、厳密 √32）`);
  const sgm = G.section(prism, { kind: 'int', m: [1, 1, 0], d: 0 });
  ok(sgm.state === 'segment' && sameIds(sgm.ids, ['v:0', 'v:3']), '三角柱・x+y=0：線分 AD');
  const pt = G.section(cuboid, { kind: 'int', m: [1, 1, 1], d: 0 });
  ok(pt.state === 'point' && pt.ids[0] === 'v:0', '直方体・x+y+z=0：点 A');
  ok(G.section(cuboid, { kind: 'int', m: [0, 0, 1], d: 4.5 }).state === 'empty', '直方体・z=4.5：断面なし');
  takeLogs();
}

// =====================================================================================================
section('整数の法線の道（18 方向 × 全頂点の吸い付きと、いくつかの d）を凸包の方法と照合');
{
  let n = 0, diffs = 0, first = '';
  const kinds = {};
  for (const [name, s, shape] of SOLIDS) for (const m of G.INT_DIRS) {
    const planes = shape.V.map((_, k) => ({ kind: 'int', m, snap: k }));
    for (const d of [-0.5, 0, 0.25, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6.5]) planes.push({ kind: 'int', m, d });
    for (const plane of planes) {
      const r = G.section(s, plane), c = O.compareSection(shape.V, shape.F, plane, r);
      n++; kinds[r.state] = (kinds[r.state] || 0) + 1;
      if (c.diffs.length || r.state === 'undetermined') { diffs++; if (!first) first = `${name} ${JSON.stringify(plane)}：${r.state} ${c.diffs}`; }
    }
  }
  ok(diffs === 0, `${n} 平面で種類・符号・輪・輪郭の種類・面積が凸包の方法と一致（${JSON.stringify(kinds)}）${first}`);
  takeLogs();
}

// =====================================================================================================
section('ランダムな平面（小数の道、種 20261202）を凸包の方法と照合');
{
  const R = O.rng(20261202);
  let n = 0, diffs = 0, first = '';
  const kinds = {};
  for (const [name, s, shape] of SOLIDS) {
    for (let i = 0; i < (QUICK ? 400 : 3000); i++) {
      const th = Math.floor(R() * 181), ph = Math.floor(R() * 360), dir = G.planeDir(th, ph);
      if (dir.kind !== 'float') continue;
      const h = shape.V.map(v => v[0] * dir.n[0] + v[1] * dir.n[1] + v[2] * dir.n[2]);
      const lo = Math.min(...h), hi = Math.max(...h), d = lo - 0.1 + R() * (hi - lo + 0.2);
      const plane = { kind: 'float', n: dir.n, d };
      const r = G.section(s, plane), c = O.compareSection(shape.V, shape.F, plane, r);
      n++; kinds[r.state] = (kinds[r.state] || 0) + 1;
      if (c.diffs.length || r.state === 'undetermined') { diffs++; if (!first) first = `${name} ${JSON.stringify(plane)}：${r.state} ${c.diffs}`; }
    }
  }
  ok(diffs === 0, `${n} 平面で凸包の方法と一致（${JSON.stringify(kinds)}）${first}`);
  takeLogs();
}

// =====================================================================================================
// 数え上げ：UI の全向き（整数の度・小数の法線の道）× 全頂点の吸い付き。tests/solid.test.mjs の立方体の数え上げと同じ方法
const X1 = {};
for (const [name, s, shape] of SOLIDS) {
  section(`数え上げ：${name}の全向き（整数の度、小数の法線の道）× 全${shape.V.length}頂点の吸い付き`);
  const t0 = Date.now();
  const trig = O.makeTrig(128);
  const step = QUICK ? 7 : 1;
  const nV = shape.V.length;
  let orients = 0, verts = 0, signBad = 0, intendBad = 0, undecided = 0, minS = Infinity, minDist = Infinity, minAt = null, stage2 = 0, polys = 0, amb = 0, minDigits = 7, intZero = 0, states = {};
  for (let th = 0; th <= 180; th += (th === 0 ? 1 : step)) for (let ph = 0; ph < 360; ph += step) {
    const dir = G.planeDir(th, ph);
    if (dir.kind !== 'float') continue;
    orients++;
    const n = dir.n, P = n.map(x => (x === 0 ? null : O.floatParts(x)));
    for (let k = 0; k < nV; k++) {
      const plane = { kind: 'float', n, snap: k };
      const r = G.section(s, plane);
      states[r.state] = (states[r.state] || 0) + 1;
      if (r.state === 'undetermined') { undecided++; continue; }
      const cl = G.classify(s, plane);
      for (let i = 0; i < nV; i++) {
        if (i === k) continue;
        verts++;
        const dl = [0, 1, 2].map(c => shape.V[i][c] - shape.V[k][c]);
        let emin = 0; for (const p of P) if (p && p.exp < emin) emin = p.exp;
        let acc = 0n; for (let c = 0; c < 3; c++) if (P[c] && dl[c]) acc += BigInt(dl[c]) * P[c].sign * (P[c].mant << BigInt(P[c].exp - emin));
        const ex = acc > 0n ? 1 : acc < 0n ? -1 : 0;
        if (ex !== r.sign[i]) signBad++;
        if (r.stage[i] === 2) stage2++;
        const z = O.intendedZeroBySymbolic(th, ph, dl);
        if (z) { intZero++; if (r.sign[i] !== 0) intendBad++; }
        else {
          const iv = O.intendedDot(trig, th, ph, dl), lim = BigInt(Math.ceil(1e-9 * 2 ** 40)) << 88n;
          if (!(iv.lo > lim || iv.hi < -lim)) undecided++;
          else if (r.sign[i] === 0) intendBad++;
        }
        if (r.sign[i] !== 0) { const a = Math.abs(cl.s[i]); if (a < minS) minS = a; }
      }
      if (r.state === 'polygon') {
        polys++; if (r.ambiguous) amb++; if (r.digits < minDigits) minDigits = r.digits;
        for (const id of r.ids) if (id[0] === 'e') {
          const [a, b] = id.slice(2).split('-').map(Number), t = cl.s[a] / (cl.s[a] - cl.s[b]);
          const L = Math.hypot(...[0, 1, 2].map(c => shape.V[b][c] - shape.V[a][c]));
          const dmin = Math.min(t, 1 - t) * L;
          if (dmin < minDist) { minDist = dmin; minAt = { th, ph, snap: k, id }; }
        }
      }
    }
  }
  ok(signBad === 0, `${name}：${orients} 向き・${verts} 頂点で、その float の平面に対する符号が厳密と一致（段2 ${stage2}）`);
  ok(intendBad === 0 && undecided === 0, `${name}：意図した平面との食い違い ${intendBad}・決まらない ${undecided}（記号で厳密に0：${intZero}）`);
  ok(amb === 0, `${name}：多角形 ${polys} 個で曖昧な角 ${amb}（表示の桁の最小 ${minDigits}）`);
  ok(minDigits >= 5, `${name}：表示の桁の最小 ${minDigits}（5 桁以上）`);
  const sec = (Date.now() - t0) / 1000;
  console.log(`  ${name}：種類 ${JSON.stringify(states)}`);
  console.log(`  X1（${name}）：吸い付いたときの 0 でない |s_i| の最小 ${minS.toExponential(4)}、交点と両端の頂点の距離の最小 ${minDist.toExponential(4)}（${JSON.stringify(minAt)}）。${sec.toFixed(1)} 秒${QUICK ? '（--quick で間引き）' : ''}`);
  X1[name] = { minS, minDist, orients, verts, sec };
  takeLogs();
}

// =====================================================================================================
section('描く物の一覧の不変条件（座標軸あり・なし）と X2（視点の刻みでの面の符号の単調さ）');
{
  const R = O.rng(77);
  let n = 0, bad = 0, first = '';
  const views = [];
  for (let i = 0; i < 40; i++) views.push(SC.viewBasis(-Math.PI + R() * 2 * Math.PI, -1.5 + R() * 3).w);
  views.push(SC.viewBasis(0, 0).w, SC.viewBasis(Math.PI / 4, 0).w, SC.viewBasis(-3 * Math.PI / 4, 0).w, [0, 0, -1], [0, 0, 1], [0.5, 0.5, 0], [-0.5, -0.5, 0]);
  for (const [name, s, shape] of SOLIDS) {
    const planes = [];
    for (const m of G.INT_DIRS) for (let k = 0; k < shape.V.length; k++) planes.push({ kind: 'int', m, snap: k });
    for (let i = 0; i < 60; i++) { const dir = G.planeDir(Math.floor(R() * 181), Math.floor(R() * 360)); const pl = dir.kind === 'int' ? { kind: 'int', m: dir.m, d: R() * 4 } : { kind: 'float', n: dir.n, d: R() * 4 }; planes.push(pl); }
    for (const pl of planes) {
      const sec = G.section(s, pl);
      for (const w of views) for (const axes of [false, true]) {
        const res = SC.buildDisplayList(s, sec, w, { axes });
        const b = SC.checkInvariants(s, sec, res);
        n++;
        if (b.length) { bad++; if (!first) first = `${name} ${JSON.stringify(pl)} w=${w}：${b}`; }
      }
    }
  }
  ok(bad === 0, `${n} 件（2 立体 × 平面 × 視点 × 座標軸あり・なし）で不変条件が守られる ${first}`);
  // 三角柱の斜めの面（法線 (8,8,0)）は yaw = −π/4・3π/4 の付近で真横を通る。刻みの掃引で符号が単調
  const S = SC.ANGLE_STEP, N = 3000;
  let sweeps = 0, nonMono = 0, dom = 0;
  for (const [, s] of SOLIDS) for (const c of [0, Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4, Math.PI / 2]) for (const p of [0, SC.quantize(0.4), SC.quantize(-1.1), SC.PITCH_MAX]) {
    sweeps++;
    const seq = s.normals.map(() => []);
    for (let k = -N; k <= N; k++) {
      const vb = SC.viewBasis(SC.quantize(c) + k * S, p);
      if (vb.w.some(x => x !== 0 && Math.abs(x) < 2 ** -24)) dom++;
      s.normals.forEach((nf, f) => seq[f].push(G.dotSign(nf, vb.w)));
    }
    for (const q of seq) if (!(q.every((x, i) => !i || x >= q[i - 1]) || q.every((x, i) => !i || x <= q[i - 1]))) nonMono++;
  }
  ok(nonMono === 0 && dom === 0 && takeLogs().error.length === 0, `X2：${sweeps} 本の掃引（±${N} 刻み、斜めの面が真横を通る yaw ±π/4・±3π/4 を含む）で面の符号は単調（行ったり来たり ${nonMono}）`);
  // 斜めの面がちょうど真横になる視線（w ∥ (1,−1,0)）：符号 0 で、その面の辺の線の種類が表のとおり
  const w = [0.5, -0.5, 0];
  const fs = SC.faceSides(prism, w);
  ok(fs[3] === 'side', `w=(1/2,−1/2,0) で三角柱の斜めの面は真横（${fs}）`);
}

console.error = realErr; console.warn = realWarn;
console.log(`solid_s2b: ${pass} OK, ${fail} FAIL（${((Date.now() - T0) / 1000).toFixed(1)}秒）`);
process.exit(fail ? 1 : 0);
