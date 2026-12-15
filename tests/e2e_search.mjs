// 検索（Phase 6・計画 v3 §5）の通し操作：画面の遷移と戻ったときの復元（§5.1.2 の表の 1〜8 と「補」）・前の版の中断データ・
// practice が変わらないこと・科目と分野の絞り込み・語が空の一覧・番号一致の行・位置と文字の大きさ
//   node tests/e2e_search.mjs
import './e2e_data.mjs';   // /data/ をテスト用の問題データ（全問。一時フォルダ）にする（v0.70.16）
import { chromium, startServer, openPage } from './ui_screens.mjs';

const srv = await startServer();
const U = srv.url;
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const wait = (p, ms = 900) => p.waitForTimeout(ms);
const sheetPick = async (page, ...sels) => {
  await page.click('#sopen'); await wait(page, 300);
  for (const x of sels) { await page.click('.c-sheet ' + x); await wait(page, 250); }
  await page.click('#ssshow'); await wait(page, 1000);
};
// 画面の様子：URL の hash・どの画面か・検索の状態（sessionStorage）・表示している行の数・スクロール位置・中断データ
const look = (page) => page.evaluate(() => {
  const screen = document.querySelector('#conf') ? 'practice' : document.querySelector('#sres') ? 'search'
    : document.querySelector('#sback, #more') ? 'summary' : document.querySelector('#todaygo, #firstgo') ? 'home' : '?';
  let st = null; try { st = JSON.parse(sessionStorage.getItem('lemma.search.v1')); } catch { /* なし */ }
  let ses = null; try { ses = JSON.parse(localStorage.getItem('lemma.session.v1')); } catch { /* なし */ }
  return { hash: decodeURIComponent(location.hash), screen, st, rows: document.querySelectorAll('.res-row').length, y: Math.round(scrollY),
    chips: [...document.querySelectorAll('.s-chip')].map(x => x.innerText.replace('×', '').trim()), ses, practice: JSON.parse(localStorage.getItem('lemma.v2')).practice };
});
const near = (a, b, e = 20) => Math.abs(a - b) <= e;
// 「漸化式」・未着手・90件・1,500px の状態を作り、36件目を開く（計画 §5.1.1 と同じ手順）
async function openFromSearch(page) {
  await page.goto(U + '#search=' + encodeURIComponent('漸化式')); await wait(page, 1500);
  await sheetPick(page, '[data-sst="fresh"]');
  await page.click('#smore'); await wait(page, 1000);
  const id = await page.evaluate(() => { scrollTo(0, 1500); const b = document.querySelectorAll('.res-row')[35]; b.click(); return b.dataset.pid; });
  await wait(page, 1500);
  return id;
}
// 自己採点の1問を解き終えて結果の画面へ
async function finishOne(page) {
  await page.locator('#conf button').nth(2).click(); await page.click('#reveal'); await wait(page, 400);
  await page.locator('#self button').nth(0).click(); await wait(page, 400);
  await page.click('#next'); await wait(page, 1000);
}

try {
  const { ctx, page } = await openPage(browser);
  await page.goto(U + '#today'); await wait(page, 1200);
  const pr0 = JSON.stringify((await look(page)).practice);

  // 1. 検索結果から問題を開く
  const pid = await openFromSearch(page);
  let s = await look(page);
  ok(s.hash === '#today' && s.screen === 'practice', `1：演習が #today で始まる（${s.hash}・${s.screen}）`);
  ok(s.st && s.st.q === '漸化式' && s.st.status === 'fresh' && s.st.shown === 90 && near(s.st.scrollY, 1500), `1：開く直前の検索の状態を書く（${JSON.stringify(s.st)}）`);
  ok(s.ses && s.ses.cfg.from === 'search' && s.ses.cfg.q === '漸化式' && s.ses.steps[0].pid === pid, `1：中断データを保存し、cfg に from・q（${JSON.stringify(s.ses && s.ses.cfg)}）`);

  // 2. 演習中にブラウザの戻る
  await page.goBack(); await wait(page, 1500);
  s = await look(page);
  ok(s.hash === '#search=漸化式' && s.screen === 'search', `2：検索に戻る（${s.hash}・${s.screen}）`);
  ok(s.chips.includes('未着手') && s.rows === 90 && near(s.y, 1500), `2：条件・件数・スクロールが戻る（${s.chips}・${s.rows}件・y=${s.y}）`);
  ok(!!s.ses, '2：中断データは残る');

  // 3. ×（検索から始めた演習は検索へ）
  await page.evaluate(() => { scrollTo(0, 1500); document.querySelectorAll('.res-row')[35].click(); }); await wait(page, 1500);
  await page.click('#quit'); await wait(page, 1500);
  s = await look(page);
  ok(s.hash === '#search=漸化式' && s.screen === 'search', `3：× で検索に戻る（${s.hash}・${s.screen}）`);
  ok(s.chips.includes('未着手') && s.rows === 90 && near(s.y, 1500), `3：条件・件数・スクロールが戻る（${s.rows}件・y=${s.y}）`);
  ok(!!s.ses, '3：中断データは残る（ホームの「前回の続き」も出る）');

  // 7. 検索画面で再読み込み（同じタブ）
  await page.reload(); await wait(page, 2000);
  s = await look(page);
  ok(s.screen === 'search' && s.chips.includes('未着手') && s.rows === 90 && near(s.y, 1500), `7：再読み込みでも条件・件数・スクロールが戻る（${s.chips}・${s.rows}件・y=${s.y}）`);

  // 4・5・6. 1問を解き終える → 結果の画面 → ブラウザの戻る／「検索に戻る」
  await page.goto(U + '#search=A-COM-020'); await wait(page, 1500);
  await sheetPick(page, '[data-sso="hard"]');
  await page.click('#sexact'); await wait(page, 1500);
  s = await look(page);
  ok(s.screen === 'practice' && s.ses && s.ses.steps[0].pid === 'A-COM-020', '番号一致の「開く」の行から1タップで開く');
  await finishOne(page);
  s = await look(page);
  ok(s.hash === '#today' && s.screen === 'summary' && !s.ses && await page.locator('#sback.primary').count() === 1, `5：結果の画面・中断データは消える・「検索に戻る」が主ボタン（${s.screen}）`);
  await page.goBack(); await wait(page, 1500);
  s = await look(page);
  ok(s.hash === '#search=A-COM-020' && s.screen === 'search' && s.chips.includes('難しい順') && !s.ses, `4：結果の画面から戻ると検索（条件も戻る）（${s.hash}・${s.chips}）`);
  await page.click('#sexact'); await wait(page, 1500);
  await finishOne(page);
  await page.click('#sback'); await wait(page, 1500);
  s = await look(page);
  ok(s.hash === '#search=A-COM-020' && s.screen === 'search' && s.chips.includes('難しい順'), `6：「検索に戻る」で検索（条件も戻る）（${s.hash}・${s.chips}）`);

  // 補. 演習中に再読み込み → ホームの「前回の続き」
  await page.goto(U + '#search=' + encodeURIComponent('漸化式')); await wait(page, 1500);
  await page.evaluate(() => document.querySelectorAll('.res-row')[0].click()); await wait(page, 1500);
  await page.reload(); await wait(page, 2000);
  s = await look(page);
  ok(s.hash === '#today' && s.screen === 'home' && await page.locator('#resume').count() === 1 && !!s.ses, `補：演習中に再読み込みするとホームの「前回の続き」（${s.screen}）`);

  // 8. 共有 URL：別の語の URL・新しいタブでは初期値
  await page.goto(U + '#search=' + encodeURIComponent('確率')); await wait(page, 1500);
  s = await look(page);
  ok(s.chips.length === 0 && s.rows === 30 && s.y === 0, `8：別の語の URL は初期値（${s.chips}・${s.rows}件・y=${s.y}）`);
  const p2 = await ctx.newPage();   // 同じ端末の新しいタブ（sessionStorage は空）
  await p2.goto(U + '#search=' + encodeURIComponent('漸化式')); await wait(p2, 1800);
  s = await look(p2);
  ok(s.screen === 'search' && s.chips.length === 0 && s.rows === 30 && s.y === 0, `8：新しいタブで共有 URL を開くと初期値（${s.chips}・${s.rows}件）`);
  await p2.close();

  ok(JSON.stringify((await look(page)).practice) === pr0, '検索の操作で practice（lemma.v2）は変わらない');
  ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
  await ctx.close();
}
catch (e) { fail++; console.log('FAIL 例外', e); }

// 前の版で保存した中断データ（cfg に from が無い）：× でホームに戻り、続きから解ける
try {
  const { ctx, page } = await openPage(browser);
  await page.goto(U + '#today'); await wait(page, 1200);
  await page.evaluate(() => localStorage.setItem('lemma.session.v1', JSON.stringify({ steps: [{ kind: 'problem', pid: 'A-COM-020' }, { kind: 'problem', pid: 'I-EXP-005' }], i: 0, results: [], cfg: { ids: ['A-COM-020', 'I-EXP-005'], size: 2 }, t: Date.now() })));
  await page.reload(); await wait(page, 1800);
  await page.click('#resume'); await wait(page, 1500);
  ok((await page.locator('.pid').first().innerText()).includes('A-COM-020'), '前の版の中断データ：前回の続きから開ける');
  await page.click('#quit'); await wait(page, 1200);
  let s = await look(page);
  ok(s.hash === '#today' && s.screen === 'home' && await page.locator('#resume').count() === 1, `前の版の中断データ：× でホームに戻る（${s.hash}・${s.screen}）`);
  await page.click('#resume'); await wait(page, 1500);
  ok((await page.locator('.pid').first().innerText()).includes('A-COM-020'), '前の版の中断データ：もう一度続きから解ける');
  ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
  await ctx.close();
}
catch (e) { fail++; console.log('FAIL 例外', e); }

// 画面の構成：位置・科目と分野・チップ・語が空の一覧・文字の大きさ
try {
  const { ctx, page } = await openPage(browser);
  await page.goto(U + '#search=' + encodeURIComponent('漸化式')); await wait(page, 1600);
  const top = await page.evaluate(() => Math.round(document.querySelector('.res-row').getBoundingClientRect().top));
  ok(top <= 420, `結果の1件目が画面の上半分に入る（y=${top}）`);
  const small = await page.evaluate(() => [...document.querySelectorAll('.res-row *')].filter(e => e.childElementCount === 0 && e.textContent.trim() && !e.closest('.katex') && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => e.textContent.trim() + ' ' + getComputedStyle(e).fontSize).slice(0, 5));
  ok(small.length === 0, `結果の行の文字は 13px 以上（${small}）`);
  const idx = await page.evaluate(async () => (await (await fetch('data/index.json')).json()));
  await page.click('#sopen'); await wait(page, 300);
  await page.click('.c-sheet [data-ss="数B"]'); await wait(page, 300);
  ok(await page.getAttribute('.c-sheet [data-ss="数B"]', 'aria-pressed') === 'true' && await page.getAttribute('.c-sheet [data-ss="数A"]', 'aria-pressed') === 'false'
    && await page.getAttribute('.c-sheet [data-sst="all"]', 'aria-pressed') === 'true', 'シートの選んだボタンに aria-pressed="true"');
  await page.click('.c-sheet [data-ss="数B"]'); await page.keyboard.press('Escape'); await wait(page, 800);
  ok(await page.locator('.c-sheet').count() === 0 && await page.locator('.s-chip').count() === 0, 'シートは Esc で閉じる（選び直した結果のまま）');
  const fld = idx.fields.find(f => f.subject === '数III' && f.name === '微分法');
  // 語が空：絞り込みだけで一覧（数III・微分法・入試標準）
  await page.goto(U + '#search='); await wait(page, 1500);
  ok(await page.locator('.s-count b').count() === 0 && /^演習問題 [\d,]+問（未着手 [\d,]+問）$/.test((await page.locator('.s-count').innerText()).trim()) && await page.locator('.res-row').count() === 30, '語が空でも一覧が出る（30件ずつ・未着手の数）');
  await sheetPick(page, '[data-ss="数III"]', `[data-sf="${fld.key}"]`, '[data-sl="0"]', '[data-sl="1"]', '[data-sl="2"]', '[data-sl="4"]', '[data-sl="5"]');
  const want = idx.problems.filter(e => e.f === fld.key && e.lv === 3).length;
  const cnt = (await page.locator('.s-count b').innerText()).replace(/\D/g, '');
  const metas = await page.$$eval('.res-row .r-meta', xs => xs.map(x => x.innerText));
  ok(+cnt === want && metas.length > 0 && metas.every(t => t.includes('数学III・微分法') && t.includes('入試標準')), `科目・分野・難易度で絞れる（${cnt}問、索引では ${want}問）`);
  const chips = await page.locator('.s-chip').allInnerTexts();
  ok(chips.some(t => t.includes('微分法')) && chips.some(t => t.includes('入試標準')), `付いている条件のチップ（${chips.map(t => t.replace(/\s*×/, ''))}）`);
  await page.click('.s-chip[data-chip^="f:"]'); await wait(page, 1000);
  const chips2 = (await page.locator('.s-chip').allInnerTexts()).map(t => t.replace(/\s*×/, ''));
  const want3 = idx.problems.filter(e => idx.fields.find(f => f.key === e.f).subject === '数III' && e.lv === 3).length;
  const cnt2 = +(await page.locator('.s-count b').innerText()).replace(/\D/g, '');
  ok(chips2.includes('数学III') && !chips2.includes('微分法') && cnt2 === want3, `分野のチップを外すと科目の全分野（${chips2}・${cnt2}問／${want3}問）`);
  // 2つの科目：数III は微分法だけ、数B は全分野
  await sheetPick(page, `[data-sf="${fld.key}"]`, '[data-ss="数B"]');
  const wantM = idx.problems.filter(e => e.lv === 3 && (e.f === fld.key || idx.fields.find(f => f.key === e.f).subject === '数B')).length;
  const cntM = +(await page.locator('.s-count b').innerText()).replace(/\D/g, '');
  ok(cntM === wantM, `科目ごとに分野を選べる（数III の微分法＋数B の全分野：${cntM}問／${wantM}問）`);
  await page.click('#sclear'); await wait(page, 1000);
  ok(await page.locator('.s-chip').count() === 0, '「すべて解除」で戻る');
  // ホームの検索欄：空のまま押すと一覧へ
  await page.goto(U + '#today'); await wait(page, 1200);
  await page.press('#sq', 'Enter'); await wait(page, 1200);
  ok(decodeURIComponent(new URL(page.url()).hash) === '#search=' && await page.locator('.res-row').count() === 30, 'ホームの検索欄を空のまま押すと一覧');
  ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
  await ctx.close();
}
catch (e) { fail++; console.log('FAIL 例外', e); }

await browser.close(); srv.close();
console.log(`検索（Phase 6）：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
