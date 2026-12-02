// 立体の切断（S2a）の計算の単体テスト（S2a 実装計画 v3 §13.1）。
//   node tests/solid.test.mjs [--quick] [--verbose]     --verbose は合格した項目も表示。--quick は数え上げ（立方体の全向き × 全8頂点）を間引く（手元の確認用。run.mjs は全部）
// 照合の相手は tests/solid_oracle.mjs（BigInt の有理数・凸包の方法・区間演算。js/solid/geom.js とコードを共有しない）と、手計算の期待値。
// 一覧（§9.2・§9.3、描く物の一覧）は工程2の scene.js で行う。
import * as G from '../js/solid/geom.js';
import { CUBE } from '../js/solid/shapes.js';
import * as O from './solid_oracle.mjs';

const QUICK = process.argv.includes('--quick');
const T0 = Date.now();
let pass = 0, fail = 0;
const VERBOSE = process.argv.includes('--verbose');
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (title) => console.log('— ' + title);
// console.error・console.warn を数える（期待した出力だけを確かめ、ほかの出力は FAIL として見せる）
const logs = { error: [], warn: [] };
const realErr = console.error, realWarn = console.warn;
console.error = (x) => logs.error.push(x); console.warn = (x) => logs.warn.push(x);
const takeLogs = () => { const r = { error: logs.error.splice(0), warn: logs.warn.splice(0) }; return r; };
const Q = O.Q;

const cube = G.loadSolid(CUBE);
const scaled = (shape, k) => ({ ...shape, V: shape.V.map(v => v.map(x => x * k)) });
const A2 = (r) => r.area * r.area;
// 面積を厳密な A² と照合：|A_float − A_exact| ≤ δA
const areaOk = (r, exactA2) => {
  const A = Q.of(r.area), dA = Q.of(r.dA), lo = A.sub(dA), hi = A.add(dA);
  return (lo.sign() <= 0 || lo.mul(lo).cmp(exactA2) <= 0) && hi.mul(hi).cmp(exactA2) >= 0;
};
const sameIds = (a, b) => [...a].sort().join() === [...b].sort().join();

// =====================================================================================================
section('検査（V1〜V16）');
{
  const hull = (pts) => O.convexHull3(pts);
  const shapes = {
    立方体: CUBE,
    直方体: { name: '直方体', V: CUBE.V.map(([x, y, z]) => [2 * x, 3 * y, 4 * z]), F: CUBE.F },
    三角柱: { name: '三角柱', ...hull([[0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 2], [2, 0, 2], [0, 2, 2]]) },
    正四面体: { name: '正四面体', ...hull([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]) },
    正四角錐: { name: '正四角錐', ...hull([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [0, 0, 2]]) },
  };
  for (const [n, s] of Object.entries(shapes)) { const r = G.validate(s); ok(r.ok, `${n} が V1〜V16 に合格（${r.ok ? '' : JSON.stringify(r.error)}）`); }
  ok(cube && cube.edges.length === 12 && cube.normals.every(N => Math.abs(N[0]) + Math.abs(N[1]) + Math.abs(N[2]) === 2), '立方体：辺 12・面の法線（Newell、大きさは面積の2倍）は軸の向き');
  // テスト D（S1・v3 §C-D）の13例：それより前の項目には合格するように作る
  const C = CUBE.V, C2 = C.map(v => v.map(x => 2 * x));
  const F = CUBE.F;
  const D = [
    ['面の中の頂点の重複', { V: C, F: [[0, 3, 2, 2, 1], ...F.slice(1)] }, 'E_FACE_DUP_VERTEX', 'V5'],
    ['一直線上の頂点を持つ面', { V: [...C2, [1, 0, 0]], F: [[0, 3, 2, 1, 8], F[1], [0, 8, 1, 5, 4], ...F.slice(3)] }, 'E_FACE_COLLINEAR', 'V14'],
    ['自己交差する面', { V: [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [0, 0, 2]], F: [[0, 2, 1, 3], [2, 0, 4], [1, 2, 4], [3, 1, 4], [0, 3, 4]] }, 'E_FACE_SELF_INTERSECT', 'V14'],
    ['孤立した頂点', { V: [...C, [5, 5, 5]], F }, 'E_ISOLATED_VERTEX', 'V7'],
    ['面の重複', { V: C, F: [...F, F[0].slice()] }, 'E_DUP_FACE', 'V6'],
    ['つながっていない', { V: [...C, ...C.map(([x, y, z]) => [x + 3, y, z])], F: [...F, ...F.map(f => f.map(i => i + 8))] }, 'E_DISCONNECTED', 'V10'],
    ['1つの面にしか属さない辺', { V: C, F: F.filter((_, i) => i !== 1) }, 'E_EDGE_BOUNDARY', 'V8'],
    ['3つ以上の面に属する辺', (() => {
      // 立方体 [0,1]³ と [1,2]×[1,2]×[0,1] が辺 CG（(1,1,0)-(1,1,1)）を共有
      const V2 = [...C, [2, 1, 0], [2, 2, 0], [1, 2, 0], [2, 1, 1], [2, 2, 1], [1, 2, 1]];
      // 2つ目の立方体の頂点：A'=C(2) B'=8 C'=9 D'=10 E'=G(6) F'=11 G'=12 H'=13
      const m = [2, 8, 9, 10, 6, 11, 12, 13];
      return { V: V2, F: [...F, ...F.map(f => f.map(i => m[i]))] };
    })(), 'E_EDGE_NONMANIFOLD', 'V8'],
    ['凸でない（上の面をへこませる）', { V: [...C2, [1, 1, 1]], F: [F[0], [4, 5, 8], [5, 6, 8], [6, 7, 8], [7, 4, 8], ...F.slice(2)] }, 'E_NONCONVEX', 'V16'],
    ['面の向きがすべて内向き', { V: C, F: F.map(f => f.slice().reverse()) }, 'E_ORIENTATION_INWARD', 'V16'],
    ['隣り合う2面が同じ平面', { V: C, F: [F[0], [4, 5, 6], [4, 6, 7], ...F.slice(2)] }, 'E_ADJ_COPLANAR', 'V15'],
    ['座標が整数でない', { V: C.map(v => v.map(x => x / 2)), F }, 'E_COORD', 'V2'],
    ['凸でない面（底面が矢じり形の五角錐）', { V: [[-2, -2, 0], [2, -2, 0], [2, 2, 0], [0, 0, 0], [-2, 2, 0], [0, -1, 3]], F: [[4, 3, 2, 1, 0], [0, 1, 5], [1, 2, 5], [2, 3, 5], [3, 4, 5], [4, 0, 5]] }, 'E_FACE_NONCONVEX', 'V14'],
  ];
  for (const [name, shape, code, check] of D) {
    const r = G.validate(shape);
    ok(!r.ok && r.error.code === code && r.error.check === check && r.error.info && typeof r.error.info === 'object', `テスト D「${name}」→ ${code}（${check}）：${r.ok ? '合格してしまった' : `${r.error.code}・${r.error.check}・${JSON.stringify(r.error.info)}`}`);
  }
  // 読み込みの失敗：console.error に { code, check, shape, info }
  takeLogs();
  const bad = G.loadSolid({ name: '壊れた立方体', V: C, F: F.slice(1) });
  const lg = takeLogs();
  ok(bad === null && lg.error.length === 1 && lg.error[0].code === 'E_EDGE_BOUNDARY' && lg.error[0].shape === '壊れた立方体' && lg.error[0].check === 'V8', `読み込みの失敗は null と構造化した console.error（${JSON.stringify(lg.error[0])}）`);
  ok(G.validate({ V: [[0, 0, 0]], F: [] }).error.code === 'E_FORMAT', 'V1：形式');
  ok(G.validate({ V: [...C.slice(0, 7), [0, 0, 0]], F }).error.code === 'E_DUP_VERTEX', 'V3：同じ座標');
  ok(G.validate({ V: C, F: [[0, 3, 9], ...F.slice(1)] }).error.code === 'E_FACE_INDEX', 'V4：添字が範囲外');
  ok(G.validate({ V: C.map(([x, y, z]) => [x * 1025, y, z]), F }).error.code === 'E_COORD', 'V2：|x| > 1024');
}

// =====================================================================================================
section('期待値（S1・v3 §C-1〜11・17・22・23・26・27、立方体 A(0,0,0)…H(0,1,1)）');
{
  const cube2 = G.loadSolid(scaled(CUBE, 2));
  const cases = [
    ['C-1 z=1/2', cube, { kind: 'int', m: [0, 0, 1], d: 0.5 }, 'polygon', 4, new Q(1n)],
    ['C-2 x+y+z=1（BDE）', cube, { kind: 'int', m: [1, 1, 1], d: 1 }, 'polygon', 3, new Q(3n, 4n)],
    ['C-3 x+y+z=3/2', cube, { kind: 'int', m: [1, 1, 1], d: 1.5 }, 'polygon', 6, new Q(27n, 16n)],
    ['C-4 x+y+z=1/2', cube, { kind: 'int', m: [1, 1, 1], d: 0.5 }, 'polygon', 3, new Q(3n, 64n)],
    ['C-5 x+y+z=0', cube, { kind: 'int', m: [1, 1, 1], d: 0 }, 'point', 1, null],
    ['C-6 x+y=0', cube, { kind: 'int', m: [1, 1, 0], d: 0 }, 'segment', 2, null],
    ['C-7 z=0', cube, { kind: 'int', m: [0, 0, 1], d: 0 }, 'face', 4, new Q(1n)],
    ['C-8 x−z=0', cube, { kind: 'int', m: [1, 0, -1], d: 0 }, 'polygon', 4, new Q(2n)],
    ['C-9 1辺2・x+y+2z=3', cube2, { kind: 'float', n: [0.5, 0.5, 1], d: 1.5 }, 'polygon', 5, new Q(147n, 8n)],
    ['C-17 z=2', cube, { kind: 'int', m: [0, 0, 1], d: 2 }, 'empty', 0, null],
    ['C-23 x+y=1（BDHF）', cube, { kind: 'int', m: [1, 1, 0], d: 1 }, 'polygon', 4, new Q(2n)],
    ['C-26 x+y=0', cube, { kind: 'int', m: [1, 1, 0], d: 0 }, 'segment', 2, null],
    ['C-27 z=0', cube, { kind: 'int', m: [0, 0, 1], d: 0 }, 'face', 4, new Q(1n)],
  ];
  for (const [name, solid, plane, state, nv, a2] of cases) {
    const r = G.section(solid, plane);
    ok(r.state === state && r.vertexCount === nv && (a2 === null || areaOk(r, a2)), `${name}：${r.state}・${r.vertexCount}点・A²≈${r.area && A2(r)}（期待 ${state}・${nv}・${a2}）`);
    const c = O.compareSection(solid.V, solid.F, plane, r);
    ok(c.diffs.length === 0, `${name}：凸包の方法と一致 ${c.diffs}`);
  }
  const ids = (p) => G.section(cube, p).ids.join(' ');
  ok(ids({ kind: 'int', m: [1, 1, 1], d: 0 }) === 'v:0', 'C-5：点 A（v:0）');
  ok(ids({ kind: 'int', m: [1, 1, 0], d: 0 }) === 'v:0 v:4', 'C-6・C-26：線分 AE');
  // C-8・C-22：AD・GF は種類 B、DG・FA は種類 A。C-23：BF・DH は B、BD・FH は A。C-27：4辺すべて B
  const types = (p) => Object.fromEntries(G.section(cube, p).segs.map(s => [s.ids.map(x => 'ABCDEFGH'[Number(x.slice(2))]).sort().join(''), s.type]));
  const t8 = types({ kind: 'int', m: [1, 0, -1], d: 0 });
  ok(t8.AD === 'B' && t8.FG === 'B' && t8.DG === 'A' && t8.AF === 'A', `C-22：AD・GF は B、DG・FA は A（${JSON.stringify(t8)}）`);
  const t23 = types({ kind: 'int', m: [1, 1, 0], d: 1 });
  ok(t23.BF === 'B' && t23.DH === 'B' && t23.BD === 'A' && t23.FH === 'A', `C-23：BF・DH は B、BD・FH は A（${JSON.stringify(t23)}）`);
  const t27 = G.section(cube, { kind: 'int', m: [0, 0, 1], d: 0 }).segs;
  ok(t27.length === 4 && t27.every(s => s.type === 'B'), 'C-27：面 ABCD の4辺すべて B');
  ok(G.section(cube, { kind: 'int', m: [1, 1, 0], d: 0 }).segs.length === 1, 'C-26：AE の1本だけ');
  // C-10：x+y+z=t の面積（区間ごとの式）を7点で
  const f10 = (t) => (t.cmp(1) <= 0 ? t.mul(t).mul(t).mul(t).mul(new Q(3n, 4n)) : t.cmp(2) <= 0 ? (() => { const u = t.mul(t).sub(t.sub(1).mul(t.sub(1)).mul(3)); return u.mul(u).mul(new Q(3n, 4n)); })() : (() => { const u = new Q(3n).sub(t); return u.mul(u).mul(u).mul(u).mul(new Q(3n, 4n)); })());
  for (const t of [0.25, 0.5, 1, 1.5, 2, 2.5, 2.75]) {
    const r = G.section(cube, { kind: 'int', m: [1, 1, 1], d: t });
    ok(r.area !== null && areaOk(r, f10(Q.of(t))), `C-10：t=${t} の面積（${r.area}）`);
  }
  // C-11：カヴァリエリ。0≤t≤1 で残る体積 V=t³/6、δ=t/√3 として dV/dδ = √3·t²/2 = A（相対で確かめる）
  for (const t of [0.2, 0.6, 0.9]) { const r = G.section(cube, { kind: 'int', m: [1, 1, 1], d: t }); ok(Math.abs(r.area - Math.sqrt(3) * t * t / 2) <= r.dA + 4e-16 * r.area, `C-11：t=${t} で A = dV/dδ`); }
  // 表示の桁：整数の法線の道の例では6桁
  ok(G.section(cube, { kind: 'int', m: [1, 1, 1], d: 1.5 }).digits === 6, 'C-3：表示は6桁');
}

// =====================================================================================================
section('退化の場合（§3.2 の7場面 × 直前・ちょうど・直後、ε = 10⁻⁶ と 2⁻⁴⁰、整数の道と小数の道）');
{
  const scenes = [
    ['頂点 A（支える）', [1, 1, 1], 0, ['empty', 'point', 'polygon'], (d) => d.mul(d).mul(d).mul(d).mul(new Q(3n, 4n))],
    ['頂点 B・D・E（支えない）', [1, 1, 1], 1, ['polygon', 'polygon', 'polygon'], null],
    ['辺 AE（支える）', [1, 1, 0], 0, ['empty', 'segment', 'polygon'], (d) => d.mul(d).mul(2)],
    ['辺 AD・FG（支えない）', [1, 0, -1], 0, ['polygon', 'polygon', 'polygon'], null],
    ['辺 AE・CG（対角の平面）', [1, -1, 0], 0, ['polygon', 'polygon', 'polygon'], null],
    ['面 ABCD', [0, 0, 1], 0, ['empty', 'face', 'polygon'], null],
    ['面 EFGH', [0, 0, 1], 1, ['polygon', 'face', 'empty'], null],
  ];
  let n = 0;
  for (const eps of [1e-6, 2 ** -40]) for (const [name, m, d0, want, a2f] of scenes) for (const [j, dd] of [[0, d0 - eps], [1, d0], [2, d0 + eps]].map(([j, x]) => [j, x])) for (const kind of ['int', 'float']) {
    const plane = kind === 'int' ? { kind, m, d: dd } : { kind, n: m.map(x => x * 1), d: dd };
    const r = G.section(cube, plane);
    const c = O.compareSection(cube.V, cube.F, plane, r);
    let good = r.state === want[j] && c.diffs.length === 0;
    if (j === 1) good = good && r.ids.every(x => x[0] === 'v');   // ちょうどのときは頂点の識別子
    if (a2f && r.state === 'polygon') good = good && areaOk(r, a2f(Q.of(dd)));
    ok(good, `${name}・${['直前', 'ちょうど', '直後'][j]}（ε=${eps}・${kind}）：${r.state}（期待 ${want[j]}）${c.diffs}`);
    n++;
  }
  // 六角形の直後：短い辺3本（頂点 B・D・E の近く）
  const r = G.section(cube, { kind: 'int', m: [1, 1, 1], d: 1 + 1e-6 });
  ok(r.vertexCount === 6 && r.polygonName === '六角形', `頂点 B・D・E を通る平面の直後は六角形（${r.vertexCount}）`);
  console.log(`  ${n} 通り`);
}

// =====================================================================================================
section('短い辺（x+y+z = 1+10⁻ᵏ（k=1〜15、d は float）・1+2⁻ᵏ（k=10〜52、小数の道））');
{
  for (let k = 1; k <= 15; k++) {
    const plane = { kind: 'int', m: [1, 1, 1], d: 1 + 10 ** -k };
    const r = G.section(cube, plane), c = O.compareSection(cube.V, cube.F, plane, r);
    ok(r.state === 'polygon' && r.vertexCount === (plane.d === 1 ? 3 : 6) && c.diffs.length === 0, `1+10^-${k}：${r.vertexCount}点（d=${plane.d}）${c.diffs}`);
  }
  for (let k = 10; k <= 52; k++) {
    const plane = { kind: 'float', n: [1, 1, 1], d: 1 + 2 ** -k };
    const r = G.section(cube, plane), c = O.compareSection(cube.V, cube.F, plane, r);
    ok(r.state === 'polygon' && r.vertexCount === 6 && c.diffs.length === 0, `1+2^-${k}（小数の道）：${r.vertexCount}点・表示 ${r.digits}桁 ${c.diffs}`);
  }
}

// =====================================================================================================
section('識別子（N0・N1・N2）');
{
  // N0：辺の交点の座標は、常に番号の小さい頂点から計算する（逆向きの式と違うことがあっても、結果は小さい方からの式と同じビット）
  const R = O.rng(7);
  let differs = 0, total = 0, bad = 0;
  for (let i = 0; i < 2000; i++) {
    const n = [R() * 0.9 + 0.05, R() * 0.9 + 0.05, R() * 0.9 + 0.05], d = R() * (n[0] + n[1] + n[2]);
    const plane = { kind: 'float', n, d }, r = G.section(cube, plane), cls = G.classify(cube, plane);
    if (r.state !== 'polygon') continue;
    r.ids.forEach((id, k) => {
      if (id[0] !== 'e') return;
      const [a, b] = id.slice(2).split('-').map(Number);
      const from = (x, y) => { const t = cls.s[x] / (cls.s[x] - cls.s[y]); return [0, 1, 2].map(c => cube.V[x][c] + t * (cube.V[y][c] - cube.V[x][c])); };
      const pa = from(a, b), pb = from(b, a); total++;
      if (pa.some((x, c) => x !== pb[c])) differs++;
      if (pa.some((x, c) => x !== r.points[k][c])) bad++;
    });
  }
  ok(bad === 0, `N0：交点の座標は小さい番号の頂点からの式とビットまで同じ（${total} 点、逆向きの式とは ${differs} 点で違う）`);
  // N1：e: は0<t<1 で頂点と一致しない（厳密）
  let eN = 0, eBad = 0;
  for (let i = 0; i < 300; i++) {
    const plane = { kind: 'float', n: [R() * 0.9 + 0.05, -(R() * 0.9 + 0.05), R() * 0.9 + 0.05], d: R() * 0.5 - 0.25 };
    const r = G.section(cube, plane);
    if (r.state !== 'polygon') continue;
    const s = O.exactValues(cube.V, plane);
    for (const id of r.ids) if (id[0] === 'e') {
      const [a, b] = id.slice(2).split('-').map(Number), t = s[a].div(s[a].sub(s[b]));
      eN++; if (!(t.sign() > 0 && t.cmp(1) < 0)) eBad++;
    }
  }
  ok(eN > 0 && eBad === 0, `N1：辺の交点 ${eN} 個すべてで厳密に 0<t<1`);
  // N2 例1：法線 (−1,−1,1)・d = 5·10⁻³²⁴：e:4-5 の座標が頂点 F とビットまで同じになるが、問題は起きない
  takeLogs();
  const ex1 = G.section(cube, { kind: 'int', m: [-1, -1, 1], d: 5e-324 });
  const lg1 = takeLogs();
  ok(ex1.state === 'polygon' && ex1.vertexCount === 3 && lg1.warn.length === 0, `N2 例1：三角形として出る（${ex1.state}・${ex1.vertexCount}点）`);
  const k45 = ex1.ids.indexOf('e:4-5');
  ok(k45 >= 0 && ex1.points[k45].every((x, c) => x === cube.V[5][c]), 'N2 例1：e:4-5 の座標は頂点 F(1,0,1) とビットまで同じ（識別子は統合しない）');
  // N2 例2：d = −5·10⁻³²⁴：e:3-7 と e:6-7 がどちらも頂点 H に丸められる → 判定できない（N2_ZERO_EDGE、承認 A3）
  const ex2 = G.section(cube, { kind: 'int', m: [-1, -1, 1], d: -5e-324 });
  const lg2 = takeLogs();
  ok(ex2.state === 'undetermined' && ex2.reason === 'N2_ZERO_EDGE' && ex2.area === null && ex2.polygonName === null && ex2.points.length === 0, `N2 例2：undetermined（N2_ZERO_EDGE）、面積・輪郭なし（${ex2.state}・${ex2.reason}）`);
  ok(lg2.warn.length === 1 && lg2.warn[0].code === 'N2_ZERO_EDGE' && lg2.error.length === 0, `N2 例2：console.warn に { code, ids, plane }（${JSON.stringify(lg2.warn[0])}）`);
  ok(ex2.ids.length === 6 && ex2.ids.includes('e:3-7') && ex2.ids.includes('e:6-7'), `N2 例2：識別子は残す（6個。e:3-7・e:6-7 を含む）（${ex2.ids}）`);
}

// =====================================================================================================
section('符号の判定（3段）');
{
  // 段2を強制：φ=45° で n_x = n_y（ビットまで同じ）。D に吸い付いて B を見ると n·(B−D) = n_x − n_y = 0 は誤差の上限 > 0 で段1では決まらない
  const dir = G.planeDir(60, 45);
  ok(dir.kind === 'float' && dir.n[0] === dir.n[1], 'θ=60°・φ=45°：n_x と n_y がビットまで同じ');
  const c1 = G.classify(cube, { kind: 'float', n: dir.n, snap: 3 });
  ok(c1.ok && c1.sign[1] === 0 && c1.stage[1] === 2, `段2：n·(B−D) = 0 を厳密に0と決める（stage ${c1.stage[1]}）`);
  ok(c1.sign.filter((x, i) => i !== 3 && c1.stage[i] === 1).length > 0, '段1で決まる頂点もある');
  // d = fl(n·v) とその隣の float：符号を厳密と照合
  const R = O.rng(11);
  let cmpN = 0, cmpBad = 0, st2 = 0;
  for (let i = 0; i < 3000; i++) {
    const n = [R(), R(), R()].map(x => (x < 0.1 ? 0 : x * 2 - 1)).map(x => (x !== 0 && Math.abs(x) < 2 ** -20 ? 0 : x));
    if (n.every(x => x === 0)) continue;
    const v = cube.V[Math.floor(R() * 8)];
    const d0 = n[0] * v[0] + n[1] * v[1] + n[2] * v[2];
    for (const d of [d0, O.bitsNeighbor(Math.abs(d0) || 2 ** -30, 1) * Math.sign(d0 || 1), d0 === 0 ? -(2 ** -40) : O.bitsNeighbor(Math.abs(d0), -1) * Math.sign(d0)]) {
      const plane = { kind: 'float', n, d }, c = G.classify(cube, plane);
      if (!c.ok) continue;
      const s = O.exactValues(cube.V, plane);
      s.forEach((x, k) => { cmpN++; if (x.sign() !== c.sign[k]) cmpBad++; if (c.stage[k] === 2) st2++; });
    }
  }
  ok(cmpBad === 0 && st2 > 0, `d = fl(n·v) とその隣：${cmpN} 頂点で符号が厳密と一致（段2 ${st2}）`);
  // 段3：定義域の外
  takeLogs();
  const out = [
    ['n に 2⁻²¹', { kind: 'float', n: [2 ** -21, 0.5, 0.5], d: 0.3 }, 'E_PLANE_DOMAIN'],
    ['n に 1+2⁻⁵²', { kind: 'float', n: [1 + 2 ** -52, 0, 0], d: 0.3 }, 'E_PLANE_DOMAIN'],
    ['n に 5·10⁻³²⁴', { kind: 'float', n: [5e-324, 0.5, 0], d: 0.3 }, 'E_PLANE_DOMAIN'],
    ['n に NaN', { kind: 'float', n: [NaN, 0.5, 0], d: 0.3 }, 'E_PLANE_NONFINITE'],
    ['n に ∞', { kind: 'float', n: [0, Infinity, 0], d: 0.3 }, 'E_PLANE_NONFINITE'],
    ['d に 2¹³ の次', { kind: 'float', n: [0.5, 0, 0], d: O.bitsNeighbor(2 ** 13, 1) }, 'E_PLANE_DOMAIN'],
    ['d に NaN', { kind: 'float', n: [0.5, 0, 0], d: NaN }, 'E_PLANE_NONFINITE'],
    ['d に −∞', { kind: 'int', m: [1, 0, 0], d: -Infinity }, 'E_PLANE_NONFINITE'],
    ['m に 2', { kind: 'int', m: [2, 0, 0], d: 0 }, 'E_PLANE_DOMAIN'],
    ['n がすべて0', { kind: 'float', n: [0, 0, 0], d: 0 }, 'E_PLANE_DOMAIN'],
    ['吸い付きの番号が範囲外', { kind: 'float', n: [0.5, 0.5, 0], snap: 8 }, 'E_PLANE_DOMAIN'],
  ];
  for (const [name, plane, code] of out) {
    const r = G.section(cube, plane), lg = takeLogs();
    ok(r.state === 'undetermined' && r.reason === code && lg.error.length === 1 && lg.error[0].code === code && lg.error[0].check === 'plane', `段3：${name} → ${code}（${r.state}・${r.reason}・${JSON.stringify(lg.error[0])}）`);
  }
  // 定義域の端は受け付ける
  for (const [name, plane] of [['n に 2⁻²⁰', { kind: 'float', n: [2 ** -20, 0.5, 0.5], d: 0.3 }], ['n に 1', { kind: 'float', n: [1, 0, 0], d: 0.3 }], ['d に 2¹³', { kind: 'float', n: [0.5, 0, 0], d: 2 ** 13 }], ['d に −2¹³', { kind: 'int', m: [0, 1, 0], d: -(2 ** 13) }]]) {
    const r = G.section(cube, plane), lg = takeLogs(), c = O.compareSection(cube.V, cube.F, plane, r);
    ok(r.state !== 'undetermined' && lg.error.length === 0 && c.diffs.length === 0, `定義域の端：${name} を受け付け、符号が厳密（${r.state}）${c.diffs}`);
  }
  // subnormal の d（整数の法線の道）でも符号が厳密
  for (const d of [5e-324, -5e-324, 2 ** -1060]) {
    const plane = { kind: 'int', m: [1, 0, 0], d }, c = G.classify(cube, plane);
    ok(c.ok && c.sign[0] === -Math.sign(d) && c.sign[1] === 1, `subnormal の d=${d}：x=0 の頂点の符号が ${-Math.sign(d)}`);
  }
  // 定義域の中のランダムな多数の件（相殺を作る3種類を含む）で BigInt と照合
  const N = QUICK ? 20000 : 100000;
  let n2 = 0, wrong = 0, stage2 = 0;
  const pick = () => { const x = R(); if (x < 0.15) return 0; const e = -Math.floor(R() * 20); const m = (1 + R()) * 2 ** e / 2; return (R() < 0.5 ? -1 : 1) * Math.min(1, Math.max(2 ** -20, m)); };
  for (let i = 0; i < N; i++) {
    const kind = i % 4;
    let n = [pick(), pick(), pick()];
    if (n.every(x => x === 0)) n = [0.5, 0, 0];
    const v = [0, 1, 2].map(() => Math.floor(R() * 2049) - 1024);
    let d;
    if (kind === 0) d = (R() * 2 - 1) * 2 ** 13;
    else if (kind === 1) d = n[0] * v[0] + n[1] * v[1] + n[2] * v[2];                       // 相殺：fl(n·v)
    else if (kind === 2) { n[1] = n[0]; v[1] = -v[0]; d = n[2] * v[2]; }                      // 相殺：厳密に0になりうる
    else { const d0 = n[0] * v[0] + n[1] * v[1] + n[2] * v[2]; d = d0 === 0 ? 2 ** -1074 : O.bitsNeighbor(Math.abs(d0), R() < 0.5 ? 1 : -1) * Math.sign(d0); }   // 相殺：隣の float
    if (!Number.isFinite(d) || Math.abs(d) > 2 ** 13 || n.every(x => x === 0)) continue;
    const solid = { V: [v] }, plane = { kind: 'float', n, d };
    const c = G.classify(solid, plane);
    if (!c.ok) { wrong++; continue; }
    n2++;
    const ex = O.exactValues([v], plane)[0].sign();
    if (ex !== c.sign[0]) wrong++;
    if (c.stage[0] === 2) stage2++;
  }
  takeLogs();
  ok(wrong === 0, `定義域の中のランダムな ${n2} 件で、符号が BigInt と一致（段2 ${stage2} 件）`);
  ok(stage2 > n2 / 10, `段2を通る相殺が十分にある（${stage2}）`);
}

// =====================================================================================================
section('誤差の無い変換（TwoProduct・TwoSum・Grow-Expansion）を BigInt と照合（計画 §5.1 の P3・P4、S3 の実際の振る舞い）');
{
  const R = O.rng(5);
  let tp = 0, tpBad = 0, ts = 0, tsBad = 0, ex = 0, exBad = 0;
  const rnd = () => { const e = Math.floor(R() * 80) - 40; return (R() < 0.5 ? -1 : 1) * (1 + R()) * 2 ** e; };
  for (let i = 0; i < 20000; i++) {
    const a = rnd(), b = rnd();
    const [x, y] = G.twoProduct(a, b); tp++;
    if (!O.fromFloat(x).add(O.fromFloat(y)).eq(O.fromFloat(a).mul(O.fromFloat(b)))) tpBad++;
    const [p, q] = G.twoSum(a, b); ts++;
    if (!O.fromFloat(p).add(O.fromFloat(q)).eq(O.fromFloat(a).add(O.fromFloat(b)))) tsBad++;
    const as = [rnd(), rnd(), rnd()], bs = [rnd(), rnd(), rnd()], c = rnd();
    const e = G.dotExpansion(as, bs, c); ex++;
    let exact = O.fromFloat(c); for (let k = 0; k < 3; k++) exact = exact.add(O.fromFloat(as[k]).mul(O.fromFloat(bs[k])));
    let sum = O.Q0; for (const z of e) sum = sum.add(O.fromFloat(z));
    if (!sum.eq(exact) || G.expansionSign(e) !== exact.sign()) exBad++;
  }
  ok(tpBad === 0 && tsBad === 0 && exBad === 0, `TwoProduct ${tp}・TwoSum ${ts}・展開 ${ex} 件がすべて厳密（Node ${process.version}）`);
  // 前提が崩れる例（計画 §5.2）：subnormal と overflow では TwoProduct が厳密でない（定義域で避けている）
  const [x1, y1] = G.twoProduct(1.189e-159, 1.523e-164);
  ok(!O.fromFloat(x1).add(O.fromFloat(y1)).eq(O.fromFloat(1.189e-159).mul(O.fromFloat(1.523e-164))), 'subnormal の積では TwoProduct が厳密でない（定義域の外の例）');
  ok(Number.isNaN(G.twoProduct(2 ** 1000, 3)[1]), 'a = 2¹⁰⁰⁰ では分割があふれて下位が NaN（定義域の外の例）');
}

// =====================================================================================================
section('不変性（法線の反転・正の倍率・整数の道と小数の道）');
{
  const R = O.rng(3);
  let flipBad = 0, scaleBad = 0, scaleExactBad = 0, n = 0;
  for (let i = 0; i < 1500; i++) {
    const nv = [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1].map(x => (Math.abs(x) < 0.05 ? 0 : x));
    if (nv.every(x => x === 0)) continue;
    const d = (R() * 2 - 1) * 2;
    const p = { kind: 'float', n: nv, d }, r = G.section(cube, p);
    const f = G.section(cube, { kind: 'float', n: nv.map(x => -x), d: -d });
    n++;
    // 面積は輪の向きが逆になり足す順が変わるので、ビットではなく誤差の上限の中で同じ（厳密な A² は同じ：凸包の方法で照合）
    if (r.state !== f.state || !sameIds(r.ids, f.ids) || (r.area !== null && !(Math.abs(r.area - f.area) <= r.dA + f.dA))) flipBad++;
    if (r.state === 'polygon' && O.compareSection(cube.V, cube.F, { kind: 'float', n: nv.map(x => -x), d: -d }, f).diffs.length) flipBad++;
    // 2 のべきの倍率：すべての値がちょうど倍になるので、結果はビットまで同じ
    const h = G.section(cube, { kind: 'float', n: nv.map(x => x / 2), d: d / 2 });
    if (h.state !== r.state || h.ids.join() !== r.ids.join() || (r.area !== null && h.area !== r.area)) scaleExactBad++;
    // ほかの倍率（3/4）：識別子は同じ、面積は厳密な値の誤差の上限の中
    const k = 0.75, s = { kind: 'float', n: nv.map(x => x * k), d: d * k };
    const g = G.section(cube, s);
    if (g.state !== 'undetermined') { const c = O.compareSection(cube.V, cube.F, s, g); if (g.state !== r.state || !sameIds(g.ids, r.ids) || c.diffs.length) scaleBad++; }
  }
  ok(flipBad === 0, `法線の反転（−n, −d）で種類・識別子・面積が同じ（${n} 平面）`);
  ok(scaleExactBad === 0, `2のべきの倍率（n/2, d/2）で結果がビットまで同じ（${n} 平面）`);
  ok(scaleBad === 0, `倍率 3/4 で種類・識別子が同じで、凸包の方法と一致（${n} 平面）`);
  let pathBad = 0;
  for (const m of G.INT_DIRS) for (const d of [-0.5, 0, 0.3, 0.5, 1, 1.5, 2]) {
    const a = G.section(cube, { kind: 'int', m, d }), b = G.section(cube, { kind: 'float', n: m.slice(), d });
    if (a.state !== b.state || a.ids.join() !== b.ids.join() || a.area !== b.area) pathBad++;
  }
  ok(pathBad === 0, '18方向で、整数の道と同じ向きの小数の道の結果が同じ');
  // 反転で表裏の符号が入れ替わる
  const s1 = G.classify(cube, { kind: 'int', m: [1, 1, 1], d: 1.5 }).sign, s2 = G.classify(cube, { kind: 'int', m: [-1, -1, -1], d: -1.5 }).sign;
  ok([...s1].every((x, i) => x === -s2[i]), '法線の反転で頂点の表裏が入れ替わる');
}

// =====================================================================================================
section('乱数（ランダムな凸多面体、種 20261201）：検査・性質・凸包の方法との照合');
{
  const R = O.rng(20261201);
  const NS = QUICK ? 60 : 300;
  let solids = 0, planes = 0, diffs = 0, polys = 0, kinds = {}, firstDiff = '';
  for (let s = 0; s < NS; s++) {
    const np = 5 + Math.floor(R() * 8);
    const pts = []; const seen = new Set();
    while (pts.length < np) { const p = [0, 1, 2].map(() => Math.floor(R() * 11) - 5); const k = p.join(); if (!seen.has(k)) { seen.add(k); pts.push(p); } }
    const h = O.convexHull3(pts);
    if (!h) continue;
    const v = G.validate(h);
    ok(v.ok, `ランダムな凸多面体 ${s} が V1〜V16 に合格 ${v.ok ? '' : JSON.stringify(v.error)}`);
    if (!v.ok) continue;
    solids++;
    const sol = v.solid;
    for (let j = 0; j < 12; j++) {
      // 整数の法線を 2 のべきで割って小数の道の定義域へ（値は正確）。位置：任意／1頂点／2頂点／3頂点を通る
      let m; do { m = [0, 1, 2].map(() => Math.floor(R() * 7) - 3); } while (m.every(x => x === 0));
      const sc = 4, n = m.map(x => x / sc);
      const hs = sol.V.map(p => n[0] * p[0] + n[1] * p[1] + n[2] * p[2]);
      let plane;
      if (j % 4 === 0) plane = { kind: 'float', n, d: Math.min(...hs) + R() * (Math.max(...hs) - Math.min(...hs)) };
      else plane = { kind: 'float', n, snap: Math.floor(R() * sol.V.length) };
      const r = G.section(sol, plane);
      const c = O.compareSection(sol.V, sol.F, plane, r);
      planes++; kinds[r.state] = (kinds[r.state] || 0) + 1;
      if (r.state === 'polygon') polys++;
      if (c.diffs.length) { diffs++; if (!firstDiff) firstDiff = `立体 ${s}・平面 ${JSON.stringify(plane)}：${c.diffs}`; }
      // 性質：点が平面の上（厳密：凸包の方法の点と一致することで確かめた）、輪が単純で凸（凸包の方法で落ちた点が0）、面積 > 0
      if (r.state === 'polygon' && !(r.area > 0)) diffs++;
    }
  }
  takeLogs();
  ok(diffs === 0, `ランダムな凸多面体 ${solids} 個・${planes} 平面で、種類・符号・輪・輪郭の種類・面積が凸包の方法と一致（${JSON.stringify(kinds)}）${firstDiff}`);
}

// =====================================================================================================
section('数え上げ：立方体の全向き（整数の度、小数の法線の道 64,424 組）× 全8頂点の吸い付き');
{
  const t0 = Date.now();
  const trig = O.makeTrig(128);
  const step = QUICK ? 7 : 1;
  let orients = 0, verts = 0, signBad = 0, intendBad = 0, undecided = 0, minS = Infinity, minDist = Infinity, minAt = null, stage2 = 0, polys = 0, amb = 0, minDigits = 7, intZero = 0;
  const parts = (x) => { if (x === 0) return null; const p = O.floatParts(x); return p; };
  for (let th = 0; th <= 180; th += (th === 0 ? 1 : step > 1 ? step : 1)) for (let ph = 0; ph < 360; ph += step) {
    const dir = G.planeDir(th, ph);
    if (dir.kind !== 'float') continue;
    orients++;
    const n = dir.n, P = n.map(parts);
    for (let k = 0; k < 8; k++) {
      const plane = { kind: 'float', n, snap: k };
      const r = G.section(cube, plane);
      if (r.state === 'undetermined') { undecided++; continue; }
      for (let i = 0; i < 8; i++) {
        if (i === k) continue;
        verts++;
        const dl = [0, 1, 2].map(c => cube.V[i][c] - cube.V[k][c]);
        // その float の平面に対する厳密な符号（Σ Δ_c·n_c を共通の指数で BigInt に）
        let emin = 0; for (const p of P) if (p && p.exp < emin) emin = p.exp;
        let acc = 0n; for (let c = 0; c < 3; c++) if (P[c] && dl[c]) acc += BigInt(dl[c]) * P[c].sign * (P[c].mant << BigInt(P[c].exp - emin));
        const ex = acc > 0n ? 1 : acc < 0n ? -1 : 0;
        if (ex !== r.sign[i]) signBad++;
        if (r.stage[i] === 2) stage2++;
        // 意図した平面（θ・φ が厳密な角度）：記号で厳密な0を判定、ほかは区間が0を含まず |値| > 10⁻⁹
        const z = O.intendedZeroBySymbolic(th, ph, dl);
        if (z) { intZero++; if (r.sign[i] !== 0) intendBad++; }
        else {
          const iv = O.intendedDot(trig, th, ph, dl), lim = BigInt(Math.ceil(1e-9 * 2 ** 40)) << 88n;   // 10⁻⁹·2^128（切り上げ）
          if (!(iv.lo > lim || iv.hi < -lim)) undecided++;
          else if (r.sign[i] === 0) intendBad++;
        }
        if (r.sign[i] !== 0) { const a = Math.abs(r.sign[i] && G.classify(cube, plane).s[i]); if (a < minS) minS = a; }
      }
      if (r.state === 'polygon') {
        polys++; if (r.ambiguous) amb++; if (r.digits < minDigits) minDigits = r.digits;
        // X1：交点と両端の頂点の距離の最小（表の方式で再計算）
        const cl = G.classify(cube, plane);
        for (const id of r.ids) if (id[0] === 'e') {
          const [a, b] = id.slice(2).split('-').map(Number), t = cl.s[a] / (cl.s[a] - cl.s[b]);
          const L = Math.hypot(...[0, 1, 2].map(c => cube.V[b][c] - cube.V[a][c]));
          const dmin = Math.min(t, 1 - t) * L;
          if (dmin < minDist) { minDist = dmin; minAt = { th, ph, snap: k, id }; }
        }
      }
    }
  }
  ok(signBad === 0, `${orients} 向き・${verts} 頂点で、その float の平面に対する符号が厳密と一致（段2 ${stage2}）`);
  ok(intendBad === 0 && undecided === 0, `意図した平面との食い違い ${intendBad}・決まらない ${undecided}（記号で厳密に0：${intZero}）`);
  ok(amb === 0 && minDigits === 6, `多角形 ${polys} 個で、曖昧な角 ${amb}・表示の桁の最小 ${minDigits}`);
  console.log(`  X1：吸い付いたときの 0 でない |s_i| の最小 ${minS.toExponential(4)}、交点と両端の頂点の距離の最小 ${minDist.toExponential(4)}（${JSON.stringify(minAt)}）`);
  console.log(`  数え上げ ${((Date.now() - t0) / 1000).toFixed(1)} 秒${QUICK ? '（--quick で間引き）' : ''}`);
  globalThis.__X1 = { minS, minDist, minAt, orients };
}

// =====================================================================================================
section('見える面の符号（dotSign、計画 §9.3。工程2・3の準備）');
{
  // 立方体の面の外向き法線（整数）と、S1・v3 §C-22 の視線
  const N = cube.normals;
  const fr = (w) => N.map(nf => G.dotSign(nf, w));
  // 前面：n_f·w < 0、背面：> 0、真横：= 0（計画 §9.3）。面の順は 下・上・手前(y=0)・右・奥(y=1)・左
  ok(fr([0, 1, 0]).join() === '0,0,-1,0,1,0', `正面 w=(0,1,0)：手前の面 y=0 が前面（−1）、奥の面 y=1 が背面（+1）、ほかは真横（${fr([0, 1, 0])}）`);
  takeLogs();
  ok(G.dotSign([1, 0, 0], [NaN, 0, 0]) === null && takeLogs().error[0].code === 'E_PLANE_NONFINITE', '視線が有限でない → null と console.error');
  ok(G.dotSign([1, 0, 0], [2 ** -25, 0.5, 0]) === null && takeLogs().error[0].code === 'E_PLANE_DOMAIN', '視線の成分が 2⁻²⁴ 未満 → null');
  // 厳密に0を段2で：n_f=(1,−1,0)、w=(a,a,0)
  const a = 0.6180339887498949;
  ok(G.dotSign([1, -1, 0], [a, a, 0.5]) === 0 && G.dotSign([3, 1, 0], [a / 4, -3 * a / 4, 0]) === 0 && G.dotSign([3, 1, 0], [a / 4, O.bitsNeighbor(3 * a / 4, 1) * -1, 0]) === -1, '内積が厳密に0になる視線を0と決め、隣の float では符号が付く');
}

console.error = realErr; console.warn = realWarn;
const sec = ((Date.now() - T0) / 1000).toFixed(1);
console.log(`立体の切断（S2a 工程1）の単体テスト：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}（${sec} 秒${QUICK ? '・--quick' : ''}）`);
process.exit(fail ? 1 : 0);
