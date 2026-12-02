// 立体の切断（S2a 工程3）：視点の刻みと描画（js/solid/scene.js の viewBasis・js/solid/render.js・js/solid/view.js の DOM を使わない部分）
//   node tests/solid_view.test.mjs [--verbose]
// X2  ：2⁻²⁰ ラジアン刻みの視点で、w の成分が 0 または 2⁻²⁴ 以上・符号が行ったり来たりしない（0・±π/2・π の付近と pitch の端）
// T-V1：角度を1刻みずつ動かしたとき、各辺の線の種類の変化は真横をまたぐところで高々1回。
//       「描かない」（真横と真横）は辺が視線と平行で点に縮む1刻みだけに現れるので、それを除いた実線・破線の変化を数え、
//       「描かない」が出た刻みでは辺が点に縮んでいる（辺の向き ∥ w）ことを別に確かめる
// T-V2：隣り合う2面の向きの6通りの組（前前・前後・前横・後後・後横・横横）が表のとおりに描かれる（全12辺、一覧と描画の命令の両方）
// T-V3：同じ入力で同じ一覧・同じ描画の命令（間に別の場合を挟んでも）
// ほか：大きさ 0 の canvas では何もしない、色は theme の値だけ、位置の吸い付き・表裏の反転・説明の文
import * as G from '../js/solid/geom.js';
import * as SC from '../js/solid/scene.js';
import * as R from '../js/solid/render.js';
import * as V from '../js/solid/view.js';
import { CUBE } from '../js/solid/shapes.js';

const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const realErr = console.error, logs = [];
console.error = (x) => logs.push(x);
const T0 = Date.now();
const cube = G.loadSolid(CUBE);
const S = SC.ANGLE_STEP;
const TH = { text: '#23344a', text3: '#5d6e83', primary: '#1c6eca', primarySoft: '#ebf3fe', bg: '#ffffff', font: 'sans-serif' };

// ---------- X2：刻みの視点
{
  ok(S === 2 ** -20, '刻みは 2⁻²⁰');
  ok(SC.PITCH_MAX === SC.quantize(89 * Math.PI / 180) && SC.PITCH_MAX < 89.0001 * Math.PI / 180, 'pitch の上限は 89° を刻みに丸めたもの');
  ok(SC.viewBasis(0, 10).pitch === SC.PITCH_MAX && SC.viewBasis(0, -10).pitch === -SC.PITCH_MAX, 'pitch は ±89° に収まる');
  ok(SC.viewBasis(7, 0).yaw >= -Math.PI && SC.viewBasis(7, 0).yaw < Math.PI && Number.isInteger(SC.viewBasis(7, 0).yaw / S), 'yaw は [−π, π) に戻り、刻みの格子の上');
  const N = 3000;   // 中心から ±N 刻み
  let points = 0, badDomain = 0, snaps = 0, snapsHigh = 0, minRaw = Infinity, minAfter = Infinity, nonMono = 0, signMismatch = 0, notOrtho = 0;
  const sweeps = [];
  const pitches = [0, SC.quantize(0.2), SC.quantize(-0.7), SC.quantize(1.2), SC.PITCH_MAX, -SC.PITCH_MAX];
  for (const c of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) for (const p of pitches) sweeps.push({ name: `yaw≈${c.toFixed(3)} pitch=${p.toFixed(3)}`, at: (k) => [SC.quantize(c) + k * S, p] });
  for (const y of [0, SC.quantize(Math.PI / 2), SC.quantize(0.6), SC.quantize(-2.5), SC.quantize(Math.PI)]) {
    sweeps.push({ name: `pitch≈0 yaw=${y.toFixed(3)}`, at: (k) => [y, k * S] });
    sweeps.push({ name: `pitch≈+89° yaw=${y.toFixed(3)}`, at: (k) => [y, SC.PITCH_MAX - (k + N) * S] });   // 上限から下へ（上限を超えない）
    sweeps.push({ name: `pitch≈−89° yaw=${y.toFixed(3)}`, at: (k) => [y, -SC.PITCH_MAX + (k + N) * S] });
  }
  for (const sw of sweeps) {
    const seq = cube.normals.map(() => []);
    for (let k = -N; k <= N; k++) {
      const [y, p] = sw.at(k);
      const vb = SC.viewBasis(y, p);
      points++;
      for (let c = 0; c < 3; c++) {
        const a = Math.abs(vb.w[c]), r = Math.abs(vb.raw[c]);
        if (!(a === 0 || (a >= 2 ** -24 && a <= 1))) badDomain++;
        if (r !== 0) { minRaw = Math.min(minRaw, r); if (r < 2 ** -24) { snaps++; if (Math.abs(vb.pitch) >= 85 * Math.PI / 180) snapsHigh++; } }
        if (a !== 0) minAfter = Math.min(minAfter, a);
      }
      // 実数の値の符号との一致（0 にした成分を除く）。y は刻みの格子なので π の倍数にちょうどは来ない：
      //   sin y の符号 = y の符号（y≠0）、cos y の符号 = |y| < π/2 なら +。cos p > 0（|p| ≤ 89°）、sin p の符号 = p の符号
      const yy = vb.yaw, pp = vb.pitch;
      const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
      const ex = [-sgn(yy), Math.abs(yy) < Math.PI / 2 ? 1 : -1, -sgn(pp)];
      for (let c = 0; c < 3; c++) if (vb.w[c] !== 0 && sgn(vb.w[c]) !== ex[c]) signMismatch++;
      // u・v・w の直交（float の誤差の範囲）
      const d3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      if (Math.abs(d3(vb.u, vb.v)) > 1e-15 || Math.abs(d3(vb.u, vb.raw)) > 1e-15 || Math.abs(d3(vb.v, vb.raw)) > 1e-15) notOrtho++;
      cube.normals.forEach((nf, f) => seq[f].push(G.dotSign(nf, vb.w)));
    }
    // 面の符号の列が単調（行ったり来たりしない）
    for (const s of seq) {
      const up = s.every((x, i) => i === 0 || x >= s[i - 1]), down = s.every((x, i) => i === 0 || x <= s[i - 1]);
      if (!(up || down)) { nonMono++; if (VERBOSE) console.log('  単調でない', sw.name); }
    }
  }
  ok(badDomain === 0, `X2：${points} 視点で w の成分は 0 または [2⁻²⁴, 1]（外 ${badDomain}）`);
  ok(nonMono === 0, `X2：${sweeps.length} 本の掃引 × 6 面で、符号の列は単調（行ったり来たり ${nonMono}）`);
  ok(signMismatch === 0, `X2：0 でない成分の符号は実数の値の符号と一致（不一致 ${signMismatch}）`);
  ok(notOrtho === 0, 'u・v・w が直交（誤差 1e-15 以内）');
  ok(logs.length === 0, 'X2：dotSign の定義域の誤りが出ない');
  console.log(`  X2 の測定：${sweeps.length} 本の掃引・${points} 視点。0 でない生の成分の最小 ${minRaw.toExponential(4)}、0 にした成分 ${snaps} 個（うち |pitch| ≥ 85° のもの ${snapsHigh} 個）、0 にした後の最小 ${minAfter.toExponential(4)}`);
  ok(snaps === snapsHigh, '0 にした成分はすべて |pitch| ≥ 85° のとき（cos p が小さく、sin y・cos y の小ささと掛かる）');
  ok(minAfter >= 2 ** -24, '0 にした後の最小は 2⁻²⁴ 以上');
}

// ---------- T-V1：刻みごとの線の種類の変化は高々1回（真横をまたぐ所の付近の窓）
{
  const N = 1500;
  let windows = 0, worst = 0, crossed = 0, noneSteps = 0, noneBad = 0;
  const planes = [{ kind: 'int', m: [1, 0, -1], d: 0 }, { kind: 'int', m: [1, 1, 1], d: 1.5 }, { kind: 'float', n: G.planeDir(60, 45).n, d: 0.9 }, { kind: 'int', m: [0, 0, 1], d: 0 }];
  const centers = [];
  for (const c of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) for (const p of [0, SC.quantize(0.3), SC.quantize(-1)]) centers.push((k) => [SC.quantize(c) + k * S, p]);
  for (const y of [SC.quantize(0.5), SC.quantize(2)]) centers.push((k) => [y, k * S]);
  for (const plane of planes) {
    const sec = G.section(cube, plane);
    for (const at of centers) {
      windows++;
      const hist = new Map();
      for (let k = -N; k <= N; k += 1) {
        const [y, p] = at(k);
        const vb = SC.viewBasis(y, p), r = SC.buildDisplayList(cube, sec, vb.w);
        for (const it of r.list) if (it.kind === 'edge' || it.kind === 'outline' || it.kind === 'marker') {
          const key = `${it.kind}:${it.key}`;
          if (it.style === 'none') {
            noneSteps++;
            const [a, b] = it.key.split('-').map(Number), d = [0, 1, 2].map(c => cube.V[b][c] - cube.V[a][c]);
            const cr = [d[1] * vb.w[2] - d[2] * vb.w[1], d[2] * vb.w[0] - d[0] * vb.w[2], d[0] * vb.w[1] - d[1] * vb.w[0]];
            if (cr.some(x => x !== 0)) noneBad++;
            continue;
          }
          const h = hist.get(key) || { last: null, n: 0 };
          if (h.last !== null && h.last !== it.style) h.n++;
          h.last = it.style; hist.set(key, h);
        }
      }
      for (const h of hist.values()) { worst = Math.max(worst, h.n); if (h.n) crossed++; }
    }
  }
  ok(worst <= 1, `T-V1：${windows} の窓（±${N} 刻み）で、線の種類の変化は1つの物につき高々1回（最大 ${worst}、変化した物 ${crossed}）`);
  ok(crossed > 0, 'T-V1：変化そのものは起きている（窓が真横をまたいでいる）');
  ok(noneBad === 0, `T-V1：「描かない」が出た ${noneSteps} 件はすべて辺が視線と平行（点に縮む）`);
}

// ---------- T-V2：6通りの組（全12辺）
{
  const want = { 'front,front': 'solid', 'front,back': 'solid', 'front,side': 'solid', 'back,back': 'dashed', 'back,side': 'dashed', 'side,side': 'none' };
  const pairsOf = { front: 1, back: -1, side: 0 };
  const sec = G.section(cube, { kind: 'int', m: [0, 0, 1], d: 5 });   // 断面なし：辺だけを見る
  let checked = 0, bad = 0, drawBad = 0;
  for (const e of cube.edges) {
    const [f1, f2] = e.faces, n1 = cube.normals[f1], n2 = cube.normals[f2];
    const dir = [0, 1, 2].map(c => cube.V[e.b][c] - cube.V[e.a][c]);
    for (const [k, style] of Object.entries(want)) {
      const [s1, s2] = k.split(',');
      // n·w < 0 が前面。立方体の隣り合う面の法線は直交するので、w = −(a·n1 + b·n2)/4 + dir/4 で各面の向きを決められる（成分は 0・±1/4・±1/2）
      const a = pairsOf[s1], b = pairsOf[s2];
      const w = [0, 1, 2].map(c => -(a * n1[c] + b * n2[c]) / 4 + dir[c] / 4);
      const res = SC.buildDisplayList(cube, sec, w);
      const sides = [res.faces[f1], res.faces[f2]];
      const it = res.list.find(x => x.kind === 'edge' && x.key === `${e.a}-${e.b}`);
      checked++;
      if (sides[0] !== s1 || sides[1] !== s2 || it.style !== style || it.layer !== (style === 'solid' ? SC.LAYER.VISIBLE_EDGE : SC.LAYER.HIDDEN_EDGE)) { bad++; if (VERBOSE) console.log('  ', e, k, sides, it); }
      // 描画：その辺の線が、実線は --text・幅1.6、破線は --text-3・破線、描かないは線なし
      const log = drawLog(res.list, w);
      const p1 = log.proj(cube.V[e.a]), p2 = log.proj(cube.V[e.b]);
      const strokes = log.strokes.filter(s => near(s.from, p1) && near(s.to, p2));
      const okDraw = style === 'none' ? strokes.length === 0 : strokes.length === 1 && (style === 'solid' ? strokes[0].color === TH.text && strokes[0].dash.length === 0 : strokes[0].color === TH.text3 && strokes[0].dash.length === 2);
      if (!okDraw) { drawBad++; if (VERBOSE) console.log('  描画', e, k, strokes); }
    }
  }
  ok(bad === 0, `T-V2：12辺 × 6通り＝${checked} 件の一覧が表のとおり（違い ${bad}）`);
  ok(drawBad === 0, `T-V2：同じ ${checked} 件の描画の命令が表のとおり（違い ${drawBad}）`);
  // 実際の刻みの視点で現れる組。横横は w の2成分が同時に 0 のときだけで、刻みの格子の上では yaw = 0・pitch = 0（正面）だけ
  //   （π/2 の倍数で 0 でないものは格子に無い。pitch は ±89° まで。ただし ±89° 付近で 2⁻²⁴ 未満を 0 にした成分は別に数える）
  const seen = new Set();
  for (let i = 0; i < 4000; i++) {
    const y = SC.quantize(-Math.PI + (i % 80) * (2 * Math.PI / 80)), p = SC.quantize(-1.55 + Math.floor(i / 80) * 0.062);
    const f = SC.faceSides(cube, SC.viewBasis(y, p).w);
    for (const e of cube.edges) seen.add([f[e.faces[0]], f[e.faces[1]]].sort().join(','));
  }
  for (const y of [0, SC.quantize(Math.PI / 2)]) { const f = SC.faceSides(cube, SC.viewBasis(y, 0).w); for (const e of cube.edges) seen.add([f[e.faces[0]], f[e.faces[1]]].sort().join(',')); }
  console.log(`  刻みの視点で現れた組：${[...seen].sort().join(' / ')}`);
  const ss = []; for (const [y, p] of [[0, 0], [S, 0], [0, S], [SC.quantize(Math.PI / 2), 0], [SC.quantize(Math.PI), 0]]) { const f = SC.faceSides(cube, SC.viewBasis(y, p).w); ss.push(cube.edges.filter(e => f[e.faces[0]] === 'side' && f[e.faces[1]] === 'side').length); }
  ok(ss.join() === '4,0,0,0,0', `「横横」の辺の数：正面 4、1刻みずらすと 0、yaw≈π/2・π でも 0（${ss.join()}）`);
}

// ---------- T-V3：決定的
{
  const cases = [];
  for (const plane of [{ kind: 'int', m: [1, 1, 1], d: 1.5 }, { kind: 'float', n: G.planeDir(60, 45).n, snap: 3 }, { kind: 'int', m: [0, 0, 1], d: 1 }, { kind: 'int', m: [1, 0, 0], snap: 0 }]) for (const [y, p] of [[0.5, 0.4], [0, 0], [Math.PI / 2, 0], [-2, -1.5], [3, 1.6]]) cases.push({ plane, y, p });
  const run = () => cases.map(({ plane, y, p }) => { const sec = G.section(cube, plane), vb = SC.viewBasis(y, p), res = SC.buildDisplayList(cube, sec, vb.w); return JSON.stringify(res) + JSON.stringify(drawLog(res.list, vb.w, sec).calls); });
  const a = run(), b = run().reverse().reverse(), c = cases.map((_, i) => run()[cases.length - 1 - i]).reverse();
  ok(a.every((x, i) => x === b[i] && x === c[i]), `T-V3：${cases.length} 件で、一覧と描画の命令が毎回同じ`);
}

// ---------- 描画：大きさ 0・色・層の順
{
  const sec = G.section(cube, { kind: 'int', m: [1, 1, 1], d: 1.5 }), vb = SC.viewBasis(0.5, 0.4), res = SC.buildDisplayList(cube, sec, vb.w);
  for (const [w, h] of [[0, 300], [300, 0], [0, 0]]) {
    const ctx = mockCtx(w, h);
    const r = R.drawScene(ctx, res.list, geoOf(sec), { u: vb.u, v: vb.v, c: [0.5, 0.5, 0.5], scale: 100, width: w, height: h, dpr: 1 }, TH);
    ok(r === false && ctx.calls.length === 0, `大きさ ${w}×${h} の canvas では何もしない`);
  }
  const log = drawLog(res.list, vb.w, sec);
  const colors = new Set(log.calls.filter(c => c[0] === 'set' && /Style$/.test(c[1])).map(c => c[2]));
  ok([...colors].every(c => Object.values(TH).includes(c)), `色は theme の値だけ（${[...colors].join(', ')}）`);
  const dark = { ...TH, text: '#e6ebf2', text3: '#9aa7b7', primary: '#5aa2ff', primarySoft: '#1b2f4d', bg: '#151b24' };
  const ld = drawLog(res.list, vb.w, sec, dark);
  ok(ld.calls.filter(c => c[0] === 'set' && /Style$/.test(c[1])).every(c => Object.values(dark).includes(c[2])), '暗い theme では暗い theme の色だけ');
  // 描く順：一覧の層の順（塗り → 破線の輪郭 → 見える辺 → 実線の輪郭 → 名前）
  const order = log.items.map(x => x.layer);
  ok(order.every((l, i) => i === 0 || l >= order[i - 1]), '一覧の層の順に描く');
  ok(log.calls.filter(c => c[0] === 'fillText').length === 8, '頂点の名前は8つ');
  ok(log.calls.some(c => c[0] === 'fill') && log.calls.find(c => c[0] === 'set' && c[1] === 'globalAlpha')[2] === 0.85, '断面の塗りは --primary-soft・0.85');
  // 点の断面：見える頂点は塗った印、見えない頂点は中が空の印
  const pv = G.section(cube, { kind: 'int', m: [1, 1, 1], snap: 6 });
  for (const [y, p, want] of [[SC.quantize(-2.4), 0.5, 'filled'], [SC.quantize(-0.8), -0.5, 'hollow']]) {
    const w = SC.viewBasis(y, p).w, rr = SC.buildDisplayList(cube, pv, w), m = rr.list.find(x => x.kind === 'marker');
    const lg = drawLog(rr.list, w, pv), arcFill = lg.calls.filter(c => c[0] === 'set' && c[1] === 'fillStyle').map(c => c[2]);
    ok(m && m.style === want && arcFill.includes(want === 'filled' ? TH.primary : TH.bg), `頂点 G の点の断面：${want}`);
  }
}

// ---------- view.js の DOM を使わない部分：吸い付き・反転・説明の文・正面から
{
  const fr = V.planeFrame(cube, 0, 0);
  ok(fr.hmin === 0 && fr.hmax === 1 && fr.lo === -0.05 && fr.hi === 1.05, '傾き0：位置の範囲は高さ 0〜1 の外側 5% まで');
  ok(V.withSnap(fr, 0.004).snap === 0 && V.withSnap(fr, 0.004).d === 0, '幅の 0.5% 以内は頂点に吸い付く（番号の小さい頂点 A）');
  ok(V.withSnap(fr, 0.006).snap === null, '0.5% を超えると吸い付かない');
  const fr2 = V.planeFrame(cube, 45, 45);
  const sn = V.withSnap(fr2, fr2.h[6] - 0.001);
  ok(sn.snap === 6 && G.section(cube, V.planeOf(fr2, sn)).state === 'point', 'float の向きでも、吸い付くと頂点 G を通る（点の断面）');
  let flipsOk = 0, flips = 0;
  for (let th = 0; th <= 180; th += 7) for (let ph = 0; ph < 360; ph += 13) {
    const ps = { theta: th, phi: ph, d: 0.3125, snap: null }, q = V.flipPlane(ps);
    const a = V.planeFrame(cube, ps.theta, ps.phi).n, b = V.planeFrame(cube, q.theta, q.phi).n;
    flips++;
    if (a.every((x, c) => (x === 0 && b[c] === 0) || b[c] === -x) && q.d === -ps.d && V.flipPlane(q).theta === th && V.flipPlane(q).phi === ph) flipsOk++;
  }
  ok(flipsOk === flips, `表裏の反転で法線がちょうど −1 倍・2回で元に戻る（${flips} 組）`);
  const ps0 = { ...V.DEFAULT_PLANE };
  const sec0 = G.section(cube, V.planeOf(V.planeFrame(cube, 0, 0), ps0));
  ok(V.summaryOf(cube, sec0, V.planeFrame(cube, 0, 0), ps0) === '平面：z = 0.5　断面：四角形　面積 1（小数）', '平面を戻した状態の説明：平面の式・四角形・面積 1');
  const s1 = { theta: 45, phi: 0, d: 0, snap: 0 }, f1 = V.planeFrame(cube, 45, 0), sc1 = G.section(cube, V.planeOf(f1, s1));
  ok(V.summaryOf(cube, sc1, f1, s1) === '平面：x + z = 0　断面：線分（辺 AD）', `線分の説明（辺と重なるので「頂点を通る」は付けない）：${V.summaryOf(cube, sc1, f1, s1)}`);
  const se = { theta: 0, phi: 0, d: 1.04, snap: null }, sce = G.section(cube, V.planeOf(fr, se));
  ok(V.summaryOf(cube, sce, fr, se) === '平面：z = 1.04　断面なし（平面が立体と交わりません）', '断面なしの説明');
  const sn2 = { theta: 0, phi: 0, d: 0.992, snap: null }, scn = G.section(cube, V.planeOf(fr, sn2));
  ok(V.summaryOf(cube, scn, fr, sn2) === '平面：z = 0.992　断面：四角形　面積 1（小数）', `座標平面では「近く」を書かない：${V.summaryOf(cube, scn, fr, sn2)}`);
  const frn = V.planeFrame(cube, 54, 45), sn3 = { theta: 54, phi: 45, d: frn.h[6] - 0.008 * frn.W, snap: null }, scn3 = G.section(cube, V.planeOf(frn, sn3));
  ok(V.summaryOf(cube, scn3, frn, sn3).endsWith('。頂点 G の近く'), `ほかの向きでは 1% 以内は「近く」：${V.summaryOf(cube, scn3, frn, sn3)}`);
  // 断面を正面から：w が −n の向き（pitch の上限の内側）
  let faceBad = 0;
  for (const [th, ph] of [[0, 0], [45, 45], [60, 200], [90, 30], [120, 300], [179, 10], [180, 0]]) {
    const n = V.planeFrame(cube, th, ph).n, L = Math.hypot(...n), f = SC.faceOnView(n), w = SC.viewBasis(f.yaw, f.pitch).raw;
    const cos = -(n[0] * w[0] + n[1] * w[1] + n[2] * w[2]) / L;
    if (!(cos > Math.cos(1.001 * Math.PI / 180) || (th < 1.5 || th > 178.5))) faceBad++;
    if (!(Math.abs(f.pitch) <= SC.PITCH_MAX)) faceBad++;
  }
  ok(faceBad === 0, '断面を正面から：視線が平面の法線と一致（真上・真下は ±89° まで）');
}

// ---------- 座標平面（x = 一定・y = 一定・z = 一定）
{
  // 数の表示と「≈」：0.01 刻みの値（k/100、−5〜105 と負の向き）は丸めにならず ≈ を付けない
  let fmtBad = 0;
  for (let k = -105; k <= 105; k++) { const f = V.fmtNum(k / 100); if (f.approx || f.text !== (k < 0 ? '−' + String(-k / 100) : String(k / 100))) fmtBad++; }
  ok(fmtBad === 0, `k/100（k = −105〜105）はそのまま表示し ≈ を付けない（違い ${fmtBad}）`);
  const F = (v) => { const f = V.fmtNum(v); return (f.approx ? '≈' : '=') + f.text; };
  ok(F(1 / 3) === '≈0.3333' && F(0.1 + 0.2) === '≈0.3' && F(0.3) === '=0.3' && F(-0) === '=0' && F(-0.05) === '=−0.05' && F(1.5) === '=1.5' && F(0.12345) === '≈0.1235' && F(0.00004) === '≈0',
    `丸めたときだけ ≈（1/3 ${F(1 / 3)}・0.1+0.2 ${F(0.1 + 0.2)}・0.3 ${F(0.3)}・−0 ${F(-0)}・0.12345 ${F(0.12345)}）`);
  // 平面の式
  const eq = (th, ph, d) => V.equationOf(V.planeFrame(cube, th, ph), { d, snap: null });
  const want = [[90, 0, 0.25, 'x = 0.25'], [90, 180, -0.25, 'x = 0.25'], [90, 90, 0.7, 'y = 0.7'], [90, 270, -0.7, 'y = 0.7'], [0, 0, 0.5, 'z = 0.5'], [180, 0, -0.5, 'z = 0.5'],
    [180, 0, 0.05, 'z = −0.05'], [54, 45, 1, null], [45, 0, 1, 'x + z = 1'], [135, 180, -1, 'x + z = 1'], [90, 45, 1.5, 'x + y = 1.5'], [90, 315, 0, 'x − y = 0'], [45, 90, 1 / 3, 'y + z ≈ 0.3333']];
  const eqBad = want.filter(([th, ph, d, w]) => eq(th, ph, d) !== w);
  ok(eqBad.length === 0, `平面の式（先頭の係数を正に・軸は「x = 値」・小数の法線は式なし）${JSON.stringify(eqBad.map(x => [x[3], eq(x[0], x[1], x[2])]))}`);
  // 座標の範囲・端に収める・吸い付き（0.5% 以内）
  let rangeBad = 0;
  for (const [th, ph] of [[90, 0], [90, 180], [90, 90], [90, 270], [0, 0], [180, 0]]) {
    const fr = V.planeFrame(cube, th, ph), ax = V.axisOf(fr), r = V.coordRange(fr, ax);
    if (r.kmin !== -5 || r.kmax !== 105) rangeBad++;
    const c = (k) => ax.sign * V.coordPlane(fr, ax, k).d, sn = (k) => V.coordPlane(fr, ax, k).snap;
    if (c(200) !== 1.05 || c(-50) !== -0.05 || c(37) !== 0.37 || sn(37) !== null) rangeBad++;
    if (sn(0) === null || c(0) !== 0 || sn(100) === null || c(100) !== 1 || sn(1) !== null || sn(99) !== null) rangeBad++;
    const ty = (v) => V.coordPlaneTyped(fr, ax, v);
    if (ty(0.004).snap === null || ax.sign * ty(0.004).d !== 0 || ty(0.006).snap !== null || ax.sign * ty(0.006).d !== 0.006 || ax.sign * ty(2).d !== 1.05 || ax.sign * ty(-3).d !== -0.05 || ax.sign * ty(0.996).d !== 1 || ty(0.994).snap !== null) rangeBad++;
  }
  ok(rangeBad === 0, `座標の範囲は −0.05〜1.05（k −5〜105）。範囲の外は端に、0・1 の近く（0.004・0.996）は頂点に吸い付き、0.006・0.994・0.01 は吸い付かない。ちょうど 0.5% の境目は float の比べ方による（6 方向、違い ${rangeBad}）`);
  // 座標平面の断面：整数の法線で、0 < c < 1 の 99 個の値すべてで正方形（面積がちょうど 1）
  let secBad = 0, nInt = 0;
  for (const name of ['x', 'y', 'z']) {
    const [th, ph] = V.COORD_PRESETS[name], fr = V.planeFrame(cube, th, ph), ax = V.axisOf(fr);
    if (ax.name !== name || ax.sign !== 1) secBad++;
    for (let k = 1; k < 100; k++) {
      const ps = V.coordPlane(fr, ax, k), pl = V.planeOf(fr, ps), sec = G.section(cube, pl);
      if (pl.kind === 'int') nInt++;
      if (sec.state !== 'polygon' || sec.area !== 1 || sec.vertexCount !== 4 || sec.stage.some(x => x !== 0)) secBad++;
      if (V.summaryOf(cube, sec, fr, ps) !== `平面：${name} = ${k / 100}　断面：四角形　面積 1（小数）`) secBad++;
    }
  }
  ok(secBad === 0 && nInt === 297, `x・y・z = k/100（k = 1〜99）：整数の法線（${nInt}）で、断面は面積ちょうど 1 の四角形・符号はすべて段0（厳密）・説明の文（違い ${secBad}）`);
  // 吸い付いて面と重なるとき：「頂点を通る」は付けない。点のときは付ける
  const frz = V.planeFrame(cube, 0, 0), z0 = V.coordPlane(frz, V.axisOf(frz), 0);
  ok(V.summaryOf(cube, G.section(cube, V.planeOf(frz, z0)), frz, z0) === '平面：z = 0　断面：面 ABCD と重なる　面積 1（小数）', `z = 0：${V.summaryOf(cube, G.section(cube, V.planeOf(frz, z0)), frz, z0)}`);
  const frf = V.planeFrame(cube, 180, 0), z1 = V.coordPlane(frf, V.axisOf(frf), 100);
  ok(V.summaryOf(cube, G.section(cube, V.planeOf(frf, z1)), frf, z1) === '平面：z = 1　断面：面 EFGH と重なる　面積 1（小数）', '表裏を反転しても z = 1 と書く');
  const frp = V.planeFrame(cube, 54, 45), pp = V.withSnap(frp, frp.h[0]);
  ok(V.summaryOf(cube, G.section(cube, V.planeOf(frp, pp)), frp, pp) === '断面：点（頂点 A）。頂点 A を通る', '小数の法線・点の断面：式は付けず「頂点を通る」は付ける');
  // 座標軸：層1・3本・立体の外だけ（立方体では [−0.35, 0] と [1, 1.45]）・原点 O
  const spans = SC.axisSpans(cube);
  ok(JSON.stringify(spans.map(a => a.spans)) === JSON.stringify([[[-0.35, 0], [1, 1.45]], [[-0.35, 0], [1, 1.45]], [[-0.35, 0], [1, 1.45]]]), `立方体の座標軸の区間 ${JSON.stringify(spans.map(a => a.spans))}`);
  let axBad = 0, axN = 0;
  for (const pl of [{ kind: 'int', m: [0, 0, 1], d: 0.5 }, { kind: 'int', m: [1, 1, 1], d: 1.5 }, { kind: 'int', m: [1, 1, 1], snap: 6 }, { kind: 'float', n: G.planeDir(60, 45).n, d: 0.9 }, { kind: 'int', m: [0, 0, 1], d: 5 }]) {
    const sec = G.section(cube, pl);
    for (const [y, p] of [[0.5, 0.4], [0, 0], [Math.PI / 2, 0], [-2, -1.5], [3, 1.6], [0.2, SC.PITCH_MAX]]) {
      const w = SC.viewBasis(y, p).w, a = SC.buildDisplayList(cube, sec, w, { axes: true }), b = SC.buildDisplayList(cube, sec, w);
      axN++;
      const bad = SC.checkInvariants(cube, sec, a);
      // 軸を足しても、ほかの物（層2〜8）は軸なしと同じ並び
      const rest = a.list.filter(x => x.kind !== 'axis' && x.kind !== 'origin');
      if (bad.length || JSON.stringify(rest) !== JSON.stringify(b.list) || a.list.filter(x => x.kind === 'axis').length !== 3 || a.list[0].kind !== 'axis') { axBad++; if (VERBOSE) console.log(bad); }
    }
  }
  ok(axBad === 0, `座標軸を足した一覧（${axN} 件）：不変条件が守られ、軸は先頭（層1）、ほかの物は軸なしと同じ`);
  // 描画：軸は最初に --text-3 で描き、x・y・z と O の文字がある
  const sec = G.section(cube, { kind: 'int', m: [0, 0, 1], d: 0.5 }), vb = SC.viewBasis(0.5, 0.4), res = SC.buildDisplayList(cube, sec, vb.w, { axes: true });
  const lg = drawLog(res.list, vb.w, sec);
  const texts = lg.calls.filter(c => c[0] === 'fillText').map(c => c[1]);
  ok(['x', 'y', 'z', 'O'].every(t => texts.includes(t)) && texts.length === 12, `軸の名前と原点（${texts.join('')}）`);
  ok(lg.strokes.length && lg.strokes[0].color === TH.text3 && lg.strokes.slice(0, 6).every(s => s.color === TH.text3 && s.dash.length === 0), '軸は最初に --text-3 の実線で描く（6 区間）');
  ok(lg.calls.filter(c => c[0] === 'set' && /Style$/.test(c[1])).every(c => Object.values(TH).includes(c[2])), '軸を足しても色は theme の値だけ');
  // 軸が視線と平行（真上から z 軸）でも描ける
  const top = [0, 0, -1], lt = drawLog(SC.buildDisplayList(cube, sec, top, { axes: true }).list, top, sec);
  ok(lt.calls.filter(c => c[0] === 'fillText' && c[1] === 'z').length === 1, '軸が視線と平行でも名前は描く（矢印は描かない）');
}

// ---------- S2b：直方体・三角柱の初めの平面・座標の向きの説明・座標平面の吸い付き（0.005）
{
  const { CUBOID, PRISM } = await import('../js/solid/shapes.js');
  const cuboid = G.loadSolid(CUBOID), prism = G.loadSolid(PRISM);
  ok(JSON.stringify([cube, cuboid, prism].map(x => V.defaultPlane(x).d)) === '[0.5,2,1]', '初めの平面：立方体 z = 0.5・直方体 z = 2・三角柱 z = 1');
  ok(V.axesText(prism) === '座標は頂点 A が原点 O で、AB が x 軸、AC が y 軸、AD が z 軸の向きです。' && V.axesText(cuboid).includes('AD が y 軸'), '座標の向きの説明は立体の辺から作る');
  let bad = 0;
  for (const [x, th, ph, kmin, kmax, top] of [[cuboid, 0, 0, -20, 420, 4], [cuboid, 90, 0, -10, 210, 2], [cuboid, 90, 90, -15, 315, 3], [cuboid, 180, 0, -20, 420, 4], [prism, 0, 0, -10, 210, 2], [prism, 90, 0, -10, 210, 2]]) {
    const fr = V.planeFrame(x, th, ph), ax = V.axisOf(fr), r = V.coordRange(fr, ax);
    if (r.kmin !== kmin || r.kmax !== kmax) { bad++; if (VERBOSE) console.log(r); }
    const c = (k) => V.coordPlane(fr, ax, k), t = (v) => V.coordPlaneTyped(fr, ax, v);
    // 刻みの点：頂点の座標とちょうど同じ値だけ吸い付く（0.01・top−0.01 は吸い付かない。幅の 0.5% が 0.01 を超えても）
    if (c(1).snap !== null || c(top * 100 - 1).snap !== null || c(0).snap === null || c(top * 100).snap === null) bad++;
    for (let k = kmin; k <= kmax; k++) { const p = c(k); if ((p.snap !== null) !== (k === 0 || k === top * 100)) bad++; }
    if (t(0.004).snap === null || t(0.006).snap !== null || t(top - 0.004).snap === null || t(top - 0.006).snap !== null) bad++;
  }
  ok(bad === 0, `座標平面の吸い付きは頂点の座標との差 0.005 以内（直方体・三角柱の 6 方向、範囲の中の刻みの点をすべて。違い ${bad}）`);
  // 傾いた平面は今までどおり幅の 0.5%
  const fr = V.planeFrame(cuboid, 54, 45), sn = V.withSnap(fr, fr.h[6] - 0.004 * fr.W);
  ok(sn.snap === 6 && V.withSnap(fr, fr.h[6] - 0.006 * fr.W).snap === null, '傾いた平面の吸い付きは幅の 0.5%（直方体）');
}

console.error = realErr;
console.log(`solid_view: ${pass} OK, ${fail} FAIL（${((Date.now() - T0) / 1000).toFixed(1)}秒）`);
process.exit(fail ? 1 : 0);

// ---------- 道具
function mockCtx(w, h) {
  const calls = [];
  const st = { strokeStyle: '', fillStyle: '', lineWidth: 1, globalAlpha: 1, font: '', textAlign: '', textBaseline: '', lineCap: '', lineJoin: '' };
  const ctx = { canvas: { width: w, height: h }, calls };
  for (const k of Object.keys(st)) Object.defineProperty(ctx, k, { get: () => st[k], set: (v) => { st[k] = v; calls.push(['set', k, v]); } });
  for (const m of ['save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'stroke', 'fill', 'arc', 'fillText', 'strokeText', 'clearRect', 'setTransform']) ctx[m] = (...a) => calls.push([m, ...a]);
  ctx.setLineDash = (d) => calls.push(['setLineDash', d.slice()]);
  return ctx;
}
function geoOf(sec) { return { V: cube.V, names: cube.names, pts: new Map(sec ? sec.ids.map((id, i) => [id, sec.points[i]]) : []) }; }
function near(a, b) { return Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9; }
// 描画の命令を記録して、線（色・破線・始点・終点）にまとめる
function drawLog(list, w, sec = null, theme = TH) {
  const vb = SC.viewBasis(0, 0);
  // w だけが与えられたとき、投影の向きは w に直交する u・v を作る（描画の命令の比べ合いに使うだけ）
  const wn = Math.hypot(...w) ? w.map(x => x / Math.hypot(...w)) : vb.raw;
  const a = Math.abs(wn[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  let u = cr(a, wn); const lu = Math.hypot(...u); u = u.map(x => x / lu);
  const v = cr(wn, u);
  const proj = { u, v, c: [0.5, 0.5, 0.5], scale: 100, width: 400, height: 300, dpr: 2 };
  const ctx = mockCtx(800, 600);
  R.drawScene(ctx, list, geoOf(sec), proj, theme);
  const P = R.projector(proj);
  const strokes = [];
  let color = '', dash = [], from = null, to = null;
  for (const c of ctx.calls) {
    if (c[0] === 'set' && c[1] === 'strokeStyle') color = c[2];
    if (c[0] === 'setLineDash') dash = c[1];
    if (c[0] === 'moveTo') from = [c[1], c[2]];
    if (c[0] === 'lineTo') to = [c[1], c[2]];
    if (c[0] === 'stroke' && from && to) strokes.push({ color, dash, from, to });
    if (c[0] === 'beginPath') { from = null; to = null; }
  }
  return { calls: ctx.calls, strokes, proj: P, items: list };
}
