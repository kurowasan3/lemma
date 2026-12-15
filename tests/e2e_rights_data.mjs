// 配信用の data/（権利の台帳で配信を止めた問題を除いたもの。v0.70.16）でアプリが動くかを確かめる（Playwright・Chromium）
//   node tests/e2e_rights_data.mjs
// ほかの e2e は画面の動きを決まった問題で確かめるため、テスト用の全問のデータ（tests/e2e_data.mjs）を使う。
// ここでは配信用の data/ そのものを使い、配信を止めた問題の学習記録・ブックマーク・メモが画面の操作で消えないこと、
// 配信を止めた問題が検索・出題に出ないこと、空になった問題セット・少なくなった難易度でも画面が動くことを確かめる。
import fs from 'fs';
import path from 'path';
import { chromium, startServer, root } from './ui_screens.mjs';

delete process.env.LEMMA_E2E_DATA_DIR;   // 配信用の data/ を使う
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const wait = (p, ms = 900) => p.waitForTimeout(ms);

const idx = JSON.parse(fs.readFileSync(path.join(root, 'data/index.json'), 'utf8'));
const served = new Set(idx.problems.map(e => e.id));
const led = JSON.parse(fs.readFileSync(path.join(root, 'content/rights.json'), 'utf8'));
const H1 = led.risk.ids.G.find(id => id === 'I-EXP-001'), H2 = led.risk.ids.C[0];   // 配信を止めた問題（区分 G・C）
ok(H1 && H2 && !served.has(H1) && !served.has(H2), `前提：${H1}・${H2} は配信していない`);
const S1 = 'A-COM-268';   // 配信している入力式の問題（答え 6/5・49/20・137/360）
ok(served.has(S1), `前提：${S1} は配信している`);

const t0 = Date.UTC(2026, 10, 20, 3);
const seed = {
  v: 4, log: [{ p: H1, t: t0, g: 4, c: 'high', ok: true }, { p: H2, t: t0 + 60000, g: 2, note: '配信を止めた問題のメモ' }],
  pstat: { [H1]: { S: 5, D: 5, last: t0, reps: 1, lapses: 0 }, [H2]: { S: 1, D: 6, last: t0 + 60000, reps: 1, lapses: 1 } },
  problems: { [H1]: { last: t0, n: 1 }, [H2]: { last: t0 + 60000, n: 1 } },
  bookmarks: { [H1]: { on: true, t: t0 }, [H2]: { on: true, t: t0 } }, explains: { [H2]: [{ t: t0 + 60000, text: '自分の説明' }] },
};

const srv = await startServer();
const U = srv.url;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lemma.v2', s); } }, JSON.stringify(seed));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('lemma.v2')));
  const kept = (st) => st.log.filter(l => l.p === H1 || l.p === H2).length === 2 && st.bookmarks[H1]?.on && st.bookmarks[H2]?.on && st.pstat[H1] && st.pstat[H2] && st.explains[H2]?.length === 1;

  await page.goto(U + '#today'); await wait(page, 1500);
  ok(await page.locator('#random').count() === 1, 'ホームが出る（配信を止めた問題の記録があっても）');
  await page.goto(U + '#map'); await wait(page, 1200);
  const body = await page.locator('#view').innerText();
  ok(body.includes(`演習問題 ${served.size.toLocaleString('ja-JP')}`) && !body.includes('入試問題'), `問題数は配信している演習問題の数（${served.size}）で、「入試問題」と書かない`);

  // 配信を止めた問題は検索・出題に出ない
  await page.goto(U + '#search=' + H1); await wait(page, 1500);
  ok(await page.locator(`[data-pid="${H1}"]`).count() === 0, `検索：配信を止めた ${H1} は出ない`);
  await page.goto(U + '#today'); await wait(page, 900);
  await page.evaluate((ids) => __lemma.open(ids), [H1]); await wait(page, 1000);
  ok(await page.locator('.question').count() === 0, `配信を止めた ${H1} は開けない（出題しない）`);

  // 配信している問題を解いても、配信を止めた問題の記録・ブックマーク・メモは消えない
  await page.goto(U + '#today'); await wait(page, 900);
  await page.evaluate((ids) => __lemma.open(ids), [S1]); await wait(page, 1200);
  await page.locator('#conf button').nth(1).click();
  const inp = page.locator('#inputs input');
  ok(await inp.count() === 3, `${S1} の入力欄は3つ`);
  await inp.nth(0).fill('6/5'); await inp.nth(1).fill('49/20'); await inp.nth(2).fill('137/360');
  await page.evaluate(() => document.activeElement?.blur?.()); await wait(page, 200); await page.click('#judge'); await wait(page, 800);
  ok((await page.locator('.verdict').innerText()).includes('完答'), `${S1} を正しく答えて完答`);
  if (await page.locator('#quit').count()) { await page.locator('#quit').click(); await wait(page, 500); }
  let st = await stored();
  ok(st.log.some(l => l.p === S1) && kept(st), '解いた結果を保存しても、配信を止めた問題の記録・ブックマーク・メモは残る');

  // 履歴・定着度・ブックマークの画面を開いても消えない
  for (const h of ['#map', '#bookmarks', '#history', '#settings']) { await page.goto(U + h); await wait(page, 1000); }
  st = await stored();
  ok(kept(st), '定着度・ブックマーク・履歴・設定の画面を開いても、配信を止めた問題の記録は残る');

  // 少なくなった難易度：はじめての演習はやさしい問題から8問、問題セットが無くても画面が動く
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', e => errors.push(String(e)));
  await p2.goto(U + '#today'); await wait(p2, 1500);
  if (await p2.locator('#firstgo').count()) {
    await p2.click('#firstgo'); await wait(p2, 1200);
    const n = await p2.evaluate(() => JSON.parse(localStorage.getItem('lemma.session.v1') || 'null')?.steps?.length ?? null);
    ok(await p2.locator('.question').count() === 1 && n === 8, `はじめての演習：配信している問題のやさしい方から8問（${n}）`);
  } else ok(false, 'はじめての演習のボタンがある');
  await p2.goto(U + '#collections'); await wait(p2, 1000);
  ok(await p2.locator('#view').count() === 1 && (await p2.locator('#view').innerText()).length > 0, '問題セットが0件でも画面が出る');
  await ctx2.close();

  ok(errors.length === 0, `画面の誤りが無い（${errors.slice(0, 3).join(' / ')}）`);
  await ctx.close();
} finally {
  await browser.close(); srv.close();
}
console.log(`e2e_rights_data: ${pass} OK${fail ? `, ${fail} NG` : ''}`);
if (fail) process.exit(1);
