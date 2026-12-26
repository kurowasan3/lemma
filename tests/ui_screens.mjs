// 画面の測定（tests/e2e_ui.mjs）と画面写真（tools/ui_shots.mjs）で共通に使う部品
//   静的サーバー・ブラウザの文脈・決まった記録（tests/fixtures/state-ui.json）・主な画面への移り方
// 配信物（dist/）には入らない。
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

// dir：配信するフォルダ（既定はこのリポジトリ）。前後の写真を撮るときは、前の版を書き出したフォルダを渡す
export async function startServer(dir = root) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(dir, p);
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(0, r));
  return { url: `http://localhost:${server.address().port}/`, close: () => server.close() };
}

export const UI_STATE = fs.readFileSync(path.join(root, 'tests/fixtures/state-ui.json'), 'utf8');
export const PHONE = { width: 390, height: 844 };
export const PC = { width: 1280, height: 860 };

// 記録あり（seeded）・なしの文脈。Math.random を種の決まった乱数に替え、ルートの吹き出しの言葉や出題の順を毎回同じにする
export async function openPage(browser, { viewport = PHONE, scheme = 'light', seeded = true } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 1, serviceWorkers: 'block', reducedMotion: 'reduce' });
  if (seeded) await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lemma.v2', s); } }, UI_STATE);
  await ctx.addInitScript(() => { let x = 20261201; Math.random = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  return { ctx, page };
}

const settle = (page, ms = 900) => page.waitForTimeout(ms);
async function quit(page) { if (await page.locator('#quit').count()) { await page.locator('#quit').click(); await settle(page, 300); } }

// 主な画面。go(page, U) でその画面を出す。main：Phase 3 の完了条件の5画面
export const SCREENS = [
  { id: 'home', name: '今日', main: true, go: async (p, U) => { await p.goto(U + '#today'); await settle(p, 1400); } },
  { id: 'problem', name: '演習（入力式）', main: true, go: async (p, U) => { await p.goto(U + '#today'); await settle(p, 1000); await p.evaluate(() => __lemma.open(['III-DIF-359'])); await settle(p, 1200); } },
  { id: 'solution', name: '解説', main: true, go: async (p, U) => {
    await p.goto(U + '#today'); await settle(p, 1000); await p.evaluate(() => __lemma.open(['II-GEO-247'])); await settle(p, 1200);
    await p.locator('#conf button').nth(1).click(); await p.click('#reveal'); await settle(p, 1400);
  } },
  { id: 'after', name: '答え合わせのあと', main: true, go: async (p, U) => {
    await p.goto(U + '#today'); await settle(p, 1000); await p.evaluate(() => __lemma.open(['II-GEO-247', 'A-COM-020'], '復習の時期')); await settle(p, 1200);
    await p.locator('#conf button').nth(1).click(); await p.click('#reveal'); await settle(p, 900);
    await p.locator('#self button').nth(2).click(); await settle(p, 900);
  } },
  { id: 'search', name: '検索', main: true, go: async (p, U) => { await p.goto(U + '#search=漸化式'); await settle(p, 1400); } },
  { id: 'map', name: '定着度', main: true, go: async (p, U) => { await p.goto(U + '#map'); await settle(p, 1400); } },
  { id: 'summary', main: true, name: '結果', go: async (p, U) => {
    await p.goto(U + '#today'); await settle(p, 1000); await p.evaluate(() => __lemma.open(['A-COM-020', 'I-EXP-005'])); await settle(p, 1000);
    for (let i = 0; i < 2; i++) { await p.locator('#conf button').nth(2).click(); await p.click('#reveal'); await settle(p, 300); await p.locator('#self button').nth(i ? 1 : 2).click(); await settle(p, 300); await p.click('#next'); await settle(p, 700); }
  } },
  { id: 'search_id', main: true, name: '番号検索', go: async (p, U) => { await p.goto(U + '#search=III-DIF-374'); await settle(p, 1400); } },
  { id: 'techs', main: true, name: '解法', go: async (p, U) => { await p.goto(U + '#techs'); await settle(p, 1400); } },
  { id: 'settings', main: true, name: '設定', go: async (p, U) => { await p.goto(U + '#settings'); await settle(p, 1200); } },
  { id: 'graph', name: 'グラフ', go: async (p, U) => { await p.goto(U + '#graph'); await settle(p, 1400); } },
  { id: 'solid', name: '空間の断面（くさび・z = 一定）', go: async (p, U) => { await p.goto(U + '#solid'); await p.waitForSelector('.solid-cv'); await p.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('.solid-more').textContent), null, { timeout: 90000 }); await settle(p, 900); } },
  { id: 'drill', main: true, name: '計算', go: async (p, U) => { await p.goto(U + '#drill'); await settle(p, 1200); } },
  // 空間の断面（v0.50.0 から式で入力だけ）。前の画面の番号をずらさないよう、14〜17 は置き換えた
  { id: 'solid_axes', name: '空間の断面（座標軸を隠す・x = 一定）', go: async (p, U) => { await p.goto(U + '#solid'); await p.waitForSelector('.solid-cv'); await p.click('.solid-vbtn [data-v="axes"]'); await p.click('.solid-coord [data-ax="x"]'); await p.click('.solid-row[data-k="pos"] .sv-step[data-s="-1"]'); await p.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('.solid-more').textContent), null, { timeout: 90000 }); await settle(p, 600); } },
  { id: 'solid_cube', name: '空間の断面（立方体を式で）', go: async (p, U) => { const d = async (p, src, box) => { await p.locator('.iq-src').fill(src); if (box) await p.locator('.iq-box').fill(String(box)); await p.click('.iq-go'); }; await p.goto(U + '#solid'); await p.waitForSelector('.solid-cv'); await d(p, '0<=x<=1, 0<=y<=1, 0<=z<=1'); await p.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('.solid-more').textContent), null, { timeout: 90000 }); await settle(p, 600); } },
  { id: 'solid_err', name: '空間の断面（端の注意・読めない式）', go: async (p, U) => { const d = async (p, src, box) => { await p.locator('.iq-src').fill(src); if (box) await p.locator('.iq-box').fill(String(box)); await p.click('.iq-go'); }; await p.goto(U + '#solid'); await p.waitForSelector('.solid-cv'); await d(p, 'x^2+y^2<=1'); await d(p, 'x^2+q<=1'); await settle(p, 600); } },
  { id: 'solid_rot', name: '空間の断面（回転体・範囲 4・x = 一定）', go: async (p, U) => { const d = async (p, src, box) => { await p.locator('.iq-src').fill(src); if (box) await p.locator('.iq-box').fill(String(box)); await p.click('.iq-go'); }; await p.goto(U + '#solid'); await p.waitForSelector('.solid-cv'); await d(p, 'y^2+z^2<=sin(x)^2, 0<=x<=pi', 4); await p.click('.solid-coord [data-ax="x"]'); await p.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('.solid-more').textContent), null, { timeout: 90000 }); await settle(p, 600); } },
  // P3a：典型例（末尾に足す）。#solid=<名前> で開き、式で求めた値と数値の確かめを出す
  { id: 'solid_preset', name: '空間の断面（典型例・3つの円柱の共通部分）', go: async (p, U) => { await p.goto(U + '#solid=cyl3'); await p.waitForSelector('.solid-cv'); await p.evaluate(() => { document.querySelector('.solid-more').open = true; }); await p.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('.solid-more').textContent), null, { timeout: 90000 }); await settle(p, 600); } },
  // P3b：問題の解説の中に開いた空間の断面（末尾に足す）。III-INT-135 を答え合わせまで進め、「空間の断面で見る」を押す
  { id: 'solid_link', name: '問題の解説から開いた空間の断面（III-INT-135）', go: async (p, U) => { await p.goto(U + '#today'); await settle(p, 900); await p.evaluate("__lemma.open(['III-INT-135'])"); await settle(p, 900); await p.locator('#conf button').nth(1).click(); if (await p.locator('#reveal').count()) await p.click('#reveal'); else { const ins = p.locator('#inputs input'); for (let i = 0; i < await ins.count(); i++) await ins.nth(i).fill('1'); await p.evaluate(() => document.activeElement?.blur?.()); await p.click('#judge'); await settle(p, 400); if (await p.locator('#giveup').count()) await p.click('#giveup'); } await settle(p, 700); await p.click('.solid-open'); await p.waitForSelector('#solid-inline .solid-cv'); await p.evaluate(() => document.querySelector('.solid-open').scrollIntoView({ block: 'start' })); await p.waitForFunction(() => /∫ S\(t\) dt (≈|は)/.test(document.querySelector('#solid-inline .solid-more').textContent), null, { timeout: 90000 }); await settle(p, 600); } },
  // v0.70.x：自動のコントラストの検査で CI を落とす対象を広げた（前は主な6画面だけ）。番号をずらさないよう末尾に足す
  { id: 'practice', name: '分野を選ぶ', main: true, go: async (p, U) => { await p.goto(U + '#practice'); await settle(p, 1200); } },
  { id: 'sets', name: '問題セット', main: true, go: async (p, U) => { await p.goto(U + '#sets'); await p.waitForSelector('#sets a, #sets button'); await settle(p, 600); } },
  { id: 'tech', name: '解法カード', main: true, go: async (p, U) => {
    await p.goto(U + '#techs'); await p.waitForSelector('#view a[href^="#tech="]'); const h = await p.locator('#view a[href^="#tech="]').first().getAttribute('href');
    await p.goto(U + h); await settle(p, 1400);
  } },
  // シートと確認：測る範囲をシートの中に絞る（root）。出る動き（0.2秒）が終わるまで待つ
  { id: 'level_sheet', name: '出題の設定（シート）', main: true, root: '.c-sheet__box', go: async (p, U) => { await p.goto(U + '#today'); await settle(p, 1000); await p.click('#lvopen'); await settle(p, 700); } },
  { id: 'search_sheet', name: '検索の絞り込み（シート）', main: true, root: '.c-sheet__box', go: async (p, U) => { await p.goto(U + '#search=漸化式'); await settle(p, 1200); await p.click('#sopen'); await settle(p, 700); } },
  { id: 'chooser', name: '確認（記録をすべて消す）', main: true, root: '.chooser-box', go: async (p, U) => { await p.goto(U + '#settings'); await settle(p, 1000); await p.click('#reset'); await settle(p, 500); } },
  { id: 'graph_sheet', name: 'グラフ（シート）', main: true, root: '.gsheet-box', go: async (p, U) => {
    await p.goto(U + '#today'); await settle(p, 1000); await p.evaluate(() => __lemma.open(['I-QF-109'])); await settle(p, 1200);
    if (!(await p.locator('[data-graph-sheet]').first().isVisible())) await p.click('#pmenu-btn');
    await p.click('[data-graph-sheet]'); await settle(p, 900);
  } },
];
export { quit };
