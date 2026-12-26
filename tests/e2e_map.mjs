// 定着度（Phase 7・計画 v3 §6.1・§6.3・§6.6）の通し操作：記録0・10回未満・十分の出し分け、4つの数、分野ごと、
// 日ごとの履歴（今日の行の延べ回数とホームの「今日 n問」）、PC の配置（左の縦メニューと本文 720px）
//   node tests/e2e_map.mjs
import fs from 'fs';
import path from 'path';
import { chromium, startServer, openPage, root, UI_STATE } from './ui_screens.mjs';

const srv = await startServer();
const U = srv.url;
const browser = await chromium.launch();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const wait = (p, ms = 900) => p.waitForTimeout(ms);
// 記録を入れた文脈（state を渡す）
async function withState(state, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  if (state) await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lemma.v2', s); } }, JSON.stringify(state));
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', e => page.errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  return { ctx, page };
}
const full = JSON.parse(UI_STATE);
// 結果の分け方（§6.7.2）をテストの側で書き直したもの（画面のコードを使わずに照合する）
const res = (l) => (['full', 'part', 'none'].includes(l.sg) ? l.sg : l.g >= 3 ? 'full' : l.g === 2 ? 'part' : 'none');

try {
  // ---------- 記録0：「まず今日の演習を」の1枚だけ
  {
    const { ctx, page } = await withState(null);
    await page.goto(U + '#map'); await wait(page, 1500);
    ok(await page.locator('.rec-empty').count() === 1 && await page.locator('.c4, #hist, .frow, .st-counts, .judge-fold, .next-acts').count() === 0, '記録0：「まず今日の演習を」の1枚だけ');
    await page.click('.rec-empty a'); await wait(page, 1000);
    ok(new URL(page.url()).hash === '#today', '記録0：今日の演習へ');
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- 10回未満：4つの数と履歴だけ（判定の保留の1行）
  {
    const few = JSON.parse(UI_STATE);
    few.log = few.log.slice(0, 5);
    const keep = new Set(few.log.map(l => l.p));
    for (const k of ['problems', 'pstat']) few[k] = Object.fromEntries(Object.entries(few[k] || {}).filter(([id]) => keep.has(id)));
    const { ctx, page } = await withState(few);
    await page.goto(U + '#map'); await wait(page, 1500);
    ok(await page.locator('.c4').count() === 1 && await page.locator('#hist details.day').count() >= 1, '10回未満：4つの数と履歴');
    ok(await page.locator('.frow, .st-counts, .judge-fold').count() === 0, '10回未満：分野ごと・解法の習熟・得意苦手は出さない');
    ok((await page.locator('.next-acts').innerText()).includes('保留'), '10回未満：判定を保留していると1行で伝える');
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- 十分な記録（42回）
  {
    const { ctx, page } = await openPage(browser);
    await page.goto(U + '#map'); await wait(page, 1800);
    // 4つの数：画面の数と、テストの側で数えた値（出題できる全問題・問題ごとの最後の記録）
    const want = await page.evaluate(async () => {
      const C = await import('./js/catalog.js');
      const st = JSON.parse(localStorage.getItem('lemma.v2'));
      const last = new Map(); for (const l of [...st.log].sort((a, b) => a.t - b.t)) last.set(l.p, l);
      const r = (l) => (['full', 'part', 'none'].includes(l.sg) ? l.sg : l.g >= 3 ? 'full' : l.g === 2 ? 'part' : 'none');
      const c = { full: 0, part: 0, none: 0, fresh: 0 };
      for (const e of C.ENTRIES) { const l = last.get(e.id); if (l) c[r(l)]++; else c.fresh++; }
      return c;
    });
    const shown = Object.fromEntries(await page.$$eval('.c4-i', xs => xs.map(x => [x.className.match(/c4-(full|part|none|fresh)/)[1], +x.querySelector('b').textContent.replace(/,/g, '')])));
    ok(JSON.stringify(shown) === JSON.stringify(want), `4つの数（${JSON.stringify(shown)}／${JSON.stringify(want)}）`);
    ok((await page.locator('.rec-counts').innerText()).includes('ヒントを使った完答'), '4つの数の注（解法の習熟・検索との数え方の違い）');
    // 分野ごと：完答率は §6.7.2 の数え方
    const idx = JSON.parse(fs.readFileSync(path.join(root, 'data/index.json'), 'utf8'));
    const fOf = new Map(idx.problems.map(p => [p.id, p.f]));
    const lastOf = new Map(); for (const l of [...full.log].sort((a, b) => a.t - b.t)) lastOf.set(l.p, l);
    const rows = await page.$$eval('details.frow', xs => xs.map(x => [x.dataset.f, x.querySelector('.frow-n').textContent]));
    let mism = [];
    for (const [f, text] of rows) {
      const ls = [...lastOf.values()].filter(l => fOf.get(l.p) === f);
      const exp = ls.length ? Math.round(ls.filter(l => res(l) === 'full').length / ls.length * 100) + '%' : '—';
      if (!text.includes('完答率 ' + exp)) mism.push(`${f}:${text}／${exp}`);
    }
    ok(rows.length === idx.fields.length && mism.length === 0, `分野ごとの完答率（sg 優先、無ければ g）${mism.slice(0, 3)}`);
    await page.locator('details.frow').first().locator('summary').click(); await wait(page, 300);
    ok(await page.locator('details.frow[open] .frow-lv tbody tr').count() >= 1, '分野の行を押すと難易度別の数');
    ok(await page.locator('.st-counts').count() === 1 && await page.locator('.judge-fold').count() === 1, '解法の習熟・得意苦手（折りたたみ）');
    await page.click('.judge-fold > summary'); await wait(page, 300);
    ok((await page.locator('.judge-fold').innerText()).includes('自信と結果のズレ'), '自信と結果のズレは得意・苦手と同じ折りたたみの中');
    // 履歴：日ごとの行の数と、1行目の中身（テストの側で数えた値）
    const dk = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const byDay = new Map();
    for (const l of [...full.log].sort((a, b) => a.t - b.t)) { const k = dk(l.t); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(l); }
    const days = [...byDay.keys()].sort().reverse();
    ok(await page.locator('#hist details.day').count() === Math.min(14, days.length), `履歴の日の数（${days.length}日）`);
    const d0 = byDay.get(days[0]), lastP = new Map(); for (const l of d0) lastP.set(l.p, res(l));
    const cnt = { full: 0, part: 0, none: 0 }; for (const v of lastP.values()) cnt[v]++;
    const t0 = await page.locator('#hist details.day').first().innerText();
    ok(t0.includes(`${d0.length}回・${lastP.size}問`) && t0.includes(`完答 ${cnt.full}`) && t0.includes(`一部 ${cnt.part}`) && t0.includes(`解けず ${cnt.none}`), `履歴の1行目（${t0.replace(/\s+/g, ' ')}）`);
    await page.locator('#hist details.day').first().locator('summary').click(); await wait(page, 600);
    ok(await page.locator('#hist details.day[open] .day-p').count() === lastP.size, 'その日を開くと問題の一覧（問題ごとに1行）');
    await page.locator('#hist details.day[open] button.day-p').first().click(); await wait(page, 1500);
    ok(await page.locator('#conf button').count() === 3, '一覧の問題を押すと解き直せる');
    // 今日の行の延べ回数 ＝ ホームの「今日 n / 8問」の n
    await page.locator('#conf button').nth(1).click(); await page.click('#reveal'); await wait(page, 400);
    await page.locator('#self button').nth(0).click(); await wait(page, 400);
    await page.click('#next'); await wait(page, 1000);
    await page.click('#home'); await wait(page, 1200);
    const home = +(await page.locator('.goal b').first().innerText());
    await page.goto(U + '#map'); await wait(page, 1500);
    const today = await page.locator('#hist details.day').first().innerText();
    ok(today.includes('今日') && today.includes(`${home}回・`), `今日の行の延べ回数がホームの「今日 ${home}問」と同じ（${today.replace(/\s+/g, ' ')}）`);
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- PC の配置（§6.3）
  {
    const { ctx, page } = await openPage(browser, { viewport: { width: 1280, height: 860 } });
    for (const h of ['#today', '#map', '#search=漸化式', '#settings']) {
      await page.goto(U + h); await wait(page, 1200);
      const m = await page.evaluate(() => { const v = document.querySelector('.view').getBoundingClientRect(), t = document.querySelector('.tabbar').getBoundingClientRect(); return { vw: v.width, gap: v.left - t.right, tw: t.width, th: t.height, hs: document.documentElement.scrollWidth > innerWidth }; });
      ok(m.vw === 720 && m.gap >= 24 && m.tw === 200 && m.th > 400 && !m.hs, `PC 1280px ${h}：左の縦メニュー 200px・本文 720px・重ならない（${JSON.stringify(m)}）`);
    }
    await page.evaluate(() => __lemma.open(['III-DIF-359'])); await wait(page, 1500);
    const p = await page.evaluate(() => { const v = document.querySelector('.view').getBoundingClientRect(); return { vw: v.width, center: Math.abs(v.left + v.width / 2 - innerWidth / 2), nav: getComputedStyle(document.querySelector('.tabbar')).display }; });
    ok(p.vw === 720 && p.center <= 1 && p.nav === 'none', `PC の演習：メニューを出さず1列で中央（${JSON.stringify(p)}）`);
    await page.click('#quit'); await wait(page, 600);
    await page.setViewportSize({ width: 991, height: 860 });
    await page.goto(U + '#today'); await wait(page, 1200);
    const n = await page.evaluate(() => { const t = document.querySelector('.tabbar').getBoundingClientRect(); return { top: t.top, w: t.width }; });
    ok(n.top > 700 && n.w === 991, `991px：今までどおり下のタブバー（${JSON.stringify(n)}）`);
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
  // ---------- 画面を移ったあとの焦点（画面の中のリンクで移ると、押した物ごと消えて body に落ちていた）
  {
    const { ctx, page } = await openPage(browser);
    await page.goto(U + '#today'); await wait(page, 1200);
    await page.click('#view a[href="#practice"]'); await wait(page, 800);
    const f = await page.evaluate(() => { const a = document.activeElement; return { inView: a.id === 'view' || (document.getElementById('view').contains(a) && /^H[12]$/.test(a.tagName)), tag: a.tagName }; });
    ok(f.inView, `画面の中のリンクで移ると、焦点が新しい画面の始まり（最初の見出しか #view）に移る（${f.tag}）`);
    await page.keyboard.press('Tab');
    ok(await page.evaluate(() => { const a = document.activeElement; return document.getElementById('view').contains(a) && !/^H[12]$/.test(a.tagName); }), 'そこから Tab で、新しい画面の最初の部品へ進む');
    ok(await page.evaluate(() => !document.querySelector('#view [tabindex="-1"], #view[tabindex]')), '焦点が離れたら、仮に付けた tabindex を外す');
    await page.click('.tabbar a[href="#map"]'); await wait(page, 800);
    ok(await page.evaluate(() => document.activeElement.closest('.tabbar') !== null), '下のタブで移ったときは、焦点はタブに残る');
    ok(page.errors.length === 0, `ページのエラーなし ${page.errors}`);
    await ctx.close();
  }
}
catch (e) { fail++; console.log('FAIL 例外', e); }

await browser.close(); srv.close();
console.log(`定着度（Phase 7）：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
