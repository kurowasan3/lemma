// はじめの設定（js/onboarding.js）の画面のテスト（v0.71.0）
//   PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node tests/e2e_onboarding.mjs
//   ・新しい利用者：起動すると #welcome。回答→提案→使い方の案内→最初の問題まで進める
//   ・途中で閉じて開き直すと同じ段から。やめるとホームへ、次の起動では出さない
//   ・既存の利用者（記録あり）には自動で出さない。設定から開け、回答を変えられる
//   ・案内を最後まで見ても学習記録（log・problems・pstat・cards・bookmarks）は変わらない
//   ・スマートフォン幅で横にはみ出さない。キーボードだけで学力の目安を選べる
import { chromium, startServer, PHONE, PC, UI_STATE } from './ui_screens.mjs';

let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const srv = await startServer();
const browser = await chromium.launch();
const errs = [];
async function open({ state = null, viewport = PHONE, hash = '' } = {}) {
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  if (state) await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lemma.v2', s); } }, state);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(String(e)));
  page.on('dialog', d => d.accept());
  await page.goto(srv.url + hash);
  return { ctx, page };
}
const lemma = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('lemma.v2') || 'null'));
const RECORD_KEYS = ['log', 'problems', 'pstat', 'cards', 'bookmarks', 'explains'];
const records = (st) => JSON.stringify(RECORD_KEYS.map(k => st && st[k]));
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

try {
  // ---------- 1. 新しい利用者：最初から最後まで
  {
    const { ctx, page } = await open();
    await page.waitForSelector('.ob h1');
    ok(page.url().endsWith('#welcome'), `新しい利用者は #welcome から（${page.url()}）`);
    ok(await noOverflow(page), '導入：横にはみ出さない');
    await page.click('#obnext');   // 始める
    await page.waitForSelector('.ob-field');
    ok(await page.locator('.ob-field').count() >= 19, '既習範囲：分野が並ぶ（融合以外）');
    ok((await page.textContent('.ob-count')).includes('回答 0'), '初めは回答0');
    ok(await noOverflow(page), '既習範囲：横にはみ出さない');
    // 数I をまとめて「学習済」、そのあと 2次関数 だけ「学習中」
    await page.click('.ob-all[data-sub="数I"][data-s="done"]');
    await page.click('.ob-st[data-f="I-02"][data-s="learning"]');
    await page.click('.ob-st[data-f="A-05"][data-s="unsure"]');
    let st = await lemma(page);
    ok(st.onboarding.range['I-01'].s === 'done' && st.onboarding.range['I-02'].s === 'learning' && st.onboarding.range['A-05'].s === 'unsure', '回答を分野IDで保存');
    ok(!st.onboarding.range['A-06'], '答えていない分野は保存しない（未習にしない）');
    // もう一度押すと未回答
    await page.click('.ob-st[data-f="A-05"][data-s="unsure"]');
    st = await lemma(page);
    ok(!st.onboarding.range['A-05'], '同じボタンで未回答に戻る');
    ok(await page.locator('.ob-st[data-f="I-02"][data-s="learning"][aria-pressed="true"]').count() === 1, '選んだボタンは aria-pressed');
    // 途中で閉じる → 開き直すと同じ段
    await page.reload();
    await page.waitForSelector('.ob-field');
    ok(page.url().endsWith('#welcome') && await page.locator('.ob-st[data-f="I-02"].on').count() === 1, '開き直すと既習範囲の段から、回答も残る');
    await page.click('#obnext');
    await page.waitForSelector('.ob-level');
    // キーボードで選ぶ
    await page.focus('.ob-level[data-v="basic"]');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.ob-level[data-v="standard"][aria-checked="true"]');
    st = await lemma(page);
    ok(st.onboarding.level.v === 'standard', 'キーボードだけで学力の目安を選べる');
    ok(await noOverflow(page), '学力の目安：横にはみ出さない');
    await page.click('#obnext');
    await page.waitForSelector('.ob-rec');
    const rec = await page.textContent('.ob-rec');
    ok(rec.includes('2次関数'), `提案：学習中の分野（${rec.slice(0, 60)}）`);
    ok(!/学力を判定|実力を測定|最適|遅れて/.test(await page.textContent('main, #view')), '提案の画面に禁止の言葉がない');
    const levelsBefore = st.practice.levels.join();
    const recBefore = records(st);
    await page.click('#obnext');   // この内容で進む → 案内
    await page.waitForSelector('.ob-tour');
    st = await lemma(page);
    ok(st.onboarding.suggestion && st.onboarding.suggestion.accepted && st.onboarding.suggestion.field === 'I-02', '提案を保存');
    ok(st.practice.levels.join() === st.onboarding.suggestion.levels.join() && levelsBefore === '0,1,2,3,4,5', 'ホームの出題の難易度を提案の難易度にする');
    // 案内を最後まで
    let steps = 0, missing = [];
    while (await page.locator('.ob-tour').count()) {
      const title = await page.textContent('#obtt');
      const hl = await page.locator('.ob-hl').count();
      if (hl === 0 && (await page.textContent('.ob-tour')).includes('枠で囲んだ')) missing.push(title);
      ok(await noOverflow(page), `案内「${title}」：横にはみ出さない`);
      steps++;
      await page.click('#obtn');
      await page.waitForTimeout(50);
      if (steps > 30) break;
    }
    ok(steps >= 10, `案内を最後まで進めた（${steps}画面）`);
    ok(!missing.length, `案内の部品がある（${missing}）`);
    await page.waitForSelector('.ob-plist');
    st = await lemma(page);
    ok(records(st) === recBefore, '案内を見ても学習記録は変わらない');
    ok(st.onboarding.step === 'first' && st.onboarding.tour.done, '案内を終えた印');
    ok(await page.locator('.ob-prob').count() > 0, '最初の問題の候補が出る');
    await page.click('#obstart');
    await page.waitForSelector('.question', { timeout: 15000 });
    st = await lemma(page);
    ok(st.onboarding.status === 'done', '最初の問題を始めると完了');
    ok(records(st) === recBefore, '問題を開いただけでは学習記録は変わらない');
    await ctx.close();
  }

  // ---------- 2. やめる：ホームへ。次の起動では出さない
  {
    const { ctx, page } = await open();
    await page.waitForSelector('.ob h1');
    await page.click('#obskip');
    await page.waitForSelector('.home');
    let st = await lemma(page);
    ok(st.onboarding.status === 'dismissed', 'やめた印');
    ok(await page.locator('#obhome').count() === 1, 'ホームに「はじめの設定を再開する」');
    await page.goto(srv.url);
    await page.waitForSelector('.home');
    ok(!page.url().includes('#welcome'), 'やめたあとは自動で出さない');
    await ctx.close();
  }

  // ---------- 3. 既存の利用者：自動で出さない。設定から開ける
  {
    const { ctx, page } = await open({ state: UI_STATE });
    await page.waitForSelector('.home');
    ok(!page.url().includes('#welcome'), '既存の利用者には自動で出さない');
    const before = records(await lemma(page));
    await page.goto(srv.url + '#settings');
    await page.waitForSelector('#onbset');
    ok((await page.textContent('#onbset')).includes('まだ行っていません'), '設定：まだ行っていない');
    await page.click('#onbset a[href="#welcome=level&edit"]');
    await page.waitForSelector('.ob-level');
    await page.click('.ob-level[data-v="explore"]');
    await page.click('#obdone');
    await page.waitForSelector('#onbset');
    let st = await lemma(page);
    ok(st.onboarding.level.v === 'explore' && st.onboarding.status === 'dismissed', '設定から目安を変えた（自動では開かない状態）');
    ok((await page.textContent('#onbset')).includes('数学探究'), '設定に回答が出る');
    // 案内を設定から
    await page.click('#onbset a[href="#welcome=tour&edit"]');
    await page.waitForSelector('.ob-tour');
    await page.click('#obts');
    await page.waitForSelector('#onbset');
    st = await lemma(page);
    ok(records(st) === before, '設定から案内を見ても学習記録は変わらない');
    await page.goto(srv.url);
    await page.waitForSelector('.home');
    ok(!page.url().includes('#welcome'), '設定で触ったあとも自動では出さない');
    await ctx.close();
  }

  // ---------- 4. PC 幅
  {
    const { ctx, page } = await open({ viewport: PC });
    await page.waitForSelector('.ob h1');
    await page.click('#obnext');
    await page.waitForSelector('.ob-field');
    ok(await noOverflow(page), 'PC：横にはみ出さない');
    await ctx.close();
  }
  ok(!errs.length, `ページのエラーなし（${errs.slice(0, 3).join(' / ')}）`);
} finally {
  await browser.close(); srv.close();
}
console.log(`e2e_onboarding: ${pass} 件 OK${fail ? `、${fail} 件 失敗` : ''}`);
process.exit(fail ? 1 : 0);
