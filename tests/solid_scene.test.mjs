// 立体の切断（S2a 工程2）：描く物の一覧（js/solid/scene.js）の単体テスト（S2a 実装計画 v3 §9.1〜§9.4・§13.1「一覧」）
//   node tests/solid_scene.test.mjs [--verbose]
// 確かめること：S1・v3 §C-22 の9視点（承認 A5 で「真横と真横」は描かない）、6通りの面の組の線の種類（T-V2）、
// 真横をまたぐ視線で線の種類の変化がちょうど1回（T-V1 の一部。刻みの全数は工程3）、同じ視線で同じ結果（T-V3）、
// 不変条件（各辺がちょうど1回・同じ物が2回出ない・層の順）を立方体とランダムな凸多面体の多数の場合で
import * as G from '../js/solid/geom.js';
import * as SC from '../js/solid/scene.js';
import { CUBE } from '../js/solid/shapes.js';
import * as O from './solid_oracle.mjs';

const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const realErr = console.error, realWarn = console.warn, logs = [];
console.error = (x) => logs.push(['error', x]); console.warn = (x) => logs.push(['warn', x]);
const T0 = Date.now();

const cube = G.loadSolid(CUBE);
const NAME = 'ABCDEFGH';
const label = (ids) => ids.map(x => NAME[Number(x.slice(2))]).sort().join('');
const styleWord = { solid: '実線', dashed: '破線', none: '描かない' };

// ---------- S1・v3 §C-22：立方体・x−z=0（断面 ADGF）の輪郭。視線は 1/16 倍して定義域（|w_c| ≤ 1）に入れる（符号は変わらない）
{
  const sec = G.section(cube, { kind: 'int', m: [1, 0, -1], d: 0 });
  const rows = [
    ['正面', [0, 1, 0], ['none', 'dashed', 'none', 'solid']],
    ['背面', [0, -1, 0], ['none', 'solid', 'none', 'dashed']],
    ['斜め上（右前上から）', [-2, 3, -2], ['dashed', 'dashed', 'solid', 'solid']],
    ['斜め下（右前下から）', [-2, 3, 2], ['solid', 'dashed', 'solid', 'solid']],
    ['斜め下（左前下から）', [2, 3, 2], ['solid', 'dashed', 'dashed', 'solid']],
    ['真横の直前', [-1, 10, -5], ['dashed', 'dashed', 'solid', 'solid']],
    ['真横（面 x=0 が真横）', [0, 10, -5], ['dashed', 'dashed', 'solid', 'solid']],
    ['真横の直後', [1, 10, -5], ['solid', 'dashed', 'solid', 'solid']],
    ['右から（面 y=0・y=1 が真横）', [-1, 0, 0], ['dashed', 'dashed', 'solid', 'dashed']],
  ];
  for (const [name, w0, want] of rows) {
    const w = w0.map(x => x / 16);
    const r = SC.buildDisplayList(cube, sec, w);
    const outl = Object.fromEntries(r.list.filter(x => x.kind === 'outline').map(x => [label(x.ids), x]));
    const got = ['AD', 'DG', 'FG', 'AF'].map(k => outl[k] && outl[k].style);
    const types = ['AD', 'DG', 'FG', 'AF'].map(k => outl[k] && outl[k].type).join('');
    const edges = r.list.filter(x => x.kind === 'edge').length;
    ok(r.ok && got.join() === want.join() && types === 'BABA' && edges === 10 && SC.checkInvariants(cube, sec, r).length === 0,
      `C-22 ${name}：AD・DG・GF・FA = ${got.map(s => styleWord[s]).join('・')}（期待 ${want.map(s => styleWord[s]).join('・')}）・元の辺 ${edges} 本`);
  }
  // 層の順：破線の輪郭（4）は塗り（3）の上、実線の輪郭（7）は見える辺（6）の上
  const r = SC.buildDisplayList(cube, sec, [-2 / 16, 3 / 16, -2 / 16]);
  const layers = r.list.map(x => x.layer);
  ok(layers.join() === [...layers].sort((a, b) => a - b).join() && layers[0] >= 2 && layers[layers.length - 1] === 8 && !layers.some(l => [0, 1, 5].includes(l)), `層は 2・3・4・6・7・8 だけで奥から順（${[...new Set(layers)]}）`);
}

// ---------- T-V2：6通りの面の組がすべて出て、計画 §9.3 の表のとおり
{
  const views = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [-2, 3, -2], [-2, 3, 2], [2, 3, 2], [-1, 10, -5], [0, 10, -5], [1, 10, -5], [1, 1, 1], [1, 1, 0], [0, 1, 1]].map(w => w.map(x => x / 16));
  const want = { 'front|front': 'solid', 'back|front': 'solid', 'front|side': 'solid', 'back|back': 'dashed', 'back|side': 'dashed', 'side|side': 'none' };
  const seen = {};
  let bad = 0;
  for (const w of views) {
    const sec = G.section(cube, { kind: 'int', m: [0, 0, 1], d: 2 });   // 断面なし：元の辺だけ
    const r = SC.buildDisplayList(cube, sec, w);
    for (const x of r.list.filter(y => y.kind === 'edge')) {
      const e = cube.edges[cube.edgeIndex.get(x.key)], pair = [r.faces[e.faces[0]], r.faces[e.faces[1]]].sort().join('|');
      seen[pair] = (seen[pair] || 0) + 1;
      if (want[pair] !== x.style) bad++;
    }
  }
  ok(Object.keys(want).every(k => seen[k] > 0) && bad === 0, `T-V2：6通りの組がすべて出て（${JSON.stringify(seen)}）、線の種類が表のとおり（違い ${bad}）`);
  // 種類 A の弦：前面の面なら実線、背面・真横なら破線
  const sec = G.section(cube, { kind: 'int', m: [1, 1, 1], d: 1.5 });   // 正六角形：6本とも種類 A
  for (const w of views) {
    const r = SC.buildDisplayList(cube, sec, w);
    const wrong = r.list.filter(x => x.kind === 'outline').filter(x => x.style !== (r.faces[x.face] === 'front' ? 'solid' : 'dashed'));
    if (wrong.length) bad++;
  }
  ok(bad === 0, '種類 A の弦：その面が前面なら実線、背面・真横なら破線');
}

// ---------- T-V1（一部）：真横をまたぐ視線で、各物の線の種類の変化はちょうど1回以下（面 x=0 が真横になる t=0 の前後）
{
  const sec = G.section(cube, { kind: 'int', m: [1, 0, -1], d: 0 });
  const seq = new Map();
  for (let i = -64; i <= 64; i++) {
    const w = [i / 1024, 10 / 16, -5 / 16];   // 2進で正確：|w_c| は 0 か 2⁻¹⁰ 以上
    const r = SC.buildDisplayList(cube, sec, w);
    for (const x of r.list) { const k = `${x.kind}:${x.key}`; if (!seq.has(k)) seq.set(k, []); seq.get(k).push(x.style); }
  }
  const changes = [...seq].map(([k, s]) => [k, s.reduce((n, x, i) => n + (i && x !== s[i - 1] ? 1 : 0), 0)]);
  const ad = seq.get('outline:0-3');
  ok(changes.every(([, n]) => n <= 1) && ad.slice(0, 65).every(s => s === 'dashed') && ad.slice(65).every(s => s === 'solid'),
    `T-V1：AD は真横まで破線、直後から実線（変化1回）。ほかの物も変化は1回以下（${changes.filter(([, n]) => n).map(([k]) => k)}）`);
}

// ---------- T-V3：同じ視線で同じ結果（決定的）
{
  const sec = G.section(cube, { kind: 'float', n: G.planeDir(60, 30).n, d: 0.7 });
  const w = [0.3, 0.6, -0.25];
  ok(JSON.stringify(SC.buildDisplayList(cube, sec, w)) === JSON.stringify(SC.buildDisplayList(cube, sec, w)), 'T-V3：同じ断面・同じ視線で、一覧が完全に同じ');
}

// ---------- 点・線分・面・断面なし・判定できない場合の描き方（§9.4・§10.1）
{
  const pt = G.section(cube, { kind: 'int', m: [1, 1, 1], d: 0 });   // 点 A
  const a = SC.buildDisplayList(cube, pt, [1 / 2, 1 / 2, 1 / 2]), b = SC.buildDisplayList(cube, pt, [-1 / 2, -1 / 2, -1 / 2]);
  const ma = a.list.find(x => x.kind === 'marker'), mb = b.list.find(x => x.kind === 'marker');
  ok(ma.style === 'filled' && ma.layer === 7 && mb.style === 'hollow' && mb.layer === 4, `点：A を含む面が前面なら塗りつぶしの印（層7）、そうでなければ中抜き（層4）（${ma.style}・${mb.style}）`);
  const sg = G.section(cube, { kind: 'int', m: [1, 1, 0], d: 0 });   // 線分 AE
  const s = SC.buildDisplayList(cube, sg, [0, 1 / 2, 0]);
  ok(s.list.filter(x => x.kind === 'outline').length === 1 && !s.list.some(x => x.kind === 'fill') && !s.list.some(x => x.kind === 'edge' && x.key === '0-4'), '線分：辺 AE を種類 B の輪郭として1回だけ、塗りなし、元の辺 AE は描かない');
  const fc = G.section(cube, { kind: 'int', m: [0, 0, 1], d: 0 });   // 面 ABCD
  const f = SC.buildDisplayList(cube, fc, [1 / 4, 1 / 2, 1 / 4]);
  ok(f.list.filter(x => x.kind === 'fill').length === 1 && f.list.filter(x => x.kind === 'outline' && x.type === 'B').length === 4 && f.list.filter(x => x.kind === 'edge').length === 8, '面：塗り1つ、4辺は種類 B、元の辺は残りの8本');
  const em = SC.buildDisplayList(cube, G.section(cube, { kind: 'int', m: [0, 0, 1], d: 2 }), [0, 1, 0]);
  ok(em.list.filter(x => x.kind === 'edge').length === 12 && em.list.every(x => x.kind === 'edge' || x.kind === 'label'), '断面なし：立体の12本と頂点の名前だけ');
  logs.length = 0;
  const un = G.section(cube, { kind: 'int', m: [-1, -1, 1], d: -5e-324 });   // N2 例2（undetermined）
  const u = SC.buildDisplayList(cube, un, [0.25, 0.5, 0.125]);
  ok(un.state === 'undetermined' && u.ok && !u.list.some(x => ['fill', 'outline', 'marker'].includes(x.kind)) && u.list.filter(x => x.kind === 'edge').length === 12, '判定できない（N2）：断面の塗り・輪郭・印は描かず、立体はふつうに描く');
  logs.length = 0;
  const bad = SC.buildDisplayList(cube, pt, [NaN, 0, 1]);
  ok(!bad.ok && bad.code === 'E_VIEW_DOMAIN' && logs.length === 1, '視線が定義域の外 → 一覧を作らない（console.error 1回）');
  logs.length = 0;
}

// ---------- 不変条件（§9.2）を多数の場合で：立方体（18方向・全向きの抜き出し・ランダム）× 視線、ランダムな凸多面体
{
  const R = O.rng(20261202);
  const dy = () => { const k = Math.floor(R() * 33) - 16; return k / 16; };   // 2進で正確な視線の成分（0 か 1/16 以上）
  const views = () => { let w; do { w = [dy(), dy(), dy()]; } while (w.every(x => x === 0)); return w; };
  const axisViews = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1], [-1, 1, -1]].map(w => w.map(x => x / 2));
  const counts = {}; let cases = 0, viol = 0, first = '';
  const run = (solid, plane, w) => {
    const sec = G.section(solid, plane);
    const r = SC.buildDisplayList(solid, sec, w);
    const v = SC.checkInvariants(solid, sec, r);
    cases++; counts[sec.state] = (counts[sec.state] || 0) + 1;
    if (v.length) { viol++; if (!first) first = `${JSON.stringify(plane)}・w=${w}：${v}`; }
  };
  for (const m of G.INT_DIRS) for (const d of [-1, 0, 0.25, 0.5, 1, 1.5, 2, 3]) for (const w of axisViews) run(cube, { kind: 'int', m, d }, w);
  for (let th = 0; th <= 180; th += 7) for (let ph = 0; ph < 360; ph += 11) {
    const dir = G.planeDir(th, ph);
    for (let k = 0; k < 8; k += 3) run(cube, dir.kind === 'int' ? { kind: 'int', m: dir.m, snap: k } : { kind: 'float', n: dir.n, snap: k }, views());
  }
  for (let i = 0; i < 2000; i++) { const n = [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1].map(x => (Math.abs(x) < 0.05 ? 0 : x)); if (n.every(x => x === 0)) continue; run(cube, { kind: 'float', n, d: R() * 2 - 0.5 }, views()); }
  // ランダムな凸多面体（種 20261202）
  let solids = 0;
  for (let s = 0; s < 150; s++) {
    const pts = [], seen = new Set(), np = 5 + Math.floor(R() * 8);
    while (pts.length < np) { const p = [0, 1, 2].map(() => Math.floor(R() * 11) - 5); if (!seen.has(p.join())) { seen.add(p.join()); pts.push(p); } }
    const h = O.convexHull3(pts); if (!h) continue;
    const v = G.validate(h); if (!v.ok) continue;
    solids++;
    const sol = v.solid;
    for (let j = 0; j < 12; j++) {
      let m; do { m = [0, 1, 2].map(() => Math.floor(R() * 7) - 3); } while (m.every(x => x === 0));
      const n = m.map(x => x / 4);
      const plane = j % 3 === 0 ? { kind: 'float', n, d: (R() * 2 - 1) * 4 } : { kind: 'float', n, snap: Math.floor(R() * sol.V.length) };
      run(sol, plane, j % 2 ? views() : sol.normals[Math.floor(R() * sol.normals.length)].map(x => x / 64).map(x => (Math.abs(x) > 1 ? Math.sign(x) : x)));
    }
  }
  ok(viol === 0, `不変条件：${cases} 通り（ランダムな凸多面体 ${solids} 個を含む。${JSON.stringify(counts)}）で、各辺がちょうど1回・重複なし・層の順・断面の種類ごとの物が正しい ${first}`);
  logs.length = 0;
}

// ---------- 検査の検査：壊した一覧を不変条件の検査が見つける
{
  const sec = G.section(cube, { kind: 'int', m: [1, 0, -1], d: 0 });
  const base = SC.buildDisplayList(cube, sec, [-2 / 16, 3 / 16, -2 / 16]);
  const mut = (f) => { const r = JSON.parse(JSON.stringify(base)); f(r.list); return SC.checkInvariants(cube, sec, r); };
  const cases = [
    ['種類 B の辺を元の辺としても描く', (L) => L.push({ layer: 6, kind: 'edge', key: '0-3', style: 'solid' })],
    ['元の辺が抜ける', (L) => L.splice(L.findIndex(x => x.kind === 'edge'), 1)],
    ['同じ物が2回', (L) => L.push({ ...L.find(x => x.kind === 'label') })],
    ['層の順が逆', (L) => L.reverse()],
    ['実線の輪郭を破線の層に', (L) => { const x = L.find(y => y.kind === 'outline' && y.style === 'solid'); x.layer = 4; }],
    ['塗りが無い', (L) => L.splice(L.findIndex(x => x.kind === 'fill'), 1)],
  ];
  for (const [name, f] of cases) ok(mut(f).length > 0, `検査の検査：「${name}」を見つける（${mut(f)[0]}）`);
}

console.error = realErr; console.warn = realWarn;
console.log(`立体の切断（S2a 工程2）の描く物の一覧：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}（${((Date.now() - T0) / 1000).toFixed(1)} 秒）`);
process.exit(fail ? 1 : 0);
