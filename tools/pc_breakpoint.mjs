// PC の配置のブレークポイントを実測する（計画 v3 §6.3）。配信物には入らない
//   node tools/pc_breakpoint.mjs [最小幅] [最大幅] [刻み]
// css/style.css の「左の縦メニュー」の @media を、測るあいだだけ全幅で効くように書き換え（CSSOM。ファイルは変えない）、
// 幅を変えながら主な画面で次を確かめる：
//   ・本文の列（.view）の幅が 720px
//   ・左の縦メニュー（.tabbar）と本文の列のあいだ、本文の列と右の端のあいだが、どちらも 24px 以上
//   ・横のスクロールが出ない（documentElement.scrollWidth ≦ innerWidth）
// すべての画面で満たす最小の幅を出す。
import { chromium, startServer, openPage } from '../tests/ui_screens.mjs';

const [MIN, MAX, STEP] = process.argv.slice(2).map(Number);
const lo = MIN || 900, hi = MAX || 1200, step = STEP || 8;
const GUTTER = 24;
const SCREENS = [['今日', '#today'], ['検索', '#search=漸化式'], ['定着度', '#map'], ['設定', '#settings'], ['グラフ', '#graph'], ['計算', '#drill'], ['解法', '#techs']];
const srv = await startServer();
const browser = await chromium.launch();
const { ctx, page } = await openPage(browser, { viewport: { width: hi, height: 860 } });
const force = () => page.evaluate(() => {
  for (const sh of document.styleSheets) for (const r of sh.cssRules) if (r.media && /min-width:\s*\d+px/.test(r.media.mediaText) && r.cssText.includes('padding-left: 200px')) { r.media.mediaText = '(min-width: 0px)'; return true; }
  return false;
});
const rows = [];
let best = null;
for (let w = lo; w <= hi; w += step) {
  await page.setViewportSize({ width: w, height: 860 });
  const fails = [];
  for (const [name, h] of SCREENS) {
    await page.goto(srv.url + h); await page.waitForTimeout(700);
    if (!(await force())) { console.log('左の縦メニューの @media が見つかりません'); process.exit(1); }
    await page.waitForTimeout(150);
    const m = await page.evaluate(() => {
      const v = document.querySelector('.view').getBoundingClientRect(), t = document.querySelector('.tabbar').getBoundingClientRect();
      return { vw: Math.round(v.width), left: Math.floor(v.left - t.right), right: Math.floor(document.documentElement.clientWidth - v.right), hs: document.documentElement.scrollWidth > innerWidth };
    });
    if (m.vw !== 720 || m.left < 24 || m.right < 24 || m.hs) fails.push(`${name}（幅 ${m.vw}・左 ${m.left}・右 ${m.right}${m.hs ? '・横スクロール' : ''}）`);
  }
  rows.push(`${w}px：${fails.length ? '× ' + fails.slice(0, 2).join('、') + (fails.length > 2 ? ` ほか${fails.length - 2}` : '') : '○'}`);
  if (!fails.length && best === null) best = w;
}
console.log(rows.join('\n'));
console.log(`すべての画面で満たす最小の幅：${best ?? 'なし'}px（刻み ${step}px）`);
await ctx.close(); await browser.close(); srv.close();
