// 空間の断面（v0.50.0 から「式で入力」だけ）の画面の通し操作
//   node tests/e2e_solid.mjs [--browser webkit]
// 入口（グラフの画面の4つ目・#solid・鳥を隠す・タブ）、初めの状態（くさび・z = 一定・固定の立体の切り替えなし）、
// 平面の操作（± の押し続け・数の入力・端に収める・軸の切り替え・戻す）、視点の操作（ドラッグ・ホイール・視点を戻す・全体を表示・
// 断面を正面から・座標軸の表示）、式の入力（読めない式の理由・範囲・端の注意・Worker の S(t) と体積）、スマホの並び、
// 読み込みの途中で画面を移ったとき何も作らない、後片付け（destroy。Worker も止める）、データの保護 D1〜D4、
// 押せる物 44px・コントラスト（明るい・暗い）、オフライン（Service Worker。Worker の計算も）、読み込みの失敗・古いファイル、1フレームの描画時間（参考）
import { chromium, webkit } from 'playwright';
import './e2e_data.mjs';   // /data/ をテスト用の問題データ（全問。一時フォルダ）にする（v0.70.16）
import { startServer, openPage } from './ui_screens.mjs';
import { installGuard, mark, callsIn, snapshot, sameSnapshot } from './storage_guard.mjs';
import { EXCEPTIONS, pass1, tapTargets } from './ui_measure.mjs';

const name = process.argv.includes('--browser') ? process.argv[process.argv.indexOf('--browser') + 1] : 'chromium';
const engine = { chromium, webkit }[name];
const srv = await startServer();
const U = srv.url;
const browser = await engine.launch();
let pass = 0, fail = 0;
const VERBOSE = process.argv.includes('--verbose');
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok', m); } else { fail++; console.log('FAIL', m); } };
const wait = (p, ms = 600) => p.waitForTimeout(ms);
const sum = (page) => page.locator('.solid-sum').innerText();
const posNum = (page) => page.locator('.solid-row[data-k="pos"] .sv-num').inputValue();
const more = (page) => page.locator('.solid-more').textContent();
const SUM_RE = /^平面：([xyz]) = (−?[\d.]+)　断面積 S ≈ ([\d.]+)（数値）$/;
// canvas に描かれた画素の数（透明でないもの）・画素の要約
const inked = (page) => page.evaluate(() => { const c = document.querySelector('.solid-cv'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
const pixels = (page) => page.evaluate(() => { const c = document.querySelector('.solid-cv'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h; });
const setRange = (page, v) => page.evaluate((v) => { const r = document.querySelector('.solid-row[data-k="pos"] input[type=range]'); r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const typePos = async (page, v) => { const pin = page.locator('.solid-row[data-k="pos"] .sv-num'); await pin.fill(String(v)); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 250); };
const draw = async (page, src, box) => { await page.locator('.iq-src').fill(src); if (box !== undefined) await page.locator('.iq-box').fill(String(box)); await page.click('.iq-go'); await wait(page, 400); };
// 文字の定数のスライダー：input だけ（動かしている間）。release なら change も（離したとき）
const setParam = (page, n, v, release = false) => page.evaluate(([n, v, release]) => { const r = document.querySelector(`.solid-row[data-k="p-${n}"] input[type=range]`); r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); if (release) r.dispatchEvent(new Event('change', { bubbles: true })); }, [n, v, release]);
// クリップボード：書いた文字を window.__copied に（Chromium と WebKit で同じに確かめる）
const stubClipboard = (page) => page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true }); window.__copied = null; });
// Worker の読み込みが終わるまで待つ（v0.58.1）：再読み込み・別のページへ移る前に。ブラウザが読み込みの途中の Worker を止めると、
//   WebKit は読み込みの打ち切りをページのエラーとして出す（画面では避けられない。docs/audit/2026-12-06/solid-webkit-worker-abort.md）
const workersReady = (page) => page.waitForFunction(() => [...document.querySelectorAll('[data-worker-loading]')].every(e => e.dataset.workerLoading === '0'), null, { timeout: 30000 });
// 読み込み中の取得（fetch・Worker のスクリプトなど）がすべて終わるのを待つ（v0.70.5）。WebKit は、再読み込みで打ち切られた fetch を
//   「access control checks」のエラーとして報告する（data/techniques.json が再読み込みと重なり、CI で時々落ちた）。
//   page.waitForLoadState('networkidle') は、読み込み後に始まった fetch を待たないので、要求の数を数えて 0 が 250ms 続くまで待つ
const netTrack = new WeakMap();
function trackNet(page) {
  if (netTrack.has(page)) return netTrack.get(page);
  const st = { n: 0, at: Date.now() };
  const done = () => { st.n = Math.max(0, st.n - 1); st.at = Date.now(); };
  page.on('request', () => { st.n++; st.at = Date.now(); });
  page.on('requestfinished', done); page.on('requestfailed', done);
  netTrack.set(page, st);
  return st;
}
async function netIdle(page, quiet = 250, timeout = 30000) {
  const st = trackNet(page), t0 = Date.now();
  while (!(st.n === 0 && Date.now() - st.at >= quiet)) {
    if (Date.now() - t0 > timeout) throw new Error(`読み込み中の取得が ${timeout}ms で終わらない（${st.n}件）`);
    await page.waitForTimeout(25);
  }
}
const volumeDone = (page) => page.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('.solid-more').textContent), null, { timeout: 90000 });

try {
  // ---------- 入口：グラフの画面の4つ目。初めの状態と平面・視点の操作
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#graph'); await wait(page, 1200);
    const btns = await page.locator('.gmode button').allInnerTexts();
    ok(btns.join('/') === '平面/空間/複素数平面/空間の断面', `グラフの種類の切り替えが4つ（${btns.join('/')}）`);
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('.gmode')).gridTemplateColumns.split(' ').length) === 4, '4列で並ぶ');
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('lemma.v2')).graphMode ?? null);
    // グラフの画面は開いたときに式の保存を 0.5秒後に予約する（今までの動き）。それが済んでから区間を始める
    await page.evaluate(() => new Promise((res) => {
      let n = window.__storageLog.length, quiet = 0;
      const t = setInterval(() => { if (window.__storageLog.length === n) quiet += 100; else { n = window.__storageLog.length; quiet = 0; } if (quiet >= 1000) { clearInterval(t); res(); } }, 100);
    }));
    await mark(page, 'solid');
    await page.click('.gmode button[data-solid]'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    ok(new URL(page.url()).hash === '#solid', '#solid へ移る');
    ok(await page.evaluate(() => document.body.dataset.tab) === 'solid', 'body の data-tab が solid');
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('#bird')).opacity) === '0', '鳥を隠す');
    ok(await page.locator('.tabbar a.on').getAttribute('data-tab') === 'graph', '下のタブは「グラフ」のまま');
    ok(await page.locator('.gmode button[data-solid]').getAttribute('aria-pressed') === 'true', '「空間の断面」が押された状態');
    // 固定の立体はない（v0.50.0）
    ok(await page.locator('.solid-shape, [data-shape], .solid-row[data-k="theta"], .solid-row[data-k="phi"], [data-p="flip"], .sv-ticks').count() === 0, '立体の切り替え・傾き・向き・表裏の反転・頂点の目盛りはない');
    ok((await page.locator('.solid-title').textContent()) === '空間の断面' && (await page.locator('.solid-badge').textContent()) === '数値', '見出しは「空間の断面」、印は「数値」');
    ok(await page.locator('.iq-src').inputValue() === 'x^2+y^2<=1, 0<=z<=x' && await page.locator('.iq-box').inputValue() === '3', '初めの式はくさび・範囲 3（式で入力が初めから使える）');
    ok(await page.locator('.solid-cv').count() === 1 && await page.locator('.solid-cv').getAttribute('role') === 'img', 'canvas（role=img）が1つ');
    const s0 = await sum(page), m0 = s0.match(SUM_RE);
    ok(m0 && m0[1] === 'z' && m0[2] === '0.5', `初めは z = 一定で、箱の高さの真ん中 z = 0.5（${s0}）`);
    ok((await page.locator('.solid-cv').getAttribute('aria-label')).includes('断面積 S ≈'), 'canvas の aria-label に説明');
    ok(await inked(page) > 1000, 'canvas に描かれている');
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('.solid-cv')).touchAction) === 'none', 'canvas は touch-action: none');
    const pressed = () => page.$$eval('.solid-coord button:not([data-ax="n"])', bs => bs.map(b => b.dataset.ax + ':' + b.getAttribute('aria-pressed')).join(' '));
    const lab = () => page.locator('.solid-row[data-k="pos"] label').innerText();
    ok(await pressed() === 'x:false y:false z:true' && await lab() === 'z', `z = 一定が選ばれ、位置の行の名前は z（${await pressed()}）`);
    const z0 = Number(await posNum(page));
    // ± は 0.01 ずつ。押し続けると繰り返し、離すと止まる
    await page.click('.solid-row[data-k="pos"] .sv-step[data-s="1"]'); await wait(page, 250);
    ok(Math.round((Number(await posNum(page)) - z0) * 100) === 1, `＋ で 0.01 増える（${z0} → ${await posNum(page)}）`);
    const plus = page.locator('.solid-row[data-k="pos"] .sv-step[data-s="-1"]');
    const bb = await plus.boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await wait(page, 1000); await page.mouse.up();
    const q1 = Number(await posNum(page)); await wait(page, 500); const q2 = Number(await posNum(page));
    ok(z0 + 0.01 - q1 >= 0.04 && q1 === q2, `押し続けで減り（${q1}）、離すと止まる（${q2}）`);
    // 押している間にボタンの位置が動いても（文が1行増えるなど）、離すまで続く（pointer を捕まえる。CI の字体で見つかった）
    const qa = Number(await posNum(page));
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await wait(page, 150);
    await page.evaluate(() => { const d = document.createElement('div'); d.id = 'shift'; d.style.height = '60px'; document.querySelector('.solid-ctl').before(d); });
    await wait(page, 900);
    await page.mouse.up(); await wait(page, 100); const qb = Number(await posNum(page)); await wait(page, 500); const qc = Number(await posNum(page));
    await page.evaluate(() => document.querySelector('#shift').remove());
    ok(qa - qb >= 0.04 && qb === qc, `押している間にボタンが 60px 動いても続き（${qa} → ${qb}）、離すと止まる（${qc}）`);
    // 範囲：くさびの z は [0, 1] を少し広げた範囲。スライダーの端・範囲の外の入力は端に収まる
    const rmin = Number(await page.locator('.solid-row[data-k="pos"] input[type=range]').getAttribute('min')), rmax = Number(await page.locator('.solid-row[data-k="pos"] input[type=range]').getAttribute('max'));
    ok(rmin === -5 && rmax === 105, `くさびの z は [0, 1]。スライダーは 5% 広げた −0.05〜1.05（${rmin}〜${rmax}、0.01 刻み）`);
    await setRange(page, rmax); await wait(page, 250);
    ok(Number(await posNum(page)) === rmax / 100 && (await sum(page)).endsWith('断面なし'), `スライダーの右端は z = ${rmax / 100} で断面なし（${await sum(page)}）`);
    await page.click('.solid-row[data-k="pos"] .sv-step[data-s="1"]'); await wait(page, 200);
    ok(Number(await posNum(page)) === rmax / 100, '右端で ＋ を押しても動かない');
    await typePos(page, -3);
    ok(Number(await posNum(page)) === rmin / 100, `範囲の外の入力（−3）は左端 ${rmin / 100} に`);
    await typePos(page, 0.3333);
    ok((await sum(page)).startsWith('平面：z = 0.3333　断面積 S ≈ '), `打ち込んだ値はそのまま（0.01 刻みに丸めない）：${await sum(page)}`);
    await typePos(page, 0.123456);
    ok((await sum(page)).startsWith('平面：z ≈ 0.1235　'), `小数4桁で表せない値は ≈（${await sum(page)}）`);
    // 軸の切り替え：x = t は箱の真ん中から。くさびの x 断面は S(t) = 2t√(1−t²)
    await page.click('.solid-coord [data-ax="x"]'); await wait(page, 300);
    ok(await pressed() === 'x:true y:false z:false' && await lab() === 'x', `x = 一定（${await pressed()}）`);
    await typePos(page, 0.5);
    const sx = (await sum(page)).match(SUM_RE);
    ok(sx && sx[1] === 'x' && Math.abs(Number(sx[3]) - Math.sqrt(3) / 2) < 2e-6, `x = 0.5 の断面積 ${sx && sx[3]}（√3/2 = 0.866025）`);
    await page.click('.solid-coord [data-ax="y"]'); await wait(page, 300);
    const sy = (await sum(page)).match(SUM_RE);
    ok(await pressed() === 'x:false y:true z:false' && sy && sy[1] === 'y' && sy[2] === '0', `y = 一定：箱の真ん中 y = 0 から（${await sum(page)}）`);
    // 平面を戻す：z = 一定・箱の高さの真ん中
    await page.click('.solid-pbtn [data-p="reset"]'); await wait(page, 300);
    ok(await sum(page) === s0 && await pressed() === 'x:false y:false z:true', `平面を戻す：初めと同じ（${await sum(page)}）`);
    // 視点の操作
    await page.evaluate(() => window.scrollTo(0, 0));
    const h0 = await pixels(page);
    const cb = await page.locator('.solid-cv').boundingBox();
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.down();
    await page.mouse.move(cb.x + cb.width / 2 + 80, cb.y + cb.height / 2 + 30, { steps: 6 }); await page.mouse.up(); await wait(page, 300);
    ok(await pixels(page) !== h0, 'ドラッグで回る');
    await page.click('.solid-vbtn [data-v="reset"]'); await wait(page, 300);
    ok(await pixels(page) === h0, '視点を戻すと元の絵');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.wheel(0, -300); await wait(page, 300);
    ok(await pixels(page) !== h0, 'ホイールで拡大');
    await page.click('.solid-vbtn [data-v="fit"]'); await wait(page, 300);
    ok(await pixels(page) === h0, '全体を表示で元の大きさ');
    await page.click('.solid-vbtn [data-v="face"]'); await wait(page, 300);
    ok(await pixels(page) !== h0, '断面を正面から');
    await page.click('.solid-vbtn [data-v="reset"]'); await wait(page, 300);
    // 座標軸の表示（初めは表示）
    const axb = page.locator('.solid-vbtn [data-v="axes"]');
    ok(await axb.getAttribute('aria-pressed') === 'true', '座標軸は初め表示する');
    await axb.click(); await wait(page, 300); await page.evaluate(() => window.scrollTo(0, 0));
    const h1 = await pixels(page);
    ok(await axb.getAttribute('aria-pressed') === 'false' && h1 !== h0, '座標軸を隠すと絵が変わる');
    await axb.click(); await wait(page, 300); await page.evaluate(() => window.scrollTo(0, 0));
    ok(await axb.getAttribute('aria-pressed') === 'true' && await pixels(page) === h0, 'もう一度押すと元の絵');
    // 暗い表示：CSS の変数が変わる（描き直しは同じ関数）
    const light = await page.evaluate(async () => (await import('/js/solid/render.js')).themeFrom(document.querySelector('.solid-host')));
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    const dark = await page.evaluate(async () => (await import('/js/solid/render.js')).themeFrom(document.querySelector('.solid-host')));
    await page.evaluate(() => { delete document.documentElement.dataset.theme; });
    ok(light.text !== dark.text && light.primarySoft !== dark.primarySoft, `明るい・暗いで色が変わる（${light.text} → ${dark.text}）`);
    // 保存を書かない（入ってから操作のあいだ）
    await mark(page, null);
    const w = (await callsIn(page, 'solid')).filter(c => c.op !== 'get');
    ok(w.length === 0, `空間の断面の操作のあいだ保存を書かない（${JSON.stringify(w.map(c => [c.key, c.hash, c.len]))}）`);
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('lemma.v2')).graphMode ?? null) === before, 'state.graphMode は変わらない');
    // 画面を移ると片付く
    await page.click('.tabbar a[data-tab="today"]'); await wait(page, 800);
    ok(await page.locator('.solid-cv').count() === 0, '画面を移ると canvas が消える');
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    ok(await page.locator('.solid-cv').count() === 1 && await sum(page) === s0 && await axb.getAttribute('aria-pressed') === 'true', '#solid を直接開ける（前の操作は残らない）');
    await page.click('.gmode button[data-m="3d"]'); await wait(page, 1000);
    ok(new URL(page.url()).hash === '#graph' && await page.locator('.gmode button[data-m="3d"].on').count() === 1, '「空間」でグラフの画面の空間へ');
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- 読み込みの途中で画面を移る・開き直す
  {
    const { ctx, page } = await openPage(browser);
    await page.goto(U + '#today'); await wait(page, 1200);
    await page.evaluate(() => { location.hash = '#solid'; setTimeout(() => { location.hash = '#today'; }, 0); });
    await wait(page, 1200);
    ok(await page.locator('.solid-cv').count() === 0 && new URL(page.url()).hash === '#today', '読み込みの途中で移ったら何も作らない');
    await page.evaluate(() => { location.hash = '#solid'; setTimeout(() => { location.hash = '#graph'; setTimeout(() => { location.hash = '#solid'; }, 0); }, 0); });
    await wait(page, 1500);
    ok(await page.locator('.solid-cv').count() === 1, '開き直しても canvas は1つ');
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- 後片付け（createSolidView を直接）
  {
    const { ctx, page } = await openPage(browser, { seeded: false });
    await page.goto(U + 'privacy.html'); await wait(page, 300);
    const r = await page.evaluate(async () => {
      const V = await import('/js/solid/view.js');
      // 付いている (要素, 種類, 関数) の組の数（同じ関数を複数の種類に付けても別に数える）
      const live = []; const capt = (o) => !!(typeof o === 'boolean' ? o : o && o.capture);
      const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
      EventTarget.prototype.addEventListener = function (t, f, o) { if (!live.some(x => x[0] === this && x[1] === t && x[2] === f && x[3] === capt(o))) live.push([this, t, f, capt(o)]); return add.call(this, t, f, o); };
      EventTarget.prototype.removeEventListener = function (t, f, o) { const i = live.findIndex(x => x[0] === this && x[1] === t && x[2] === f && x[3] === capt(o)); if (i >= 0) live.splice(i, 1); return rem.call(this, t, f, o); };
      const frames = new Map(); let fid = 0, cancelled = 0, disconnected = 0, made = 0, terminated = 0, posted = 0;
      class RO { constructor(cb) { this.cb = cb; } observe() {} disconnect() { disconnected++; } }
      // 受け取りを付けたとすぐに「読み込みが終わった」（'ready'）を送る代役（v0.58.1：画面は ready のあとに頼む・やめる）
      class FakeWorker { constructor() { made++; } set onmessage(f) { this._m = f; f({ data: { kind: 'ready' } }); } get onmessage() { return this._m; } postMessage() { posted++; } terminate() { terminated++; } }
      const deps = { raf: (f) => { frames.set(++fid, f); return fid; }, caf: (id) => { if (frames.delete(id)) cancelled++; }, ResizeObserver: RO, Worker: FakeWorker };
      const host = document.createElement('div'); host.style.width = '360px'; document.body.prepend(host);
      const v = V.createSolidView(host, deps);
      const out = { listenersAfterMount: live.length, viewCount: v.listeners, pendingFrames: frames.size };
      // 1フレーム描くと Worker に S(t) と体積を頼む
      for (const [id, f] of [...frames]) { frames.delete(id); f(); }
      out.made = made; out.posted = posted;
      v.destroy();
      out.listenersAfterDestroy = live.length; out.cancelled = cancelled; out.disconnected = disconnected; out.terminated = terminated;
      let second = true; try { v.destroy(); } catch { second = false; }
      out.second = second && disconnected === 1 && terminated === 1;
      // 大きさ 0（display:none）：描かずにエラーも出さない
      const hidden = document.createElement('div'); hidden.style.display = 'none'; document.body.append(hidden);
      const v2 = V.createSolidView(hidden, { ResizeObserver: RO, raf: (f) => { f(); return 1; }, caf: () => {}, Worker: FakeWorker });
      out.hiddenCanvas = hidden.querySelector('canvas').width; v2.destroy();
      EventTarget.prototype.addEventListener = add; EventTarget.prototype.removeEventListener = rem;
      // 実際の pointer capture と押し続けの timer（本物の rAF・ResizeObserver・Worker）
      const host2 = document.createElement('div'); host2.id = 'h2'; host2.style.cssText = 'width:360px;position:absolute;top:0;left:0;z-index:99;background:#fff'; document.body.prepend(host2);
      window.__v = V.createSolidView(host2);
      return out;
    });
    ok(r.listenersAfterMount > 0 && r.listenersAfterMount === r.viewCount, `付けた listener はすべて自分の一覧に（${r.listenersAfterMount}）`);
    ok(r.listenersAfterDestroy === 0, `destroy で listener がすべて外れる（残り ${r.listenersAfterDestroy}）`);
    ok(r.pendingFrames === 1 && r.cancelled === 0, `初めの描画は rAF を1つ待つ（${r.pendingFrames}）`);
    ok(r.made === 1 && r.posted === 1 && r.terminated === 1, `描くと Worker を1つ作って計算を頼み、destroy で止める（作る ${r.made}・頼む ${r.posted}・止める ${r.terminated}）`);
    ok(r.disconnected === 1, 'destroy で ResizeObserver を disconnect');
    ok(r.second, '2回目の destroy は何もしない');
    ok(r.hiddenCanvas === 0, '大きさ 0 では canvas の大きさ 0 のまま描かない');
    // 待っている rAF の取り消し
    const r2 = await page.evaluate(async () => {
      const V = await import('/js/solid/view.js');
      const frames = new Map(); let fid = 0, cancelled = 0;
      const host = document.createElement('div'); host.style.width = '360px'; document.body.append(host);
      const v = V.createSolidView(host, { raf: (f) => { frames.set(++fid, f); return fid; }, caf: (id) => { if (frames.delete(id)) cancelled++; }, ResizeObserver: null, Worker: null });
      const pending = frames.size; v.destroy();
      return { pending, cancelled };
    });
    ok(r2.pending === 1 && r2.cancelled === 1, 'destroy で待っている rAF を取り消す');
    const cb = await page.locator('#h2 .solid-cv').boundingBox();
    await page.mouse.move(cb.x + 50, cb.y + 50); await page.mouse.down(); await page.mouse.move(cb.x + 70, cb.y + 60);
    const held = await page.evaluate(() => { const c = document.querySelector('#h2 .solid-cv'); for (let id = 0; id < 4; id++) if (c.hasPointerCapture(id)) return id; return -1; });
    await page.evaluate(() => window.__v.destroy());
    const after = await page.evaluate((id) => document.querySelector('#h2 .solid-cv').hasPointerCapture(id), held);
    await page.mouse.up();
    ok(held >= 0 && after === false, `ドラッグの途中の destroy で pointer capture を外す（id ${held}）`);
    // 押し続けの途中の destroy：timer が止まる
    await page.evaluate(async () => { const V = await import('/js/solid/view.js'); document.querySelector('#h2').innerHTML = ''; window.__v = V.createSolidView(document.querySelector('#h2')); });
    // 初めの描画（断面積・輪郭は画面の流れで計算する）が済んでから押す。遅い機械では、描画のあいだ timer が待たされる
    await page.waitForFunction(() => window.__v.last !== null, null, { timeout: 20000 }); await wait(page, 300);
    const stepBtn = page.locator('#h2 .solid-row[data-k="pos"] .sv-step[data-s="1"]');
    await stepBtn.scrollIntoViewIfNeeded();
    const pb = await stepBtn.boundingBox();
    const t0 = await page.evaluate(() => window.__v.state.plane.t);
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.down();
    await page.waitForFunction((t0) => window.__v.state.plane.t - t0 >= 0.025, t0, { timeout: 20000 }).catch(() => {});
    const p1 = await page.evaluate(() => { window.__v.destroy(); return window.__v.state.plane.t; });
    await wait(page, 600); await page.mouse.up();
    const p2 = await page.evaluate(() => window.__v.state.plane.t);
    ok(p1 - t0 >= 0.025 && p1 === p2, `押し続けで繰り返し、途中の destroy で timer が止まる（${t0} → ${p1} → ${p2}）`);
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- 式の入力：Worker の S(t) と体積・読めない式・範囲と端の注意・スマホの並び
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    await mark(page, 'ineq');
    const s0 = await sum(page);
    // 体積は Worker が計算し終えると出る（くさび 2/3）
    ok((await more(page)).includes('必ず含む範囲：'), '「詳しく」に断面積の必ず含む範囲');
    await volumeDone(page);
    // 初めのくさびは典型例と同じなので、式で求めた値（2/3）と数値の確かめを並べる
    ok((await more(page)).includes('体積 = 2/3 ≈ 0.666667（式で求めた値。典型例「円柱を斜めの平面で切った立体」）') && await page.locator('.iq-preset').inputValue() === 'wedge', '初めのくさび：典型例が選ばれた状態で、体積 = 2/3（式で求めた値）');
    const m = (await more(page)).match(/数値の確かめ：∫ S\(t\) dt ≈ ([\d.]+)（数値）・範囲（粗い）([\d.]+)〜([\d.]+)/);
    ok(m && Math.abs(Number(m[1]) - 2 / 3) < 1e-5 && Number(m[2]) <= 2 / 3 && 2 / 3 <= Number(m[3]), `くさびの数値の確かめ ${m && m[1]}（2/3）・範囲（粗い）${m && m[2]}〜${m && m[3]} が 2/3 を含む`);
    ok(await page.locator('.iq-warn').isHidden(), 'くさび・範囲 3：端に触れない');
    // 読めない入力：理由を出し、前の立体のまま
    for (const [src, want] of [['x^2+y^2<=1, 0<=z<=x, z<=1, y<=1, x>=-1', '条件は 4 つまで'], ['x^2+t<=1', '「t」は使えません'], ['x<=a+b+c+d', '文字の定数は 3 つまで'], ['x^2+y^2=1', '「=」は使えません'], ['x^2+y^2', '不等号がありません']]) {
      await draw(page, src);
      const e = await page.locator('.iq-err').textContent();
      ok(await page.locator('.iq-err').isVisible() && e.includes(want) && await sum(page) === s0, `「${src}」→ 理由「${e}」・前の立体のまま`);
    }
    // 立方体を式で：z = 0.5 の断面積 1
    await draw(page, '0<=x<=1, 0<=y<=1, 0<=z<=1');
    ok(await page.locator('.iq-err').isHidden() && await sum(page) === '平面：z = 0.5　断面積 S ≈ 1（数値）', `立方体を式で：${await sum(page)}`);
    await volumeDone(page);
    ok((await more(page)).includes('体積 ∫ S(t) dt ≈ 1（数値）'), `体積を出し終えた Worker を使い回しても結果が届く：立方体の体積 1（${(await more(page)).match(/体積[^範]*/)}）`);
    // 軸を変えても、その軸の S(t) のグラフ（41 点）と体積が届く（v0.49.0 では使い回した Worker の結果を捨てていた）
    await page.click('.solid-coord [data-ax="x"]'); await wait(page, 300);
    await volumeDone(page);
    ok((await more(page)).includes('体積 ∫ S(t) dt ≈ 1（数値）') && (await page.locator('.solid-sg').getAttribute('aria-label')).includes('41/41 点'), `x 軸に変えても S(t) のグラフ 41 点と体積が届く（${await page.locator('.solid-sg').getAttribute('aria-label')}）`);
    await page.click('.solid-coord [data-ax="z"]'); await wait(page, 300);
    // 典型例：選ぶと式・範囲・最初の軸が入る。URL は書き換えない。入力を1文字でも変えると、選択と「式で求めた値」が消える
    const hash0 = new URL(page.url()).hash;
    await page.selectOption('.iq-preset', 'rot-sin'); await wait(page, 500);
    ok(await page.locator('.iq-src').inputValue() === 'y^2+z^2<=sin(x)^2, 0<=x<=pi' && await page.locator('.iq-box').inputValue() === '4' && (await sum(page)).startsWith('平面：x = 1.57　') && new URL(page.url()).hash === hash0, `典型例「回転体」：式・範囲 4・x 軸が入る（${await sum(page)}）・URL はそのまま（${hash0}）`);
    ok((await more(page)).includes('体積 = π²/2 ≈ 4.9348（式で求めた値。典型例「回転体（y = sin x を x 軸のまわりに）」）'), '回転体：体積 = π²/2（式で求めた値）');
    await volumeDone(page);
    const mr = (await more(page)).match(/数値の確かめ：∫ S\(t\) dt ≈ ([\d.]+)（数値）/);
    ok(mr && Math.abs(Number(mr[1]) - Math.PI ** 2 / 2) < 1e-5, `回転体の数値の確かめ ${mr && mr[1]}（π²/2 = 4.9348）`);
    await page.locator('.iq-src').press('End'); await page.locator('.iq-src').type(' ');
    await wait(page, 200);
    ok(await page.locator('.iq-preset').inputValue() === '' && !(await more(page)).includes('式で求めた値') && (await more(page)).includes('体積 ∫ S(t) dt ≈'), '1文字（空白）足すと、すぐに典型例の選択と「式で求めた値」が消え、数値だけになる');
    await page.locator('.iq-src').fill('y^2+z^2<=sin(x)^2, 0<=x<=pi'); await page.locator('.iq-box').fill('5'); await page.locator('.iq-box').dispatchEvent('input'); await wait(page, 200);
    ok(await page.locator('.iq-preset').inputValue() === '' && !(await more(page)).includes('式で求めた値'), '範囲だけ違っても（5）典型例とはみなさない');
    await page.locator('.iq-box').fill('3');
    // 端に触れる：上下に限りのない円柱 → 注意
    await draw(page, 'x^2+y^2<=1');
    ok(await page.locator('.iq-warn').isVisible() && (await page.locator('.iq-warn').textContent()).includes('|x|, |y|, |z| ≤ 3'), `円柱（z の範囲なし）：端に触れる注意（${await page.locator('.iq-warn').textContent()}）`);
    // 回転体（0 ≤ x ≤ π）：範囲 3 では x ≤ 3 で切れて注意 → 範囲 4 で注意が消える
    await draw(page, 'y^2+z^2<=sin(x)^2, 0<=x<=pi');
    ok(await page.locator('.iq-warn').isVisible(), '回転体・範囲 3：端に触れる注意');
    await page.locator('.iq-box').fill('4'); await page.locator('.iq-box').dispatchEvent('change'); await wait(page, 400);
    ok(await page.locator('.iq-warn').isHidden() && await page.locator('.iq-box').inputValue() === '4', '回転体・範囲 4：注意が消える');
    await page.locator('.iq-box').fill('99'); await page.locator('.iq-box').dispatchEvent('change'); await wait(page, 300);
    ok(await page.locator('.iq-box').inputValue() === '20', '範囲は 20 まで');
    await page.locator('.iq-box').fill('0'); await page.locator('.iq-box').dispatchEvent('change'); await wait(page, 300);
    ok(await page.locator('.iq-box').inputValue() === '3', '範囲に 0 や空を入れると 3');
    // 立体が空
    await draw(page, 'x^2+y^2+z^2<=-1');
    ok(await sum(page) === '立体がありません（条件をみたす点が見つかりません）', `空の立体：${await sum(page)}`);
    // スマホの並び（390×844）：式の入力 → 3D → 断面図と S(t) の横並び（各 150px）→ 位置のスライダー（下端 760 以下）
    await draw(page, 'x^2+y^2<=1, 0<=z<=x', 3);
    const lay = await page.evaluate(() => {
      window.scrollTo(0, 0);
      const r = (q) => document.querySelector(q).getBoundingClientRect();
      const pw = document.querySelectorAll('.solid-pwrap'), a = pw[0].getBoundingClientRect(), b = pw[1].getBoundingClientRect();
      const inp = r('.solid-ineq'), cv = r('.solid-wrap'), sl = r('.solid-row[data-k="pos"]');
      return { inpB: Math.round(inp.bottom), cvT: Math.round(cv.top), cvB: Math.round(cv.bottom), aT: Math.round(a.top), aH: a.height, bH: b.height, sameRow: Math.abs(a.top - b.top) < 1, side: a.right <= b.left + 1, slT: Math.round(sl.top), slB: Math.round(sl.bottom), aB: Math.round(a.bottom) };
    });
    ok(lay.inpB <= lay.cvT && lay.sameRow && lay.side && Math.abs(lay.aH - 150) < 2 && Math.abs(lay.bH - 150) < 2 && lay.aT >= lay.cvB - 1 && lay.slT >= lay.aB - 1 && lay.slB <= 760, `スマホの並び：${JSON.stringify(lay)}`);
    await mark(page, null);
    const w = (await callsIn(page, 'ineq')).filter(c => c.op !== 'get');
    ok(w.length === 0, `式の入力のあいだ保存を書かない（${JSON.stringify(w.map(c => c.key))}）`);
    await page.reload(); await page.waitForSelector('.solid-cv'); await wait(page, 500);
    ok(await page.locator('.iq-src').inputValue() === 'x^2+y^2<=1, 0<=z<=x' && await sum(page) === s0, '再読み込みでくさびに戻る（入力も保存しない）');
    ok(page.errors.length === 0, `式の入力：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }

  // ---------- P4a：文字の定数のスライダー（v0.55.0。動かしている間は軽い計算だけ・離したら重い計算・保存しない）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    ok(await page.locator('.solid-params').isHidden(), '文字の無い式（くさび）では文字の定数の行を出さない');
    await mark(page, 'param');
    await draw(page, 'x^2+y^2<=r^2, 0<=z<=h');
    const rows = await page.locator('.solid-params .solid-row').evaluateAll(es => es.map(e => [e.dataset.k, e.querySelector('label').textContent, e.querySelector('input[type=range]').min, e.querySelector('input[type=range]').max, e.querySelector('input[type=range]').value, e.querySelector('.sv-num').value]));
    ok(JSON.stringify(rows) === JSON.stringify([['p-h', 'h', '10', '300', '100', '1'], ['p-r', 'r', '10', '300', '100', '1']]), `文字ごとに 1 行（アルファベット順・値 1・範囲 0.1〜3）：${JSON.stringify(rows)}`);
    ok(await sum(page) === '平面：z = 0.5　h = 1、r = 1　断面積 S ≈ 3.14159（数値）', `要約に文字の値：${await sum(page)}`);
    // 動かしている間：形だけ（断面積・体積は計算しない）
    await setParam(page, 'r', 150); await wait(page, 300);
    ok((await sum(page)).startsWith('平面：z = 0.5　h = 1、r = 1.5　文字の定数を動かしています') && (await more(page)).includes('体積：文字の定数を動かしています') && await inked(page) > 0, `動かしている間：${await sum(page)}`);
    // 離したとき：断面積と体積
    await setParam(page, 'r', 150, true); await wait(page, 400);
    ok(await sum(page) === '平面：z = 0.5　h = 1、r = 1.5　断面積 S ≈ 7.06858（数値）', `離すと断面積：${await sum(page)}`);
    await volumeDone(page);
    const mv = (await more(page)).match(/体積 ∫ S\(t\) dt ≈ ([\d.]+)（数値）/);
    ok(mv && Math.abs(Number(mv[1]) - Math.PI * 2.25) < 1e-5, `離すと体積 ${mv && mv[1]}（π·1.5²·1 = 7.06858）`);
    // ±：1 回押して離すと 0.01 増えて計算し直す
    await page.click('.solid-row[data-k="p-h"] .sv-step[data-s="1"]'); await wait(page, 400);
    ok(await sum(page) === '平面：z = 0.5　h = 1.01、r = 1.5　断面積 S ≈ 7.06858（数値）', `± を 1 回押して離すと h = 1.01 で計算し直す：${await sum(page)}`);
    // 範囲の外を打ち込む：スライダーの範囲を広げる。範囲 3 を超えるので端の注意
    await page.locator('.solid-row[data-k="p-h"] .sv-num').fill('4'); await page.locator('.solid-row[data-k="p-h"] .sv-num').press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 500);
    const hr = await page.locator('.solid-row[data-k="p-h"] input[type=range]').evaluate(e => [e.max, e.value]);
    ok(hr[0] === '400' && hr[1] === '400' && (await sum(page)).includes('h = 4') && await page.locator('.iq-warn').isVisible(), `範囲の外（4）を打ち込むとスライダーは 4 まで・端の注意（${hr}）`);
    // スマホの並び：t のスライダーの下端 760 以下のまま、文字の定数の行はその下
    await draw(page, 'x^2+y^2<=r^2, 0<=z<=h', 3);
    const lay = await page.evaluate(() => { window.scrollTo(0, 0); const sl = document.querySelector('.solid-row[data-k="pos"]').getBoundingClientRect(), pr = document.querySelector('.solid-params').getBoundingClientRect(), rs = [...document.querySelectorAll('.solid-params .solid-row')].map(e => e.getBoundingClientRect().height); return { slB: Math.round(sl.bottom), prT: Math.round(pr.top), rows: rs.map(Math.round) }; });
    ok(lay.slB <= 760 && lay.prT >= lay.slB - 1 && lay.rows.every(h => h >= 44), `スマホ：t のスライダーの下端 ${lay.slB}（760 以下）・文字の定数の行はその下（${lay.prT}）・行の高さ ${lay.rows}`);
    // 文字が変わる：前と同じ文字は値を保つ。新しい文字は 1。文字が無くなれば行を消す
    await draw(page, 'x^2+y^2+z^2<=r^2+a');
    ok(JSON.stringify(await page.locator('.solid-params .solid-row').evaluateAll(es => es.map(e => [e.dataset.k, e.querySelector('.sv-num').value]))) === JSON.stringify([['p-a', '1'], ['p-r', '1.5']]), '文字が変わったら行を作り直す（前からある r は 1.5 のまま、新しい a は 1）');
    await draw(page, 'x^2+y^2+z^2<=1');
    ok(await page.locator('.solid-params').isHidden() && await page.locator('.solid-params .solid-row').count() === 0, '文字が無くなれば行を消す');
    await mark(page, null);
    const w = (await callsIn(page, 'param')).filter(c => c.op !== 'get');
    ok(w.length === 0, `文字の定数を動かす・打ち込むあいだ保存を書かない（${JSON.stringify(w.map(c => c.key))}）`);
    // 動かしている間は重い計算（詰めた箱・断面積・Worker）を呼ばない（createSolidView を直接。state.heavy は重い読み込みの回数）
    const hv = await page.evaluate(async () => {
      const V = await import('/js/solid/view.js');
      const host = document.createElement('div'); host.id = 'hp'; host.style.cssText = 'width:360px;position:absolute;top:0;left:0;z-index:99;background:#fff'; document.body.prepend(host);
      let posts = 0;
      class FW { constructor() {} set onmessage(f) { this._m = f; f({ data: { kind: 'ready' } }); } get onmessage() { return this._m; } postMessage() { posts++; } terminate() {} }
      const v = V.createSolidView(host, { Worker: FW, initial: { src: 'y^2+z^2<=r^2, abs(x)+abs(y)<=3/r', box: 7, axis: 'z', params: { r: { value: 1, min: 0.5, max: 1.73 } } } });
      await new Promise(r => setTimeout(r, 300));
      const h0 = v.state.heavy, p0 = posts, rg = host.querySelector('.solid-row[data-k="p-r"] input[type=range]');
      const spec = [rg.min, rg.max, rg.value];
      for (const k of [60, 80, 120, 150, 170]) { rg.value = String(k); rg.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 30)); }
      const during = { heavy: v.state.heavy - h0, posts: posts - p0, light: v.state.light, r: v.state.params.r };
      rg.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 300));
      const after = { heavy: v.state.heavy - h0, posts: posts - p0, light: v.state.light };
      const L = v.listeners; v.destroy(); const L2 = v.listeners; host.remove();
      return { spec, during, after, L, L2 };
    });
    ok(JSON.stringify(hv.spec) === '["50","173","100"]', `解説から開くときの範囲（0.5〜1.73、値 1）：${hv.spec}`);
    ok(hv.during.heavy === 0 && hv.during.posts === 0 && hv.during.light === true && hv.during.r === 1.7, `動かしている間（input 5 回）は重い計算 0 回・Worker に頼まない（${JSON.stringify(hv.during)}）`);
    ok(hv.after.heavy === 1 && hv.after.posts === 1 && hv.after.light === false, `離すと重い計算 1 回・Worker に 1 回頼む（${JSON.stringify(hv.after)}）`);
    ok(hv.L > 0 && hv.L2 === 0, `文字の定数の行の listener も destroy で外れる（${hv.L} → ${hv.L2}）`);
    // 問題の解説から開く（app.js が links.js の params を渡す）：III-INT-097 は r の行（0.5〜1.73、値 1）で開き、体積 6π − 8/3
    await page.goto(U + '#today'); await wait(page, 1200);
    await page.evaluate("__lemma.open(['III-INT-097'])"); await wait(page, 1000);
    await page.locator('#conf button').nth(1).click();
    if (await page.locator('#reveal').count()) await page.click('#reveal');
    else {
      const ins = page.locator('#inputs input');
      for (let i = 0; i < await ins.count(); i++) await ins.nth(i).fill('1');
      await page.evaluate(() => document.activeElement?.blur?.()); await wait(page, 200);
      await page.click('#judge'); await wait(page, 400);
      if (await page.locator('#giveup').count()) await page.click('#giveup');
    }
    await wait(page, 700);
    await page.click('.solid-open'); await page.waitForSelector('#solid-inline .solid-cv'); await wait(page, 600);
    const r97 = await page.locator('#solid-inline .solid-row[data-k="p-r"] input[type=range]').evaluate(e => [e.min, e.max, e.value]);
    ok(JSON.stringify(r97) === '["50","173","100"]' && (await page.locator('#solid-inline .solid-sum').innerText()).includes('r = 1'), `解説から開く III-INT-097：r の行（${r97}）`);
    await page.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('#solid-inline .solid-more').textContent), null, { timeout: 90000 });
    const m97 = (await page.locator('#solid-inline .solid-more').textContent()).match(/体積 ∫ S\(t\) dt ≈ ([\d.]+)（数値）/);
    ok(m97 && Math.abs(Number(m97[1]) - (6 * Math.PI - 8 / 3)) < 1e-4, `解説から開く III-INT-097：体積 ${m97 && m97[1]}（6π − 8/3 = 16.1829）`);
    // 解説の中にもリンクのコピー（v0.56.0）。範囲は問題の範囲（0.5〜1.73）も書く
    await stubClipboard(page);
    await page.click('#solid-inline .iq-share'); await wait(page, 200);
    const c97 = await page.evaluate(() => window.__copied);
    ok(await page.locator('#solid-inline .iq-share').isVisible() && /#solid=src=y%5E2%2Bz%5E2%3C%3Dr%5E2%2C%20abs\(x\)%2Babs\(y\)%3C%3D3%2Fr&box=7&axis=z&r=1~0.5~1.73$/.test(c97 || ''), `解説の中からもコピーできる：${c97}`);
    ok(page.errors.length === 0, `文字の定数：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }

  // ---------- P4c：リンクで開く・リンクをコピー（v0.56.0。開いたときに一度だけ読む・URL を書き換えない・保存しない）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#today'); await wait(page, 1200);
    await mark(page, 'url');
    const s0u = await snapshot(page);
    const L1 = '#solid=src=x%5E2%2By%5E2%3C%3Dr%5E2%2C%200%3C%3Dz%3C%3Dh&box=3&axis=x&h=1~0.5~2&r=1.5';
    await page.goto(U + L1); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    const st1 = await page.evaluate(() => ({ src: document.querySelector('.iq-src').value, box: document.querySelector('.iq-box').value, ax: document.querySelector('.solid-coord .on')?.dataset.ax,
      h: [...document.querySelectorAll('.solid-row[data-k="p-h"] input[type=range]')].map(e => [e.min, e.max, e.value])[0], r: [...document.querySelectorAll('.solid-row[data-k="p-r"] input[type=range]')].map(e => e.value)[0], note: document.querySelector('.iq-note').hidden }));
    ok(st1.src === 'x^2+y^2<=r^2, 0<=z<=h' && st1.box === '3' && st1.ax === 'x' && JSON.stringify(st1.h) === '["50","200","100"]' && st1.r === '150' && st1.note, `リンクで開く：式・範囲・軸・文字の値と範囲（${JSON.stringify(st1)}）`);
    ok((await sum(page)).startsWith('平面：x = 0　h = 1、r = 1.5　断面積 S ≈'), `リンクで開いた要約：${await sum(page)}`);
    // 操作しても URL は変わらない
    await page.click('.solid-row[data-k="pos"] .sv-step[data-s="1"]'); await setParam(page, 'r', 120, true); await page.click('.solid-coord [data-ax="z"]'); await wait(page, 300);
    ok(new URL(page.url()).hash === L1, '操作しても URL は書き換えない');
    // コピー：描いている立体（今の軸 z・r = 1.2）。そのリンクで開き直すと同じ状態
    await stubClipboard(page);
    await page.click('.iq-share'); await wait(page, 200);
    const copied = await page.evaluate(() => window.__copied);
    ok(copied === U + '#solid=src=x%5E2%2By%5E2%3C%3Dr%5E2%2C%200%3C%3Dz%3C%3Dh&box=3&axis=z&h=1~0.5~2&r=1.2' && new URL(page.url()).hash === L1, `リンクをコピー（URL は書き換えない）：${copied}`);
    await page.goto(copied); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    ok((await sum(page)).startsWith('平面：z = 0.5　h = 1、r = 1.2　断面積 S ≈ 4.52389'), `コピーしたリンクで開き直すと同じ状態：${await sum(page)}`);
    // 手で書いたリンク（+・<=・空白をそのまま）：x+y+z ≤ 1 の三角錐、体積 1/6
    await page.goto(U + '#solid=src=x+y+z<=1, x>=0, y>=0, z>=0'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    ok(await page.locator('.iq-src').inputValue() === 'x+y+z<=1, x>=0, y>=0, z>=0' && await page.locator('.iq-err').isHidden(), '手で書いたリンク：+ は空白にならない');
    await volumeDone(page);
    const mt = (await more(page)).match(/体積 ∫ S\(t\) dt ≈ ([\d.]+)（数値）/);
    ok(mt && Math.abs(Number(mt[1]) - 1 / 6) < 1e-5, `手で書いたリンクの体積 ${mt && mt[1]}（1/6）`);
    // 式が読めないリンク：くさびで描き、リンクの式を入力欄に残して理由を出す
    await page.goto(U + '#solid=src=x^2+q^2<=&axis=x'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    ok(await page.locator('.iq-src').inputValue() === 'x^2+q^2<=' && await page.locator('.iq-err').isVisible() && (await page.locator('.iq-note').textContent()).startsWith('リンクの式を読めませんでした。くさびで開いています。') && (await sum(page)).startsWith('平面：z = 0.5　断面積 S ≈'),
      `読めない式：くさびで描き、入力欄に残す（理由「${await page.locator('.iq-err').textContent()}」）`);
    await page.locator('.iq-src').fill('x^2+q^2<=1'); await page.click('.iq-go'); await wait(page, 400);
    ok(await page.locator('.iq-err').isHidden() && await page.locator('.solid-row[data-k="p-q"]').count() === 1, '入力欄で直して「描く」と描ける');
    // 直した所の知らせ（1 行）
    await page.goto(U + '#solid=src=x^2+y^2+z^2<=1&box=40&axis=w&foo=1'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    ok(await page.locator('.iq-box').inputValue() === '20' && (await page.locator('.iq-note').textContent()) === 'リンクの一部を直して開きました：範囲は 1〜20 です（20 にしました）、軸「w」は使えません（z にしました）、知らない項目「foo」は使いません', `直した所を知らせる：${await page.locator('.iq-note').textContent()}`);
    // 壊れた %：空間の断面はくさびで開いて知らせる。ほかの画面（#search=）も止まらない（v0.55.0 までは振り分けが止まった）
    await page.goto(U + '#solid=src=x%E0'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    ok((await page.locator('.iq-note').textContent()).includes('% の並びが壊れています') && (await sum(page)).startsWith('平面：z = 0.5　断面積 S ≈'), `壊れた %（#solid）：${await page.locator('.iq-note').textContent()}`);
    // 典型例の名前は今までどおり
    await page.goto(U + '#solid=cyl3'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    ok(await page.locator('.iq-preset').inputValue() === 'cyl3' && await page.locator('.iq-note').isHidden(), '#solid=cyl3 は今までどおり典型例');
    await mark(page, null);
    const w = (await callsIn(page, 'url')).filter(c => c.op !== 'get'), du = sameSnapshot(s0u, await snapshot(page));
    ok(w.length === 0 && du.length === 0, `リンクで開く・コピーするあいだ保存を書かない・全キーと値が一致（${JSON.stringify(w.map(c => c.key))}・${du}）`);
    // 検索の画面は離れるときにスクロール位置を書く（今までの動き）ので、保存の確かめのあとに
    await page.goto(U + '#search=%E0'); await wait(page, 1200);
    ok(await page.evaluate(() => document.body.dataset.tab) === 'search' && page.errors.length === 0, '壊れた %（#search）でも画面の振り分けは止まらない');
    ok(page.errors.length === 0, `リンク：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }

  // ---------- P4b-1：斜めの平面（v0.57.0。法線・今の断面積は別の Worker・グラフは Worker・体積は軸の向きの値・保存しない・URL を書き換えない）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#solid=sphere'); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    await mark(page, 'tilt');
    const hashT = new URL(page.url()).hash;
    ok(await page.locator('.solid-tilt').isHidden() && await page.locator('.solid-coord button').count() === 4, '軸の選択は 4 つ（x・y・z・斜め）、法線の行は初めは出さない');
    // 開いてすぐ（軸の向きの体積の計算の途中）に「斜め」：体積は斜めの仕事が軸の向きで計算する
    await page.click('.solid-coord [data-ax="n"]');
    const tv = await page.locator('.iq-tn').evaluateAll(es => es.map(e => e.value));
    ok(await page.locator('.solid-tilt').isVisible() && JSON.stringify(tv) === '["1","1","1"]' && await page.locator('.solid-coord [data-ax="n"]').getAttribute('aria-pressed') === 'true', `「斜め」：法線の行（${tv}）`);
    // 要約が pre（平面の式の始め）で始まり、断面積が届いた（計算中でない）まで待つ。描き直しは次のフレームなので、前の要約で抜けないように
    const sumS = (pre) => page.waitForFunction((pre) => { const t = document.querySelector('.solid-sum').textContent; return t.startsWith(pre) && /断面積 S ≈|断面なし|の中（細い/.test(t); }, pre, { timeout: 60000 }).catch(() => null);
    await sumS('平面：x + y + z = 0');
    ok(await sum(page) === '平面：x + y + z = 0（t = 0）　断面積 S ≈ 3.14159（数値）', `球を x + y + z = 0 で：${await sum(page)}`);
    await volumeDone(page);
    const vt = (await more(page)).match(/数値の確かめ：∫ S\(t\) dt ≈ ([\d.]+)（数値）・範囲（粗い）[\d.]+〜[\d.]+（([xyz]) = 一定 の断面で計算。切断面を傾けても体積は変わりません）/);
    ok(vt && Math.abs(Number(vt[1]) - 4 * Math.PI / 3) < 1e-5 && vt[2] === 'z', `斜めの平面の体積は軸の向きの値と注記：${vt && vt[0]}`);
    // t を打ち込む：S = π(1 − t²)
    await typePos(page, 0.5); await sumS('平面：x + y + z ≈ 0.866');
    ok(await sum(page) === '平面：x + y + z ≈ 0.866（t = 0.5）　断面積 S ≈ 2.35619（数値）', `t = 0.5：${await sum(page)}`);
    // S(t) のグラフ 41 点（Worker）
    await page.waitForFunction(() => /41\/41 点/.test(document.querySelector('.solid-sg').getAttribute('aria-label')), null, { timeout: 120000 });
    ok(await inked(page) > 0, 'S(t) のグラフ 41 点が届く・3D に描く');
    // 法線を (1, 2, 2) に：式が変わり、t は箱の真ん中から
    for (const [i, v] of [[1, '2'], [2, '2']]) { await page.locator(`.iq-tn[data-i="${i}"]`).fill(v); await page.locator(`.iq-tn[data-i="${i}"]`).press('Enter'); }
    await sumS('平面：x + 2y + 2z');
    ok(/^平面：x \+ 2y \+ 2z [=≈] −?[\d.]+（t [=≈] −?[\d.]+）　断面積 S ≈ [\d.]+（数値）$/.test(await sum(page)) && await page.locator('.iq-terr').isHidden(), `法線 (1, 2, 2)：${await sum(page)}`);
    const t122 = Number(await posNum(page)), m122 = (await sum(page)).match(/断面積 S ≈ ([\d.]+)/);
    ok(Math.abs(Number(m122[1]) - Math.PI * (1 - t122 * t122)) < 1e-5, `法線 (1, 2, 2)・t = ${t122}：S = π(1 − t²)（${m122[1]}）`);
    // 読めない法線（0, 0, 0）：理由を出し、前の法線のまま
    // 3 つを一度に 0 にして change（1 つずつ打つと、途中の (0, 2, 2) などが読めてしまう）
    await page.evaluate(() => { for (const e of document.querySelectorAll('.iq-tn')) e.value = '0'; document.querySelector('.iq-tn[data-i="2"]').dispatchEvent(new Event('change', { bubbles: true })); }); await wait(page, 300);
    ok(await page.locator('.iq-terr').isVisible() && (await sum(page)).startsWith('平面：x + 2y + 2z'), `法線 (0, 0, 0) は断る：${await page.locator('.iq-terr').textContent()}`);
    await page.evaluate(() => { for (const e of document.querySelectorAll('.iq-tn')) e.value = '1'; document.querySelector('.iq-tn[data-i="2"]').dispatchEvent(new Event('change', { bubbles: true })); });
    await sumS('平面：x + y + z');
    // スマホ：斜めのときも t のスライダーの下端 760 以下・法線の欄は 44px 以上
    const lay = await page.evaluate(() => { window.scrollTo(0, 0); const sl = document.querySelector('.solid-row[data-k="pos"]').getBoundingClientRect(); return { slB: Math.round(sl.bottom), tn: [...document.querySelectorAll('.iq-tn')].map(e => Math.round(Math.min(e.getBoundingClientRect().height, e.getBoundingClientRect().width))) }; });
    ok(lay.slB <= 760 && lay.tn.every(h => h >= 44), `スマホ（斜め）：t のスライダーの下端 ${lay.slB}（760 以下）・法線の欄 ${lay.tn}`);
    // 軸に戻す：法線の行を隠し、軸の向き
    await page.click('.solid-coord [data-ax="z"]'); await sumS('平面：z = 0');
    ok(await page.locator('.solid-tilt').isHidden() && (await sum(page)).startsWith('平面：z = 0　断面積 S ≈ 3.14159'), `z 軸に戻す：${await sum(page)}`);
    // 「斜め」をもう一度：前の法線（1, 1, 1）。「平面を戻す」で z 軸へ
    await page.click('.solid-coord [data-ax="n"]'); await sumS('平面：x + y + z');
    ok((await sum(page)).startsWith('平面：x + y + z'), `もう一度「斜め」：前に使った法線（${await sum(page)}）`);
    await page.click('.solid-pbtn [data-p="reset"]'); await sumS('平面：z = 0');
    ok(await page.locator('.solid-tilt').isHidden() && (await sum(page)).startsWith('平面：z = 0'), '「平面を戻す」で z = 一定へ');
    // 軸を切り替えて計算をやめ、元の軸に戻っても体積が届く（v0.56.0 までは「計算しています…」のまま）
    await page.selectOption('.iq-preset', 'cyl2'); await wait(page, 200);
    await page.click('.solid-coord [data-ax="y"]'); await wait(page, 100); await page.click('.solid-coord [data-ax="x"]');
    await volumeDone(page);
    ok((await more(page)).includes('数値の確かめ：∫ S(t) dt ≈ 5.33333'), '軸を切り替えて戻っても体積が届く（16/3）');
    await mark(page, null);
    const w = (await callsIn(page, 'tilt')).filter(c => c.op !== 'get');
    ok(w.length === 0 && new URL(page.url()).hash === hashT, `斜めの平面の操作のあいだ保存を書かない・URL を書き換えない（${JSON.stringify(w.map(c => c.key))}）`);
    // 今の断面積の Worker：t を続けて変えても、頼むのは止まってからの 1 回（createSolidView を直接・Worker を数える）
    const pw = await page.evaluate(async () => {
      const V = await import('/js/solid/view.js');
      const host = document.createElement('div'); host.style.cssText = 'width:360px;position:absolute;top:0;left:0;z-index:99;background:#fff'; document.body.prepend(host);
      const msgs = []; let made = 0, killed = 0;
      class FW { constructor() { made++; } set onmessage(f) { this._m = f; f({ data: { kind: 'ready' } }); } get onmessage() { return this._m; } postMessage(m) { msgs.push(m); } terminate() { killed++; } }
      const v = V.createSolidView(host, { Worker: FW, initial: { src: 'x^2+y^2+z^2<=1', box: 3, axis: 'z' } });
      await new Promise(r => setTimeout(r, 200));
      host.querySelector('.solid-coord [data-ax="n"]').click();
      const rg = host.querySelector('.solid-row[data-k="pos"] input[type=range]');
      for (const k of [10, 20, 30, 40, 50]) { rg.value = String(k); rg.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 30)); }
      await new Promise(r => setTimeout(r, V.POINT_WAIT + 200));
      const pts = msgs.filter(m => m.kind === 'point'), jobs = msgs.filter(m => m.kind !== 'point');
      const res = { pts: pts.map(m => m.t), tilt: pts[0] && pts[0].tilt, jobs: jobs.map(m => [m.tilt, m.volC]), pending: v.last.status, made, L: v.listeners };
      v.destroy(); res.killed = killed; res.L2 = v.listeners; host.remove();
      return res;
    });
    ok(JSON.stringify(pw.pts) === '[0.5]' && JSON.stringify(pw.tilt) === '[1,1,1]' && pw.pending === 'pending', `t を 5 回続けて変えても、今の断面積を頼むのは止まってから 1 回（t ${pw.pts}・届くまで ${pw.pending}）`);
    ok(pw.jobs.length === 2 && pw.jobs[0][0] === null && pw.jobs[0][1] === 2 && JSON.stringify(pw.jobs[1][0]) === '[1,1,1]' && pw.jobs[1][1] === 2, `グラフの仕事：軸 z（体積 z）→ 斜め（体積は z の計算をやめたので z で頼み直す）：${JSON.stringify(pw.jobs)}`);
    ok(pw.L2 === 0 && pw.killed >= 2, `destroy で Worker を 2 つとも止め、listener を外す（止めた ${pw.killed}）`);
    ok(page.errors.length === 0, `斜めの平面：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }

  // ---------- P4d-1：曲面の切り口（v0.58.0。立体・曲面の切り替え・予選決勝法・等高線・文字の定数・リンク・保存しない・URL を書き換えない）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    await mark(page, 'surf');
    const hashS = new URL(page.url()).hash;
    const modes = await page.$$eval('.solid-mode button', bs => bs.map(b => [b.dataset.mode, b.getAttribute('aria-pressed')]));
    ok(JSON.stringify(modes) === '[["solid","true"],["surface","false"]]', `立体・曲面の切り替え（${JSON.stringify(modes)}）`);
    await page.click('.solid-mode [data-mode="surface"]'); await page.waitForSelector('.sf-f'); await wait(page, 800);
    ok(await page.locator('.sf-f').inputValue() === 'x^2-y^2' && await sum(page) === '平面：x = 0　切り口 z = F(0, y)：最小 -4（y = -2）・最大 0（y = 0）' && await page.locator('.solid-mode [data-mode="surface"]').getAttribute('aria-pressed') === 'true',
      `曲面に切り替え：鞍形 z = x² − y² を x = 0 で（${await sum(page)}）`);
    ok(await inked(page) > 0 && (await page.locator('.solid-ptext').textContent()).includes('全体：最小 -4（(x, y) = (0, -2)）・最大 4（(x, y) = (-2, 0)）'), `3D に描く・全体の最小・最大（${await page.locator('.solid-ptext').textContent()}）`);
    // 例「平行四辺形の上の z = xy」（I-EXP-008 (2)）：全体の最小 −8/9・最大 25/8
    await page.selectOption('.sf-preset', 'para'); await wait(page, 800);
    ok(await page.locator('.sf-d').inputValue() === '1<=x-y<=3, 2<=x+2*y<=5' && (await page.locator('.solid-ptext').textContent()).includes('全体：最小 -0.888889（(x, y) = (2.66667, -0.333333)）・最大 3.125（(x, y) = (2.5, 1.25)）'), `例：平行四辺形の上の xy（${await page.locator('.solid-ptext').textContent()}）`);
    ok((await more(page)).includes('全体の必ず含む範囲：最小 ≥ -0.888889、最大 ≤ 3.125'), `詳しく：区間演算の必ず含む範囲（${await more(page)}）`);
    // y = 一定（予選決勝法の向きを変える）・z = 一定（等高線）
    await page.click('.sf-coord [data-ax="y"]'); await wait(page, 400);
    ok((await sum(page)).startsWith('平面：y = 0.5　切り口 z = F(x, 0.5)：最小') && await page.locator('.sf-coord [data-ax="y"]').getAttribute('aria-pressed') === 'true', `y = 一定（${await sum(page)}）`);
    await page.click('.sf-coord [data-ax="z"]'); await wait(page, 400);
    await typePos(page, 3);
    ok(await sum(page) === '平面：z = 3　等高線 F(x, y) = 3：あり' && (await page.locator('.solid-ptext').textContent()).includes('z = k の等高線があるのは -0.888889 ≤ k ≤ 3.125 のとき（数値）'), `z = 3 の等高線（${await sum(page)}）`);
    await typePos(page, 3.2);
    ok(await sum(page) === '平面：z = 3.2　等高線 F(x, y) = 3.2：なし', `z = 3.2 には等高線が無い（${await sum(page)}）`);
    // スマホ：曲面でも t のスライダーの下端 760 以下
    const slB = await page.evaluate(() => { window.scrollTo(0, 0); return Math.round(document.querySelector('.solid-row[data-k="pos"]').getBoundingClientRect().bottom); });
    ok(slB <= 760, `スマホ（曲面）：t のスライダーの下端 ${slB}（760 以下）`);
    // 読めない式：理由を出し、前の曲面のまま
    await page.locator('.sf-f').fill('x+z'); await page.locator('.sf-f').press('Enter'); await wait(page, 300);
    ok(await page.locator('.iq-err').isVisible() && (await page.locator('.iq-err').textContent()).includes('z は使えません') && (await sum(page)).startsWith('平面：z = 3.2'), `z を書くと理由を出す（${await page.locator('.iq-err').textContent()}）`);
    await page.locator('.sf-f').fill('x*y'); await page.locator('.sf-f').press('Enter'); await wait(page, 300);
    ok(await page.locator('.iq-err').isHidden(), '直すと理由を消す');
    // 立体に戻す：立体の画面（くさび）
    await page.click('.solid-mode [data-mode="solid"]'); await page.waitForSelector('.iq-tn', { state: 'attached' }); await wait(page, 600);
    ok((await sum(page)).startsWith('平面：z = ') && await page.locator('.iq-src').inputValue() === 'x^2+y^2<=1, 0<=z<=x' && await page.locator('.sf-f').count() === 0, `立体に戻す（${await sum(page)}）`);
    await mark(page, null);
    const w = (await callsIn(page, 'surf')).filter(c => c.op !== 'get');
    ok(w.length === 0 && new URL(page.url()).hash === hashS, `曲面の操作・切り替えのあいだ保存を書かない・URL を書き換えない（${JSON.stringify(w.map(c => c.key))}）`);
    ok(page.errors.length === 0, `曲面：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // 曲面のリンク（#solid=f=…）：文字の定数 a（I-QF-014 の形）。動かしている間は切り口だけ、離すと全体の最大
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    const frag = '#solid=f=x*y%2Bx-a*y&d=x%3E%3D0%2C%20y%3E%3D0%2C%20x%2B2*y%3C%3D2&box=3&axis=y&a=-2~-6~2';
    await page.goto(U + frag); await page.waitForSelector('.sf-f'); await wait(page, 800);
    await mark(page, 'slink');
    ok(await page.locator('.sf-f').inputValue() === 'x*y+x-a*y' && (await sum(page)).startsWith('平面：y = 0.5　a = −2　切り口 z = F(x, 0.5)') && (await page.locator('.solid-ptext').textContent()).includes('最大 2.5'), `曲面のリンクで開く（a = −2 で最大 2 + a²/8 = 2.5。${await sum(page)}）`);
    const pr = page.locator('.solid-row[data-k="p-a"] input[type=range]');
    ok(await pr.getAttribute('min') === '-600' && await pr.getAttribute('max') === '200', '文字の定数 a のスライダーは −6〜2');
    await page.evaluate(() => { const r = document.querySelector('.solid-row[data-k="p-a"] input[type=range]'); r.value = '-400'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await wait(page, 300);
    ok((await page.locator('.solid-ptext').textContent()).includes('離すと m(t)・M(t) と全体の最小・最大を計算します'), '動かしている間は切り口だけ');
    await page.evaluate(() => document.querySelector('.solid-row[data-k="p-a"] input[type=range]').dispatchEvent(new Event('change', { bubbles: true }))); await wait(page, 600);
    ok((await page.locator('.solid-ptext').textContent()).includes('最大 4（(x, y) = (0, 1)）'), `離すと全体の最大（a = −4 で 4 = −a = 2 + a²/8。${await page.locator('.solid-ptext').textContent()}）`);
    // リンクのコピー：同じ形（a の範囲つき）
    await stubClipboard(page);
    await page.click('.iq-share'); await wait(page, 300);
    const copied = await page.evaluate(() => window.__copied || '');
    ok(copied.endsWith('#solid=f=x*y%2Bx-a*y&d=x%3E%3D0%2C%20y%3E%3D0%2C%20x%2B2*y%3C%3D2&box=3&axis=y&a=-4~-6~2'), `この曲面のリンクをコピー（${copied}）`);
    await mark(page, null);
    const w = (await callsIn(page, 'slink')).filter(c => c.op !== 'get');
    ok(w.length === 0 && new URL(page.url()).hash === frag, `曲面のリンクで開いて操作するあいだ保存を書かない・URL を書き換えない（${JSON.stringify(w.map(c => c.key))}）`);
    ok(page.errors.length === 0, `曲面のリンク：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // 曲面：押せる物 44px 以上・文字のコントラスト（明るい・暗い）
  for (const scheme of ['light', 'dark']) {
    const { ctx, page } = await openPage(browser, { scheme });
    await page.goto(U + '#solid=f=(y%2B1)%2Fx%5E2&d=(x-4)%5E2%2By%5E2%3C%3D5%2C%20y%3E%3D0%2C%20x%3C%3D5&box=7&axis=z'); await page.waitForSelector('.sf-f'); await wait(page, 900);
    await page.evaluate(() => { const d = document.querySelector('.solid-more'); if (d) d.open = true; }); await wait(page, 200);
    const tap = await page.evaluate(tapTargets);
    const low = (await page.evaluate(pass1, { exceptions: EXCEPTIONS.filter(x => !x.sel.startsWith('[aria-hidden')).map(x => x.sel) })).filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
    ok(tap.length === 0, `${scheme}：曲面の画面の押せる物はすべて 44px 以上（未満 ${JSON.stringify(tap.slice(0, 4))}）`);
    ok(low.length === 0, `${scheme}：曲面の画面の文字のコントラスト不足 0（${low.slice(0, 3).map(x => `${x.text}:${x.ratio}`).join('・')}）`);
    ok((await page.locator('.solid-ptext').textContent()).includes('全体：最小 0.04（(x, y) = (5, 0)）・最大 0.5（(x, y) = (2, 1)）') && page.errors.length === 0, `${scheme}：II-GEO-240 の曲面（${await page.locator('.solid-ptext').textContent()}）`);
    await ctx.close();
  }

  // 解説から曲面の切り口を開く（SURFACE_LINKS）：II-GEO-240 (1)
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#today'); await wait(page, 1200);
    await page.evaluate("__lemma.open(['II-GEO-240'])"); await wait(page, 1000);
    await page.locator('#conf button').nth(1).click();
    if (await page.locator('#reveal').count()) await page.click('#reveal');
    else {
      const ins = page.locator('#inputs input');
      for (let i = 0; i < await ins.count(); i++) await ins.nth(i).fill('1');
      await page.evaluate(() => document.activeElement?.blur?.()); await wait(page, 200);
      await page.click('#judge'); await wait(page, 400);
      if (await page.locator('#giveup').count()) await page.click('#giveup');
    }
    await wait(page, 700);
    const btn = page.locator('.solid-open');
    ok(await btn.count() === 1 && (await btn.innerText()) === '空間の断面で見る（(1) の曲面の切り口）', `II-GEO-240：解説に曲面の切り口のボタン（${await btn.count() ? await btn.innerText() : 'なし'}）`);
    await mark(page, 'sinl');
    await btn.click(); await page.waitForSelector('#solid-inline .sf-f'); await wait(page, 900);
    const t = await page.locator('#solid-inline .solid-ptext').textContent();
    ok(await page.locator('#solid-inline .sf-f').inputValue() === '(y+1)/x^2' && (await page.locator('#solid-inline .solid-sum').innerText()).startsWith('平面：z = ') && t.includes('全体：最小 0.04（(x, y) = (5, 0)）・最大 0.5（(x, y) = (2, 1)）') && await page.locator('#solid-inline .solid-mode').count() === 0,
      `解説の中で曲面（z = 一定・最大 1/2・最小 1/25。切り替えは出さない）：${t}`);
    await btn.click(); await wait(page, 300);
    ok(await page.locator('.solid-cv').count() === 0 && (await btn.innerText()) === '空間の断面で見る（(1) の曲面の切り口）', 'もう一度押すと閉じる');
    await mark(page, null);
    const w = (await callsIn(page, 'sinl')).filter(c => c.op !== 'get');
    ok(w.length === 0, `解説の中で曲面を開く・閉じるあいだ保存を書かない（${JSON.stringify(w.map(c => c.key))}）`);
    ok(page.errors.length === 0, `解説の曲面：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }

  // ---------- #solid=<名前>：典型例で開く（開いたときに一度だけ読む。画面の操作では URL を書き換えない。保存しない）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    trackNet(page);
    // 調査用（v0.58.x）：どの手順の間にエラー・読み込みの失敗・Worker の作成と終わりが起きたかを記録する（WebKit で読み込みの打ち切りが出たため）
    let step = 'start';
    const trace = [], t0 = Date.now();
    const tr = (s) => trace.push(`${((Date.now() - t0) / 1000).toFixed(2)}s [${step}] ${s}`);
    page.on('console', m => { if (m.type() === 'error') tr(`console: ${m.text()}`); });
    page.on('requestfailed', r => tr(`requestfailed: ${r.url().replace(U, '')} ${r.failure() ? r.failure().errorText : ''}`));
    page.on('worker', w => { tr(`worker+: ${w.url().replace(U, '')}`); w.on('close', () => tr(`worker-: ${w.url().replace(U, '')}`)); });
    await page.goto(U + '#today'); await wait(page, 1000);
    await mark(page, 'url');
    step = 'goto cone';
    await page.goto(U + '#solid=cone'); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    ok(await page.locator('.iq-src').inputValue() === 'x^2+y^2<=(1-z)^2, 0<=z<=1' && await page.locator('.iq-preset').inputValue() === 'cone' && (await sum(page)).startsWith('平面：z = 0.5　'), `#solid=cone：円錐・z 軸で開く（${await sum(page)}）`);
    ok((await more(page)).includes('体積 = π/3 ≈ 1.0472（式で求めた値。典型例「円錐」）') && await page.locator('.iq-note').isHidden(), '円錐：体積 = π/3（式で求めた値）');
    ok(await page.locator('.tabbar a.on').getAttribute('data-tab') === 'graph' && await page.locator('.gmode button[data-solid]').getAttribute('aria-pressed') === 'true', '#solid=cone でも下のタブは「グラフ」、「空間の断面」が押された状態');
    // 操作しても URL はそのまま
    step = 'ops on cone';
    await page.click('.solid-coord [data-ax="x"]'); await typePos(page, 0.3); await page.selectOption('.iq-preset', 'sphere'); await wait(page, 300);
    ok(new URL(page.url()).hash === '#solid=cone', `操作しても URL は #solid=cone のまま（${new URL(page.url()).hash}）`);
    // 別の名前へ移る：開き直す
    step = 'hash octahedron';
    await page.evaluate(() => { location.hash = '#solid=octahedron'; }); await wait(page, 1200);
    ok(await page.locator('.iq-preset').inputValue() === 'octahedron' && await page.locator('.solid-cv').count() === 1, '#solid=octahedron へ移ると正八面体で開き直す（canvas は1つ）');
    // 再読み込み：URL の典型例で開く（操作の結果は残らない）
    step = 'select cyl2';
    await page.selectOption('.iq-preset', 'cyl2'); await wait(page, 300);
    step = 'reload';
    await workersReady(page); await netIdle(page);   // 再読み込みの前に Worker の読み込みと取得が終わるのを待つ（v0.58.1・v0.70.5）
    await page.reload(); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    ok(await page.locator('.iq-preset').inputValue() === 'octahedron', '再読み込みでは URL の典型例（正八面体）で開く（選び直した 2つの円柱は残らない）');
    // 無い名前：くさびで開いて知らせる
    step = 'goto nothing';
    await page.goto(U + '#solid=nothing'); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    ok(await page.locator('.iq-src').inputValue() === 'x^2+y^2<=1, 0<=z<=x' && await page.locator('.iq-note').isVisible() && (await page.locator('.iq-note').textContent()) === '典型例「nothing」は見つかりません。初めの立体（くさび）で開きました。', `無い名前：くさびで開いて知らせる（${await page.locator('.iq-note').textContent()}）`);
    step = 'select sphere';
    await page.selectOption('.iq-preset', 'sphere'); await wait(page, 300);
    ok(await page.locator('.iq-note').isHidden(), '典型例を選ぶと知らせは消える');
    // 名前に記号：画面に出すだけ（HTML にしない）
    step = 'goto <b>x</b>';
    await page.goto(U + '#solid=' + encodeURIComponent('<b>x</b>')); await page.waitForSelector('.solid-cv'); await wait(page, 500);
    step = 'end';
    ok((await page.locator('.iq-note').textContent()).includes('「<b>x</b>」') && await page.locator('.iq-note b').count() === 0, '名前に HTML を書いても文字として出す');
    await mark(page, null);
    const w = (await callsIn(page, 'url')).filter(c => c.op !== 'get');
    ok(w.length === 0, `#solid=<名前> で開く・操作のあいだ保存を書かない（${JSON.stringify(w.map(c => c.key))}）`);
    ok(page.errors.length === 0, `#solid=<名前>：ページのエラーなし ${page.errors}`);
    if (page.errors.length || process.env.SOLID_TRACE) console.log('    〔調査〕#solid=<名前> の記録：\n      ' + trace.join('\n      '));
    await ctx.close();
  }

  // 計算を頼んだ直後に Worker をやめる（v0.58.x）：Worker が ineq.js を読み込んでいる途中で、軸・典型例を変える・別の名前へ移る・
  //   再読み込みする。ページのエラー（読み込みの打ち切りを含む）が 0 であること。WebKit で「#solid=<名前>」が時々落ちた件の再現
  {
    const { ctx, page } = await openPage(browser);
    trackNet(page);
    let wk = 0, step = 'start';
    const trace = [], t0 = Date.now(), tr = (x) => trace.push(`${((Date.now() - t0) / 1000).toFixed(2)}s [${step}] ${x}`);
    page.on('worker', (w) => { wk++; tr('worker+'); w.on('close', () => tr('worker-')); });
    page.on('console', m => { if (m.type() === 'error') tr(`console: ${m.text().replace(U, '')}`); });
    await page.goto(U + '#solid=cone'); await page.waitForSelector('.solid-cv'); await wait(page, 300);
    for (let i = 0; i < 6; i++) {
      step = `presets ${i}`;
      for (const p of ['sphere', 'cyl2', 'octahedron']) { await page.selectOption('.iq-preset', p); await wait(page, 10 + 15 * i); }
      step = `axes ${i}`;
      for (const ax of ['x', 'y', 'z']) { await page.click(`.solid-coord [data-ax="${ax}"]`); await wait(page, 5 * i); }
      step = `hash ${i}`;
      await page.evaluate((i) => { location.hash = i % 2 ? '#solid=cone' : '#solid=balls2'; }, i); await wait(page, 20 * i);
    }
    // 再読み込み・同じ URL への goto（ページを読み直す）の前は、Worker の読み込みが終わるのを待つ（ブラウザが止めるため）
    step = 'reload';
    await page.selectOption('.iq-preset', 'cyl3'); await workersReady(page); await netIdle(page); await page.reload(); await page.waitForSelector('.solid-cv');
    step = 'final';
    await page.selectOption('.iq-preset', 'sphere'); await workersReady(page); await netIdle(page); await page.goto(U + '#solid=cone'); await page.waitForSelector('.solid-cv'); await wait(page, 1500);
    ok(page.errors.length === 0, `頼んだ直後に Worker をやめても、ページのエラーなし（Worker を ${wk} 回作った。${page.errors.slice(0, 3)}）`);
    if (page.errors.length || process.env.SOLID_TRACE) console.log('    〔調査〕頼んだ直後に Worker をやめる：\n      ' + trace.join('\n      '));
    // 読み込みの途中の Worker：やめずに頼みを差し替え、読み終えたら最後の頼みだけを送る。destroy は読み終えてから止める（代役で確かめる）
    const hs = await page.evaluate(async () => {
      const V = await import('/js/solid/view.js');
      const host = document.createElement('div'); host.style.cssText = 'width:360px;position:absolute;top:0;left:0;z-index:99;background:#fff'; document.body.prepend(host);
      const ws = [];
      class SW { constructor() { this.posted = []; this.killed = 0; ws.push(this); } postMessage(m) { this.posted.push(m); } terminate() { this.killed++; } ready() { this.onmessage({ data: { kind: 'ready' } }); } }
      const v = V.createSolidView(host, { Worker: SW, initial: { src: 'x^2+y^2+z^2<=1', box: 3, axis: 'z' } });
      await new Promise(r => setTimeout(r, 200));
      const before = ws.map(w => [w.posted.length, w.killed]);
      host.querySelector('.solid-coord [data-ax="x"]').click(); await new Promise(r => setTimeout(r, 100));
      host.querySelector('.solid-coord [data-ax="y"]').click(); await new Promise(r => setTimeout(r, 100));
      const mid = { n: ws.length, posted: ws[0].posted.length, killed: ws[0].killed };
      ws[0].ready();
      const after = { posted: ws[0].posted.map(m => m.c), killed: ws[0].killed };
      // もう 1 つ：作った直後（読み込みの途中）に destroy → すぐには止めず、読み終えたら止める
      host.querySelector('.solid-coord [data-ax="z"]').click(); await new Promise(r => setTimeout(r, 100));
      const n2 = ws.length, w2 = ws[ws.length - 1];
      v.destroy();
      const k0 = w2.killed; w2.ready();
      const res = { before, mid, after, n2, k0, k1: w2.killed, posted2: w2.posted.length };
      host.remove();
      return res;
    });
    ok(JSON.stringify(hs.before) === '[[0,0]]' && hs.mid.n === 1 && hs.mid.posted === 0 && hs.mid.killed === 0, `読み込みの途中は頼まず、軸を変えてもやめない（Worker ${hs.mid.n} つ・頼む ${hs.mid.posted}・止める ${hs.mid.killed}）`);
    ok(JSON.stringify(hs.after.posted) === '[1]' && hs.after.killed === 0, `読み終えたら最後の頼み（y = 一定）だけを送る（${JSON.stringify(hs.after)}）`);
    ok(hs.n2 === 2 && hs.k0 === 0 && hs.k1 === 1 && hs.posted2 === 0, `読み込みの途中の destroy は、読み終えてから止める（止める ${hs.k0} → ${hs.k1}・頼む ${hs.posted2}）`);
    await ctx.close();
  }

  // ---------- P3b：問題の解説から開く（js/solid/links.js の問題だけ。答え合わせのあとにだけ。演習の画面の中に開き、次へで片付く）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#today'); await wait(page, 1200);
    // 答え合わせまで進める（自己採点の問題は「答え合わせ」、入力の問題は 1 を入れて判定 →「解答を見る」）
    const solve = async () => {
      await page.locator('#conf button').nth(1).click();
      if (await page.locator('#reveal').count()) await page.click('#reveal');
      else {
        const ins = page.locator('#inputs input');
        for (let i = 0; i < await ins.count(); i++) await ins.nth(i).fill('1');
        await page.evaluate(() => document.activeElement?.blur?.()); await wait(page, 200);
        await page.click('#judge'); await wait(page, 400);
        if (await page.locator('#giveup').count()) await page.click('#giveup');
      }
      await wait(page, 700);
    };
    const toNext = async () => { if (await page.locator('#self button').count()) { await page.locator('#self button[data-g="full"]').click(); await wait(page, 300); } await page.click('#next'); await wait(page, 1000); };
    await page.evaluate("__lemma.open(['III-INT-041', 'III-INT-135', 'A-COM-020'])"); await wait(page, 1000);
    ok(await page.locator('.solid-open').count() === 0, '解く前（答え合わせの前）は「空間の断面で見る」を出さない（解き方を先に見せない）');
    await solve();
    const btn = page.locator('.solid-open');
    ok(await btn.count() === 1 && (await btn.innerText()) === '空間の断面で見る' && await btn.getAttribute('aria-expanded') === 'false' && await page.locator('#solid-inline').isHidden(), 'III-INT-041：解説の中に「空間の断面で見る」（閉じた状態）');
    ok(await page.evaluate(() => { const b = document.querySelector('.solid-open'), sol = document.querySelector('#solbox'); return !!(sol && sol.contains(b)); }), 'ボタンは解説（#solbox）の中');
    await mark(page, 'link');
    // 二度押し：読み込みのあいだに押しても1つだけ
    await page.evaluate(() => { const b = document.querySelector('.solid-open'); b.click(); b.click(); });
    await page.waitForSelector('#solid-inline .solid-cv'); await wait(page, 800);
    ok(await page.locator('#solid-inline .solid-cv').count() === 1 && await page.locator('.solid-cv').count() === 1, '二度押しても空間の断面は1つ');
    ok(await page.locator('#solid-inline .iq-src').inputValue() === 'x^2+y^2<=1, x^2+z^2<=1' && await page.locator('#solid-inline .iq-preset').inputValue() === 'cyl2' && (await page.locator('#solid-inline .solid-sum').innerText()).startsWith('平面：x = 0　'), `2つの円柱・x 軸で開く（${await page.locator('#solid-inline .solid-sum').innerText()}）`);
    ok((await btn.innerText()) === '空間の断面を閉じる' && await btn.getAttribute('aria-expanded') === 'true', 'ボタンは「空間の断面を閉じる」（aria-expanded true）');
    ok(await page.evaluate(() => document.scrollingElement.scrollWidth) <= 390, `画面の幅からはみ出さない（${await page.evaluate(() => document.scrollingElement.scrollWidth)}）`);
    await page.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('#solid-inline .solid-more').textContent), null, { timeout: 90000 });
    ok((await page.locator('#solid-inline .solid-more').textContent()).includes('体積 = 16/3 ≈ 5.33333（式で求めた値。典型例「2つの円柱の共通部分」）'), '典型例と同じ立体なので「式で求めた値」16/3');
    // 操作（位置・軸・座標軸）
    await page.locator('#solid-inline .solid-row[data-k="pos"] .sv-step[data-s="1"]').click();
    await page.locator('#solid-inline .solid-coord [data-ax="z"]').click(); await page.locator('#solid-inline [data-v="axes"]').click(); await wait(page, 300);
    // 閉じる・もう一度開く
    await btn.click(); await wait(page, 300);
    ok(await page.locator('.solid-cv').count() === 0 && await page.locator('#solid-inline').isHidden() && (await btn.innerText()) === '空間の断面で見る', 'もう一度押すと閉じる（canvas が消える）');
    await btn.click(); await page.waitForSelector('#solid-inline .solid-cv'); await wait(page, 500);
    ok(await page.locator('.solid-cv').count() === 1 && (await page.locator('#solid-inline .solid-sum').innerText()).startsWith('平面：x = 0　'), '開き直すと初めの状態（前の操作は残らない）');
    await mark(page, null);
    const w = (await callsIn(page, 'link')).filter(c => c.op !== 'get');
    ok(w.length === 0, `解説の中で開く・操作・閉じるあいだ保存を書かない（${JSON.stringify(w.map(c => c.key))}）`);
    // 次の問題へ：片付く。III-INT-135 は (2) の立体
    await toNext();
    ok(await page.locator('.solid-cv').count() === 0 && await page.locator('.solid-open').count() === 0, '次の問題へ進むと片付く（canvas・ボタンが無い）');
    await solve();
    ok((await page.locator('.solid-open').innerText()) === '空間の断面で見る（(2) の立体）', `III-INT-135：小問を示す（${await page.locator('.solid-open').innerText()}）`);
    await page.click('.solid-open'); await page.waitForSelector('#solid-inline .solid-cv'); await wait(page, 600);
    ok(await page.locator('#solid-inline .iq-src').inputValue() === 'x^2+y^2<=1, 0<=z<=1, z<=(2*x+1)/3' && await page.locator('#solid-inline .iq-preset').inputValue() === '', 'III-INT-135：その立体の式で開き、典型例は選ばれない');
    await page.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('#solid-inline .solid-more').textContent), null, { timeout: 90000 });
    const m135 = (await page.locator('#solid-inline .solid-more').textContent()).match(/体積 ∫ S\(t\) dt ≈ ([\d.]+)（数値）/);
    ok(m135 && Math.abs(Number(m135[1]) - (2 * Math.PI / 9 + Math.sqrt(3) / 4)) < 1e-5 && !(await page.locator('#solid-inline .solid-more').textContent()).includes('式で求めた値'), `III-INT-135：体積 ${m135 && m135[1]}（答え 2π/9+√3/4 = 1.13114）・「式で求めた値」は出さない`);
    // 開いたまま次へ：片付く。載っていない問題にはボタンが無い
    await toNext();
    ok(await page.locator('.solid-cv').count() === 0, '開いたまま次の問題へ進んでも片付く');
    await solve();
    ok(await page.locator('#solbox').count() === 1 && await page.locator('.solid-open').count() === 0, 'A-COM-020（対応表に無い）：解説にボタンが無い');
    // 読み込みのあいだに次へ進む：何も作らない
    await page.evaluate("__lemma.open(['III-INT-443', 'A-COM-020'])"); await wait(page, 1000);
    await solve();
    await page.evaluate(() => { document.querySelector('.solid-open').click(); document.querySelector('#self button[data-g="full"]')?.click(); document.querySelector('#next')?.click(); });
    await wait(page, 1500);
    ok(await page.locator('.solid-cv').count() === 0, '読み込みのあいだに次の問題へ進んだら、空間の断面を作らない');
    // 解説の中の空間の断面でも、押せる物 44px・文字のコントラスト（明るい）
    await page.evaluate("__lemma.open(['III-INT-403'])"); await wait(page, 1000);
    await solve();
    await page.click('.solid-open'); await page.waitForSelector('#solid-inline .solid-cv'); await wait(page, 600);
    await page.evaluate(() => { document.querySelector('#solid-inline .solid-more').open = true; });
    const tap = await page.evaluate(() => [document.querySelector('.solid-open'), ...document.querySelectorAll('#solid-inline button, #solid-inline input, #solid-inline select, #solid-inline summary')]
      .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; })
      .map(e => { const r = e.getBoundingClientRect(); return { t: (e.innerText || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 16), w: Math.round(r.width), h: Math.round(r.height) }; })
      .filter(x => x.w < 44 || x.h < 44));
    const nTap = await page.evaluate(() => document.querySelectorAll('#solid-inline button, #solid-inline input, #solid-inline select').length);
    const exc = { exceptions: EXCEPTIONS.filter(x => !x.sel.startsWith('[aria-hidden')).map(x => x.sel) };
    const low = (await page.evaluate(pass1, exc)).filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
    ok(nTap > 15 && tap.length === 0, `解説の中の空間の断面：押せる物（${nTap} 個とボタン）はすべて 44px 以上（未満 ${JSON.stringify(tap.slice(0, 4))}）`);
    ok(low.length === 0, `解説の中の空間の断面を開いた画面：文字のコントラスト不足 0（${low.slice(0, 3).map(x => `${x.text}:${x.ratio}`).join('・')}）`);
    ok(page.errors.length === 0, `P3b：ページのエラーなし ${page.errors}`);
    await ctx.close();
    // 暗い表示：解説の中の空間の断面を開いた画面の文字のコントラスト
    {
      const { ctx: c2, page: p2 } = await openPage(browser, { scheme: 'dark' });
      await p2.goto(U + '#today'); await wait(p2, 1200);
      await p2.evaluate("__lemma.open(['III-INT-403'])"); await wait(p2, 1000);
      await p2.locator('#conf button').nth(1).click();
      if (await p2.locator('#reveal').count()) await p2.click('#reveal');
      else { const ins = p2.locator('#inputs input'); for (let i = 0; i < await ins.count(); i++) await ins.nth(i).fill('1'); await p2.evaluate(() => document.activeElement?.blur?.()); await wait(p2, 200); await p2.click('#judge'); await wait(p2, 400); if (await p2.locator('#giveup').count()) await p2.click('#giveup'); }
      await wait(p2, 700);
      await p2.click('.solid-open'); await p2.waitForSelector('#solid-inline .solid-cv'); await wait(p2, 600);
      await p2.evaluate(() => { document.querySelector('#solid-inline .solid-more').open = true; });
      const lowD = (await p2.evaluate(pass1, { exceptions: EXCEPTIONS.filter(x => !x.sel.startsWith('[aria-hidden')).map(x => x.sel) })).filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
      ok(lowD.length === 0, `暗い表示：解説の中の空間の断面を開いた画面の文字のコントラスト不足 0（${lowD.slice(0, 3).map(x => `${x.text}:${x.ratio}`).join('・')}）`);
      ok(p2.errors.length === 0, `暗い表示：ページのエラーなし ${p2.errors}`);
      await c2.close();
    }
  }

  // ======================= データの保護 =======================
  // 一通りの操作（D1〜D4 で同じものを使う）
  const operate = async (page) => {
    await page.click('.solid-row[data-k="pos"] .sv-step[data-s="1"]');
    await setRange(page, 30);
    await typePos(page, 0.77);
    await page.click('.solid-coord [data-ax="x"]');
    await page.evaluate(() => window.scrollTo(0, 0));
    const cb = await page.locator('.solid-cv').boundingBox();
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.down();
    await page.mouse.move(cb.x + cb.width / 2 + 60, cb.y + cb.height / 2 - 20, { steps: 4 }); await page.mouse.up();
    await page.mouse.wheel(0, -200);
    await page.click('.solid-vbtn [data-v="face"]'); await page.click('.solid-vbtn [data-v="axes"]'); await page.click('.solid-pbtn [data-p="reset"]');
    // 式の入力（Enter・範囲の変更・読めない式）。Worker の計算の途中で次へ
    await page.locator('.iq-src').fill('x^2+y^2+z^2<=1'); await page.locator('.iq-src').press('Enter');
    await page.locator('.iq-box').fill('4'); await page.locator('.iq-box').dispatchEvent('change');
    // 文字の定数（v0.55.0）：スライダーを動かして離す・± を押す・数を打ち込む
    await page.locator('.iq-src').fill('x^2+y^2<=r^2, 0<=z<=1'); await page.click('.iq-go');
    await setParam(page, 'r', 150); await setParam(page, 'r', 120, true);
    await page.click('.solid-row[data-k="p-r"] .sv-step[data-s="1"]');
    await page.locator('.solid-row[data-k="p-r"] .sv-num').fill('2.5'); await page.locator('.solid-row[data-k="p-r"] .sv-num').press('Enter');
    await page.click('.iq-share');   // リンクのコピー（v0.56.0）
    // 斜めの平面（v0.57.0）：選ぶ・法線を変える・t を動かす・軸に戻す
    await page.click('.solid-coord [data-ax="n"]');
    await page.locator('.iq-tn[data-i="1"]').fill('2'); await page.locator('.iq-tn[data-i="1"]').press('Enter');
    await setRange(page, 20); await wait(page, 250);
    await page.click('.solid-coord [data-ax="z"]');
    await page.locator('.iq-src').fill('x^2+t<=1'); await page.click('.iq-go');
    await page.selectOption('.iq-preset', 'cyl3');
    await page.click('.solid-coord [data-ax="y"]');
    await page.evaluate(() => { document.querySelector('.solid-more').open = !document.querySelector('.solid-more').open; });
    await wait(page, 300);
  };
  // 書き込みが 1 秒止まるまで待つ（グラフの画面の 0.5 秒後の保存などが済むのを待つ）
  const quiet = (page) => page.evaluate(() => new Promise((res) => {
    let n = window.__storageLog.length, q = 0;
    const t = setInterval(() => { if (window.__storageLog.length === n) q += 100; else { n = window.__storageLog.length; q = 0; } if (q >= 1000) { clearInterval(t); res(); } }, 100);
  }));
  const writesIn = async (page, m) => (await callsIn(page, m)).filter(c => c.op !== 'get');
  // ---------- D1〜D4：データの保護（何も保存しない）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    // D1：今日の画面 → 空間の断面 → 操作 → 今日の画面
    await page.goto(U + '#today'); await wait(page, 1200); await quiet(page);
    let s0 = await snapshot(page);
    await mark(page, 'D1');
    await page.evaluate(() => { location.hash = '#solid'; }); await page.waitForSelector('.solid-cv'); await wait(page, 300);
    await operate(page);
    await page.click('.tabbar a[data-tab="today"]'); await wait(page, 800);
    await mark(page, null);
    let w = await writesIn(page, 'D1'), d = sameSnapshot(s0, await snapshot(page));
    ok(w.length === 0 && d.length === 0, `D1：#today → #solid → 操作 → #today で書き込み 0 回・全キーと値が一致（${JSON.stringify(w.map(c => [c.key, c.hash]))}・${d}）`);
    // D2：演習中（時計が動いている）→ 空間の断面 → 操作 → 今日（演習の続き）
    await page.evaluate(() => __lemma.open(['A-COM-020', 'I-EXP-005'])); await wait(page, 1500); await quiet(page);
    s0 = await snapshot(page);
    ok(!!s0.local['lemma.session.v1'], 'D2：演習の中断の記録（lemma.session.v1）がある状態から');
    await mark(page, 'D2');
    await page.evaluate(() => { location.hash = '#solid'; }); await page.waitForSelector('.solid-cv'); await wait(page, 300);
    await operate(page);
    await page.click('.tabbar a[data-tab="today"]'); await wait(page, 1000);
    await mark(page, null);
    w = await writesIn(page, 'D2'); d = sameSnapshot(s0, await snapshot(page));
    ok(w.length === 0 && d.length === 0, `D2：演習中に #solid へ行って戻っても書き込み 0 回・全キーと値が一致（${JSON.stringify(w.map(c => [c.key, c.hash]))}・${d}）`);
    await page.click('#quit').catch(() => {}); await wait(page, 500);
    // D3：グラフの画面（保存が済むのを待つ）→「空間の断面」→ 操作 →「平面」は押さずに下のタブでグラフへ
    await page.goto(U + '#graph'); await wait(page, 1200); await quiet(page);
    s0 = await snapshot(page);
    await mark(page, 'D3');
    await page.click('.gmode button[data-solid]'); await page.waitForSelector('.solid-cv'); await wait(page, 300);
    await operate(page);
    await page.click('.tabbar a[data-tab="graph"]'); await wait(page, 1000);
    await page.click('.tabbar a[data-tab="today"]'); await wait(page, 800);
    await mark(page, null);
    w = await writesIn(page, 'D3'); d = sameSnapshot(s0, await snapshot(page));
    ok(w.length === 0 && d.length === 0, `D3：#graph → 空間の断面 → 操作 → #graph → #today で書き込み 0 回・全キーと値が一致（${JSON.stringify(w.map(c => [c.key, c.hash]))}・${d}）`);
    // D4：#solid を直接開く・タブを隠す（visibilitychange）・離れる（pagehide）・再読み込み
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 600); await quiet(page);
    const first = await sum(page);
    s0 = await snapshot(page);
    await mark(page, 'D4');
    await operate(page);
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); });
    await wait(page, 300);
    await mark(page, null);
    w = await writesIn(page, 'D4'); d = sameSnapshot(s0, await snapshot(page));
    ok(w.length === 0 && d.length === 0, `D4：#solid を直接開いて操作・visibilitychange・pagehide で書き込み 0 回・全キーと値が一致（${JSON.stringify(w.map(c => [c.key, c.hash]))}・${d}）`);
    await page.reload(); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    const s1 = await snapshot(page);
    ok(sameSnapshot(s0, s1).length === 0 && await sum(page) === first && await page.locator('.iq-src').inputValue() === 'x^2+y^2<=1, 0<=z<=x', 'D4：再読み込みすると式・平面・視点は初めの状態（何も保存していない）で、記録は同じ');
    ok(page.errors.length === 0, `D1〜D4：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- 押せる物 44px・コントラスト（明るい・暗い。初めの画面と、誤り・注意の文を出して「詳しく」を開いた画面）
  for (const scheme of ['light', 'dark']) {
    const { ctx, page } = await openPage(browser, { scheme });
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    const exc = { exceptions: EXCEPTIONS.filter(x => !x.sel.startsWith('[aria-hidden')).map(x => x.sel) };
    const tap = await page.evaluate(tapTargets);
    const low = (await page.evaluate(pass1, exc)).filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
    ok(tap.length === 0, `${scheme}：#solid の押せる物はすべて 44px 以上（未満 ${JSON.stringify(tap.slice(0, 4))}）`);
    ok(low.length === 0, `${scheme}：#solid の文字のコントラスト不足 0（${low.slice(0, 3).map(x => `${x.text}:${x.ratio}`).join('・')}）`);
    await draw(page, 'x^2+y^2<=1');
    await page.evaluate(() => { document.querySelector('.solid-more').open = true; });
    await draw(page, 'x^2+t<=1');
    const tapI = await page.evaluate(tapTargets);
    const lowI = (await page.evaluate(pass1, exc)).filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
    ok(await page.locator('.iq-err').isVisible() && await page.locator('.iq-warn').isVisible(), `${scheme}：誤り・注意の文が出ている`);
    ok(tapI.length === 0, `${scheme}：誤り・注意・「詳しく」を出しても押せる物はすべて 44px 以上（未満 ${JSON.stringify(tapI.slice(0, 4))}）`);
    ok(lowI.length === 0, `${scheme}：誤り・注意・「詳しく」の文字のコントラスト不足 0（${lowI.slice(0, 3).map(x => `${x.text}:${x.ratio}`).join('・')}）`);
    // 文字の定数の行（v0.55.0）：動かしている間の文も含めて
    await draw(page, 'x^2+y^2<=r^2, 0<=z<=h'); await setParam(page, 'r', 150); await wait(page, 300);
    const tapP = await page.evaluate(tapTargets);
    const lowP = (await page.evaluate(pass1, exc)).filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
    ok(await page.locator('.solid-params').isVisible() && tapP.length === 0, `${scheme}：文字の定数の行も押せる物はすべて 44px 以上（未満 ${JSON.stringify(tapP.slice(0, 4))}）`);
    ok(lowP.length === 0, `${scheme}：文字の定数を動かしている間の文字のコントラスト不足 0（${lowP.slice(0, 3).map(x => `${x.text}:${x.ratio}`).join('・')}）`);
    // 斜めの平面（v0.57.0）：法線の行・読めない法線の理由・計算中の文も含めて
    await setParam(page, 'r', 150, true); await page.click('.solid-coord [data-ax="n"]');
    for (const i of [0, 1, 2]) await page.locator(`.iq-tn[data-i="${i}"]`).fill('0');
    await page.locator('.iq-tn[data-i="2"]').press('Enter'); await wait(page, 300);
    const tapT = await page.evaluate(tapTargets);
    const lowT = (await page.evaluate(pass1, exc)).filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
    ok(await page.locator('.solid-tilt').isVisible() && await page.locator('.iq-terr').isVisible() && tapT.length === 0, `${scheme}：斜めの平面の法線の行も押せる物はすべて 44px 以上（未満 ${JSON.stringify(tapT.slice(0, 4))}）`);
    ok(lowT.length === 0, `${scheme}：斜めの平面の法線の行・理由の文字のコントラスト不足 0（${lowT.slice(0, 3).map(x => `${x.text}:${x.ratio}`).join('・')}）`);
    ok(page.errors.length === 0, `${scheme}：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- オフライン：Service Worker が入ったあと、通信を切って #solid を開く（Worker の計算も）
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
    const page = await ctx.newPage(); page.errors = []; page.on('pageerror', e => page.errors.push(String(e)));
    await page.goto(U + '#today');
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => {});
    // Service Worker が働いてからもう一度読み込む（最初の読み込みで取ったデータは Service Worker を通っていないのでキャッシュに無い）
    await page.reload(); await wait(page, 1500);
    const failed = []; page.on('requestfailed', r => failed.push(r.url().replace(U, '')));
    const FILES = ['camera', 'render', 'panel', 'ineq', 'ineq-worker', 'view'];
    await page.waitForFunction(async () => { for (const k of await caches.keys()) { const c = await caches.open(k); if (await c.match(new URL('js/solid/ineq-worker.js', location.href).href)) return true; } return false; }, null, { timeout: 20000 }).catch(() => {});
    const cached = await page.evaluate(async (FILES) => { const out = []; for (const k of await caches.keys()) { const c = await caches.open(k); for (const f of FILES) if (await c.match(new URL(`js/solid/${f}.js`, location.href).href)) out.push(f); } return out; }, FILES);
    ok(cached.length === FILES.length, `Service Worker のキャッシュに js/solid/ の ${FILES.length} つ（${cached}）`);
    await ctx.setOffline(true);
    await page.goto(U + '#solid').catch(() => {}); await page.reload().catch(() => {}); await page.waitForSelector('.solid-cv', { timeout: 10000 }).catch(() => {}); await wait(page, 800);
    ok(await page.locator('.solid-cv').count() === 1 && SUM_RE.test(await sum(page)), `オフラインでも #solid が開けて描ける（${await page.locator('.solid-sum').innerText().catch(() => '')}）`);
    const vol = await volumeDone(page).then(() => true).catch(() => false);
    ok(vol, 'オフラインでも Worker が読み込まれ、体積まで計算できる');
    ok(page.errors.length === 0, `オフライン：ページのエラーなし ${page.errors}（取れなかった要求 ${JSON.stringify(failed)}）`);
    await ctx.close();
  }
  // ---------- 読み込みの失敗・古いファイル
  {
    const { ctx, page } = await openPage(browser);
    await page.addInitScript(() => { window.__errs = []; const ce = console.error; console.error = (...a) => { try { window.__errs.push(JSON.stringify(a[0])); } catch { window.__errs.push(String(a[0])); } ce.apply(console, a); }; });
    await page.route('**/js/solid/view.js', (route) => route.abort());
    await page.goto(U + '#solid'); await wait(page, 1500);
    ok((await page.locator('.solid-host').innerText()).trim() === '空間の断面を読み込めませんでした。通信を確かめて、ページを再読み込みしてください。' && await page.locator('.solid-cv').count() === 0, '読み込めないとき：理由の文を出し、描かない');
    const errs = await page.evaluate(() => window.__errs);
    ok(errs.some(t => t.includes('"code":"E_SOLID_LOAD"')), `読み込めないとき：構造のある console.error（${errs.join(' ')}）`);
    ok(await page.locator('.gmode button').count() === 4, '読み込めないとき：グラフの種類の切り替えは使える');
    await ctx.close();
  }
  {
    const { ctx, page } = await openPage(browser);
    await page.route('**/js/solid/ineq.js', async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, body: (await r.text()).replace(/FILE_VERSION = '[^']+'/, "FILE_VERSION = '0.0.1'") }); });
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    const ban = await page.locator('.banner').innerText().catch(() => '');
    ok(ban.includes('古いファイルが混ざっています') && ban.includes('js/solid/ineq.js'), `古い ineq.js が混ざると知らせる（${ban.replace(/\s+/g, ' ')}）`);
    await ctx.close();
  }
  // ---------- 1フレームの描画時間（参考値。ヘッドレスのこの機械。実機では測っていない）
  {
    const { ctx, page } = await openPage(browser, { seeded: false });
    await page.goto(U + 'privacy.html'); await wait(page, 300);
    const ft = await page.evaluate(async () => {
      const V = await import('/js/solid/view.js');
      const host = document.createElement('div'); host.style.cssText = 'width:390px'; document.body.prepend(host);
      const v = V.createSolidView(host, { Worker: null });
      v.drawNow();   // 今の断面と重ねる断面の境界を作り置く
      const ts = [];
      for (let k = 0; k < 300; k++) { v.setView(0.3 + k * 0.01, 0.4); const t0 = performance.now(); v.drawNow(); ts.push(performance.now() - t0); }
      v.destroy(); ts.sort((a, b) => a - b);
      return { med: ts[150], p95: ts[285], max: ts[299] };
    });
    console.log(`  1フレームの描画（${name}・ヘッドレス・参考。視点だけ動かす）：中央値 ${ft.med.toFixed(3)} ms・95% ${ft.p95.toFixed(3)} ms・最大 ${ft.max.toFixed(3)} ms`);
    ok(ft.p95 < 16, `1フレームの描画の 95% 点が 16 ms 未満（${ft.p95.toFixed(3)} ms。ヘッドレスでの参考値）`);
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
} catch (e) { fail++; console.log('FAIL 例外', e); }
await browser.close();
srv.close();
console.log(`e2e_solid（${name}）: ${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
