// 空間の断面（S2a・P1・P2b）の画面の通し操作（S2a 実装計画 v3 §13.2・§13.3・§15.1 工程3・工程5）
//   node tests/e2e_solid.mjs [--browser webkit]
// 工程3：入口（4つ目の「立体の切断」・#solid・鳥を隠す・タブ）、描画、平面の操作（± の押し続け・数の入力・目盛り・吸い付き・説明の文・反転・戻す）、
//        視点の操作（ドラッグ・ホイール・3つのボタン）、読み込みの途中で画面を移ったとき何も作らない、後片付け（destroy）、検査に不合格の立体
// 工程5：データの保護 D1〜D4（区間の書き込み0回・localStorage と sessionStorage の全キーと値の前後一致）、押せる物 44px・コントラスト（明るい・暗い）、
//        オフライン（Service Worker）、立体のデータを壊したファイルを配信したとき「この立体は表示できません」、
//        T-V4（このエンジンでの刻みの視点の一覧が Node と同じ）、1フレームの描画時間（このエンジン・この機械での参考値）
import { chromium, webkit } from 'playwright';
import { startServer, openPage } from './ui_screens.mjs';
import { installGuard, mark, callsIn, snapshot, sameSnapshot } from './storage_guard.mjs';
import { EXCEPTIONS, pass1, tapTargets } from './ui_measure.mjs';
import * as G from '../js/solid/geom.js';
import * as SC from '../js/solid/scene.js';
import { CUBE } from '../js/solid/shapes.js';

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
    ok(btns.join('/') === '平面/空間/複素数平面/空間の断面', `グラフの種類の切り替えが4つ（${btns.join('/')}）`);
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
    ok(await page.locator('.gmode button[data-solid]').getAttribute('aria-pressed') === 'true', '「空間の断面」が押された状態');
    ok(await page.locator('.solid-cv').count() === 1 && await page.locator('.solid-cv').getAttribute('role') === 'img', 'canvas（role=img）が1つ');
    ok(await sum(page) === '平面：z = 0.5　断面：四角形　面積 1（小数）', `初めの説明：${await sum(page)}`);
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
    // 初めは z = 一定（座標平面）。スライダーを z = 0 へ → 吸い付いて下の面と重なる（面と重なるので「頂点を通る」は付けない）
    await page.evaluate(() => { const r = document.querySelector('.solid-row[data-k="pos"] input[type=range]'); r.value = '0'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await wait(page, 300);
    ok(await sum(page) === '平面：z = 0　断面：面 ABCD と重なる　面積 1（小数）', `下の面に吸い付く：${await sum(page)}`);
    // 数の入力：z = 0.992（座標平面では「近く」を書かない）
    const pin = page.locator('.solid-row[data-k="pos"] .sv-num');
    await pin.fill('0.992'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 300);
    ok(await sum(page) === '平面：z = 0.992　断面：四角形　面積 1（小数）', `数の入力：${await sum(page)}`);
    // 表裏の反転：同じ断面（傾き 180）。座標の表示は z = 0.5 のまま
    await page.click('.solid-pbtn [data-p="reset"]'); await page.click('.solid-pbtn [data-p="flip"]'); await wait(page, 300);
    ok(await num(page, 'theta') === '180' && await num(page, 'pos') === '0.5' && await sum(page) === '平面：z = 0.5　断面：四角形　面積 1（小数）', `表裏の反転：傾き180・z = 0.5・同じ断面（${await sum(page)}）`);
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
    ok(await page.locator('.solid-cv').count() === 1 && await sum(page) === '平面：z = 0.5　断面：四角形　面積 1（小数）', '#solid を直接開ける（前の操作は残らない）');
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
      const host2 = document.createElement('div'); host2.id = 'h2'; host2.style.cssText = 'width:360px;position:absolute;top:0;left:0;z-index:99;background:#fff'; document.body.prepend(host2);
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
    await page.locator('#h2 .solid-row[data-k="phi"] .sv-step[data-s="1"]').scrollIntoViewIfNeeded();
    const pb = await page.locator('#h2 .solid-row[data-k="phi"] .sv-step[data-s="1"]').boundingBox();
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await page.mouse.down(); await wait(page, 700);
    const p1 = await page.evaluate(() => { window.__v.destroy(); return window.__v.state.plane.phi; });
    await wait(page, 600); await page.mouse.up();
    const p2 = await page.evaluate(() => window.__v.state.plane.phi);
    ok(p1 >= 2 && p1 === p2, `押し続けの途中の destroy で timer が止まる（${p1} → ${p2}）`);
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }

  // ======================= 座標平面（feat/solid-coord） =======================
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    await mark(page, 'coord');
    const pressed = () => page.$$eval('.solid-coord button', bs => bs.map(b => b.dataset.ax + ':' + b.getAttribute('aria-pressed')).join(' '));
    const lab = () => page.locator('.solid-row[data-k="pos"] label').innerText();
    ok(await pressed() === 'x:false y:false z:true' && await lab() === 'z', `初めは z = 一定が選ばれ、位置の行の名前は z（${await pressed()}）`);
    ok(await page.locator('.solid-row[data-k="pos"] input[type=range]').getAttribute('min') === '-5' && await page.locator('.solid-row[data-k="pos"] input[type=range]').getAttribute('max') === '105', 'z のスライダーは −5〜105（0.01 刻み）');
    // x = 一定へ：位置の割合を保って 0.01 刻みに → x = 0.5
    await page.click('.solid-coord [data-ax="x"]'); await wait(page, 300);
    ok(await pressed() === 'x:true y:false z:false' && await lab() === 'x' && await num(page, 'theta') === '90' && await num(page, 'phi') === '0', `x = 一定：傾き90・向き0（${await pressed()}）`);
    ok(await sum(page) === '平面：x = 0.5　断面：四角形　面積 1（小数）', `x = 0.5：${await sum(page)}`);
    // ± は 0.01 ずつ
    await page.click('.solid-row[data-k="pos"] .sv-step[data-s="1"]'); await wait(page, 200);
    ok(await num(page, 'pos') === '0.51' && await sum(page) === '平面：x = 0.51　断面：四角形　面積 1（小数）', `＋ で x = 0.51（${await sum(page)}）`);
    // スライダーの端・範囲の外の入力は端に収まる
    const rg = (v) => page.evaluate((v) => { const r = document.querySelector('.solid-row[data-k="pos"] input[type=range]'); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    await rg('105'); await wait(page, 200);
    ok(await num(page, 'pos') === '1.05' && (await sum(page)).startsWith('平面：x = 1.05　断面なし'), `スライダーの右端は x = 1.05（${await sum(page)}）`);
    await page.click('.solid-row[data-k="pos"] .sv-step[data-s="1"]'); await wait(page, 200);
    ok(await num(page, 'pos') === '1.05', '右端で ＋ を押しても 1.05 のまま');
    const pin = page.locator('.solid-row[data-k="pos"] .sv-num');
    await pin.fill('-3'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 200);
    ok(await num(page, 'pos') === '-0.05', `範囲の外の入力（−3）は −0.05 に（${await num(page, 'pos')}）`);
    await pin.fill('0.996'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 200);
    ok(await num(page, 'pos') === '1' && await sum(page) === '平面：x = 1　断面：面 BCGF と重なる　面積 1（小数）', `0.996 は x = 1 に吸い付く（${await sum(page)}）`);
    await pin.fill('0.3333'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 200);
    ok(await sum(page) === '平面：x = 0.3333　断面：四角形　面積 1（小数）', `打ち込んだ値はそのまま（0.01 刻みに丸めない）：${await sum(page)}`);
    // y = 一定
    await page.click('.solid-coord [data-ax="y"]'); await wait(page, 300);
    ok(await pressed() === 'x:false y:true z:false' && (await sum(page)).startsWith('平面：y = 0.33　断面：四角形'), `y = 一定：割合を保ち 0.01 刻みに（${await sum(page)}）`);
    // 傾きを動かすと座標平面でなくなる（式は整数の法線なら出る・小数なら出ない）
    await page.click('.solid-row[data-k="theta"] .sv-step[data-s="-1"]'); await wait(page, 200);
    ok(await pressed() === 'x:false y:false z:false' && await lab() === '位置' && !(await sum(page)).startsWith('平面：'), `傾き 89：座標平面でない・式なし（${await sum(page)}）`);
    // 座標軸の表示
    await page.click('.solid-coord [data-ax="z"]'); await wait(page, 300);
    await page.evaluate(() => window.scrollTo(0, 0));
    const h0 = await pixels(page);
    const axb = page.locator('.solid-vbtn [data-v="axes"]');
    ok(await axb.getAttribute('aria-pressed') === 'false', '座標軸は初め表示しない');
    await axb.click(); await wait(page, 300); await page.evaluate(() => window.scrollTo(0, 0));
    const h1 = await pixels(page);
    ok(await axb.getAttribute('aria-pressed') === 'true' && h1 !== h0, '座標軸を表示すると描く物が増える');
    await axb.click(); await wait(page, 300); await page.evaluate(() => window.scrollTo(0, 0));
    ok(await axb.getAttribute('aria-pressed') === 'false' && await pixels(page) === h0, 'もう一度押すと元の絵');
    await mark(page, null);
    const w = (await callsIn(page, 'coord')).filter(c => c.op !== 'get');
    ok(w.length === 0, `座標平面・座標軸の操作のあいだ保存を書かない（${JSON.stringify(w.map(c => c.key))}）`);
    // 再読み込みで初めの状態（座標軸なし・z = 0.5）
    await page.reload(); await page.waitForSelector('.solid-cv'); await wait(page, 500);
    ok(await axb.getAttribute('aria-pressed') === 'false' && await sum(page) === '平面：z = 0.5　断面：四角形　面積 1（小数）', '再読み込みで初めの状態（何も保存しない）');
    ok(page.errors.length === 0, `座標平面：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }

  // ======================= 工程5 =======================
  // 立体の画面での一通りの操作（D1〜D4 で同じものを使う）
  const operate = async (page) => {
    await page.click('.solid-row[data-k="theta"] .sv-step[data-s="1"]');
    const tin = page.locator('.solid-row[data-k="theta"] .sv-num'); await tin.fill('40'); await tin.press('Enter');
    await page.evaluate(() => { const r = document.querySelector('.solid-row[data-k="pos"] input[type=range]'); r.value = '300'; r.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.click('.solid-pbtn [data-p="flip"]');
    await page.evaluate(() => window.scrollTo(0, 0));
    const cb = await page.locator('.solid-cv').boundingBox();
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.down();
    await page.mouse.move(cb.x + cb.width / 2 + 60, cb.y + cb.height / 2 - 20, { steps: 4 }); await page.mouse.up();
    await page.mouse.wheel(0, -200);
    await page.click('.solid-vbtn [data-v="face"]'); await page.click('.solid-pbtn [data-p="reset"]');
    // S2b：立体の切り替え（直方体・三角柱・立方体へ戻す）
    await page.click('.solid-shape [data-shape="cuboid"]'); await page.click('.solid-coord [data-ax="x"]');
    await page.click('.solid-shape [data-shape="prism"]'); await page.click('.solid-vbtn [data-v="axes"]');
    // P2b：式で入力（入力・Enter・範囲の変更・位置）。Worker の計算の途中で立方体へ戻す
    await page.click('.solid-shape [data-shape="ineq"]'); await wait(page, 300);
    await page.locator('.iq-src').fill('x^2+y^2+z^2<=1'); await page.locator('.iq-src').press('Enter');
    await page.locator('.iq-box').fill('4'); await page.locator('.iq-box').dispatchEvent('change');
    await page.evaluate(() => { const r = document.querySelector('.solid-row[data-k="pos"] input[type=range]'); r.value = String(Number(r.min) + 10); r.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.click('.solid-shape [data-shape="cube"]');
    await wait(page, 300);
  };
  // 書き込みが 1 秒止まるまで待つ（グラフの画面の 0.5 秒後の保存などが済むのを待つ。計画 §12.3 の D3 の前提）
  const quiet = (page) => page.evaluate(() => new Promise((res) => {
    let n = window.__storageLog.length, q = 0;
    const t = setInterval(() => { if (window.__storageLog.length === n) q += 100; else { n = window.__storageLog.length; q = 0; } if (q >= 1000) { clearInterval(t); res(); } }, 100);
  }));
  const writesIn = async (page, m) => (await callsIn(page, m)).filter(c => c.op !== 'get');
  // ---------- D1〜D4：データの保護（何も保存しない）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    // D1：今日の画面 → 立体の切断 → 操作 → 今日の画面
    await page.goto(U + '#today'); await wait(page, 1200); await quiet(page);
    let s0 = await snapshot(page);
    await mark(page, 'D1');
    await page.evaluate(() => { location.hash = '#solid'; }); await page.waitForSelector('.solid-cv'); await wait(page, 300);
    await operate(page);
    await page.click('.tabbar a[data-tab="today"]'); await wait(page, 800);
    await mark(page, null);
    let w = await writesIn(page, 'D1'), d = sameSnapshot(s0, await snapshot(page));
    ok(w.length === 0 && d.length === 0, `D1：#today → #solid → 操作 → #today で書き込み 0 回・全キーと値が一致（${JSON.stringify(w.map(c => [c.key, c.hash]))}・${d}）`);
    // D2：演習中（時計が動いている）→ 立体の切断 → 操作 → 今日（演習の続き）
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
    // D3：グラフの画面（保存が済むのを待つ）→「立体の切断」→ 操作 →「平面」は押さずに下のタブでグラフへ
    await page.goto(U + '#graph'); await wait(page, 1200); await quiet(page);
    s0 = await snapshot(page);
    await mark(page, 'D3');
    await page.click('.gmode button[data-solid]'); await page.waitForSelector('.solid-cv'); await wait(page, 300);
    await operate(page);
    await page.click('.tabbar a[data-tab="graph"]'); await wait(page, 1000);
    await page.click('.tabbar a[data-tab="today"]'); await wait(page, 800);
    await mark(page, null);
    w = await writesIn(page, 'D3'); d = sameSnapshot(s0, await snapshot(page));
    ok(w.length === 0 && d.length === 0, `D3：#graph → 立体の切断 → 操作 → #graph → #today で書き込み 0 回・全キーと値が一致（${JSON.stringify(w.map(c => [c.key, c.hash]))}・${d}）`);
    // D4：#solid を直接開く・再読み込み・タブを隠す（visibilitychange）・離れる（pagehide）
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 600); await quiet(page);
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
    ok(sameSnapshot(s0, s1).length === 0 && await sum(page) === '平面：z = 0.5　断面：四角形　面積 1（小数）', 'D4：再読み込みすると平面・視点は初めの状態（何も保存していない）で、記録は同じ');
    ok(page.errors.length === 0, `D1〜D4：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- 押せる物 44px・コントラスト（明るい・暗い。位置の目盛りの文字は aria-hidden でも測る）
  for (const scheme of ['light', 'dark']) {
    const { ctx, page } = await openPage(browser, { scheme });
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 800);
    const tap = await page.evaluate(tapTargets);
    const items = await page.evaluate(pass1, { exceptions: EXCEPTIONS.filter(x => !x.sel.startsWith('[aria-hidden')).map(x => x.sel) });
    const low = items.filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
    const ticks = items.filter(x => x.kind === 'text' && /^[A-H]{4}$/.test((x.text || '').trim()));
    ok(tap.length === 0, `${scheme}：#solid の押せる物はすべて 44px 以上（未満 ${JSON.stringify(tap.slice(0, 4))}）`);
    ok(low.length === 0, `${scheme}：#solid の文字のコントラスト不足 0（${low.slice(0, 3).map(x => `${x.text}:${x.ratio}`).join('・')}）`);
    ok(ticks.length === 2 && ticks.every(x => x.ratio >= 4.5), `${scheme}：位置の目盛りの文字 ${ticks.map(x => x.ratio).join('・')}（4.5 以上）`);
    // 式で入力（注意・誤りの文を出し、「詳しく」を開いた状態）
    await page.click('.solid-shape [data-shape="ineq"]'); await wait(page, 300);
    await page.locator('.iq-src').fill('x^2+y^2<=1'); await page.click('.iq-go'); await wait(page, 300);
    await page.evaluate(() => { document.querySelector('.solid-more').open = true; });
    await page.locator('.iq-src').fill('x^2+q<=1'); await page.click('.iq-go'); await wait(page, 400);
    const tapI = await page.evaluate(tapTargets);
    const lowI = (await page.evaluate(pass1, { exceptions: EXCEPTIONS.filter(x => !x.sel.startsWith('[aria-hidden')).map(x => x.sel) })).filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
    ok(await page.locator('.iq-err').isVisible() && await page.locator('.iq-warn').isVisible(), `${scheme}：式で入力の誤り・注意の文が出ている`);
    ok(tapI.length === 0, `${scheme}：式で入力でも押せる物はすべて 44px 以上（未満 ${JSON.stringify(tapI.slice(0, 4))}）`);
    ok(lowI.length === 0, `${scheme}：式で入力の文字のコントラスト不足 0（${lowI.slice(0, 3).map(x => `${x.text}:${x.ratio}`).join('・')}）`);
    ok(page.errors.length === 0, `${scheme}：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- オフライン：Service Worker が入ったあと、通信を切って #solid を開く
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
    const page = await ctx.newPage(); page.errors = []; page.on('pageerror', e => page.errors.push(String(e)));
    await page.goto(U + '#today');
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => {});
    // Service Worker が働いてからもう一度読み込む（最初の読み込みで取ったデータは Service Worker を通っていないのでキャッシュに無い。e2e_dist と同じ手順）
    await page.reload(); await wait(page, 1500);
    const failed = []; page.on('requestfailed', r => failed.push(r.url().replace(U, '')));
    await page.waitForFunction(async () => { const ks = await caches.keys(); for (const k of ks) { const c = await caches.open(k); if (await c.match('js/solid/view.js') || await c.match(new URL('js/solid/view.js', location.href).href)) return true; } return false; }, null, { timeout: 20000 }).catch(() => {});
    const cached = await page.evaluate(async () => { const out = []; for (const k of await caches.keys()) { const c = await caches.open(k); for (const f of ['geom', 'scene', 'shapes', 'render', 'view']) if (await c.match(new URL(`js/solid/${f}.js`, location.href).href)) out.push(f); } return out; });
    ok(cached.length === 5, `Service Worker のキャッシュに js/solid/ の5つ（${cached}）`);
    await ctx.setOffline(true);
    await page.goto(U + '#solid').catch(() => {}); await page.reload().catch(() => {}); await wait(page, 1500);
    ok(await page.locator('.solid-cv').count() === 1 && await sum(page) === '平面：z = 0.5　断面：四角形　面積 1（小数）', 'オフラインでも #solid が開けて描ける');
    ok(page.errors.length === 0, `オフライン：ページのエラーなし ${page.errors}（取れなかった要求 ${JSON.stringify(failed)}）`);
    await ctx.close();
  }
  // ---------- 立体のデータを壊したファイルが配信されたとき（検査に不合格 → 構造のある console.error）
  //   1つだけ壊れたとき：その立体はボタンに出さず、ほかの立体で表示する。すべて壊れたとき：「この立体は表示できません」
  for (const [label, fix] of [
    ['立方体だけ壊れた', (b) => b.replace('[0, 0, 0], [1, 0, 0]', '[0, 0, 0], [0, 0, 0]')],   // 立方体の A と B を同じ位置に
    ['すべて壊れた', (b) => b.replaceAll('V: [[0, 0, 0], ', 'V: [[0, 0, 0], [0, 0, 0], ')],   // どの立体も原点の頂点を2つに
  ]) {
    const { ctx, page } = await openPage(browser);
    const cerr = []; page.on('console', m => { if (m.type() === 'error') cerr.push(m.text()); });
    await page.route('**/js/solid/shapes.js', async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, body: fix(await r.text()) }); });
    await page.goto(U + '#solid'); await wait(page, 1500);
    if (label === '立方体だけ壊れた') {
      const names = await page.locator('.solid-shape button').allInnerTexts();
      ok(names.join('/') === '直方体/三角柱/式で入力' && await page.locator('.solid-cv').count() === 1 && (await page.locator('.solid-title').textContent()) === '空間の断面：直方体', `${label}：立方体はボタンに出さず、直方体で表示（${names.join('/')}）`);
      ok(cerr.length === 1, `${label}：console.error が1つ（${cerr.length}）`);
    } else {
      ok((await page.locator('.solid-host').innerText()).trim() === 'この立体は表示できません' && await page.locator('.solid-cv').count() === 0, `${label}：「この立体は表示できません」と出し、描かない`);
      ok(cerr.length === 3, `${label}：console.error が3つ（${cerr.length}）`);
    }
    const structured = await page.evaluate(async () => { const G = await import('/js/solid/geom.js'); const S = await import('/js/solid/shapes.js'); const r = G.validate(S.CUBE); return r.ok ? null : r.error; });
    ok(structured && typeof structured.code === 'string' && typeof structured.check === 'string', `${label}：誤りは { code, check, info } の形（${JSON.stringify(structured)}）`);
    ok(await page.locator('.gmode button').count() === 4, `${label}：グラフの種類の切り替えは使える`);
    await ctx.close();
  }
  // ---------- 空間の断面 P1：断面図と S(t)（座標平面のときだけ。厳密な値）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    await mark(page, 'p1');
    // 「詳しく」はスマホでは閉じているので、文は textContent で読む（行の区切りは p ごとに改行を入れる）
    const pt = () => page.evaluate(() => [...document.querySelectorAll('.solid-ptext p, .solid-ptext2 p')].map(p => p.textContent).join('\n'));
    const pts = () => page.locator('.solid-pts').textContent();
    const inkOf = (sel) => page.evaluate((sel) => { const c = document.querySelector(sel); if (!c.width) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }, sel);
    ok(await page.locator('.solid-pgrid').isVisible() && await page.locator('.solid-badge').innerText() === '厳密', '座標平面（初めの z = 0.5）では断面図と S(t) を出し、「厳密」と書く');
    const t0 = await pt();
    ok(t0.includes('平面 z = t の断面積 S(t) = 1（0 ≤ t ≤ 1）') && t0.includes('S(0.5) = 1') && t0.includes('体積 ∫ S(t) dt（0〜1）= 1') && t0.includes('∫ S(t) dt（0〜0.5）= 0.5'), `立方体・z = 0.5：${t0.replace(/\n/g, ' / ')}`);
    ok(await pts() === '断面の点（x, y）：辺 AE 上 (0, 0)、辺 BF 上 (1, 0)、辺 CG 上 (1, 1)、辺 DH 上 (0, 1)', `断面の点：${await pts()}`);
    ok(await inkOf('.solid-sv') > 500 && await inkOf('.solid-sg') > 500, '断面図と S(t) のグラフが描かれている');
    ok((await page.locator('.solid-sv').getAttribute('aria-label')).startsWith('断面図（x, y）') && (await page.locator('.solid-sg').getAttribute('aria-label')).includes('S(t) = 1'), '2つの canvas の aria-label');
    // 三角柱・x = 0.99
    await page.click('.solid-shape [data-shape="prism"]'); await page.click('.solid-coord [data-ax="x"]'); await page.click('.solid-row[data-k="pos"] .sv-step[data-s="-1"]'); await wait(page, 300);
    const t1 = await pt();
    ok(t1.includes('平面 x = t の断面積 S(t) = −2t + 4（0 ≤ t ≤ 2）') && t1.includes('S(0.99) = 2.02') && t1.includes('= 4') && t1.includes('∫ S(t) dt（0〜0.99）= 2.9799'), `三角柱・x = 0.99：${t1.replace(/\n/g, ' / ')}`);
    ok(await pts() === '断面の点（y, z）：辺 AB 上 (0, 0)、辺 BC 上 (1.01, 0)、辺 EF 上 (1.01, 2)、辺 DE 上 (0, 2)', `三角柱・x = 0.99 の点：${await pts()}`);
    // 打ち込んだ 1/3 に近い値（小数4桁）：分数で厳密に
    const pin = page.locator('.solid-row[data-k="pos"] .sv-num');
    await pin.fill('0.3333'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 200);
    ok((await pt()).includes('S(0.3333) = 3.3334'), `x = 0.3333：${(await pt()).split('\n')[2]}`);
    // 頂点を通る：x = 0 は面 ACFD（S は面の面積 4）
    await pin.fill('0'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 200);
    ok((await pt()).includes('S(0) = 4（面と重なる。面の面積）') && (await pts()).startsWith('断面の点（y, z）：頂点 '), `x = 0：${(await pt()).split('\n')[2]}・${await pts()}`);
    // 立体の外
    await pin.fill('2.05'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 200);
    ok((await pt()).includes('S(t) = 0（立体の外）') && (await pts()) === '断面なし（平面が立体と交わりません）' && (await pt()).includes('（0〜2.05）= 4'), '立体の外：S = 0、∫ は体積');
    // 直方体・y = 一定
    await page.click('.solid-shape [data-shape="cuboid"]'); await page.click('.solid-coord [data-ax="y"]'); await wait(page, 300);
    ok((await pt()).includes('平面 y = t の断面積 S(t) = 8（0 ≤ t ≤ 3）') && (await pt()).includes('= 24'), `直方体・y = 一定：${(await pt()).split('\n')[0]}`);
    // 傾いた平面：断面図と S(t) は出さない
    await page.click('.solid-row[data-k="theta"] .sv-step[data-s="-1"]'); await wait(page, 300);
    ok(!(await page.locator('.solid-pgrid').isVisible()) && await page.locator('.solid-pnote').isVisible() && !(await page.locator('.solid-badge').isVisible()), '傾いた平面では断面図と S(t) を出さず、説明だけ');
    await mark(page, null);
    const w = (await callsIn(page, 'p1')).filter(c => c.op !== 'get');
    ok(w.length === 0, `断面図と S(t) の操作のあいだ保存を書かない（${JSON.stringify(w.map(c => c.key))}）`);
    ok(page.errors.length === 0, `P1：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- S2b：立体の切り替え（立方体・直方体・三角柱）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    await mark(page, 's2b');
    const shp = () => page.$$eval('.solid-shape button', bs => bs.map(b => b.innerText + ':' + b.getAttribute('aria-pressed')).join(' '));
    ok(await shp() === '立方体:true 直方体:false 三角柱:false 式で入力:false', `初めは立方体（${await shp()}）`);
    // 視点を回して拡大してから切り替える：角度はそのまま、大きさは全体を表示
    await page.evaluate(() => window.scrollTo(0, 0));
    const cb = await page.locator('.solid-cv').boundingBox();
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.wheel(0, -400); await wait(page, 200);
    await page.click('.solid-row[data-k="pos"] .sv-step[data-s="1"]'); await wait(page, 200);
    await page.click('.solid-shape [data-shape="cuboid"]'); await wait(page, 400);
    ok(await shp() === '立方体:false 直方体:true 三角柱:false 式で入力:false' && (await page.locator('.solid-title').textContent()) === '空間の断面：直方体', '直方体に切り替わる');
    ok(await sum(page) === '平面：z = 2　断面：四角形　面積 6（小数）', `直方体の初めの平面は z = 2（${await sum(page)}）`);
    const r1 = await page.locator('.solid-row[data-k="pos"] input[type=range]');
    ok(await r1.getAttribute('min') === '-20' && await r1.getAttribute('max') === '420', `直方体の z のスライダーは −0.2〜4.2（${await r1.getAttribute('min')}〜${await r1.getAttribute('max')}）`);
    ok((await page.locator('.sv-ticks span').allInnerTexts()).join(' ') === 'ABCD EFGH', '直方体の目盛り');
    ok((await page.locator('.solid-help').innerText()).includes('AB が x 軸、AD が y 軸、AE が z 軸'), '直方体の座標の向きの説明');
    // 座標平面の吸い付き：z = 0.01 は吸い付かない（幅の 0.5% = 0.02 の中でも）、z = 0 は吸い付く
    const rg = (v) => page.evaluate((v) => { const r = document.querySelector('.solid-row[data-k="pos"] input[type=range]'); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    await rg('1'); await wait(page, 200);
    ok(await sum(page) === '平面：z = 0.01　断面：四角形　面積 6（小数）', `直方体・z = 0.01 は吸い付かない（${await sum(page)}）`);
    await rg('0'); await wait(page, 200);
    ok(await sum(page) === '平面：z = 0　断面：面 ABCD と重なる　面積 6（小数）', `直方体・z = 0 は面 ABCD（${await sum(page)}）`);
    const pin = page.locator('.solid-row[data-k="pos"] .sv-num');
    await pin.fill('3.996'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 200);
    ok(await sum(page) === '平面：z = 4　断面：面 EFGH と重なる　面積 6（小数）', `3.996 は z = 4 に吸い付く（${await sum(page)}）`);
    await pin.fill('3.994'); await pin.press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 200);
    ok(await sum(page) === '平面：z = 3.994　断面：四角形　面積 6（小数）', `3.994 は吸い付かない（${await sum(page)}）`);
    await page.click('.solid-coord [data-ax="y"]'); await wait(page, 200);
    ok((await sum(page)).startsWith('平面：y = ') && (await sum(page)).includes('面積 8（小数）'), `直方体・y = 一定の断面は 2×4（${await sum(page)}）`);
    // 三角柱
    await page.click('.solid-shape [data-shape="prism"]'); await wait(page, 400);
    ok(await shp() === '立方体:false 直方体:false 三角柱:true 式で入力:false' && await sum(page) === '平面：z = 1　断面：三角形　面積 2（小数）', `三角柱の初めの平面は z = 1（${await sum(page)}）`);
    ok((await page.locator('.sv-ticks span').allInnerTexts()).join(' ') === 'ABC DEF', '三角柱の目盛り');
    ok((await page.locator('.solid-help').innerText()).includes('AB が x 軸、AC が y 軸、AD が z 軸'), '三角柱の座標の向きの説明');
    await page.click('.solid-coord [data-ax="x"]'); await page.locator('.solid-row[data-k="pos"] .sv-num').fill('1'); await page.locator('.solid-row[data-k="pos"] .sv-num').press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 200);
    ok(await sum(page) === '平面：x = 1　断面：四角形　面積 2（小数）', `§C-15：三角柱・x = 1 は面積 2 の長方形（${await sum(page)}）`);
    await page.click('.solid-pbtn [data-p="reset"]'); await wait(page, 200);
    ok(await sum(page) === '平面：z = 1　断面：三角形　面積 2（小数）', '平面を戻すと三角柱の初めの状態');
    const ax = page.locator('.solid-vbtn [data-v="axes"]'); await ax.click(); await wait(page, 200);
    ok(await ax.getAttribute('aria-pressed') === 'true', '三角柱でも座標軸を表示できる');
    // 立方体に戻すと初めの平面
    await page.click('.solid-shape [data-shape="cube"]'); await wait(page, 300);
    ok(await sum(page) === '平面：z = 0.5　断面：四角形　面積 1（小数）' && await ax.getAttribute('aria-pressed') === 'true', '立方体に戻すと z = 0.5（座標軸の表示はそのまま）');
    await mark(page, null);
    const w = (await callsIn(page, 's2b')).filter(c => c.op !== 'get');
    ok(w.length === 0, `立体の切り替えのあいだ保存を書かない（${JSON.stringify(w.map(c => c.key))}）`);
    await page.reload(); await page.waitForSelector('.solid-cv'); await wait(page, 500);
    ok(await shp() === '立方体:true 直方体:false 三角柱:false 式で入力:false', '再読み込みで立方体に戻る（何も保存しない）');
    ok(page.errors.length === 0, `S2b：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- 空間の断面 P2b：式で入力（不等式で表す立体。数値の S(t)・体積は Worker）
  {
    const { ctx, page } = await openPage(browser);
    await installGuard(ctx);
    await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv'); await wait(page, 600);
    await mark(page, 'p2b');
    const shp = () => page.$$eval('.solid-shape button', bs => bs.map(b => b.innerText + ':' + b.getAttribute('aria-pressed')).join(' '));
    const more = () => page.locator('.solid-more').textContent();
    await page.click('.solid-shape [data-shape="ineq"]'); await wait(page, 400);
    ok(await shp() === '立方体:false 直方体:false 三角柱:false 式で入力:true' && (await page.locator('.solid-title').textContent()) === '空間の断面：式で入力', `「式で入力」に切り替わる（${await shp()}）`);
    ok(await page.locator('.iq-src').inputValue() === 'x^2+y^2<=1, 0<=z<=x' && await page.locator('.iq-box').inputValue() === '3', '初めの入力はくさび・範囲 3');
    ok((await page.locator('.solid-badge').textContent()) === '数値', '印は「数値」');
    const s0 = await sum(page);
    ok(/^平面：z = 0\.\d+　断面積 S ≈ \d+\.\d+（数値）$/.test(s0), `初めの平面は z = 箱の高さの真ん中・断面積は数値（${s0}）`);
    // 体積は Worker が計算し終えると出る（くさび 2/3）
    await page.waitForFunction(() => document.querySelector('.solid-more').textContent.includes('体積 ∫'), null, { timeout: 60000 });
    const m = (await more()).match(/体積 ∫ S\(t\) dt ≈ ([\d.]+)（数値）・範囲（粗い）([\d.]+)〜([\d.]+)/);
    ok(m && Math.abs(Number(m[1]) - 2 / 3) < 1e-5 && Number(m[2]) <= 2 / 3 && 2 / 3 <= Number(m[3]), `くさびの体積 ${m && m[1]}（2/3）・範囲（粗い）${m && m[2]}〜${m && m[3]} が 2/3 を含む`);
    ok((await more()).includes('必ず含む範囲：'), '「詳しく」に断面積の必ず含む範囲');
    ok(await page.locator('.iq-warn').isHidden(), 'くさび・範囲 3：端に触れない');
    // 位置を動かすと断面積が変わる
    await page.locator('.solid-row[data-k="pos"] .sv-num').fill('0.9'); await page.locator('.solid-row[data-k="pos"] .sv-num').press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 300);
    ok((await sum(page)).startsWith('平面：z = 0.9　断面積 S ≈ ') && await sum(page) !== s0, `z = 0.9 の断面（${await sum(page)}）`);
    // x = t に切り替え：くさびの x 断面は三角形 S(t) = 2t√(1−t²)。t = 0.5 → √3/2
    await page.click('.solid-coord [data-ax="x"]'); await wait(page, 300);
    await page.locator('.solid-row[data-k="pos"] .sv-num').fill('0.5'); await page.locator('.solid-row[data-k="pos"] .sv-num').press('Enter'); await page.locator('.solid-sum').click(); await wait(page, 300);
    const sx = (await sum(page)).match(/^平面：x = 0\.5　断面積 S ≈ ([\d.]+)（数値）$/);
    ok(sx && Math.abs(Number(sx[1]) - Math.sqrt(3) / 2) < 2e-6, `x = 0.5 の断面積 ${sx && sx[1]}（√3/2 = 0.866025）`);
    // 読めない入力：理由を出し、前の立体のまま
    for (const [src, want] of [['x^2+y^2<=1, 0<=z<=x, z<=1, y<=1, x>=-1', '条件は 4 つまで'], ['x^2+q<=1', '使える文字は x・y・z だけ'], ['x^2+y^2=1', '「=」は使えません'], ['x^2+y^2', '不等号がありません']]) {
      await page.locator('.iq-src').fill(src); await page.click('.iq-go'); await wait(page, 200);
      const e = await page.locator('.iq-err').textContent();
      ok(await page.locator('.iq-err').isVisible() && e.includes(want) && (await sum(page)).startsWith('平面：x = 0.5　断面積 S ≈ '), `「${src}」→ 理由「${e}」・前の立体のまま`);
    }
    // 端に触れる：上下に限りのない円柱 → 注意。範囲を広げても触れたまま
    await page.locator('.iq-src').fill('x^2+y^2<=1'); await page.click('.iq-go'); await wait(page, 400);
    ok(await page.locator('.iq-err').isHidden() && await page.locator('.iq-warn').isVisible() && (await page.locator('.iq-warn').textContent()).includes('|x|, |y|, |z| ≤ 3'), `円柱（z の範囲なし）：端に触れる注意（${await page.locator('.iq-warn').textContent()}）`);
    // 回転体（0 ≤ x ≤ π）：範囲 3 では x ≤ 3 で切れて注意 → 範囲 4 で注意が消える
    await page.locator('.iq-src').fill('y^2+z^2<=sin(x)^2, 0<=x<=pi'); await page.click('.iq-go'); await wait(page, 400);
    ok(await page.locator('.iq-warn').isVisible(), '回転体・範囲 3：端に触れる注意');
    await page.locator('.iq-box').fill('4'); await page.locator('.iq-box').dispatchEvent('change'); await wait(page, 400);
    ok(await page.locator('.iq-warn').isHidden() && await page.locator('.iq-box').inputValue() === '4', '回転体・範囲 4：注意が消える');
    await page.locator('.iq-box').fill('99'); await page.locator('.iq-box').dispatchEvent('change'); await wait(page, 300);
    ok(await page.locator('.iq-box').inputValue() === '20', '範囲は 20 まで');
    await page.locator('.iq-box').fill('4'); await page.locator('.iq-box').dispatchEvent('change'); await wait(page, 300);
    // スマホの並び（390×844）：3D → 断面図と S(t) の横並び（各 150px）→ 位置のスライダー（下端 760 以下）
    const lay = await page.evaluate(() => {
      const r = (q) => document.querySelector(q).getBoundingClientRect();
      window.scrollTo(0, 0);
      const pw = document.querySelectorAll('.solid-pwrap'), cv = r('.solid-wrap'), a = pw[0].getBoundingClientRect(), b = pw[1].getBoundingClientRect(), sl = r('.solid-row[data-k="pos"]');
      return { cvB: cv.bottom, aT: a.top, aH: a.height, bH: b.height, sameRow: Math.abs(a.top - b.top) < 1, side: a.right <= b.left + 1, slB: sl.bottom, slT: sl.top, aB: a.bottom };
    });
    ok(lay.sameRow && lay.side && Math.abs(lay.aH - 150) < 2 && Math.abs(lay.bH - 150) < 2 && lay.aT >= lay.cvB - 1 && lay.slT >= lay.aB - 1 && lay.slB <= 760, `スマホの並び：${JSON.stringify(lay)}`);
    // 立方体へ戻すと厳密に戻る
    await page.click('.solid-shape [data-shape="cube"]'); await wait(page, 300);
    ok(await sum(page) === '平面：z = 0.5　断面：四角形　面積 1（小数）' && (await page.locator('.solid-badge').textContent()) === '厳密', '立方体に戻すと厳密な表示');
    await mark(page, null);
    const w = (await callsIn(page, 'p2b')).filter(c => c.op !== 'get');
    ok(w.length === 0, `式で入力のあいだ保存を書かない（${JSON.stringify(w.map(c => c.key))}）`);
    await page.reload(); await page.waitForSelector('.solid-cv'); await wait(page, 500);
    ok(await shp() === '立方体:true 直方体:false 三角柱:false 式で入力:false', '再読み込みで立方体に戻る（入力も保存しない）');
    ok(page.errors.length === 0, `P2b：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- T-V4：このエンジンでの刻みの視点の一覧が Node と同じ（w のビットが違っても、符号から決まる一覧は同じ）
  {
    const cube = G.loadSolid(CUBE);
    const views = [];
    for (let i = 0; i < 48; i++) views.push([SC.quantize(-Math.PI + i * 0.1309), SC.quantize(-1.5 + (i % 12) * 0.27)]);
    for (const c of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) for (const k of [-2, -1, 0, 1, 2]) views.push([SC.quantize(c) + k * SC.ANGLE_STEP, 0], [SC.quantize(c) + k * SC.ANGLE_STEP, SC.PITCH_MAX]);
    const planes = [{ kind: 'int', m: [1, 1, 1], d: 1.5 }, { kind: 'int', m: [1, 0, -1], d: 0 }, { kind: 'float', n: G.planeDir(60, 45).n, d: 0.9 }, { kind: 'int', m: [1, 1, 1], snap: 6 }, { kind: 'int', m: [0, 0, 1], snap: 0 }];
    const nodeOut = [];
    for (const pl of planes) { const sec = G.section(cube, pl); for (const [y, p] of views) { const vb = SC.viewBasis(y, p); nodeOut.push({ w: vb.w.map(x => x.toString()), list: JSON.stringify(SC.buildDisplayList(cube, sec, vb.w)) }); } }
    const { ctx, page } = await openPage(browser, { seeded: false });
    await page.goto(U + 'privacy.html');
    const r = await page.evaluate(async ({ views, planes, nodeOut }) => {
      const G = await import('/js/solid/geom.js'), SC = await import('/js/solid/scene.js'), S = await import('/js/solid/shapes.js');
      const cube = G.loadSolid(S.CUBE); let i = 0, listDiff = 0, wDiff = 0;
      for (const pl of planes) { const sec = G.section(cube, pl); for (const [y, p] of views) { const vb = SC.viewBasis(y, p); const o = nodeOut[i++]; if (JSON.stringify(SC.buildDisplayList(cube, sec, vb.w)) !== o.list) listDiff++; if (vb.w.some((x, c) => x.toString() !== o.w[c])) wDiff++; } }
      return { n: i, listDiff, wDiff };
    }, { views, planes, nodeOut });
    ok(r.listDiff === 0, `T-V4（${name}）：${r.n} 組（5 断面 × ${views.length} 視点）の一覧が Node と同じ（違い ${r.listDiff}。w の値が Node と違った組 ${r.wDiff}）`);
    // 1フレームの描画時間（参考値。ヘッドレスのこの機械。実機では測っていない）
    const ft = await page.evaluate(async () => {
      const V = await import('/js/solid/view.js');
      const host = document.createElement('div'); host.style.cssText = 'width:390px'; document.body.prepend(host);
      const v = V.createSolidView(host); v.setPlane({ theta: 54, phi: 45, d: 1.2, snap: null });
      const ts = [];
      for (let k = 0; k < 300; k++) { v.setView(0.3 + k * 0.01, 0.4); const t0 = performance.now(); v.drawNow(); ts.push(performance.now() - t0); }
      ts.sort((a, b) => a - b);
      // 座標平面（断面図と S(t) も描く）
      v.setPlane({ theta: 0, phi: 0, d: 0.37, snap: null });
      const tc = [];
      for (let k = 0; k < 300; k++) { v.setView(0.3 + k * 0.01, 0.4); const t0 = performance.now(); v.drawNow(); tc.push(performance.now() - t0); }
      v.destroy(); tc.sort((a, b) => a - b);
      return { med: ts[150], p95: ts[285], max: ts[299], cmed: tc[150], cp95: tc[285], cmax: tc[299] };
    });
    console.log(`  1フレームの描画（座標平面・断面図と S(t) を含む）：中央値 ${ft.cmed.toFixed(3)} ms・95% ${ft.cp95.toFixed(3)} ms・最大 ${ft.cmax.toFixed(3)} ms`);
    ok(ft.cp95 < 16, `座標平面の1フレームの 95% 点が 16 ms 未満（${ft.cp95.toFixed(3)} ms）`);
    console.log(`  1フレームの描画（${name}・ヘッドレス・参考）：中央値 ${ft.med.toFixed(3)} ms・95% ${ft.p95.toFixed(3)} ms・最大 ${ft.max.toFixed(3)} ms`);
    ok(ft.p95 < 16, `1フレームの描画の 95% 点が 16 ms 未満（${ft.p95.toFixed(3)} ms。ヘッドレスでの参考値）`);
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
} catch (e) { fail++; console.log('FAIL 例外', e); }
await browser.close();
srv.close();
console.log(`e2e_solid（${name}）: ${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
