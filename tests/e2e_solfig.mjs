// 解説の図（Phase 2：DOM 接続）のブラウザでの確認（Playwright・Chromium、幅 390）
//   node tests/e2e_solfig.mjs
// 今のデータに解説の図は無い。テストの中だけ、通信の差し替えで A-COM-276 の本文に sf（解説の図）を足して確かめる。
// あわせて、既存のグラフ（Graph の既定・グラフの画面・問題の図のシート）の動きが変わっていないことを確かめる。
// 待ちは、できるだけ状態（[data-on]・[data-err]・要素の出入り・グラフの登録）を待つ。固定時間の待ちは使わない（監査 F14）。
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { createMockSupabase } from './mock-supabase.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const mock = createMockSupabase({ key: 'sb_publishable_e2e' });
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  if (p.startsWith('/mock/')) {
    let body = ''; req.on('data', c => { body += c; });
    req.on('end', async () => { const r = await mock.handle({ method: req.method, url: req.url, headers: req.headers, body: body || null }); res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(r.body); });
    return;
  }
  if (p === '/js/config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    const v = fs.readFileSync(path.join(root, 'js/config.js'), 'utf8').match(/FILE_VERSION = '([^']+)'/)[1];
    return res.end(`export const FILE_VERSION = '${v}';\nexport const SUPABASE_URL = 'http://localhost:${server.address().port}/mock';\nexport const SUPABASE_KEY = 'sb_publishable_e2e';`);
  }
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, r));
const U = `http://localhost:${server.address().port}/`;

let fail = 0, pass = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL', msg); } };
const browser = await chromium.launch();

// テストだけの解説の図（A-COM-276 は (1)(2) の2つの節で、どちらも「答」の枠で終わる）
const SF = [
  { id: '全体の図', type: 'plot', place: { part: '', at: 'start' }, title: '全体の見出し', caption: '全体の説明 $y=x^2$', alt: '放物線のグラフ', mode: '2d', view: [-3, 3, -1, 5], exprs: ['y=x^2'] },
  { id: '小問1の図', type: 'plot', place: { part: '(1)', at: 'end' }, title: '小問1の"見出し"<b>', caption: '直線 $y=ax$ を動かす', alt: '傾き a の直線', mode: '2d', view: [-4, 4, -4, 4], exprs: ['y=ax'], params: { a: { min: -2, max: 3, step: 0.5, init: 1.5 } } },
  { id: '図形', type: 'geom', place: { part: '(2)', at: 'start' }, caption: '三角形', alt: '三角形', fallback: '三角形ABCの図（あとで描く）', points: { A: [0, 0], B: [1, 0], C: [0, 1] }, items: [{ kind: 'polygon', of: ['A', 'B', 'C'] }] },
  { id: '壊れた式', type: 'plot', place: { part: '(2)', at: 'end' }, caption: '読めない式', alt: '読めない式', fallback: '式を読めないときの文', mode: '2d', view: [-1, 1, -1, 1], exprs: ['y=((x'] },
];
// 自己採点の形で解く（答え合わせのボタン #reveal を出すため。tests/e2e.mjs と同じ書き方）
const old = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/state-v0.6.json'), 'utf8'));
const SELF = JSON.stringify({ ...old, settings: { ...old.settings, answer: 'self' } });
// 問題番号 → 本文の塊。data/index.json の bodies.chunks にある塊を読み、その問題を含む塊がちょうど1つであることを確かめて返す。
//   塊のファイル名は決め打ちしない（権利の台帳で配信を絞ると、塊の分け方が変わるため）
const IX = JSON.parse(fs.readFileSync(path.join(root, 'data/index.json'), 'utf8'));
const chunkCache = new Map();
const readChunk = (c) => { if (!chunkCache.has(c)) chunkCache.set(c, JSON.parse(fs.readFileSync(path.join(root, 'data', IX.bodies.dir, `${c}.json`), 'utf8'))); return chunkCache.get(c); };
function chunkOf(id) {
  const hits = Object.keys(IX.bodies.chunks).filter(c => Object.prototype.hasOwnProperty.call(readChunk(c), id));
  if (hits.length !== 1) throw new Error(`${id} を含む本文の塊が ${hits.length} 個（配信していない問題か、塊が壊れている）`);
  return hits[0];
}
// inject：{ 問題番号: sf }。既定は A-COM-276 に SF。塊は chunkOf で探す。
//   差し替えた記録（page.injected）と、塊に問題が無かったときの誤り（page.injectErrors）を残し、テストで確かめる
async function newPage({ width = 390, sf = SF, inject = sf ? { 'A-COM-276': sf } : {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lemma.v2', s); } }, SELF);
  const page = await ctx.newPage();
  page.errors = []; page.warns = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); if (m.type() === 'warning') page.warns.push(m.text()); });
  page.injected = []; page.injectErrors = [];
  const byChunk = {};
  for (const [id, f] of Object.entries(inject)) (byChunk[chunkOf(id)] ||= {})[id] = f;
  for (const [chunk, byId] of Object.entries(byChunk)) await page.route(`**/${IX.bodies.dir}/${chunk}.json*`, async (route) => {
    const r = await route.fetch(); const d = await r.json();
    for (const [id, f] of Object.entries(byId)) {
      if (!d[id]) { page.injectErrors.push(`${chunk} に ${id} が無い`); continue; }
      d[id] = { ...d[id], sf: f };
      page.injected.push({ id, chunk, url: new URL(route.request().url()).pathname });
    }
    await route.fulfill({ response: r, body: JSON.stringify(d), headers: { ...r.headers(), 'content-type': 'application/json' } });
  });
  return page;
}
// 差し替えが、その問題を含む塊（chunkOf）で1回以上行われ、誤りが無いこと
const injectedOk = (P, id) => P.injectErrors.length === 0 && P.injected.some(x => x.id === id && x.chunk === chunkOf(id) && x.url.endsWith(`/${IX.bodies.dir}/${chunkOf(id)}.json`));
// 状態を待つ
const ready = async (P, hash = '#today') => { await P.goto(U + hash); await P.waitForFunction(() => !!(window.__lemma && window.__lemma.solfig)); };
const openProblem = async (P, ids) => { await P.evaluate((x) => __lemma.open(x), ids); await P.locator('#conf button').nth(1).waitFor({ state: 'visible' }); };
const settled = (P) => P.waitForFunction(() => document.querySelector('#solbox .sol') && [...document.querySelectorAll('.sfig-body')].every(b => b.dataset.on || b.dataset.err));
const showSolution = async (P) => { await P.locator('#conf button').nth(1).click(); await P.click('#reveal'); await settled(P); };
const reveal = async (P, id = 'A-COM-276') => { await ready(P); await openProblem(P, [id]); await showSolution(P); };
// 状態が来なければ false（時間切れを失敗として数える）
const waitTrue = (P, fn, arg) => P.waitForFunction(fn, arg, { timeout: 3000 }).then(() => true, () => false);
const nGraphs = (P) => P.evaluate(() => __lemma.solfig.graphs().length);

try {
  // 0. 塊の見つけ方：配信している問題はちょうど1つの塊にあり、無い問題は誤りになる
  {
    let threw = '';
    try { chunkOf('ZZ-NONE-000'); } catch (e) { threw = e.message; }
    ok(/0 個/.test(threw), `無い問題番号では塊を決められない（${threw}）`);
    const c = chunkOf('A-COM-276');
    ok(Object.keys(IX.bodies.chunks).includes(c) && !!readChunk(c)['A-COM-276'], `A-COM-276 の塊は ${c}（index の塊の一覧にあり、中に問題がある）`);
  }
  // 1. 位置・描画・代わりの文・読み上げ
  {
    const P = await newPage();
    await ready(P); await openProblem(P, ['A-COM-276']);
    ok(await P.locator('.sfig').count() === 0, '答え合わせの前は解説の図を出さない');
    await showSolution(P);
    ok(injectedOk(P, 'A-COM-276'), `通信の差し替え：A-COM-276 を含む塊（${chunkOf('A-COM-276')}）に sf を足した（${JSON.stringify(P.injected)} ${P.injectErrors}）`);
    ok(await P.locator('.sol .sfig').count() === 4, '解説の中に図の枠が4つ');
    const pos = await P.evaluate(() => {
      const sol = document.querySelector('.sol');
      const figs = [...sol.querySelectorAll('.sfig')].map(f => f.dataset.sfig);
      const first = sol.firstElementChild.dataset.sfig;
      const s1 = sol.querySelector('section[data-part="(1)"] .sb'), s2 = sol.querySelector('section[data-part="(2)"] .sb');
      const s1Last = s1.lastElementChild.dataset.sfig, s1Prev = s1.lastElementChild.previousElementSibling.className;
      const s2First = s2.firstElementChild.dataset.sfig, s2Last = s2.lastElementChild.dataset.sfig, s2Prev = s2.lastElementChild.previousElementSibling.className;
      const inAns = !!sol.querySelector('.ansrow .sfig');
      return { figs, first, s1Last, s1Prev, s2First, s2Last, s2Prev, inAns };
    });
    ok(pos.first === 'A-COM-276:全体の図', '全体 冒頭：解説の最初');
    ok(pos.s1Last === 'A-COM-276:小問1の図' && pos.s1Prev === 'ansrow', '(1) 末尾：(1) の節の中で「答」の枠の後');
    ok(pos.s2First === 'A-COM-276:図形', '(2) 冒頭：(2) の節の最初');
    ok(pos.s2Last === 'A-COM-276:壊れた式' && pos.s2Prev === 'ansrow', '(2) 末尾：「答」の枠の後');
    ok(!pos.inAns, '「答」の枠の中には図が無い');
    // 描けた図
    const f1 = P.locator('[data-sfig="A-COM-276:小問1の図"]');
    ok(await f1.locator('canvas.graph-canvas.graph-static').count() === 1, '(1) の図：canvas を描く（解説モード）');
    ok(await f1.locator('canvas').getAttribute('aria-label') === '傾き a の直線', 'canvas の読み上げの名前は alt');
    ok(await f1.locator('canvas').evaluate(c => getComputedStyle(c).touchAction) === 'auto', '解説モードの canvas は touch-action: auto');
    ok(await f1.locator('.sfig-body').getAttribute('data-on') === '1' && await f1.locator('.sfig-fallback').isHidden(), '描けたら data-on を付け、代わりの文を隠す');
    ok(await f1.locator('.graph-tools button').count() === 1 && await f1.locator('.graph-tools button').getAttribute('aria-label') === '大きく開く', '拡大などのボタンの代わりに「大きく開く」だけ');
    const sl = await f1.locator('.sfig-sl input[type=range]').evaluate(r => ({ min: r.min, max: r.max, step: r.step, value: r.value }));
    ok(sl.min === '-2' && sl.max === '3' && sl.step === '0.5' && sl.value === '1.5', `スライダーの範囲・刻み・初期値は params（${JSON.stringify(sl)}）`);
    await f1.locator('.sfig-sl input[type=number]').fill('99'); await f1.locator('.sfig-sl input[type=number]').dispatchEvent('change');
    const sl2 = await f1.locator('.sfig-sl input[type=range]').evaluate(r => ({ max: r.max, value: r.value }));
    ok(sl2.max === '3' && sl2.value === '3' && await f1.locator('.sfig-sl input[type=number]').inputValue() === '3', '数の欄に範囲の外の値：範囲の端に丸め、範囲は広げない');
    ok(await P.locator('[data-sfig="A-COM-276:全体の図"] .sfig-title').innerText() === '全体の見出し', '見出し');
    ok(await f1.locator('.sfig-title').innerText() === '小問1の"見出し"<b>' && await f1.locator('.sfig-title b').count() === 0, '見出しの " と < は文字のまま（要素にならない）');
    ok(await P.locator('[data-sfig="A-COM-276:全体の図"] figcaption .katex').count() === 1, '説明の数式を描く');
    ok(await P.locator('[data-sfig="A-COM-276:全体の図"] .sfig-sl').count() === 0, 'スライダーの無い図にはスライダーの枠を出さない');
    // 描けない図
    const g = P.locator('[data-sfig="A-COM-276:図形"]');
    ok(await g.locator('.sfig-body').getAttribute('data-err') === 'geom-unavailable' && await g.locator('.sfig-fallback').isVisible() && (await g.locator('.sfig-fallback').innerText()).includes('三角形ABC') && await g.locator('canvas, svg').count() === 0, '図形の図：Phase 4 までは代わりの文のまま');
    const bad = P.locator('[data-sfig="A-COM-276:壊れた式"]');
    ok(await bad.locator('.sfig-body').getAttribute('data-err') === 'draw' && await bad.locator('.sfig-fallback').isVisible() && await bad.locator('.sfig-plot').count() === 0, '式を読めない図：描画面を取り除き、代わりの文を残す');
    ok(await bad.locator('.sfig-body').getAttribute('data-on') === null, '式を読めない図には data-on を付けない（成功のときだけ）');
    ok(await nGraphs(P) === 2, `表示中のグラフは描けた2つだけ（${await nGraphs(P)}）`);
    ok(P.warns.some(w => w.includes('壊れた式')), '描けないときは警告を出す');
    // 二重に呼ぶ
    await P.evaluate(() => __lemma.solfig.mount()); await P.evaluate(() => __lemma.solfig.mount());
    ok(await nGraphs(P) === 2 && await P.locator('.sol canvas').count() === 2, 'もう一度呼んでもグラフは増えない（成功・失敗の両方）');
    // JSON の失敗（decodeURIComponent と JSON.parse）と、mountGraph の中の失敗
    const res = await P.evaluate(async () => {
      const src = document.querySelector('[data-sfig="A-COM-276:全体の図"]');
      const make = (sf) => { const c = src.cloneNode(true); c.dataset.sfig = 'test'; const b = c.querySelector('.sfig-body'); b.removeAttribute('data-on'); b.querySelector('.sfig-plot')?.remove(); b.querySelector('.sfig-fallback').hidden = false; if (sf !== undefined) b.dataset.sf = sf; src.after(c); return c; };
      const a = make('%E0%A4%A'), b = make(encodeURIComponent('{bad'));
      const before = __lemma.solfig.graphs().length;
      __lemma.solfig.mount();
      const st = (c) => ({ err: c.querySelector('.sfig-body').dataset.err || '', on: c.querySelector('.sfig-body').dataset.on || '', fb: !c.querySelector('.sfig-fallback').hidden, plot: c.querySelectorAll('.sfig-plot').length });
      const ra = st(a), rb = st(b);
      // mountGraph の中（式を入れるところ）で例外：mountGraph が壊して一覧から外す
      const m = await import('/js/graph.js');
      const orig = m.Graph.prototype.setExpressions;
      let made = null;
      m.Graph.prototype.setExpressions = function () { made = this; throw new Error('テストの例外'); };
      const c = make();
      const before2 = __lemma.solfig.graphs().length;
      try { __lemma.solfig.mount(); } finally { m.Graph.prototype.setExpressions = orig; }
      const rc = { ...st(c), destroyed: !!(made && made.destroyed), n: __lemma.solfig.graphs().length - before2, listed: __lemma.solfig.graphs().includes(made) };
      // mountGraph の中のスライダーを出す処理（renderSliders）で例外（監査 F1）。
      //   スライダーのある図（小問1の図）の写しを使う。式を入れた後の最初の paramNames は renderSliders の中で呼ばれるので、そこで例外にする
      const src1 = document.querySelector('[data-sfig="A-COM-276:小問1の図"]');
      const d = src1.cloneNode(true); d.dataset.sfig = 'test-sl';
      const db = d.querySelector('.sfig-body'); db.removeAttribute('data-on'); db.querySelector('.sfig-plot')?.remove(); db.querySelector('.sfig-fallback').hidden = false; src1.after(d);
      const origSet = m.Graph.prototype.setExpressions, origNames = m.Graph.prototype.paramNames;
      let armed = null, threw = false, inSliders = false;
      m.Graph.prototype.setExpressions = function (...a) { const r = origSet.apply(this, a); armed = this; return r; };
      m.Graph.prototype.paramNames = function (...a) { if (this === armed) { threw = true; inSliders = !!document.querySelector('[data-sfig="test-sl"] .sfig-sl'); throw new Error('テストの例外（スライダー）'); } return origNames.apply(this, a); };
      const before3 = __lemma.solfig.graphs().length;
      try { __lemma.solfig.mount(); } finally { m.Graph.prototype.setExpressions = origSet; m.Graph.prototype.paramNames = origNames; }
      const rd = { ...st(d), threw, inSliders, destroyed: !!(armed && armed.destroyed), n: __lemma.solfig.graphs().length - before3, listed: __lemma.solfig.graphs().includes(armed),
        restored: m.Graph.prototype.setExpressions === origSet && m.Graph.prototype.paramNames === origNames };
      [a, b, c, d].forEach(x => x.remove());
      return { ra, rb, rc, rd, n: __lemma.solfig.graphs().length - before };
    });
    ok(res.ra.err === 'json' && res.ra.fb && !res.ra.on && res.ra.plot === 0, 'decodeURIComponent の失敗：代わりの文のまま data-err="json"');
    ok(res.rb.err === 'json' && res.rb.fb && !res.rb.on && res.rb.plot === 0, 'JSON.parse の失敗：代わりの文のまま data-err="json"');
    ok(res.rc.err === 'draw' && res.rc.fb && !res.rc.on && res.rc.plot === 0 && res.rc.destroyed && !res.rc.listed && res.rc.n === 0, `mountGraph の中の失敗：グラフを壊して一覧から外し、描画面を取り除く（${JSON.stringify(res.rc)}）`);
    ok(res.rd.threw && res.rd.inSliders && res.rd.restored, `スライダーの処理で例外を起こせた・テストの差しかえを元に戻した（${JSON.stringify(res.rd)}）`);
    ok(res.rd.destroyed && !res.rd.listed && res.rd.n === 0, 'スライダーを出す処理の失敗：mountGraph がグラフを壊して一覧から外す');
    ok(res.rd.err === 'draw' && !res.rd.on && res.rd.plot === 0 && res.rd.fb, 'スライダーを出す処理の失敗：data-err="draw"・data-on なし・描画面なし・代わりの文を表示');
    ok(res.n === 0, 'JSON・描画の失敗の後、グラフは増えていない');
    // スクロール：解説モードの canvas の上でホイールを回すとページが動く
    const c1 = f1.locator('canvas');
    await c1.scrollIntoViewIfNeeded(); await P.evaluate(() => window.scrollBy(0, -100));
    const box = await c1.boundingBox();
    const y0 = await P.evaluate(() => window.scrollY);
    await P.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await P.mouse.wheel(0, 200);
    ok(await waitTrue(P, (y) => window.scrollY > y, y0), '解説モードの canvas の上でもページがスクロールする（ホイール）');
    // 大きく開く
    const yBefore = await P.evaluate(() => window.scrollY);
    await f1.locator('.graph-tools button').click(); await P.locator('.gsheet .gsl input[type=range]').first().waitFor();
    ok(await P.locator('.gsheet').count() === 1 && await P.locator('.gsheet-head b').innerText() === '解説の図', '「大きく開く」：シートの見出しは「解説の図」');
    ok(await P.locator('.gsheet-box').getAttribute('aria-label') === '解説の図：小問1の"見出し"<b>' && await P.locator('.gsheet-box[aria-label]').count() === 1 && await P.locator('.gsheet-head b').count() === 1, 'シートのダイアログの名前（" と < を含む見出しでも属性が壊れない。監査 F3）');
    ok(await P.locator('#gsheet-desc').innerText() === '傾き a の直線' && await P.locator('.gsheet-box').getAttribute('aria-describedby') === 'gsheet-desc', 'alt をダイアログの説明につなぐ');
    ok((await P.locator('.gsheet .fig-note').innerText()).startsWith('解説の図です'), 'シートの注記');
    const ss = await P.locator('.gsheet .gsl input[type=range]').first().evaluate(r => ({ min: r.min, max: r.max, step: r.step, value: r.value }));
    ok(ss.min === '-2' && ss.max === '3' && ss.step === '0.5' && ss.value === '1.5', `シートのスライダーも params のまま（${JSON.stringify(ss)}）`);
    const home = await P.evaluate(() => { const g = __lemma.solfig.graphs().at(-1); return g.home; });
    ok(home && home.xmin === -4 && home.xmax === 4 && home.ymin === -4 && home.ymax === 4, `シートの表示の範囲は view と同じ（${JSON.stringify(home)}）`);
    await P.locator('.gsheet .expr input').first().fill('y=ax+1');
    await P.waitForFunction(() => { const g = __lemma.solfig.graphs().at(-1); return g.items && g.items[0] && g.items[0].src === 'y=ax+1'; });
    ok(await P.locator('.gsheet .gsl input[type=range]').first().getAttribute('max') === '3', '式を直してもスライダーの設定は残る');
    await P.click('.gsheet-close'); await P.locator('.gsheet').waitFor({ state: 'detached' });
    ok(await P.locator('.gsheet').count() === 0 && Math.abs(await P.evaluate(() => window.scrollY) - yBefore) < 2 && await f1.locator('canvas').count() === 1, '閉じると元の位置のまま、解説の図も残る');
    ok(await nGraphs(P) === 2, 'シートを閉じるとシートのグラフは片付く');
    // 片付け：次の画面へ移ると解説の図のグラフを destroy
    await P.evaluate(() => { window.__keep = __lemma.solfig.graphs().slice(); });
    await P.evaluate(() => { location.hash = '#search'; }); await P.locator('.sfig').first().waitFor({ state: 'detached' });
    ok(await P.evaluate(() => window.__keep.length === 2 && window.__keep.every(g => g.destroyed)) && await nGraphs(P) === 0, '画面を移ると解説の図のグラフを destroy する');
    ok(P.errors.length === 0, `ページのエラーなし ${P.errors}`);
  }
  // 1b. 幅 390（既定）でもはみ出さない
  {
    const P = await newPage();
    await reveal(P);
    const w = await P.evaluate(() => ({ doc: document.documentElement.scrollWidth, figs: [...document.querySelectorAll('.sfig')].every(f => f.getBoundingClientRect().right <= f.closest('.sb, .sol').getBoundingClientRect().right + 0.5) }));
    ok(w.doc <= 390 && w.figs, `幅 390：はみ出さない（${JSON.stringify(w)}）`);
  }
  // 1c. 全体 末尾の図と答えの図の順（設計 §3.1：全体 末尾は .sol の末尾、答えの図より前。監査 F5）
  {
    const AF = [
      { id: '末尾の図', type: 'plot', place: { part: '', at: 'end' }, caption: '末尾', alt: '末尾の図', mode: '2d', view: [-1, 1, -1, 1], exprs: ['y=x'] },
      { id: '冒頭の図', type: 'plot', place: { part: '', at: 'start' }, caption: '冒頭', alt: '冒頭の図', mode: '2d', view: [-1, 1, -1, 1], exprs: ['y=-x'] },
    ];
    const P = await newPage({ inject: { 'II-GEO-247': AF } });
    await reveal(P, 'II-GEO-247');
    const o = await P.evaluate(() => {
      const sol = document.querySelector('#solbox .sol'), afig = document.querySelector('#solbox .afig');
      const end = document.querySelector('[data-sfig="II-GEO-247:末尾の図"]'), start = document.querySelector('[data-sfig="II-GEO-247:冒頭の図"]');
      const F = Node.DOCUMENT_POSITION_FOLLOWING;
      return { afig: !!afig, endLast: !!end && sol.lastElementChild === end, startFirst: !!start && sol.firstElementChild === start,
        afigOutside: !!afig && !sol.contains(afig), afigAfterEnd: !!(afig && end) && !!(end.compareDocumentPosition(afig) & F), afigAfterSol: !!afig && !!(sol.compareDocumentPosition(afig) & F),
        afigDrawn: !!(afig && afig.querySelector('canvas')) };
    });
    ok(injectedOk(P, 'II-GEO-247'), `通信の差し替え：II-GEO-247 を含む塊（${chunkOf('II-GEO-247')}）に sf を足した`);
    ok(o.afig && o.afigDrawn, `答えの図がある問題で確かめている（${JSON.stringify(o)}）`);
    ok(o.endLast && o.startFirst, '全体 冒頭・末尾の図は .sol の最初・最後の子');
    ok(o.afigOutside && o.afigAfterSol && o.afigAfterEnd, '答えの図は .sol の外で、全体 末尾の図より後（解説の図は答えの図より前）');
    ok(await P.evaluate(() => document.querySelector('#solbox .sol').nextElementSibling === document.querySelector('#solbox .afig')), '図があっても、答えの図は今と同じく .sol の直後');
    ok(P.errors.length === 0, `答えの図：ページのエラーなし ${P.errors}`);
  }
  // 2. 幅 360 ではみ出さない
  {
    const P = await newPage({ width: 360 });
    await reveal(P);
    const w = await P.evaluate(() => ({ doc: document.documentElement.scrollWidth, figs: [...document.querySelectorAll('.sfig')].every(f => f.getBoundingClientRect().right <= f.closest('.sb, .sol').getBoundingClientRect().right + 0.5) }));
    ok(w.doc <= 360 && w.figs, `幅 360：はみ出さない（${JSON.stringify(w)}）`);
    ok(P.errors.length === 0, `幅 360：ページのエラーなし ${P.errors}`);
  }
  // 3. 図の無い問題は今のまま
  {
    const P = await newPage({ sf: null });
    await reveal(P);
    ok(await P.locator('.sfig').count() === 0 && await P.locator('[data-part]').count() === 0, '図が無ければ枠も data-part も無い');
    ok(P.errors.length === 0, `図なし：ページのエラーなし ${P.errors}`);
    // 答えの図のある問題（図なし）：答えの図の位置が今と同じ（.sol の直後・解説の箱の中）
    for (const id of ['II-GEO-247', 'B-SEQ-262']) {
      const Q = await newPage({ sf: null });
      await reveal(Q, id);
      const q = await Q.evaluate(() => { const sol = document.querySelector('#solbox .sol'), af = document.querySelector('#solbox .afig'); return { af: !!af, next: !!af && sol.nextElementSibling === af, inBox: !!af && af.parentElement.id === 'solbox', canvas: !!(af && af.querySelector('canvas')), sfig: document.querySelectorAll('.sfig').length }; });
      ok(q.af && q.next && q.inBox && q.canvas && q.sfig === 0, `図なし（${id}）：答えの図は今と同じく .sol の直後に描く（${JSON.stringify(q)}）`);
      ok(Q.errors.length === 0, `図なし（${id}）：ページのエラーなし ${Q.errors}`);
    }
  }
  // 3b. 次の問題へ進むと片付く（nextStep の clearGraphs）
  {
    const P = await newPage();
    await ready(P); await openProblem(P, ['A-COM-276', 'A-COM-278']);
    await showSolution(P);
    await P.evaluate(() => { window.__keep = __lemma.solfig.graphs().slice(); });
    await P.locator('#self button[data-g="full"]').click();
    await P.locator('button:has-text("次")').first().click();
    await P.locator('.sfig').first().waitFor({ state: 'detached' }); await P.locator('#conf button').nth(1).waitFor({ state: 'visible' });
    ok(await P.evaluate(() => window.__keep.length === 2 && window.__keep.every(g => g.destroyed)) && await nGraphs(P) === 0 && await P.locator('.sfig').count() === 0, '次の問題へ進むと解説の図のグラフを destroy する');
    ok(P.errors.length === 0, `次の問題：ページのエラーなし ${P.errors}`);
  }
  // 4. 既存のグラフの動き（新しいオプションを渡さない呼び出しは今のまま）
  {
    const P = await newPage({ sf: null });
    await ready(P);
    const r = await P.evaluate(async () => {
      const { Graph } = await import('/js/graph.js');
      const host = document.createElement('div'); host.style.cssText = 'width:300px;height:200px'; document.body.prepend(host);
      const g = new Graph(host);
      g.setExpressions([{ src: 'y=x', color: '#000' }]);
      const host2 = document.createElement('div'); host2.style.cssText = 'width:300px;height:200px'; document.body.prepend(host2);
      const gc = new Graph(host2, { mode: 'complex' }); gc.setExpressions([{ src: 'z=1+i', color: '#000' }]);
      await new Promise(r => setTimeout(r, 100));
      const before = g.view.scale;
      const ev = new WheelEvent('wheel', { deltaY: -100, clientX: 150, clientY: 100, bubbles: true, cancelable: true });
      g.canvas.dispatchEvent(ev);
      const out = { touch: getComputedStyle(g.canvas).touchAction, cls: g.canvas.className, prevented: ev.defaultPrevented, zoomed: g.view.scale !== before,
        label: g.canvas.getAttribute('aria-label'), clabel: gc.canvas.getAttribute('aria-label'), interactive: g.interactive, glabel: g.label };
      g.destroy(); gc.destroy(); host.remove(); host2.remove();
      // 解説モード：ホイールを受けない
      const h3 = document.createElement('div'); h3.style.cssText = 'width:300px;height:200px'; document.body.prepend(h3);
      const gs = new Graph(h3, { interactive: false, label: '名前' }); gs.setExpressions([{ src: 'y=x', color: '#000' }]);
      await new Promise(r => setTimeout(r, 100));
      const b2 = gs.view.scale; const ev2 = new WheelEvent('wheel', { deltaY: -100, clientX: 150, clientY: 100, bubbles: true, cancelable: true });
      gs.canvas.dispatchEvent(ev2);
      out.static = { prevented: ev2.defaultPrevented, zoomed: gs.view.scale !== b2, label: gs.canvas.getAttribute('aria-label'), cls: gs.canvas.className };
      gs.destroy(); h3.remove();
      return out;
    });
    ok(r.touch === 'none' && r.cls === 'graph-canvas' && r.interactive === true && r.glabel === null, `Graph の既定：touch-action none・graph-static なし（${r.touch} ${r.cls}）`);
    ok(r.prevented && r.zoomed, 'Graph の既定：ホイールで拡大縮小し、ページのスクロールを止める');
    ok(r.label === 'グラフ：y=x' && r.clabel === '複素数平面：z=1+i', `Graph の既定：aria-label は式の一覧（${r.label}／${r.clabel}）`);
    ok(!r.static.prevented && !r.static.zoomed && r.static.label === '名前' && r.static.cls === 'graph-canvas graph-static', `解説モード：ホイールを受けず、名前は label（${JSON.stringify(r.static)}）`);
    // グラフの画面：既定のスライダー（a）・ボタン
    await P.evaluate(() => { location.hash = '#graph'; }); await P.locator('.gsl input[type=range]').first().waitFor();
    const gs = await P.locator('.gsl input[type=range]').first().evaluate(x => ({ min: x.min, max: x.max, step: x.step }));
    const gn = await P.locator('.gsl input[type=number]').first().getAttribute('step');
    ok(gs.min === '-10' && gs.max === '10' && gs.step === '0.05' && gn === '0.1', `グラフの画面：スライダーの既定（${JSON.stringify(gs)}・数の欄 ${gn}）`);
    await P.locator('.gsl input[type=number]').first().fill('25'); await P.locator('.gsl input[type=number]').first().dispatchEvent('change');
    ok(await P.locator('.gsl input[type=range]').first().getAttribute('max') === '25', 'グラフの画面：範囲の外の値で範囲を広げる（今のまま）');
    const labels = await P.locator('.gp .graph-tools button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')));
    ok(labels.join(',') === '拡大,縮小,表示を戻す', `グラフの画面：拡大・縮小・戻すのボタン（${labels}）`);
    const s0 = await P.evaluate(() => __lemma.solfig.graphs().at(-1).view.scale);
    await P.click('.gp .graph-tools button[data-z="in"]');
    const s1 = await P.evaluate(() => __lemma.solfig.graphs().at(-1).view.scale);
    await P.click('.gp .graph-tools button[data-z="home"]');
    const s2 = await P.evaluate(() => __lemma.solfig.graphs().at(-1).view.scale);
    ok(s1 > s0 && Math.abs(s2 - s0) < 1e-9, `グラフの画面：＋で拡大、戻すで元へ（${s0}→${s1}→${s2}）`);
    ok(await P.locator('.gp canvas').evaluate(c => getComputedStyle(c).touchAction) === 'none', 'グラフの画面：canvas は touch-action none のまま');
    // 問題の図のシート：見出し・注記は今のまま
    await ready(P); await openProblem(P, ['A-COM-275']);
    if (!(await P.locator('[data-fig-sheet]').first().isVisible()) && await P.locator('#pmenu-btn').count()) { await P.click('#pmenu-btn'); await P.locator('[data-fig-sheet]').first().waitFor({ state: 'visible' }); }
    await P.click('[data-fig-sheet]'); await P.locator('.gsheet .graph-host canvas').first().waitFor();
    ok(await P.locator('.gsheet-head b').innerText() === '問題の図' && await P.locator('.gsheet-box').getAttribute('aria-label') === '問題の図' && await P.locator('.gsheet-box').getAttribute('aria-describedby') === null, '問題の図のシート：見出し・名前は今のまま');
    ok((await P.locator('.gsheet .fig-note').innerText()).startsWith('問題文から自動で取り出した式です。') && (await P.locator('.gsheet-head .muted').innerText()) === '問題はそのまま残っています', '問題の図のシート：注記は今のまま');
    const ph = await P.evaluate(() => __lemma.solfig.graphs().at(-1).home);
    ok(ph.xmin === -6 && ph.xmax === 6 && ph.ymin === -4 && ph.ymax === 4, `問題の図のシート：範囲は既定のまま（v を読まない今の動き。${JSON.stringify(ph)}）`);
    await P.click('.gsheet-close'); await P.locator('.gsheet').waitFor({ state: 'detached' });
    ok(P.errors.length === 0, `既存のグラフ：ページのエラーなし ${P.errors}`);
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`e2e_solfig: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exitCode = fail ? 1 : 0;
