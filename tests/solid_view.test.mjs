// 空間の断面（v0.50.0、式で入力だけ）：視点の刻み（camera.js）・座標の範囲と丸め・数の表示（view.js の DOM を使わない部分）・描画（render.js・panel.js）
//   node tests/solid_view.test.mjs [--verbose]
import * as CAM from '../js/solid/camera.js';
import * as R from '../js/solid/render.js';
import * as PN from '../js/solid/panel.js';
import * as V from '../js/solid/view.js';
import * as IQ from '../js/solid/ineq.js';

const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const TH = { text: '#23344a', text3: '#5d6e83', primary: '#1c6eca', primarySoft: '#ebf3fe', bg: '#ffffff', font: 'sans-serif' };
const S = CAM.ANGLE_STEP;
const onGrid = (a) => Number.isInteger(a / S);
const near = (a, b, e = 1e-12) => Math.abs(a - b) <= e;

// ---------- 視点の刻み
{
  ok(S === 2 ** -20, '刻みは 2⁻²⁰ ラジアン');
  ok(CAM.PITCH_MAX === CAM.quantize(89 * Math.PI / 180) && onGrid(CAM.PITCH_MAX), 'pitch の上限は 89° を刻みに丸めたもの');
  ok(CAM.viewBasis(0, 10).pitch === CAM.PITCH_MAX && CAM.viewBasis(0, -10).pitch === -CAM.PITCH_MAX, 'pitch は ±89° に収まる');
  let wrapOk = true, gridOk = true;
  for (let k = -40; k <= 40; k++) {
    const y = CAM.wrapYaw(k * 0.7);
    if (!(y >= -Math.PI && y < Math.PI)) wrapOk = false;
    if (!onGrid(y)) gridOk = false;
  }
  ok(wrapOk && gridOk, 'yaw は [−π, π) に戻り、刻みの格子から外れない（81 通り）');
  let orth = true;
  for (let k = 0; k < 200; k++) {
    const b = CAM.viewBasis(k * 0.37 - 30, k * 0.011 - 1.1);
    const d = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
    if (!(near(d(b.u, b.u), 1) && near(d(b.v, b.v), 1) && near(d(b.w, b.w), 1) && near(d(b.u, b.v), 0) && near(d(b.u, b.w), 0) && near(d(b.v, b.w), 0))) orth = false;
  }
  ok(orth, 'u・v・w は正規直交（200 通り）');
  const a = CAM.viewBasis(0.3, 0.4), b = CAM.viewBasis(0.3, 0.4);
  ok(JSON.stringify(a) === JSON.stringify(b), '同じ角度から同じ向き（決定的）');
  // 正面から：w = −n（pitch の上限で収まらない z 軸は 89°）
  for (const [n, name] of [[[1, 0, 0], 'x'], [[0, 1, 0], 'y']]) {
    const f = CAM.faceOnView(n), w = CAM.viewBasis(f.yaw, f.pitch).w;
    ok(near(w[0], -n[0], 1e-5) && near(w[1], -n[1], 1e-5) && near(w[2], -n[2], 1e-5), `${name} = 一定の平面を正面から：w ≈ −e_${name}（${w.map(x => x.toFixed(6))}）`);
  }
  const fz = CAM.faceOnView([0, 0, 1]);
  ok(fz.pitch === CAM.PITCH_MAX && CAM.viewBasis(fz.yaw, fz.pitch).w[2] < -0.9998, 'z = 一定の平面を正面から：真上の手前 89° から見下ろす');
}

// ---------- 座標の範囲と丸め（スライダー・数の欄）
{
  const bb = [[0, 1], [-2, 2], [0, 1]];
  ok(JSON.stringify(V.coordRange(bb, 0)) === '{"kmin":-5,"kmax":105}', `x の範囲：箱 [0, 1] を外側へ 5% 広げて −0.05〜1.05（${JSON.stringify(V.coordRange(bb, 0))}）`);
  ok(JSON.stringify(V.coordRange(bb, 1)) === '{"kmin":-220,"kmax":220}', 'y の範囲：[−2, 2] → −2.2〜2.2');
  ok(JSON.stringify(V.coordRange(null, 2)) === '{"kmin":-110,"kmax":110}', '立体が空のときは [−1, 1] として扱う');
  ok(V.coordFromK(bb, 0, 52) === 0.52 && V.coordFromK(bb, 0, 52.4) === 0.52 && V.coordFromK(bb, 0, 999) === 1.05 && V.coordFromK(bb, 0, -999) === -0.05, 'スライダー・±：0.01 刻みに丸め、範囲の外は端に収める');
  ok(V.coordTyped(bb, 0, 0.12345) === 0.12345 && V.coordTyped(bb, 0, 7) === 1.05 && V.coordTyped(bb, 0, -7) === -0.05, '打ち込んだ値：0.01 刻みには丸めず、範囲の外は端に収める');
  ok(V.midCoord(bb, 2) === 0.5 && V.midCoord([[0, 1], [0, 1], [0, 1.037]], 2) === 0.52 && V.midCoord(null, 2) === 0, '初めの位置：箱の真ん中を 0.01 刻みに丸める（空なら 0）');
  ok(V.fmtNum(0.52).text === '0.52' && !V.fmtNum(0.52).approx, '0.52 は ≈ を付けない');
  ok(V.fmtNum(0.12345).text === '0.1235' && V.fmtNum(0.12345).approx, '小数4桁で表せない値は丸めて ≈');
  ok(V.fmtNum(-0.25).text === '−0.25' && V.fmtNum(-0).text === '0', '負の数は「−」、−0 は 0');
  ok(V.equationOf(2, 0.52) === 'z = 0.52' && V.equationOf(0, 0.12345) === 'x ≈ 0.1235', `平面の式（${V.equationOf(0, 0.12345)}）`);
  ok(JSON.stringify(V.axisNames(0)) === '["y","z"]' && JSON.stringify(V.axisNames(1)) === '["x","z"]' && JSON.stringify(V.axisNames(2)) === '["x","y"]', '断面図の座標：x = t → (y, z)、y = t → (x, z)、z = t → (x, y)');
  ok(V.DEFAULT_INEQ === 'x^2+y^2<=1, 0<=z<=x' && IQ.parseSolid(V.DEFAULT_INEQ).ok, '初めの式はくさびで、読める');
  ok(Object.keys(V.FILE_VERSIONS).sort().join(',') === 'js/solid/camera.js,js/solid/ineq.js,js/solid/panel.js,js/solid/presets.js,js/solid/render.js,js/solid/url.js,js/solid/view.js' && Object.values(V.FILE_VERSIONS).every(v => v === V.FILE_VERSION), `版の確認の対象は7つ（url.js を足した。v0.56.0）で、すべて同じ版（${V.FILE_VERSION}）`);
  // 典型例：名前で引ける・式と範囲が完全に同じときだけ見つかる（1文字でも違えば無い）
  const PR = await import('../js/solid/presets.js');
  ok(PR.presetById('cyl2').src === 'x^2+y^2<=1, x^2+z^2<=1' && PR.presetById('nothing') === null, '典型例を名前で引ける（無い名前は null）');
  ok(PR.presetFor('x^2+y^2<=1, x^2+z^2<=1', 3).id === 'cyl2' && PR.presetFor('x^2+y^2<=1, x^2+z^2<=1 ', 3) === null && PR.presetFor('x^2+y^2<=1, x^2+z^2<=1', 4) === null, '式と範囲が完全に同じときだけ典型例とみなす（空白1つ・範囲の違いで外れる）');
  ok(PR.presetFor(V.DEFAULT_INEQ, 3).id === 'wedge', '初めの式（くさび）は典型例「円柱を斜めの平面で切った立体」と同じ');
}

// ---------- 斜めの平面（v0.57.0・P4b-1）：式の表示・既定の法線
{
  ok(V.tiltLhs([1, 1, 1]) === 'x + y + z' && V.tiltLhs([1, -2, 0]) === 'x − 2y' && V.tiltLhs([0, 0, -1]) === '−z' && V.tiltLhs([-3, 0, 2]) === '−3x + 2z', `法線から式の左辺（${V.tiltLhs([-3, 0, 2])}）`);
  ok(V.tiltEquation([1, 1, 1], 0.5) === 'x + y + z ≈ 0.866（t = 0.5）' && V.tiltEquation([0, 3, 4], 0.2) === '3y + 4z = 1（t = 0.2）', `斜めの平面の式：右辺は |n|·t（${V.tiltEquation([1, 1, 1], 0.5)}｜${V.tiltEquation([0, 3, 4], 0.2)}）`);
  ok(JSON.stringify(V.DEFAULT_TILT) === '[1,1,1]' && Object.isFrozen(V.DEFAULT_TILT), '初めの法線は (1, 1, 1)');
  ok(V.POINT_WAIT > 0 && V.POINT_WAIT <= 300, `今の断面積を Worker に頼むまで ${V.POINT_WAIT} ms`);
}

// ---------- 描画（命令を記録する ctx）
{
  const proj = { u: [1, 0, 0], v: [0, 0, 1], c: [0, 0, 0], scale: 50, width: 300, height: 200, dpr: 1 };
  const sol = IQ.parseSolid('x^2+y^2+z^2<=1'), bb = IQ.solidBounds(sol, { box: 3 }).bb;
  const loops = IQ.contours(sol, 2, 0, [-1.2, 1.2], [-1.2, 1.2]).loops;
  const data = (axes) => ({ c: 2, bb, slices: [{ t: -0.5, loops }, { t: 0.5, loops }], cur: { t: 0, loops }, tRange: bb[2], axes });
  // 大きさ 0 では何もしない
  const z = rec(0, 0);
  ok(R.drawIneqScene(z, data(true), { ...proj, width: 0 }, TH) === false && z.calls.length === 0, '3次元の図：大きさ 0 の canvas には何も描かない');
  ok(PN.drawIneqSection(z, loops, { width: 0, height: 0, dpr: 1, box: [[-1, 1], [-1, 1]], names: ['x', 'y'] }, TH) === false && z.calls.length === 0, '断面図：大きさ 0 では何も描かない');
  ok(PN.drawIneqProfile(z, [], 0, { width: 0, height: 0, dpr: 1, range: [-1, 1], name: 't' }, TH) === false && z.calls.length === 0, 'S(t) のグラフ：大きさ 0 では何も描かない');
  // 座標軸の表示の切り替え
  const a = rec(300, 200), b = rec(300, 200);
  R.drawIneqScene(a, data(true), proj, TH); R.drawIneqScene(b, data(false), proj, TH);
  const labels = (c) => c.calls.filter(x => x[0] === 'fillText').map(x => x[1]).join('');
  ok(labels(a) === 'xyz' && labels(b) === '', `座標軸を表示：名前 x・y・z を描く／隠す（${labels(a)}｜${labels(b)}）`);
  ok(a.calls.filter(x => x[0] === 'stroke').length === b.calls.filter(x => x[0] === 'stroke').length + 3, '座標軸を隠すと、軸の線 3 本だけが減る');
  // 色は theme の値だけ
  const colors = new Set(a.calls.filter(x => x[0] === 'set' && /Style$/.test(x[1])).map(x => x[2]));
  ok([...colors].every(c => Object.values(TH).includes(c)), `色は theme の値だけ（${[...colors].join(' ')}）`);
  // 同じ入力で同じ命令（間に別の絵を挟んでも）
  const c1 = rec(300, 200); R.drawIneqScene(c1, data(true), proj, TH);
  R.drawIneqScene(rec(300, 200), data(false), { ...proj, scale: 80 }, TH);
  const c2 = rec(300, 200); R.drawIneqScene(c2, data(true), proj, TH);
  ok(JSON.stringify(c1.calls) === JSON.stringify(c2.calls), '同じ入力で同じ描画の命令（決定的）');
  // 断面なしの文字
  const e = rec(200, 150);
  PN.drawIneqSection(e, [], { width: 200, height: 150, dpr: 1, box: [[-1, 1], [-1, 1]], names: ['x', 'y'], full: false }, TH);
  ok(e.calls.some(x => x[0] === 'fillText' && x[1] === '断面なし'), '断面図：交わらないときは「断面なし」');
  // S(t) のグラフ：値の無い所だけ範囲の帯
  const g = rec(200, 150);
  PN.drawIneqProfile(g, [{ t: -1, value: 0, lo: 0, hi: 0 }, { t: 0, value: null, lo: 0.5, hi: 1 }, { t: 1, value: 0, lo: 0, hi: 0 }], 0, { width: 200, height: 150, dpr: 1, range: [-1, 1], name: 't', current: { value: null } }, TH);
  ok(g.calls.filter(x => x[0] === 'fillRect').length === 1, 'S(t) のグラフ：値が無い区間（1つ）だけ範囲の帯を塗る');
}

// ---------- 3次元の図の斜めの平面（v0.57.0）：E があれば (u, v, t) を U·u + V·v + n̂·t へ
{
  const proj = { u: [1, 0, 0], v: [0, 0, 1], c: [0, 0, 0], scale: 50, width: 300, height: 200, dpr: 1 };
  const sol = IQ.parseSolid('x^2+y^2+z^2<=1'), bb = IQ.solidBounds(sol, { box: 3 }).bb;
  const loop = [[0.3, 0.2], [0.1, -0.4], [0.3, 0.2]];
  const draw = (data) => { const k = rec(300, 200); R.drawIneqScene(k, data, proj, TH); return k.calls.filter(x => x[0] === 'moveTo' || x[0] === 'lineTo').slice(-3); };
  const F = IQ.tiltFrame([1, 2, 2]), t = 0.4;
  const got = draw({ c: 2, bb, E: F.E, slices: [], cur: { t, loops: [loop] }, tRange: [-1, 1], axes: false });
  const P = R.projector(proj);
  const want = loop.map(([u, v]) => P([0, 1, 2].map(k => F.U[k] * u + F.V[k] * v + F.N[k] * t)));
  ok(got.length === 3 && got.every((q, i) => near(q[1], want[i][0], 1e-9) && near(q[2], want[i][1], 1e-9)), '斜めの平面の断面の線は、元の座標の点 U·u + V·v + n̂·t を写した位置');
}

console.log(`solid_view: ${pass} OK, ${fail} NG`);
if (fail) process.exit(1);

// ---------- 道具：canvas の 2D の命令を記録する
function rec(w, h) {
  const calls = [];
  const ctx = { canvas: { width: w, height: h }, calls };
  for (const m of ['setTransform', 'clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'closePath', 'arc', 'fillRect', 'save', 'restore', 'strokeText', 'setLineDash']) ctx[m] = (...a) => calls.push([m, ...a]);
  ctx.fillText = (t, x, y) => calls.push(['fillText', t, x, y]);
  return new Proxy(ctx, {
    set(o, k, v) { if (k !== 'calls') calls.push(['set', k, v]); o[k] = v; return true; },
  });
}
