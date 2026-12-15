// 配信用の dist/ を、_headers のセキュリティヘッダー（CSP など）つきで配信して、アプリが動くかを確かめる（Playwright・Chromium）
//   node tests/e2e_dist.mjs
// CSP を厳しくしすぎてアプリが動かなくなる事故（グラフ・採点・KaTeX・同期の通信）を、公開前に見つけるため。
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-dist-'));
execFileSync(process.env.PYTHON || 'python3', [path.join(root, 'tools/build_dist.py'), dist], { stdio: 'pipe' });

// _headers（Cloudflare Pages の書式）を読んで、パスに合うヘッダーを付ける
const rules = [];
let cur = null;
for (const line of fs.readFileSync(path.join(dist, '_headers'), 'utf8').split('\n')) {
  if (!line.trim()) continue;
  if (!/^\s/.test(line)) { cur = { pat: line.trim(), h: {} }; rules.push(cur); continue; }
  const i = line.indexOf(':'); cur.h[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}
const match = (pat, p) => new RegExp('^' + pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(p);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const hits = [];   // サーバーに来た要求（Service Worker がキャッシュから返した分は来ない）
// withHeaders=false は GitHub Pages の代わり（_headers を読まない。CSP は HTML の meta だけ）（v0.70.11）
const serve = (withHeaders) => http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  hits.push(p);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(dist, p);
  if (!f.startsWith(dist) || !fs.existsSync(f) || p.startsWith('/_headers')) { res.writeHead(404); return res.end(); }
  const h = { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' };
  if (withHeaders) for (const r of rules) if (match(r.pat, p)) Object.assign(h, r.h);
  res.writeHead(200, h);
  fs.createReadStream(f).pipe(res);
});
const server = serve(true), plain = serve(false);
await new Promise(r => server.listen(0, r));
await new Promise(r => plain.listen(0, r));
const U = `http://localhost:${server.address().port}/`;
const P = `http://localhost:${plain.address().port}/`;

let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/.test(m.text())) errs.push(m.text()); });
  const resp = await page.goto(U + '#today');
  ok(/script-src 'self'/.test(resp.headers()['content-security-policy'] || ''), 'CSP ヘッダーが付いている');
  await page.waitForTimeout(1500);
  ok(await page.locator('#random').count() === 1, 'ホームが出る');
  // 入力式の採点（parser.js の compile）。本文は dist の塊（data/b/）から，その問題の分だけ読む
  const got = [];
  page.on('response', r => { const u = new URL(r.url()); if (u.pathname.includes('/data/b/') || u.pathname.includes('/data/f-')) got.push([u.pathname.split('/data/')[1], r.status()]); });
  await page.evaluate("__lemma.open(['A-COM-268'])"); await page.waitForTimeout(1000);
  ok(got.length === 1 && got[0][0] === 'b/A-COM-13.json' && got[0][1] === 200, `dist の本文の塊を1つだけ読む（${got.map(x => x.join(':'))}）`);
  await page.locator('#conf button').nth(1).click();
  const inp = page.locator('#inputs input');
  await inp.nth(0).fill('6/5'); await inp.nth(1).fill('49/20'); await inp.nth(2).fill('137/360');
  await page.evaluate(() => document.activeElement?.blur?.()); await page.waitForTimeout(200); await page.click('#judge'); await page.waitForTimeout(600);
  ok(await page.locator('.katex').count() > 0, 'KaTeX で数式が出る');
  ok(await page.locator('#inputs .is-ok, .banner.ok, .ok').count() > 0, '採点できる');
  // グラフ（式を関数にする）
  await page.goto(U + '#graph'); await page.waitForTimeout(1200);
  ok(await page.locator('canvas').count() > 0, 'グラフが描ける');
  // 配信してはいけないもの
  for (const p of ['content/meta.json', 'tools/build_app_data.py', 'tests/run.mjs', 'README.md', 'supabase/schema.sql']) {
    const r = await page.request.get(U + p);
    ok(r.status() === 404, `${p} は配信されない`);
  }
  // 空間の断面：CSP（script-src 'self'・worker-src 'self'）のもとで js/solid/ を動的に読み込んで描き、Worker で体積まで計算できる
  await page.goto(U + '#solid'); await page.waitForSelector('.solid-cv', { timeout: 10000 }).catch(() => {}); await page.waitForTimeout(600);
  ok(await page.locator('.solid-cv').count() === 1 && (await page.locator('.solid-sum').innerText()).includes('断面積 S ≈'), 'dist：CSP つきで #solid が開けて描ける');
  const vol = await page.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('.solid-more').textContent), null, { timeout: 90000 }).then(() => true).catch(() => false);
  ok(vol, 'dist：CSP つきで Worker が動き、体積まで出る');
  ok((await (await page.request.get(U + 'robots.txt')).text()).includes('Disallow: /'), 'robots.txt で収集を断る');
  ok(errs.length === 0, `CSP 違反・エラーなし ${errs.join(' / ')}`);
  // Service Worker（CSP つき）：開いた問題はオフラインでも開ける。サーバーへの本文の要求は2回目から0
  {
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
    const p2 = await c2.newPage();
    const e2 = []; p2.on('pageerror', e => e2.push(String(e))); p2.on('console', m => { if (/Content Security Policy/.test(m.text())) e2.push(m.text()); });
    await p2.goto(U + '#today'); await p2.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => {});
    await p2.reload(); await p2.waitForTimeout(1200);
    hits.length = 0;
    await p2.evaluate("__lemma.open(['A-COM-268','A-COM-121'])"); await p2.waitForTimeout(1200);
    const first = hits.filter(h => h.includes('/data/b/')).length;
    await p2.goto(U + '#today'); await p2.reload(); await p2.waitForTimeout(1200);
    hits.length = 0;
    await p2.evaluate("__lemma.open(['A-COM-268','A-COM-121'])"); await p2.waitForTimeout(1200);
    ok(first === 2 && hits.filter(h => h.includes('/data/b/')).length === 0, `2回目はサーバーに本文を取りに行かない（1回目 ${first}件 → 2回目 ${hits.filter(h => h.includes('/data/b/')).length}件）`);
    await c2.setOffline(true);
    await p2.reload().catch(() => {}); await p2.waitForTimeout(1500);
    await p2.evaluate("__lemma.open(['A-COM-268'])"); await p2.waitForTimeout(1200);
    ok(await p2.locator('#inputs input').count() > 0, 'dist：オフラインでも開いた問題が開ける');
    ok(e2.length === 0, `Service Worker でも CSP 違反・エラーなし ${e2.join(' / ')}`);
    await c2.close();
  }
  // GitHub Pages の代わり（ヘッダーなし）：CSP は HTML の meta だけで効き、アプリが動く
  {
    const c3 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const p3 = await c3.newPage();
    const e3 = []; p3.on('pageerror', e => e3.push(String(e))); p3.on('console', m => { if (m.type() === 'error' || /Content Security Policy/.test(m.text())) e3.push(m.text()); });
    const r3 = await p3.goto(P + '#today');
    ok(!r3.headers()['content-security-policy'], 'ヘッダーなしの配信（GitHub Pages の代わり）では CSP ヘッダーが無い');
    ok(/script-src 'self'/.test(await p3.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content') || ''), 'HTML の meta に CSP がある');
    // わざと違反を1つ起こして、meta の CSP が効いていることを確かめる（この違反だけは下のエラーの数から除く）
    const blocked = await p3.evaluate(() => new Promise((res) => {
      document.addEventListener('securitypolicyviolation', (e) => res(e.violatedDirective), { once: true });
      try { new Worker('data:text/javascript,1'); } catch { res('worker-src'); }
      setTimeout(() => res(null), 1500);
    }));
    ok(/worker-src/.test(blocked || ''), `meta の CSP が効いている（data: の Worker を断る：${blocked}）`);
    const probe = (t) => t.includes('data:text/javascript,1');
    await p3.waitForTimeout(1500);
    ok(await p3.locator('#random').count() === 1, 'ヘッダーなし：ホームが出る');
    await p3.evaluate("__lemma.open(['A-COM-268'])"); await p3.waitForTimeout(1000);
    await p3.locator('#conf button').nth(1).click();
    const i3 = p3.locator('#inputs input');
    await i3.nth(0).fill('6/5'); await i3.nth(1).fill('49/20'); await i3.nth(2).fill('137/360');
    await p3.evaluate(() => document.activeElement?.blur?.()); await p3.waitForTimeout(200); await p3.click('#judge'); await p3.waitForTimeout(600);
    ok(await p3.locator('#inputs .is-ok, .banner.ok, .ok').count() > 0, 'ヘッダーなし：採点できる');
    await p3.goto(P + '#solid'); await p3.waitForSelector('.solid-cv', { timeout: 10000 }).catch(() => {}); await p3.waitForTimeout(600);
    const v3 = await p3.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('.solid-more')?.textContent || ''), null, { timeout: 90000 }).then(() => true).catch(() => false);
    ok(v3, 'ヘッダーなし：#solid の Worker が動き、体積まで出る');
    for (const f of ['privacy.html', 'terms.html']) { await p3.goto(P + f); ok(await p3.locator('h1').count() === 1, `ヘッダーなし：${f} が出る`); }
    const e3real = e3.filter(t => !probe(t));
    ok(e3real.length === 0, `ヘッダーなし：CSP 違反・エラーなし ${e3real.join(' / ')}`);
    await c3.close();
  }
} finally {
  await browser.close();
  server.close();
  plain.close();
  fs.rmSync(dist, { recursive: true, force: true });
}
console.log(`dist: ${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exitCode = fail ? 1 : 0;
