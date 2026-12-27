// 画面の測定（計画 v3 §7.1・§7.5）
//   node tests/e2e_ui.mjs                 主な6画面（今日・演習・解説・答え合わせのあと・検索・定着度）× ライト・ダーク、390×844
//   node tests/e2e_ui.mjs --all           ほかの画面も測る（数は出すが、合否には使わない）
//   node tests/e2e_ui.mjs --json OUT.json 結果を書き出す（PR の前後の比較用）
//   node tests/e2e_ui.mjs --dir DIR       別のフォルダ（前の版など）を測る
// 合否：本文のコントラスト不足 0（押せない状態は 3:1）・フォーカスリングが見える・切り替えに aria-pressed・ページのエラー 0
// 自動で0件でも、アクセシビリティが完了したとは扱わない（読み上げ・拡大・色覚・実機は別に確かめる）。
import fs from 'fs';
import path from 'path';
import { chromium, startServer, openPage, SCREENS, root } from './ui_screens.mjs';
import { EXCEPTIONS, pass1, pass2, tapTargets, inputBorders } from './ui_measure.mjs';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const all = process.argv.includes('--all');
const dir = arg('--dir') ? path.resolve(arg('--dir')) : root;
const srv = await startServer(dir);
const U = srv.url;
const browser = await chromium.launch();
let fail = 0;
const bad = (msg) => { fail++; console.log('FAIL', msg); };
const report = { screens: {}, focus: {}, pressed: {} };
const SAMPLE = 20;

try {
  for (const scheme of ['light', 'dark']) {
    for (const sc of SCREENS.filter(s => all || s.main)) {
      const { ctx, page } = await openPage(browser, { scheme });
      await sc.go(page, U);
      const items = await page.evaluate(pass1, { exceptions: EXCEPTIONS.map(x => x.sel) });
      const texts = items.filter(x => x.kind === 'text');
      const step = Math.max(1, Math.floor(texts.length / SAMPLE));
      // KaTeX の記号は字形の箱が隣と重なり、隣の字を背景と取り違えるので画素では測らない（計算だけ）
      const pick = texts.filter((x, i) => !x.inKatex && (x.flag || i % step === 0));
      const px = await pass2(page, pick);
      const rows = texts.map(x => {
        const p = px[x.key];
        return { ...x, pixel: p ?? null, final: x.flag ? (p ?? x.ratio) : (p != null ? Math.min(p, x.ratio) : x.ratio) };
      });
      // 計算と画素の差が大きいもの（測り方の誤りを調べる）。計算で決めた要素だけ
      const diff = rows.filter(x => !x.flag && x.pixel != null && Math.abs(x.pixel - x.ratio) >= 0.3);
      const failRows = rows.filter(x => x.final < x.need);
      const tap = await page.evaluate(tapTargets);
      const borders = (await page.evaluate(inputBorders)).filter(b => b.ratio < 3);
      const r = {
        texts: rows.length, flagged: rows.filter(x => x.flag).length, pixelMeasured: Object.keys(px).length,
        flaggedNoPixel: rows.filter(x => x.flag && x.pixel == null).length,
        exceptions: items.filter(x => x.kind === 'exception').length,
        fail: failRows.length, failDisabled: failRows.filter(x => x.disabled).length,
        failExamples: failRows.slice(0, 12).map(x => `${x.text}｜${x.tag}｜${x.final}（必要 ${x.need}${x.flag ? '・' + x.flag : ''}）`),
        diff: diff.slice(0, 8).map(x => `${x.text}｜計算 ${x.ratio}・画素 ${x.pixel}`),
        tapUnder44: tap.length, inputBorderUnder3: borders.length,
        errors: page.errors.slice(0, 3),
      };
      report.screens[`${scheme}/${sc.id}`] = r;
      console.log(`${scheme.padEnd(5)} ${sc.name.padEnd(8, '　')} 文字 ${String(r.texts).padStart(4)}・画素 ${String(r.pixelMeasured).padStart(3)}・例外 ${r.exceptions}・画素で測れず計算のみ ${r.flaggedNoPixel}｜不足 ${r.fail}（押せない ${r.failDisabled}）｜差0.3以上 ${diff.length}｜44px未満 ${r.tapUnder44}｜入力欄の枠3:1未満 ${r.inputBorderUnder3}`);
      for (const e of r.failExamples) console.log('    ', e);
      for (const e of r.diff) console.log('     差', e);
      if (sc.main && r.fail) bad(`${scheme}/${sc.id}：コントラスト不足 ${r.fail}`);
      if (page.errors.length) bad(`${scheme}/${sc.id}：ページのエラー ${page.errors[0]}`);
      await ctx.close();
    }
  }

  // G0：グラフの画面（平面・空間・複素数平面）。押せる物はすべて 44px 以上、文字のコントラスト不足 0（計算で測る）
  report.graph = {};
  for (const scheme of ['light', 'dark']) {
    for (const m of ['2d', '3d', 'complex']) {
      const { ctx, page } = await openPage(browser, { scheme });
      await page.goto(U + '#graph'); await page.waitForTimeout(1000);
      await page.click(`.gmode button[data-m="${m}"]`); await page.waitForTimeout(800);
      const tap = await page.evaluate(tapTargets);
      const items = await page.evaluate(pass1, { exceptions: EXCEPTIONS.map(x => x.sel) });
      const low = items.filter(x => x.kind === 'text' && !x.flag && x.ratio < x.need);
      report.graph[`${scheme}/${m}`] = { tapUnder44: tap.length, tapExamples: tap.slice(0, 6), contrastFail: low.length };
      console.log(`${scheme.padEnd(5)} グラフ（${m}）｜44px未満 ${tap.length}｜コントラスト不足（計算）${low.length}`);
      if (tap.length) bad(`${scheme}/graph-${m}：44px 未満の押せる物 ${tap.length}（${JSON.stringify(tap.slice(0, 3))}）`);
      if (low.length) bad(`${scheme}/graph-${m}：コントラスト不足 ${low.length}（${low.slice(0, 3).map(x => x.text).join('・')}）`);
      if (page.errors.length) bad(`${scheme}/graph-${m}：ページのエラー ${page.errors[0]}`);
      await ctx.close();
    }
  }

  // G1：入力欄・選ぶ欄の枠（WCAG 1.4.11）。形を枠だけで示す欄は、枠と外の地のコントラストが 3:1 以上（グラフの式は行の枠で測る）
  for (const scheme of ['light', 'dark']) {
    for (const sc of SCREENS.filter(s => ['problem', 'search', 'settings', 'graph', 'solid', 'drill'].includes(s.id))) {
      const { ctx, page } = await openPage(browser, { scheme });
      await sc.go(page, U);
      const low = await page.evaluate(() => {
        // color(srgb 0.9 0.9 0.9 / 0.8)（color-mix の結果）は 0〜1 なので 255 倍する
        const rgb = (c) => { const n = (c.match(/[\d.]+/g) || []).map(Number); return c.startsWith('color(') ? [...n.slice(0, 3).map(v => v * 255), ...n.slice(3)] : n; };
        const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
        const bgOf = (el) => { for (let e = el.parentElement; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0.5) return c; } return [255, 255, 255]; };
        const out = []; let n = 0;
        for (const inp of document.querySelectorAll('input:not([type=hidden]):not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select')) {
          if (!inp.offsetParent || inp === document.activeElement) continue;
          n++;
          const el = inp.closest('.expr') || inp, cs = getComputedStyle(el);
          const border = parseFloat(cs.borderBottomWidth) > 0 ? cr(rgb(cs.borderBottomColor), bgOf(el)) : 0;
          const fill = rgb(cs.backgroundColor), fillCR = (fill[3] ?? 1) > 0.5 ? cr(fill, bgOf(el)) : 1;
          if (Math.max(border, fillCR) < 3) out.push(`${inp.id || inp.getAttribute('aria-label') || inp.className} ${border.toFixed(2)}`);
        }
        return { out, n };
      }).then(r => { if (!r.n) bad(`${scheme}/${sc.id}：入力欄の枠を測れる欄が無い（測る画面の選び方を見直す）`); return r.out; });
      console.log(`${scheme.padEnd(5)} 入力欄の枠（${sc.id}）｜3:1 未満 ${low.length}`);
      if (low.length) bad(`${scheme}/${sc.id}：入力欄の枠が 3:1 未満 ${low.length}（${low.slice(0, 3).join('・')}）`);
      await ctx.close();
    }
  }

  // フォーカスリング：Tab で順にたどり、フォーカスした物に見える印（outline 2px 以上、または box-shadow）があるか
  for (const sc of SCREENS.filter(s => ['home', 'problem', 'search', 'solution'].includes(s.id))) {
    const { ctx, page } = await openPage(browser);
    await sc.go(page, U);
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); scrollTo(0, 0); });
    const seen = new Map();
    for (let i = 0; i < 150; i++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(() => {
        const a = document.activeElement; if (!a || a === document.body) return null;
        const s = getComputedStyle(a);
        const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || (s.boxShadow !== 'none' && /\b[2-9]px|\b\d{2}px/.test(s.boxShadow) && a.matches(':focus-visible'));
        if (!a.dataset.uiF) a.dataset.uiF = String(document.querySelectorAll('[data-ui-f]').length);
        return { k: a.dataset.uiF + '|' + a.tagName + '#' + a.id + '.' + (typeof a.className === 'string' ? a.className : '') + '|' + (a.innerText || a.getAttribute('aria-label') || a.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 12), ring, fv: a.matches(':focus-visible') };
      });
      if (!f) continue;
      if (seen.has(f.k)) break;
      seen.set(f.k, f);
    }
    const none = [...seen.values()].filter(x => !x.ring);
    report.focus[sc.id] = { reached: seen.size, noRing: none.map(x => x.k) };
    console.log(`フォーカス ${sc.name}：${seen.size}個にたどり着き、印なし ${none.length}`);
    for (const x of none.slice(0, 6)) console.log('    ', x.k);
    if (none.length) bad(`${sc.id}：フォーカスの印が無い ${none.length}`);
    if (seen.size < 3) bad(`${sc.id}：Tab でほとんど移れない（${seen.size}）`);
    await ctx.close();
  }

  // ホームの配置（計画 v3 §3.8）：最初の画面（390×844）に「今日の演習」「前回の続き」「復習待ち」「問題を探す」が入り、
  // ルートの吹き出しがそれらと下のタブバーに重ならない。高さも記録する
  // 初めての人（記録なし）は「まず8問」と「問題を探す」を見る
  for (let [scheme, first] of [['light', false], ['dark', false], ['light', true]]) {
    const { ctx, page } = await openPage(browser, { scheme, seeded: !first });
    await page.goto(U + '#today'); await page.waitForTimeout(1000);
    if (!first) {
      await page.evaluate(() => __lemma.open(['II-GEO-247'])); await page.waitForTimeout(900);
      await page.click('#quit'); await page.waitForTimeout(300);
    }
    await page.reload(); await page.waitForSelector('#todaygo'); await page.waitForTimeout(1500);   // 再読み込み後の最初の画面（あいさつの吹き出しが出る）
    const r = await page.evaluate((first) => {
      const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { sel, top: b.top, bottom: b.bottom, left: b.left, right: b.right }; };
      const main = (first ? ['#firstgo', '#sq'] : ['#todaygo', '#lvopen', '#resume', '#review', '#sq']).map(box);
      const bub = document.querySelector('#bird.talk .bubble') ? box('#bird .bubble') : null;
      const tab = box('.tabbar');
      const hit = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return { main, bub, tab, overlap: bub ? main.filter(m => hit(m, bub)).map(m => m.sel).concat(hit(bub, tab) ? ['.tabbar'] : []) : [], inFold: main.every(m => m && m.bottom <= innerHeight - (tab ? tab.bottom - tab.top : 0)), height: document.documentElement.scrollHeight };
    }, first);
    if (first) scheme += '・初回';
    report.home = report.home || {}; report.home[scheme] = r;
    console.log(`ホーム ${scheme}：最初の画面に主な操作 ${r.inFold ? 'すべて入る' : '入らない'}・吹き出し ${r.bub ? '出ている' : '出ていない'}・重なり ${r.overlap.length ? r.overlap.join(' ') : 'なし'}・高さ ${r.height}px`);
    if (!r.inFold) bad(`ホーム ${scheme}：最初の画面に主な操作が入らない ${JSON.stringify(r.main.map(m => m && [m.sel, Math.round(m.bottom)]))}`);
    if (!r.bub) bad(`ホーム ${scheme}：あいさつの吹き出しが出ていない（重なりを測れない）`);
    if (r.overlap.length) bad(`ホーム ${scheme}：吹き出しが主な操作に重なる ${r.overlap}`);
    await ctx.close();
  }

  // 演習の位置（計画 v3 §4.5、Phase 5b）：「出題の理由」の行がある開き方でも問題文の始まりが y ≦ 110px（入力式・記述式・選択式）、
  // 「答え合わせ」「判定」と、答え合わせのあとの「次へ」がスクロールせずに押せる。演習の測定の詳細は tests/e2e_player.mjs
  report.player = {};
  for (const [id, answer, label] of [['III-DIF-359', 'input', '入力式'], ['II-GEO-247', 'input', '記述式'], ['I-EXP-001', 'choice', '選択式']]) {
    for (const why of [null, '要復習の解法「判別式による解の個数の判定と場合分け」の問題']) {
      const { ctx, page } = await openPage(browser);
      if (answer === 'choice') { await page.goto(U + '#settings'); await page.waitForTimeout(700); await page.click('#amode [data-m="choice"]'); await page.waitForTimeout(150); }
      await page.goto(U + '#today'); await page.waitForTimeout(900);
      await page.evaluate(([x, w]) => __lemma.open(x, w), [[id, 'A-COM-020'], why]); await page.waitForTimeout(1000);
      await page.locator('#conf button').nth(1).click(); await page.waitForTimeout(150);
      const m = await page.evaluate(() => { const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; }; const q = r('.question'), b = r('#judge, #reveal'); return { q: q && Math.round(q.top), btn: b && [Math.round(b.top), Math.round(b.bottom)], ih: innerHeight }; });
      let nx = null;
      if (id === 'II-GEO-247') {
        await page.click('#reveal'); await page.waitForTimeout(700); await page.locator('#self button').nth(2).click(); await page.waitForTimeout(500);
        nx = await page.evaluate(() => { const b = document.querySelector('#next').getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; });
      }
      const key = `${label}${why ? '・理由あり' : ''}`;
      report.player[key] = { questionTop: m.q, button: m.btn, next: nx };
      console.log(`演習の位置 ${key}：問題文の始まり y=${m.q}・答え合わせ／判定 y=${m.btn}${nx ? `・次へ y=${nx}` : ''}（画面 ${m.ih}）`);
      if (!(m.q <= 110)) bad(`${key}：問題文の始まり y=${m.q}（≦110）`);
      if (!m.btn || m.btn[0] < 0 || m.btn[1] > m.ih) bad(`${key}：答え合わせ／判定が表示領域の外 ${m.btn}`);
      if (nx && (nx[0] < 0 || nx[1] > m.ih)) bad(`${key}：次へが表示領域の外 ${nx}`);
      if (page.errors.length) bad(`${key}：ページのエラー ${page.errors[0]}`);
      await ctx.close();
    }
  }

  // 切り替えのボタンに aria-pressed（難易度・自信・自己採点・想起・テーマ）
  {
    const { ctx, page } = await openPage(browser);
    const check = async (name, sel) => {
      const n = await page.locator(sel).count();
      const withAttr = await page.locator(sel + '[aria-pressed]').count();
      const on = await page.locator(sel + '.on').count(), onPressed = await page.locator(sel + '.on[aria-pressed="true"]').count();
      report.pressed[name] = { n, withAttr, on, onPressed };
      console.log(`aria-pressed ${name}：${withAttr}/${n}（選んだ物 ${onPressed}/${on}）`);
      if (!n || withAttr !== n || on !== onPressed) bad(`${name} の aria-pressed`);
    };
    await page.goto(U + '#today'); await page.waitForTimeout(1300);
    await page.click('#lvopen'); await page.waitForTimeout(300);
    await check('難易度', '#lv button');
    await page.click('#lvdone');
    await page.evaluate(() => __lemma.open(['II-GEO-247'])); await page.waitForTimeout(1200);
    await page.locator('#conf button').nth(1).click(); await page.waitForTimeout(150);
    await check('自信', '#conf button');
    await page.click('#reveal'); await page.waitForTimeout(900);
    await check('自己採点', '#self button');
    await page.locator('#self button').nth(2).click(); await page.waitForTimeout(400);
    if (await page.locator('#recall [data-r]').count()) { await page.locator('#recall [data-r]').nth(1).click(); await page.waitForTimeout(150); await check('想起', '#recall [data-r]'); }
    await page.goto(U + '#settings'); await page.waitForTimeout(900);
    await check('テーマ', '.segment.theme button');
    await ctx.close();
  }
} finally {
  await browser.close(); srv.close();
}
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(report, null, 1));
console.log(fail ? `\n${fail} 件の不合格` : '\n合格（自動で測れる範囲。読み上げ・拡大・色覚・実機は別に確かめる）');
process.exitCode = fail ? 1 : 0;
