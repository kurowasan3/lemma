// U2 の e2e の準備（S2a 実装計画 v3 §12.3。工程1）：D1〜D4 で使う見張り（tests/storage_guard.mjs）が働くことと、
// G0・Phase 6 のあとの前提（グラフの保存は 0.5秒まとめて route() で書く・演習中に画面を移っても中断の記録は書かれない・
// sessionStorage の検索の状態）を、今ある画面で確かめる。立体の画面（#solid）はまだ無いので、D1〜D4 そのものは工程5で行う。
//   node tests/e2e_u2_prep.mjs
import './e2e_data.mjs';   // /data/ をテスト用の問題データ（全問。一時フォルダ）にする（v0.70.16）
import { chromium, startServer, openPage } from './ui_screens.mjs';
import { installGuard, mark, snapshot, callsIn, sameSnapshot } from './storage_guard.mjs';

const srv = await startServer();
const U = srv.url;
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const wait = (p, ms) => p.waitForTimeout(ms);

try {
  const { ctx, page } = await openPage(browser);
  await installGuard(ctx);
  // 見張りが書き込みを捉えること（陽性の対照）：グラフの式を打つと 0.5秒後に lemma.v2 へ1回
  await page.goto(U + '#graph'); await wait(page, 1200);
  await mark(page, 'type');
  const inp = page.locator('.expr input').first();
  await inp.click(); await inp.press('End'); await inp.pressSequentially('+0', { delay: 30 }); await wait(page, 900);
  await mark(page, null);
  const typed = await callsIn(page, 'type');
  ok(typed.filter(c => c.op === 'set' && c.key === 'lemma.v2' && c.store === 'local').length === 1, `陽性の対照：グラフの保存（0.5秒まとめ）を1回捉える（${JSON.stringify(typed.map(c => c.key))}）`);
  // D3 の前提：グラフの保存が済むのを待ってから写しを取れば、画面を移っても区間の中の書き込みは0回
  const s1 = await snapshot(page);
  await mark(page, 'd3');
  await page.goto(U + '#map'); await wait(page, 1200);
  await page.goto(U + '#settings'); await wait(page, 800);
  await mark(page, null);
  const s2 = await snapshot(page), d3 = await callsIn(page, 'd3');
  ok(d3.length === 0 && sameSnapshot(s1, s2).length === 0, `D3 の前提：保存が済んでから移ると、区間の中の書き込み0回・全キー一致（${JSON.stringify(d3)}・${sameSnapshot(s1, s2)}）`);
  // 待たずに移ると、route() の flushGraphSave が区間の中で書く（D3 で「保存が済むのを待つ」が要る理由）
  await page.goto(U + '#graph'); await wait(page, 1200);
  await inp.click(); await inp.press('End'); await inp.pressSequentially('+0', { delay: 30 });
  await mark(page, 'flush');
  await page.evaluate(() => { location.hash = '#map'; }); await wait(page, 800);
  await mark(page, null);
  const fl = await callsIn(page, 'flush');
  ok(fl.filter(c => c.key === 'lemma.v2').length === 1 && fl[0].hash === '#map', `待たずに移ると、移った直後に flushGraphSave が1回書く（${JSON.stringify(fl.map(c => [c.key, c.hash]))}）`);
  // D2 の前提：演習中（時計が動いている）に画面を移っても、route() は中断の記録を書かない
  await page.goto(U + '#today'); await wait(page, 1000);
  await page.evaluate(() => __lemma.open(['A-COM-020', 'I-EXP-005'])); await wait(page, 1500);
  await page.locator('#conf button').nth(1).click(); await page.click('#reveal'); await wait(page, 400);
  await page.locator('#self button').nth(0).click(); await wait(page, 400);
  await page.click('#next'); await wait(page, 1200);   // 2問目を表示中（時計が動いている）
  const s3 = await snapshot(page);
  await mark(page, 'd2');
  await page.evaluate(() => { location.hash = '#map'; }); await wait(page, 1000);
  await page.goto(U + '#settings'); await wait(page, 800);
  await mark(page, null);
  const s4 = await snapshot(page), d2 = await callsIn(page, 'd2');
  ok(d2.length === 0 && sameSnapshot(s3, s4).length === 0 && !!s3.local['lemma.session.v1'], `D2 の前提：演習中に画面を移っても書き込み0回（lemma.session.v1 も同じ）（${JSON.stringify(d2)}）`);
  // sessionStorage：前後の完全一致で比べる（Phase 6 の検索は lemma.search.v1 を書く。テストの部品も seeded を書く）
  await page.goto(U + '#search=' + encodeURIComponent('漸化式')); await wait(page, 1500);
  const s5 = await snapshot(page);
  ok(typeof s5.session['lemma.search.v1'] === 'string' && typeof s5.session['seeded'] === 'string', `sessionStorage は空でない（${Object.keys(s5.session)}）：D1 は「空のまま」ではなく前後の完全一致で比べる`);
  await mark(page, 'd1');
  await page.goto(U + '#map'); await wait(page, 1000);
  await mark(page, null);
  const s6 = await snapshot(page), d1 = await callsIn(page, 'd1');
  // 事実：検索の画面を離れるとき、route() の keepSearchScroll が lemma.search.v1 を書き直す（スクロール位置。同じ値なら中身は変わらない）。
  // これは既存の画面の動作（計画 §12.1 の (b)）。D1〜D4 は検索の画面からでなく #today・#graph から #solid に入る手順にし、区間の書き込みは0回で比べる
  ok(d1.length === 1 && d1[0].store === 'session' && d1[0].key === 'lemma.search.v1' && d1[0].hash === '#map' && sameSnapshot(s5, s6).length === 0,
    `検索の画面から移ると、keepSearchScroll が sessionStorage の lemma.search.v1 を1回書く（中身は同じ）（${JSON.stringify(d1)}・${sameSnapshot(s5, s6)}）`);
  await mark(page, 'd1b');
  await page.goto(U + '#settings'); await wait(page, 800);
  await page.goto(U + '#today'); await wait(page, 1000);
  await mark(page, null);
  ok((await callsIn(page, 'd1b')).length === 0 && sameSnapshot(s6, await snapshot(page)).length === 0, 'D1 の前提：#map → #settings → #today の移動では書き込み0回・全キー一致');
  ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
  await ctx.close();
}
catch (e) { fail++; console.log('FAIL 例外', e); }

await browser.close(); srv.close();
console.log(`U2 の e2e の準備（見張りと前提）：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
