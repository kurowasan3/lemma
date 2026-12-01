// 問題の図（fg）・答えの図（af）の全件を、2つの版の js/graph.js・js/graph3d.js で描いて画素で比べる（G0）。配信物には入らない
//   node tools/figure_diff.mjs BEFORE_DIR AFTER_DIR OUT_DIR
//     BEFORE_DIR・AFTER_DIR：リポジトリのフォルダ（前の版は git worktree などで用意する）
//     OUT_DIR：差のあった図の前・後・差の画像（png）と、一覧（diff.json）
// 描き方は画面と同じ：390×300・縦横の範囲は図の指定（af.v）か既定（x −6〜6・y −4〜4）・線の色は COLORS の順
// 「差がある」＝画素の RGB の差の和が 24 を超える画素が1つ以上
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [A, B, OUT] = process.argv.slice(2).map(p => p && path.resolve(p));
if (!A || !B || !OUT) { console.log('使い方：node tools/figure_diff.mjs BEFORE_DIR AFTER_DIR OUT_DIR'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

// 図の一覧（後の版のデータ）
const index = JSON.parse(fs.readFileSync(path.join(B, 'data/index.json'), 'utf8'));
const bodies = {};
for (const f of fs.readdirSync(path.join(B, 'data', index.bodies.dir || 'b'))) if (f.endsWith('.json')) Object.assign(bodies, JSON.parse(fs.readFileSync(path.join(B, 'data', index.bodies.dir || 'b', f), 'utf8')));
const figs = [];
for (const e of index.problems) {
  const b = bodies[e.id]; if (!b) continue;
  if (b.fg) figs.push({ key: `${e.id}#fg`, m: b.fg.m, e: b.fg.e, v: null, f: false });
  for (const [i, af] of (b.af || []).entries()) figs.push({ key: `${e.id}#af${i}`, m: af.m, e: af.e, v: af.v || null, f: !!af.f });
}

const TYPES = { '.js': 'text/javascript', '.html': 'text/html' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><meta charset="utf-8"><body style="margin:0"></body>'); }
  const m = u.pathname.match(/^\/(a|b)\/(js\/[\w.-]+\.js)$/);
  if (!m) { res.writeHead(404); return res.end(); }
  const f = path.join(m[1] === 'a' ? A : B, m[2]);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] }); fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, r));
const U = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 420, height: 340 }, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(U);
await page.evaluate(async () => {
  window.GA = await import('/a/js/graph.js'); window.GB = await import('/b/js/graph.js');
  window.TA = await import('/a/js/graph3d.js'); window.TB = await import('/b/js/graph3d.js');
});

const rows = [];
const BATCH = 40;
for (let i = 0; i < figs.length; i += BATCH) {
  const res = await page.evaluate(async (list) => {
    const out = [];
    const draw = (G, T, fg) => {
      const host = document.createElement('div');
      host.style.cssText = 'width:390px;height:300px;position:absolute;left:0;top:0';
      document.body.appendChild(host);
      let g;
      try {
        g = fg.m === '3d' ? new T.Graph3D(host) : new G.Graph(host, { mode: fg.m === 'complex' ? 'complex' : 'xy' });
        g.setExpressions(fg.e.map((src, k) => ({ src, color: G.COLORS[k % G.COLORS.length] })));
        if (fg.v && fg.m !== '3d') g.setView({ xmin: fg.v[0], xmax: fg.v[1], ymin: fg.v[2], ymax: fg.v[3], free: fg.f });
        g.draw();
        const c = host.querySelector('canvas');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
        return { d, url: c.toDataURL('image/png'), w: c.width, h: c.height };
      } catch (e) { return { err: String(e) }; }
      finally { try { g && g.destroy(); } catch (e) { /* なし */ } host.remove(); }
    };
    for (const fg of list) {
      const a = draw(GA, TA, fg), b = draw(GB, TB, fg);
      if (a.err || b.err) { out.push({ key: fg.key, err: a.err || b.err }); continue; }
      let n = 0;
      const diff = new ImageData(b.w, b.h);
      for (let k = 0; k < a.d.data.length; k += 4) {
        const dd = Math.abs(a.d.data[k] - b.d.data[k]) + Math.abs(a.d.data[k + 1] - b.d.data[k + 1]) + Math.abs(a.d.data[k + 2] - b.d.data[k + 2]);
        if (dd > 24) { n++; diff.data.set([230, 0, 60, 255], k); } else diff.data.set([b.d.data[k], b.d.data[k + 1], b.d.data[k + 2], 70], k);
      }
      let durl = null;
      if (n) { const c = document.createElement('canvas'); c.width = b.w; c.height = b.h; c.getContext('2d').putImageData(diff, 0, 0); durl = c.toDataURL('image/png'); }
      out.push({ key: fg.key, n, a: n ? a.url : null, b: n ? b.url : null, d: durl });
    }
    return out;
  }, figs.slice(i, i + BATCH));
  for (const r of res) {
    const fg = figs.find(x => x.key === r.key);
    if (r.n) {
      const base = r.key.replace(/[#/]/g, '_');
      for (const [k, s] of [['before', r.a], ['after', r.b], ['diff', r.d]]) fs.writeFileSync(path.join(OUT, `${base}_${k}.png`), Buffer.from(s.split(',')[1], 'base64'));
    }
    rows.push({ key: r.key, m: fg.m, e: fg.e, n: r.n ?? null, err: r.err });
  }
}
await browser.close(); server.close();
fs.writeFileSync(path.join(OUT, 'diff.json'), JSON.stringify(rows, null, 1));
const changed = rows.filter(r => r.n), errs = rows.filter(r => r.err);
console.log(`図 ${rows.length}（問題の図 ${rows.filter(r => r.key.endsWith('#fg')).length}・答えの図 ${rows.filter(r => !r.key.endsWith('#fg')).length}）：差あり ${changed.length}・描けない ${errs.length}・ページのエラー ${errors.length}`);
for (const r of changed) console.log(`  ${r.key}（${r.m}）差 ${r.n}画素：${r.e.join(' ／ ')}`);
for (const r of errs.slice(0, 10)) console.log('  描けない', r.key, r.err);
