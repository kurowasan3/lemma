// 演習画面（問題を読む・答える）の配置とキーパッド（計画 v3 §4.1・§4.5、Phase 5a）
//   node tests/e2e_player.mjs                    Chromium（tests/run.mjs --e2e から）
//   node tests/e2e_player.mjs --browser webkit   WebKit（CI で。iPhone の Safari と同じ描画エンジン。ただし本物の iOS Safari ではない）
// 確かめること：
//   ・問題文の始まりが y ≦ 110px（入力式・記述式・選択式）
//   ・「判定」「答え合わせ」がスクロールせずに押せる（表示領域の中）
//   ・キーパッド：320〜430px の幅で全キー 44×44px 以上・6列・間隔 4px 以上。π は重ならない。ギリシャ文字の問題では4段目
//   ・入力欄を押す → キーパッドが出る（入力欄に重ならない・下の固定バーは隠れる）→ キーで入力できる → 外すと隠れて固定バーが戻る
//   ・演習画面の 44px 未満のタップ領域が0
//   ・（Phase 5b）「出題の理由」の行があっても問題文の始まりが y ≦ 110px。答え合わせのあと：答え → 解法のカギ → 解説 → 振り返りの順、
//     「次へ」がスクロールせずに押せて、読み進めても画面の下に残る。答えの面が警告色でない（ライト・ダーク）。44px 未満0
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

async function open(ids, { width = 390, height = 844, answer = 'input', why = null, scheme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: name !== 'firefox', serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: scheme });
  const st = JSON.parse(UI_STATE); st.settings = { ...st.settings, answer, bird: false };
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lemma.v2', s); } }, JSON.stringify(st));
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('dialog', d => d.accept());
  await page.goto(U + '#today'); await page.waitForSelector('#todaygo, #firstgo');
  await page.evaluate(([x, w]) => __lemma.open(x, w), [ids, why]);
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

  // 1b. 「出題の理由」の行がある開き方でも、問題文の始まりが y ≦ 110px（Phase 5b。5a の本番確認で y=112 だった）
  //     理由は、今日の演習で出る中でいちばん長い形の文（1行に収め、長ければ末尾を省く）
  const WHY = '要復習の解法「判別式による解の個数の判定と場合分け」の問題';
  for (const [id, answer, label] of [['III-DIF-359', 'input', '入力式'], ['II-GEO-247', 'input', '記述式（自己採点）'], ['I-EXP-001', 'choice', '選択式']]) {
    const { ctx, page } = await open([id], { answer, why: WHY });
    const q = await rect(page, '.question'), w = await rect(page, '.why');
    ok(w && w.h > 0, `${label}（理由の行あり）：理由の行が出る`);
    ok(q && q.top <= 110, `${label}（理由の行あり）：問題文の始まり y=${q && Math.round(q.top)}（≦110）`);
    ok(await page.locator('.why').getAttribute('title') === '出題の理由：' + WHY, `${label}（理由の行あり）：全文は title に`);
    await ctx.close();
  }
  // 今日の演習から始める（本物の「出題の理由」）
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const st = JSON.parse(UI_STATE); st.settings = { ...st.settings, bird: false };
    await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lemma.v2', s); } }, JSON.stringify(st));
    const page = await ctx.newPage();
    await page.goto(U + '#today'); await page.waitForSelector('#todaygo');
    await page.locator('#todaygo').tap(); await page.waitForSelector('.question'); await page.waitForTimeout(600);
    const q = await rect(page, '.question'), why = await page.locator('.why').count() ? await page.locator('.why').innerText() : '';
    ok(why.length > 0, `今日の演習：出題の理由の行が出る（${why}）`);
    ok(q && q.top <= 110, `今日の演習（理由の行あり）：問題文の始まり y=${q && Math.round(q.top)}（≦110）`);
    await ctx.close();
  }

  // 1c. 答え合わせのあと（Phase 5b）：「次へ」がスクロールせずに押せる・44px 未満0・答えの面が警告色でない
  for (const scheme of ['light', 'dark']) {
    for (const [id, answer, label] of [['II-GEO-247', 'input', '記述式（自己採点）'], ['I-EXP-001', 'input', '入力式（自動判定）'], ['I-EXP-001', 'choice', '選択式']]) {
      const { ctx, page } = await open([id, 'A-COM-020'], { answer, scheme });
      await page.locator('#conf button').nth(1).click();
      if (await page.locator('#reveal').count()) await page.locator('#reveal').click();
      else {   // I-EXP-001：入力欄には正しい答え（tests/e2e.mjs と同じ）、選択肢の欄は最初の選択肢を選ぶ
        const vals = ['1', '0', '-10', '0', '9', '-16', '-16<k<9'];
        const fs = await page.locator('#inputs .field').all();
        for (let i = 0; i < fs.length; i++) {
          if (await fs[i].locator('.choice').count()) await fs[i].locator('.choice').first().click();
          else await fs[i].locator('input').first().fill(vals[i]);
        }
        await page.evaluate(() => document.activeElement?.blur?.()); await page.waitForTimeout(200); await page.locator('#judge').click();
      }
      await page.waitForTimeout(500);
      if (await page.locator('#self button').count()) { await page.locator('#self button').nth(2).click(); await page.waitForTimeout(300); }
      const tag = `${label}・${scheme}`;
      const order = await page.evaluate(() => {
        const q = (s) => document.querySelector(s);
        const seq = ['.ans-callout', '#solbox', '#review'].map(q);
        const k = q('.key-callout');
        const after = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
        return { ok: after(seq[0], seq[1]) && after(seq[1], seq[2]) && (!k || (after(seq[0], k) && after(k, seq[1]))), self: !q('#self') || after(q('#review'), q('#self')) || q('#review').contains(q('#self')) };
      });
      ok(order.ok && order.self, `${tag}：答え → 解法のカギ → 解説 → 振り返り の順`);
      const nx = await rect(page, '#next'); const ih = await page.evaluate(() => innerHeight);
      ok(nx && nx.top >= 0 && nx.bottom <= ih, `${tag}：「次へ」がスクロールせずに押せる（y=${nx && Math.round(nx.top)}〜${nx && Math.round(nx.bottom)}・画面 ${ih}）`);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2)); await page.waitForTimeout(150);
      const nx2 = await rect(page, '#next');
      ok(nx2 && nx2.bottom <= ih + 0.5 && nx2.top >= 0, `${tag}：解説を読み進めても「次へ」は画面の下に残る（y=${nx2 && Math.round(nx2.top)}）`);
      const col = await page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement), bg = getComputedStyle(document.querySelector('.ans-callout')).backgroundColor;
        const toRgb = (c) => { const d = document.createElement('div'); d.style.color = c; document.body.appendChild(d); const v = getComputedStyle(d).color; d.remove(); return v; };
        return { bg, primarySoft: toRgb(cs.getPropertyValue('--primary-soft')), warn: [toRgb(cs.getPropertyValue('--warn-soft')), toRgb(cs.getPropertyValue('--bad-soft')), toRgb('#ffe6dc'), toRgb('#3a2620')] };
      });
      ok(col.bg === col.primarySoft && !col.warn.includes(col.bg), `${tag}：答えの面は主色の薄い面（${col.bg}）で、警告色でない`);
      const small = await page.evaluate(tapTargets);
      ok(small.length === 0, `${tag}：答え合わせのあとの 44px 未満のタップ領域 ${small.length}（${small.slice(0, 4).map(x => `${x.t} ${x.w}×${x.h}`).join('・')}）`);
      await page.locator('#next').click(); await page.waitForTimeout(500);
      ok(await page.locator('.player-top .count').innerText() === '2 / 2', `${tag}：「次へ」で次の問題へ`);
      ok(page.errors.length === 0, `${tag}：ページのエラーなし ${page.errors}`);
      await ctx.close();
    }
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

  // 5. 横にはみ出す等号の連なり：375px では縦にそろえて描き直す・広げたら1行に戻す（データは変えない）
  {
    const { ctx, page } = await open(['II-LOG-087'], { width: 375, height: 812 });
    await page.locator('#conf button').nth(1).tap(); await page.click('#reveal'); await page.waitForTimeout(1500);
    const narrow = await page.evaluate(() => {
      const al = [...document.querySelectorAll('.katex-display[data-chain-tex]')];
      return { n: al.length, src: al.every(e => e.dataset.chainTex && !/aligned|\\iff/.test(e.dataset.chainTex)), lines: al.map(e => e.querySelectorAll('.mtable .col-align-r > .vlist-t > .vlist-r > .vlist > span, .mtable .col-align-l > .vlist-t > .vlist-r > .vlist > span').length) };
    });
    ok(narrow.n >= 1 && narrow.src, `375px：はみ出す等号の連なりを縦にそろえる（${narrow.n} 個。元の TeX を残す）`);
    await page.setViewportSize({ width: 1280, height: 860 }); await page.waitForTimeout(900);
    const count = () => page.evaluate(() => ({ n: document.querySelectorAll('.katex-display[data-chain-tex]').length, over: [...document.querySelectorAll('.katex-display[data-chain-tex]')].filter(d => d.clientWidth && d.querySelector('.katex').scrollWidth > d.clientWidth + 1).length }));
    const wide = await count();
    ok(wide.n <= narrow.n && wide.over === 0, `1280px に広げると測り直す（縦にそろえた式 ${narrow.n} → ${wide.n}・そろえた式のはみ出し ${wide.over}）`);
    await page.setViewportSize({ width: 375, height: 812 }); await page.waitForTimeout(900);
    const back = await count();
    ok(back.n === narrow.n, `375px に戻すと、同じ式をまた縦にそろえる（${back.n}／${narrow.n}）`);
    // 6. それでも横にはみ出す式は、キーボードで焦点を受けて矢印キーで動かせる（WCAG 2.1.1）
    const sc = await page.evaluate(() => {
      const els = [...document.querySelectorAll('.katex-display, .aa')].filter(e => e.clientWidth);
      const over = els.filter(e => e.scrollWidth > e.clientWidth + 1);
      return { over: over.length, focusable: over.filter(e => e.tabIndex === 0).length, extra: els.filter(e => e.scrollWidth <= e.clientWidth + 1 && e.hasAttribute('tabindex')).length };
    });
    ok(sc.over >= 1 && sc.focusable === sc.over && sc.extra === 0, `375px：横にはみ出す式・答えはどれも焦点を受けられ、収まる物には付けない（${sc.focusable}／${sc.over}・余分 ${sc.extra}）`);
    const target = page.locator('[data-scroll-focus]').first();
    // 押してすぐ離すと、WebKit はなめらかに動かし始める前に止める。人の押し方に近く 250ms 押す
    await target.focus(); await page.keyboard.down('ArrowRight'); await page.waitForTimeout(250); await page.keyboard.up('ArrowRight');
    const moved = await page.waitForFunction((e) => e.scrollLeft > 0 && document.activeElement === e, await target.elementHandle(), { timeout: 2000 }).then(() => true, () => false);
    ok(moved, '焦点を受けた式は → キーで横に動く');
    await page.setViewportSize({ width: 1280, height: 860 }); await page.waitForTimeout(900);
    const wideSc = await page.evaluate(() => [...document.querySelectorAll('[data-scroll-focus]')].filter(e => e.scrollWidth <= e.clientWidth + 1).length);
    ok(wideSc === 0, `1280px に広げると、収まった式からは焦点の印を外す（残り ${wideSc}）`);
    await ctx.close();
  }
  // 7. 縦にそろえても、まだはみ出す式（描き直しの対象）に焦点があるまま幅が変わっても、焦点は式に残る
  {
    const { ctx, page } = await open(['III-DIF-370'], { width: 375, height: 812 });
    await page.locator('#conf button').nth(1).tap(); await page.click('#reveal'); await page.waitForTimeout(1500);
    const t = page.locator('[data-chain-tex][data-scroll-focus]');
    ok(await t.count() >= 1, '縦にそろえてもはみ出す式にも、焦点の印が付く');
    await t.first().focus();
    await page.setViewportSize({ width: 360, height: 812 }); await page.waitForTimeout(900);
    ok(await page.evaluate(() => !!document.activeElement?.matches('[data-chain-tex]')), '描き直された式に焦点を戻す（拡大・回転で body に飛ばない）');
    ok(page.errors.length === 0, `等号の連なり：ページのエラー 0（${page.errors[0] || ''}）`);
    await ctx.close();
  }
} finally {
  await browser.close(); srv.close();
}
console.log(`演習画面（${name}）：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exitCode = fail ? 1 : 0;
