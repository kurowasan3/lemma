// S3（S2a 実装計画 v3 §14・§16）：ブラウザのエンジン（Chromium・WebKit）で、誤差の無い変換（TwoProduct・TwoSum・展開）が厳密であること、
// 三角関数の表のビット、3段の符号の判定の境目の結果が Node と同じであることを確かめる。仕様の本文の確認とは別の、実際の振る舞いの確認。
//   node tests/e2e_solid_eft.mjs                    Chromium
//   node tests/e2e_solid_eft.mjs --browser webkit   WebKit（CI で。iPhone の Safari と同じエンジン。ただし本物の iOS Safari ではない）
import { chromium, webkit } from 'playwright';
import { startServer } from './ui_screens.mjs';
import * as G from '../js/solid/geom.js';
import { CUBE } from '../js/solid/shapes.js';
import * as SC from '../js/solid/scene.js';
import { bitsOf } from './solid_oracle.mjs';

const name = process.argv.includes('--browser') ? process.argv[process.argv.indexOf('--browser') + 1] : 'chromium';
const engine = { chromium, webkit }[name];
const srv = await startServer();
const browser = await engine.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

// Node で計算した境目の結果（ブラウザと比べる）
const cube = G.loadSolid(CUBE);
const cases = [];
for (const [th, ph] of [[60, 45], [90, 45], [90, 30], [45, 45], [30, 135], [89, 1], [91, 359], [120, 225]]) {
  const dir = G.planeDir(th, ph);
  for (let k = 0; k < 8; k++) {
    const plane = dir.kind === 'int' ? { kind: 'int', m: dir.m, snap: k } : { kind: 'float', n: dir.n, snap: k };
    const r = G.section(cube, plane), c = G.classify(cube, plane);
    cases.push({ th, ph, k, plane, state: r.state, ids: r.ids.join(' '), sign: Array.from(c.sign).join(), stage: Array.from(c.stage).join(), area: r.area === null ? null : bitsOf(r.area).toString() });
  }
}
// 吸い付きの境目（幅のちょうど 1%）の d と、その隣の float
for (const d of [0.01, 1 - 0.01, 0.01 * 3, 3 - 0.03]) for (const dd of [d, d * (1 + 2 ** -52), d * (1 - 2 ** -53)]) {
  const plane = { kind: 'int', m: [1, 1, 1], d: dd }, r = G.section(cube, plane);
  cases.push({ plane, state: r.state, ids: r.ids.join(' '), sign: r.sign.join(), area: r.area === null ? null : bitsOf(r.area).toString() });
}
const tableBits = G.SIN_TABLE.map(x => bitsOf(x).toString());
// 描く物の一覧（工程2）：視線と断面のいくつかの組の結果（計画 §9.3 の T-V4 の準備）
const views = [[0, 1, 0], [-2, 3, -2], [0, 10, -5], [1, 10, -5], [-1, 0, 0], [3, -5, 7]].map(w => w.map(x => x / 16));
const scenes = [];
for (const plane of [{ kind: 'int', m: [1, 0, -1], d: 0 }, { kind: 'int', m: [1, 1, 1], d: 1.5 }, { kind: 'int', m: [1, 1, 1], d: 0 }, { kind: 'float', n: G.planeDir(60, 45).n, snap: 3 }]) for (const w of views) {
  scenes.push({ plane, w, list: JSON.stringify(SC.buildDisplayList(cube, G.section(cube, plane), w)) });
}

try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto(srv.url + 'privacy.html');
  const res = await page.evaluate(async ({ cases, tableBits, scenes }) => {
    const G = await import('/js/solid/geom.js'), O = await import('/tests/solid_oracle.mjs'), S = await import('/js/solid/shapes.js'), SC = await import('/js/solid/scene.js');
    const out = { ua: navigator.userAgent };
    // 表のビット
    out.tableSame = G.SIN_TABLE.every((x, k) => O.bitsOf(x).toString() === tableBits[k]);
    // TwoProduct・TwoSum・展開を BigInt と照合（種つきの乱数）
    const R = O.rng(5);
    const rnd = () => { const e = Math.floor(R() * 80) - 40; return (R() < 0.5 ? -1 : 1) * (1 + R()) * 2 ** e; };
    let bad = 0, n = 0;
    for (let i = 0; i < 20000; i++) {
      const a = rnd(), b = rnd();
      const [x, y] = G.twoProduct(a, b); if (!O.fromFloat(x).add(O.fromFloat(y)).eq(O.fromFloat(a).mul(O.fromFloat(b)))) bad++;
      const [p, q] = G.twoSum(a, b); if (!O.fromFloat(p).add(O.fromFloat(q)).eq(O.fromFloat(a).add(O.fromFloat(b)))) bad++;
      const as = [rnd(), rnd(), rnd()], bs = [rnd(), rnd(), rnd()], c = rnd(), e = G.dotExpansion(as, bs, c);
      let ex = O.fromFloat(c); for (let k = 0; k < 3; k++) ex = ex.add(O.fromFloat(as[k]).mul(O.fromFloat(bs[k])));
      let sm = O.Q0; for (const z of e) sm = sm.add(O.fromFloat(z));
      if (!sm.eq(ex) || G.expansionSign(e) !== ex.sign()) bad++;
      n += 3;
    }
    out.eft = { n, bad };
    // 境目の結果が Node と同じ
    const cube = G.loadSolid(S.CUBE);
    const diff = [];
    for (const c of cases) {
      const r = G.section(cube, c.plane), cl = G.classify(cube, c.plane);
      const got = { state: r.state, ids: r.ids.join(' '), sign: Array.from(cl.sign).join(), area: r.area === null ? null : O.bitsOf(r.area).toString() };
      if (c.stage !== undefined) got.stage = Array.from(cl.stage).join();
      for (const k of Object.keys(got)) if (got[k] !== c[k]) diff.push({ case: c.plane, k, node: c[k], here: got[k] });
    }
    out.diff = diff.slice(0, 5); out.diffN = diff.length; out.cases = cases.length;
    // 段2を通った頂点の数（φ=45° などで本当に段2を通っていること）
    out.stage2 = cases.filter(c => c.stage && c.stage.includes('2')).length;
    out.sceneDiff = scenes.filter(x => JSON.stringify(SC.buildDisplayList(cube, G.section(cube, x.plane), x.w)) !== x.list).length;
    out.scenes = scenes.length;
    // X2（工程3）：このエンジンの Math.sin・Math.cos で、刻みの視点の w の成分が定義域に入り、面の符号の列が単調
    {
      const St = SC.ANGLE_STEP, N = 1500;
      let pts = 0, dom = 0, nonMono = 0, snaps = 0;
      const sweeps = [];
      for (const c0 of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) for (const p of [0, SC.quantize(0.2), SC.quantize(-0.7), SC.PITCH_MAX, -SC.PITCH_MAX]) sweeps.push((k) => [SC.quantize(c0) + k * St, p]);
      for (const y of [0, SC.quantize(Math.PI / 2), SC.quantize(0.6), SC.quantize(Math.PI)]) { sweeps.push((k) => [y, k * St]); sweeps.push((k) => [y, SC.PITCH_MAX - (k + N) * St]); sweeps.push((k) => [y, -SC.PITCH_MAX + (k + N) * St]); }
      for (const at of sweeps) {
        const seq = cube.normals.map(() => []);
        for (let k = -N; k <= N; k++) {
          const [y, p] = at(k), vb = SC.viewBasis(y, p); pts++;
          for (let c = 0; c < 3; c++) { const a = Math.abs(vb.w[c]); if (!(a === 0 || (a >= 2 ** -24 && a <= 1))) dom++; if (vb.raw[c] !== 0 && Math.abs(vb.raw[c]) < 2 ** -24) snaps++; }
          cube.normals.forEach((nf, f) => seq[f].push(G.dotSign(nf, vb.w)));
        }
        for (const s of seq) if (!(s.every((x, i) => !i || x >= s[i - 1]) || s.every((x, i) => !i || x <= s[i - 1]))) nonMono++;
      }
      out.x2 = { sweeps: sweeps.length, pts, dom, nonMono, snaps };
    }
    return out;
  }, { cases, tableBits, scenes });
  console.log(`  ${name}：${res.ua}`);
  ok(res.tableSame, `${name}：三角関数の表のビットが Node と同じ`);
  ok(res.eft.bad === 0, `${name}：TwoProduct・TwoSum・展開 ${res.eft.n} 件がすべて BigInt と一致`);
  ok(res.diffN === 0 && res.stage2 > 0, `${name}：境目の ${res.cases} 例（段2を通る例 ${res.stage2}）の種類・識別子・符号・段・面積のビットが Node と同じ ${JSON.stringify(res.diff)}`);
  ok(res.sceneDiff === 0, `${name}：描く物の一覧（${res.scenes} 組の断面と視線）が Node と同じ`);
  ok(res.x2.dom === 0 && res.x2.nonMono === 0, `${name}：X2 ${res.x2.sweeps} 本の掃引・${res.x2.pts} 視点で w は定義域の中、面の符号は単調（外 ${res.x2.dom}・行ったり来たり ${res.x2.nonMono}・0 にした成分 ${res.x2.snaps}）`);
  ok(errs.length === 0, `${name}：ページのエラーなし ${errs}`);
  await ctx.close();
}
catch (e) { fail++; console.log('FAIL 例外', e); }

await browser.close(); srv.close();
console.log(`誤差の無い変換と境目（${name}）：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
