// 演習画面（問題を読む・答える）の配置とキーパッド（計画 v3 §4.1・§4.5、Phase 5a）
//   node tests/e2e_player.mjs                    Chromium（tests/run.mjs --e2e から）
//   node tests/e2e_player.mjs --browser webkit   WebKit（CI で。iPhone の Safari と同じ描画エンジン。ただし本物の iOS Safari ではない）
// 確かめること：
//   ・問題文の始まりが y ≦ 110px（入力式・記述式・選択式）
//   ・「判定」「答え合わせ」がスクロールせずに押せる（表示領域の中）
//   ・キーパッド：320〜430px の幅で全キー 44×44px 以上・6列・間隔 4px 以上。π は重ならない。ギリシャ文字の問題では4段目
//   ・入力欄を押す → キーパッドが出る（入力欄に重ならない・下の固定バーは隠れる）→ キーで入力できる → 外すと隠れて固定バーが戻る
//   ・演習画面の 44px 未満のタップ領域が0
import { createRequire } from 'module';
import { startServer, UI_STATE } from './ui_screens.mjs';
import { tapTargets } from './ui_measure.mjs';

const require = createRequire(import.meta.url);
const pw = require('playwright');
const name = process.argv.includes('--browser') ? process.argv[process.argv.indexOf('--browser') + 1] : 'chromium';
const engine = pw[name];
const srv = await startServer();
const U = srv.url;
const browser = await engine.launch();
let fail = 0, pass = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL', msg); } };

async function open(ids, { width = 390, height = 844, answer = 'input' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: name !== 'firefox', serviceWorkers: 'block', reducedMotion: 'reduce' });
  const st = JSON.parse(UI_STATE); st.settings = { ...st.settings, answer, bird: false };
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lemma.v2', s); } }, JSON.stringify(st));
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('dialog', d => d.accept());
  await page.goto(U + '#today'); await page.waitForSelector('#todaygo, #firstgo');
  await page.evaluate((x) => __lemma.open(x), ids);
  await page.waitForSelector('.question'); await page.waitForTimeout(600);
  return { ctx, page };
}
const rect = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; }, sel);

try {
  // 1. 問題文の始まり・答え合わせのボタン・タップ領域（入力式・記述式・選択式）
  for (const [id, answer, label] of [['III-DIF-359', 'input', '入力式'], ['II-GEO-247', 'input', '記述式（自己採点）'], ['I-EXP-001', 'choice', '選択式']]) {
    const { ctx, page } = await open([id], { answer });
    const q = await rect(page, '.question');
    ok(q && q.top <= 110, `${label}：問題文の始まり y=${q && Math.round(q.top)}（≦110）`);
    await page.locator('#conf button').nth(1).click();
    const btn = await rect(page, '#judge, #reveal');
    const ih = await page.evaluate(() => innerHeight);
    ok(btn && btn.top >= 0 && btn.bottom <= ih, `${label}：判定／答え合わせがスクロールせずに押せる（y=${btn && Math.round(btn.top)}〜${btn && Math.round(btn.bottom)}・画面 ${ih}）`);
    const small = await page.evaluate(tapTargets);
    ok(small.length === 0, `${label}：44px 未満のタップ領域 ${small.length}（${small.slice(0, 4).map(x => `${x.t} ${x.w}×${x.h}`).join('・')}）`);
    ok(page.errors.length === 0, `${label}：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }

  // 2. キーパッドの大きさ（幅ごと）と出し入れ
  for (const width of [320, 360, 375, 390, 430]) {
    const { ctx, page } = await open(['III-DIF-359'], { width });
    const inp = page.locator('#inputs input').first();
    ok(!(await page.locator('#kp').isVisible()), `${width}px：フォーカスする前はキーパッドを出さない`);
    await inp.tap();
    await page.waitForTimeout(400);
    const k = await page.evaluate(() => {
      const kp = document.querySelector('#kp'); const keys = [...kp.querySelectorAll('button')];
      const rs = keys.map(b => b.getBoundingClientRect());
      const rows = [...new Set(rs.map(r => Math.round(r.top)))];
      const perRow = rows.map(y => rs.filter(r => Math.round(r.top) === y).length);
      let gap = Infinity;
      rs.forEach((r, i) => { const n = rs[i + 1]; if (n && Math.round(n.top) === Math.round(r.top)) gap = Math.min(gap, n.left - r.right); });
      const inp = document.activeElement.getBoundingClientRect(), kr = kp.getBoundingClientRect();
      return { n: keys.length, minW: Math.min(...rs.map(r => r.width)), minH: Math.min(...rs.map(r => r.height)), cols: Math.max(...perRow), rows: rows.length, gap,
        pi: keys.filter(b => b.dataset.k === 'π').length, overlap: inp.bottom > kr.top, kpTop: kr.top, inpBottom: inp.bottom,
        bar: getComputedStyle(document.querySelector('#abar')).display, ih: innerHeight, kpBottom: kr.bottom };
    });
    ok(k.minW >= 44 && k.minH >= 44, `${width}px：全キー 44×44 以上（最小 ${k.minW.toFixed(1)}×${k.minH.toFixed(1)}）`);
    ok(k.cols === 6 && k.rows === 3 && k.n === 18, `${width}px：6列×3段・18キー（${k.cols}列×${k.rows}段・${k.n}）`);
    ok(k.gap >= 4, `${width}px：キーの間隔 ${k.gap.toFixed(1)}px（≧4）`);
    ok(k.pi === 1, `${width}px：π は1つ`);
    ok(!k.overlap, `${width}px：入力欄（下端 ${Math.round(k.inpBottom)}）がキーパッド（上端 ${Math.round(k.kpTop)}）に隠れない`);
    ok(k.bar === 'none', `${width}px：入力中は下の固定バーを隠す`);
    ok(Math.abs(k.kpBottom - k.ih) <= 1, `${width}px：キーパッドは画面の下端に（下端 ${Math.round(k.kpBottom)}・画面 ${k.ih}）`);
    if (width === 390) {
      await page.locator('#kp button[data-k="√"]').tap();
      await page.keyboard.type('2');
      await page.locator('#kp button[data-k=")"]').tap();
      ok(await inp.inputValue() === 'sqrt(2)', `キーで入力できて、フォーカスは入力欄に残る（${await inp.inputValue()}）`);
      ok(await page.evaluate(() => document.activeElement.matches('#inputs input')), 'キーを押してもフォーカスは入力欄のまま');
      await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(300);
      ok(!(await page.locator('#kp').isVisible()) && await page.evaluate(() => getComputedStyle(document.querySelector('#abar')).display) !== 'none', 'フォーカスを外すとキーパッドが隠れ、固定バーが戻る');
    }
    ok(page.errors.length === 0, `${width}px：ページのエラーなし ${page.errors}`);
    await ctx.close();
  }

  // 3. ギリシャ文字がある問題：4段目にだけ足す
  {
    const { ctx, page } = await open(['III-INT-539']);
    await page.locator('#inputs input').first().tap(); await page.waitForTimeout(400);
    const k = await page.evaluate(() => ({ keys: [...document.querySelectorAll('#kp button')].map(b => b.dataset.k), rows: new Set([...document.querySelectorAll('#kp button')].map(b => Math.round(b.getBoundingClientRect().top))).size }));
    ok(k.rows === 4 && k.keys.includes('α') && k.keys.includes('θ') && k.keys.filter(x => x === 'π').length === 1, `ギリシャ文字の問題は4段目（${k.rows}段・${k.keys.slice(18).join(' ')}）`);
    await ctx.close();
  }

  // 4. 上の段の「⋯」メニュー：開く・Esc で閉じる・ブックマークで上の段に ★
  {
    const { ctx, page } = await open(['III-DIF-359']);
    ok(!(await page.locator('#pmenu').isVisible()), 'メニューは閉じている');
    await page.locator('#pmenu-btn').tap(); await page.waitForTimeout(150);
    ok(await page.locator('#pmenu').isVisible() && await page.locator('#pmenu-btn').getAttribute('aria-expanded') === 'true', '⋯ でメニューが開く');
    await page.locator('#pmenu [data-bm]').tap(); await page.waitForTimeout(150);
    ok(await page.locator('.bm-star').isVisible(), 'ブックマークすると上の段に ★');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    ok(!(await page.locator('#pmenu').isVisible()), 'Esc でメニューが閉じる');
    await ctx.close();
  }
} finally {
  await browser.close(); srv.close();
}
console.log(`演習画面（${name}）：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exitCode = fail ? 1 : 0;
