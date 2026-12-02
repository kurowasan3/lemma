// 立体の切断（S2a 工程3）の画面の通し操作：グラフの画面からの入口（4つ目の「立体の切断」・#solid・鳥を隠す・タブ）、
// 描画（canvas に描かれる・大きさ 0 で落ちない）、平面の操作（± の押し続け・数の入力・目盛り・吸い付き・反転・戻す）、
// 視点の操作（ドラッグ・ホイール・3つのボタン）、後片付け（destroy：listener・rAF・ResizeObserver・pointer capture・timer、2回目）、
// 読み込みの途中で画面を移ったとき何も作らない、検査に不合格の立体の表示、操作のあいだ保存を書かない（D1〜D4 の本番は工程5）
//   node tests/e2e_solid_view.mjs [--browser webkit]
import { chromium, webkit } from 'playwright';
import { startServer, openPage } from './ui_screens.mjs';
import { installGuard, mark, callsIn } from './storage_guard.mjs';

const name = process.argv.includes('--browser') ? process.argv[process.argv.indexOf('--browser') + 1] : 'chromium';
const engine = { chromium, webkit }[name];
const srv = await startServer();
const U = srv.url;
const browser = await engine.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const wait = (p, ms = 600) => p.waitForTimeout(ms);
const sum = (page) => page.locator('.solid-sum').innerText();
const num = (page, k) => page.locator(`.solid-row[data-k="${k}"] .sv-num`).inputValue();
// canvas に描かれた画素の数（透明でないもの）
const inked = (page) => page.evaluate(() => { const c = document.querySelector('.solid-cv'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
const pixels = (page) => page.evaluate(() => { const c = document.querySelector('.solid-cv'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h; });

try {
  // ---------- 入口：グラフの画面の4つ目
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#graph'); await wait(page, 1200);
    const btns = await page.locator('.gmode button').allInnerTexts();
    ok(btns.join('/') === '平面/空間/複素数平面/立体の切断', `グラフの種類の切り替えが4つ（${btns.join('/')}）`);
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('.gmode')).gridTemplateColumns.split(' ').length) === 4, '4列で並ぶ');
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('lemma.v2')).graphMode ?? null);
    // グラフの画面は開いたときに式の保存を 0.5秒後に予約する（今までの動き）。それが済んでから区間を始める（計画 §12.3 の D3 の前提と同じ）
    await page.evaluate(() => new Promise((res) => {
      let n = window.__storageLog.length, quiet = 0;
      const t = setInterval(() => { if (window.__storageLog.length === n) quiet += 100; else { n = window.__storageLog.length; quiet = 0; } if (quiet >= 1000) { clearInterval(t); res(); } }, 100);
    }));
    await mark(page, 'solid');
    await page.click('.gmode button[data-solid]'); await wait(page, 1200);
    ok(new URL(page.url()).hash === '#solid', '#solid へ移る');
    ok(await page.evaluate(() => document.body.dataset.tab) === 'solid', 'body の data-tab が solid');
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('#bird')).opacity) === '0', '鳥を隠す');
    ok(await page.locator('.tabbar a.on').getAttribute('data-tab') === 'graph', '下のタブは「グラフ」のまま');
    ok(await page.locator('.gmode button[data-solid]').getAttribute('aria-pressed') === 'true', '「立体の切断」が押された状態');
    ok(await page.locator('.solid-cv').count() === 1 && await page.locator('.solid-cv').getAttribute('role') === 'img', 'canvas（role=img）が1つ');
    ok(await sum(page) === '断面：四角形　面積 1（小数）', `初めの説明：${await sum(page)}`);
    ok((await page.locator('.solid-cv').getAttribute('aria-label')).includes('断面：四角形'), 'canvas の aria-label に説明');
    ok(await inked(page) > 1000, 'canvas に描かれている');
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('.solid-cv')).touchAction) === 'none', 'canvas は touch-action: none');
    // 平面の操作
    await page.click('.solid-row[data-k="theta"] .sv-step[data-s="1"]'); await wait(page, 300);
    ok(await num(page, 'theta') === '1', `傾きの ＋ で 1 度（${await num(page, 'theta')}）`);
    // 押し続けると繰り返し、離すと止まる
    const plus = page.locator('.solid-row[data-k="phi"] .sv-step[data-s="1"]');
    const bb = await plus.boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await wait(page, 1000); await page.mouse.up();
    const phi1 = Number(await num(page, 'phi')); await wait(page, 500); const phi2 = Number(await num(page, 'phi'));
    ok(phi1 >= 4 && phi1 === phi2, `押し続けで向きが増え（${phi1}）、離すと止まる（${phi2}）`);
    // 平面を戻す → 位置の目盛り（A〜D と E〜H の2つ）
    await page.click('.solid-pbtn [data-p="reset"]'); await wait(page, 300);
    ok(await num(page, 'theta') === '0' && await num(page, 'phi') === '0' && await num(page, 'pos') === '0.5', '平面を戻す：傾き0・向き0・位置0.5');
    const ticks = await page.locator('.sv-ticks span').allInnerTexts();
    ok(ticks.join(' ') === 'ABCD EFGH', `位置の目盛り（${ticks.join(' ')}）`);
    // 位置のスライダーを下の面の近くへ → 吸い付いて面と重なる
    await page.evaluate(() => { const r = document.querySelector('.solid-row[data-k="pos"] input[type=range]'); r.value = '47'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await wait(page, 300);
    ok(await sum(page) === '断面：面 ABCD と重なる　面積 1（小数）。頂点 A を通る', `下の面に吸い付く：${await sum(page)}`);
    // 数の入力：0.995（1% 以内・0.5% の外）→ 「頂点 E の近く」
    const pin = page.locator('.solid-row[data-k="pos"] .sv-num');
    await pin.fill('0.992'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 300);
    ok((await sum(page)).endsWith('。頂点 E の近く'), `数の入力と「近く」：${await sum(page)}`);
    // 表裏の反転：同じ断面（傾き 180）
    await page.click('.solid-pbtn [data-p="reset"]'); await page.click('.solid-pbtn [data-p="flip"]'); await wait(page, 300);
    ok(await num(page, 'theta') === '180' && await num(page, 'pos') === '-0.5' && await sum(page) === '断面：四角形　面積 1（小数）', `表裏の反転：傾き180・位置−0.5・同じ断面（${await sum(page)}）`);
    // 傾き 45・向き 0、位置を頂点 G へ → 線分
    await page.click('.solid-pbtn [data-p="reset"]');
    const tin = page.locator('.solid-row[data-k="theta"] .sv-num'); await tin.fill('54'); await tin.press('Enter');
    const fin = page.locator('.solid-row[data-k="phi"] .sv-num'); await fin.fill('45'); await fin.press('Enter');
    await page.evaluate(() => { const r = document.querySelector('.solid-row[data-k="pos"] input[type=range]'); r.value = '1000'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await wait(page, 300);
    ok(await sum(page) === '断面なし（平面が立体と交わりません）', `位置の端は立体の外：${await sum(page)}`);
    // 視点の操作：ドラッグで絵が変わる・ボタンで戻る
    await page.evaluate(() => window.scrollTo(0, 0));
    const h0 = await pixels(page);
    const cb = await page.locator('.solid-cv').boundingBox();
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.down();
    await page.mouse.move(cb.x + cb.width / 2 + 80, cb.y + cb.height / 2 + 30, { steps: 6 }); await page.mouse.up(); await wait(page, 300);
    const h1 = await pixels(page);
    ok(h0 !== h1, 'ドラッグで回る');
    await page.click('.solid-vbtn [data-v="reset"]'); await wait(page, 300);
    ok(await pixels(page) === h0, '視点を戻すと元の絵');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.wheel(0, -300); await wait(page, 300);
    const hz = await pixels(page);
    ok(hz !== h0, 'ホイールで拡大');
    await page.click('.solid-vbtn [data-v="fit"]'); await wait(page, 300);
    ok(await pixels(page) === h0, '全体を表示で元の大きさ');
    await page.click('.solid-vbtn [data-v="face"]'); await wait(page, 300);
    ok(await pixels(page) !== h0, '断面を正面から');
    // 暗い表示：CSS の変数が変わる（描き直しは同じ関数）
    const light = await page.evaluate(async () => (await import('/js/solid/render.js')).themeFrom(document.querySelector('.solid-host')));
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    const dark = await page.evaluate(async () => (await import('/js/solid/render.js')).themeFrom(document.querySelector('.solid-host')));
    await page.evaluate(() => { delete document.documentElement.dataset.theme; });
    ok(light.text !== dark.text && light.primarySoft !== dark.primarySoft, `明るい・暗いで色が変わる（${light.text} → ${dark.text}）`);
    // 保存を書かない（入ってから操作のあいだ）
    await mark(page, null);
    const w = (await callsIn(page, 'solid')).filter(c => c.op !== 'get');
    ok(w.length === 0, `立体の画面の操作のあいだ保存を書かない（${JSON.stringify(w.map(c => [c.key, c.hash, c.len]))}）`);
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('lemma.v2')).graphMode ?? null) === before, 'state.graphMode は変わらない');
    // 画面を移ると片付く
    await page.click('.tabbar a[data-tab="today"]'); await wait(page, 800);
    ok(await page.locator('.solid-cv').count() === 0, '画面を移ると canvas が消える');
    // 平面へ戻る（グラフの種類はそのとき保存）
    await page.goto(U + '#solid'); await wait(page, 1200);
    ok(await page.locator('.solid-cv').count() === 1 && await sum(page) === '断面：四角形　面積 1（小数）', '#solid を直接開ける（前の操作は残らない）');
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
      // listener を数える
      // 付いている (要素, 種類, 関数) の組の数（同じ関数を複数の種類に付けても別に数える）
      const live = []; const capt = (o) => !!(typeof o === 'boolean' ? o : o && o.capture);
      const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
      EventTarget.prototype.addEventListener = function (t, f, o) { if (!live.some(x => x[0] === this && x[1] === t && x[2] === f && x[3] === capt(o))) live.push([this, t, f, capt(o)]); return add.call(this, t, f, o); };
      EventTarget.prototype.removeEventListener = function (t, f, o) { const i = live.findIndex(x => x[0] === this && x[1] === t && x[2] === f && x[3] === capt(o)); if (i >= 0) live.splice(i, 1); return rem.call(this, t, f, o); };
      const frames = new Map(); let fid = 0, cancelled = 0, disconnected = 0;
      class RO { constructor(cb) { this.cb = cb; } observe() {} disconnect() { disconnected++; } }
      const deps = { raf: (f) => { frames.set(++fid, f); return fid; }, caf: (id) => { if (frames.delete(id)) cancelled++; }, ResizeObserver: RO };
      const host = document.createElement('div'); host.style.width = '360px'; document.body.prepend(host);
      const v = V.createSolidView(host, deps);
      const out = { listenersAfterMount: live.length, viewCount: v.listeners, pendingFrames: frames.size };
      v.destroy();
      out.listenersAfterDestroy = live.length; out.cancelled = cancelled; out.disconnected = disconnected;
      let second = true; try { v.destroy(); } catch { second = false; }
      out.second = second && disconnected === 1;
      // 大きさ 0（display:none）：描かずにエラーも出さない
      const hidden = document.createElement('div'); hidden.style.display = 'none'; document.body.append(hidden);
      const v2 = V.createSolidView(hidden, { ResizeObserver: RO, raf: (f) => { f(); return 1; }, caf: () => {} });
      out.hiddenCanvas = hidden.querySelector('canvas').width; v2.destroy();
      // 検査に不合格の立体
      const errs = []; const ce = console.error; console.error = (x) => errs.push(x);
      const bad = document.createElement('div'); document.body.append(bad);
      const v3 = V.createSolidView(bad, { shapes: [{ id: 'bad', name: '壊れた立体', names: 'AB', V: [[0, 0, 0], [1, 0, 0]], F: [[0, 1]] }] });
      console.error = ce;
      out.badText = bad.textContent.trim(); out.badErr = errs[0] && typeof errs[0] === 'object' && !!errs[0].code; v3.destroy();
      EventTarget.prototype.addEventListener = add; EventTarget.prototype.removeEventListener = rem;
      // 実際の pointer capture と押し続けの timer（本物の rAF・ResizeObserver）
      const host2 = document.createElement('div'); host2.id = 'h2'; host2.style.cssText = 'width:360px;position:fixed;top:0;left:0;z-index:99;background:#fff'; document.body.prepend(host2);
      window.__v = V.createSolidView(host2);
      return out;
    });
    ok(r.listenersAfterMount > 0 && r.listenersAfterMount === r.viewCount, `付けた listener はすべて自分の一覧に（${r.listenersAfterMount}）`);
    ok(r.listenersAfterDestroy === 0, `destroy で listener がすべて外れる（残り ${r.listenersAfterDestroy}）`);
    ok(r.pendingFrames === 1 && r.cancelled === 1, 'destroy で待っている rAF を取り消す');
    ok(r.disconnected === 1, 'destroy で ResizeObserver を disconnect');
    ok(r.second, '2回目の destroy は何もしない');
    ok(r.hiddenCanvas === 0, '大きさ 0 では canvas の大きさ 0 のまま描かない');
    ok(r.badText === 'この立体は表示できません' && r.badErr, `検査に不合格の立体：「${r.badText}」と構造のある console.error`);
    const cb = await page.locator('#h2 .solid-cv').boundingBox();
    await page.mouse.move(cb.x + 50, cb.y + 50); await page.mouse.down(); await page.mouse.move(cb.x + 70, cb.y + 60);
    const held = await page.evaluate(() => { const c = document.querySelector('#h2 .solid-cv'); for (let id = 0; id < 4; id++) if (c.hasPointerCapture(id)) return id; return -1; });
    await page.evaluate(() => window.__v.destroy());
    const after = await page.evaluate((id) => document.querySelector('#h2 .solid-cv').hasPointerCapture(id), held);
    await page.mouse.up();
    ok(held >= 0 && after === false, `ドラッグの途中の destroy で pointer capture を外す（id ${held}）`);
    // 押し続けの途中の destroy：timer が止まる
    await page.evaluate(async () => { const V = await import('/js/solid/view.js'); document.querySelector('#h2').innerHTML = ''; window.__v = V.createSolidView(document.querySelector('#h2')); });
    const pb = await page.locator('#h2 .solid-row[data-k="phi"] .sv-step[data-s="1"]').boundingBox();
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.down(); await wait(page, 700);
    const p1 = await page.evaluate(() => { window.__v.destroy(); return window.__v.state.plane.phi; });
    await wait(page, 600); await page.mouse.up();
    const p2 = await page.evaluate(() => window.__v.state.plane.phi);
    ok(p1 >= 2 && p1 === p2, `押し続けの途中の destroy で timer が止まる（${p1} → ${p2}）`);
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
} catch (e) { fail++; console.log('FAIL 例外', e); }
await browser.close();
srv.close();
console.log(`e2e_solid_view（${name}）: ${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
