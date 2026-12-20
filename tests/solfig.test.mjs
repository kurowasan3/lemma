// 解説の図を解説の節に差し込む純粋な関数（js/solfig.js）
//   node tests/solfig.test.mjs
// 全問の検査は content/problems（取り込んだ全問。配信を止めた問題も含む）を読む。配信するかどうかの絞り込みには頼らない。
//   解説の HTML は、点検ツール（tools/solution_figures_check.mjs の renderSolutions）と同じく solutions[0].tex を latex_html で作る。
//   配信している問題（data/b）では、それが data/ の解説（b.s）と1文字も違わないことを確かめる（生成の経路が同じ）。
//   全問（content/problems の5,532問）で：節の構造の点検・図が無ければ同じ文字列・置ける節が今までの partsOf と同じ・
//   置けるすべての場所に図を与えたときの差し込みの位置（監査 F5）
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { formatSolution, solutionSections } from '../js/solution.js';
import { checkSections, sectionParts, availableParts, placeFigures, figureHTML, text, attr } from '../js/solfig.js';
import { partsOf, renderSolutions } from '../tools/solution_figures_check.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const secHtml = (s) => solutionSections(formatSolution(s));

// Phase 1 の partsOf（置きかえる前の版をそのまま写したもの）。全問で availableParts と同じ集合になることを確かめる
function legacyPartsOf(solutionHtml) {
  const html = solutionSections(formatSolution(solutionHtml || ''));
  const parts = new Set(['']);
  for (const m of html.matchAll(/<section class="solsec([^"]*)"[^>]*>(?:<div class="sh">([^<]*)<\/div>)?/g)) {
    if (/\bbekkai\b/.test(m[1])) parts.add('別解');
    else if (m[2] && /^\(\d+\)$/.test(m[2])) parts.add(m[2]);
  }
  return parts;
}
const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

// ---------- 全問の解説（content/problems から、点検ツールと同じ経路で作る）
const problems = [];
for (const f of fs.readdirSync(path.join(root, 'content/problems')).filter(f => f.endsWith('.json')).sort())
  for (const p of JSON.parse(fs.readFileSync(path.join(root, 'content/problems', f), 'utf8'))) problems.push(p);
const texOf = (p) => (p.solutions && p.solutions[0] && p.solutions[0].tex) || '';   // 点検ツール（main）と同じ
const SOLS = renderSolutions(Object.fromEntries(problems.map(p => [p.id, texOf(p)])));
{
  const ledger = JSON.parse(fs.readFileSync(path.join(root, 'content/revisions.json'), 'utf8'));
  const ids = new Set(problems.map(p => p.id));
  ok(problems.length === Object.keys(ledger.hashes).length && ids.size === problems.length, `content/problems の全問を読んだ（${problems.length}問。台帳の問題の数 ${Object.keys(ledger.hashes).length}）`);
  ok(problems.every(p => typeof SOLS[p.id] === 'string'), '全問の解説を latex_html で作った');
  // 配信している問題：data/ の解説と同じ文字列（data/ を作る build_app_data.py と同じ経路であることの確かめ）
  let pub = 0, diffData = [], missing = [];
  for (const f of fs.readdirSync(path.join(root, 'data/b')).filter(f => f.endsWith('.json'))) {
    for (const [id, b] of Object.entries(JSON.parse(fs.readFileSync(path.join(root, 'data/b', f), 'utf8')))) {
      if (!b || typeof b.s !== 'string') continue;
      pub++;
      if (!ids.has(id)) missing.push(id);
      else if (SOLS[id] !== b.s) diffData.push(id);
    }
  }
  ok(pub > 0 && missing.length === 0 && diffData.length === 0, `配信している ${pub}問の解説が data/ と1文字も違わない（違う ${diffData.length}：${diffData.slice(0, 5)}・content に無い ${missing.length}）`);
}
// ---------- 全問
{
  let n = 0, nWritten = 0, bad = [], notSame = [], diffLegacy = [], diffTool = [], withSf = 0, nSec = 0;
  let nFig = 0, wrongPlace = [], notRestored = [];
  for (const p of problems) {
    {
      const id = p.id, sol = SOLS[id];
      n++;
      if (sol.trim()) nWritten++;
      if (p.solution_figures !== undefined) withSf++;
      const h = secHtml(sol);
      const secs = checkSections(h);
      if (!secs) { bad.push(id); continue; }
      nSec += secs.length;
      if (secs.map(s => `${s.pre}${s.body}</div></section>`).join('') !== h) bad.push(id + '（組み直すと違う）');
      // 図が無いとき（今のデータは全問で sf が無い：上の withSf）
      if (placeFigures(h, undefined) !== h || placeFigures(h, []) !== h) notSame.push(id);
      // 図があるとき：置けるすべての場所（全体と各 part）の冒頭・末尾に1つずつ図を与え、決めた位置に入ることを確かめる
      const figs = [];
      for (const part of availableParts(h)) for (const at of ['start', 'end']) figs.push({ id: `${part || '全体'}-${at}`, type: 'plot', place: { part, at }, caption: 'c', alt: 'a', mode: '2d', view: [0, 1, 0, 1], exprs: ['y=x'] });
      const w = [];
      const out = placeFigures(h, figs, { pid: id, warn: (m) => w.push(m) });
      nFig += figs.length;
      const html = (part, at) => figureHTML(figs.find(f => f.place.part === part && f.place.at === at), id);
      const pieces = out.split('</section>');
      const tail = pieces.pop();
      const parts = sectionParts(h);
      let okPlace = w.length === 0 && (out.match(/<figure /g) || []).length === figs.length
        && pieces[0].startsWith(html('', 'start') + '<section ') && tail === html('', 'end') && pieces.length === secs.length;
      for (const part of new Set(parts.filter(Boolean))) {
        const idx = parts.map((p, i) => (p === part ? i : -1)).filter(i => i >= 0);
        const bodyOf = (i) => { const pc = pieces[i]; const k = pc.indexOf('<div class="sb">'); return pc.slice(k + '<div class="sb">'.length, -'</div>'.length); };
        const openTag = (i) => pieces[i].slice(pieces[i].indexOf('<section '), pieces[i].indexOf('>', pieces[i].indexOf('<section ')) + 1);
        if (!bodyOf(idx[0]).startsWith(html(part, 'start'))) okPlace = false;                                  // 冒頭：最初の節の .sb の先頭
        if (!bodyOf(idx[idx.length - 1]).endsWith(html(part, 'end'))) okPlace = false;                         // 末尾：最後の節の .sb の末尾（「答」の枠の後）
        if (!openTag(idx[0]).includes(`data-part="${attr(part)}"`)) okPlace = false;
      }
      if (!okPlace) wrongPlace.push(id);
      if (out.replace(/<figure class="sfig"[\s\S]*?<\/figure>/g, '').replace(/ data-part="[^"]*"/g, '') !== h) notRestored.push(id);
      const a = availableParts(h);
      if (!sameSet(a, legacyPartsOf(sol))) diffLegacy.push(id);
      if (!sameSet(a, partsOf(sol))) diffTool.push(id);
    }
  }
  ok(n === problems.length && nWritten >= 5471, `全問の解説を確かめた（${n}問・解説のある問題 ${nWritten}問）`);
  ok(bad.length === 0, `全問で節の構造の点検に合う（節 ${nSec}・合わない ${bad.length}：${bad.slice(0, 5)}）`);
  ok(withSf === 0, `今の content に解説の図は無い（${withSf}問）`);
  ok(notSame.length === 0, `図が無ければ解説の HTML は同じ文字列（違う ${notSame.length}：${notSame.slice(0, 5)}）`);
  ok(nFig >= n * 2 && wrongPlace.length === 0, `図を与えると、全問で決めた位置に入る（図 ${nFig}・違う ${wrongPlace.length}：${wrongPlace.slice(0, 5)}）`);
  ok(notRestored.length === 0, `図と data-part を除くと元の解説に戻る（全問・違う ${notRestored.length}：${notRestored.slice(0, 5)}）`);
  ok(diffLegacy.length === 0, `置ける節が今までの partsOf と全問で同じ（違う ${diffLegacy.length}：${diffLegacy.slice(0, 5)}）`);
  ok(diffTool.length === 0, `点検（tools/solution_figures_check.mjs）の partsOf とも同じ（違う ${diffTool.length}）`);
}

// ---------- 例
const SOL = '(1) 前半の計算．<br>よって $\\boldsymbol{x=1}$．<br>(2) 後半の計算．<br>よって $\\boldsymbol{y=2}$．';
const H = secHtml(SOL);
const F = (id, part, at, extra = {}) => ({ id, type: 'plot', place: { part, at }, caption: `説明${id}`, alt: `代替${id}`, mode: '2d', view: [-1, 1, -1, 1], exprs: ['y=x'], ...extra });
const order = (html, ...xs) => xs.every((x, i) => i === 0 || html.indexOf(xs[i - 1]) < html.indexOf(x)) && xs.every(x => html.includes(x));
{
  ok(JSON.stringify(sectionParts(H)) === '["(1)","(2)"]', '節の part：(1)・(2)');
  const out = placeFigures(H, [F('a', '(1)', 'start'), F('b', '(1)', 'end'), F('c', '(2)', 'end'), F('d', '(2)', 'end'), F('e', '', 'start'), F('f', '', 'end')], { pid: 'T-1' });
  ok(out.startsWith('<figure class="sfig" data-sfig="T-1:e"'), '全体 冒頭：すべての節の前');
  ok(out.endsWith('<figcaption class="sfig-cap">説明f</figcaption></figure>'), '全体 末尾：すべての節の後');
  ok(order(out, '<div class="sh">(1)</div><div class="sb"><figure class="sfig" data-sfig="T-1:a"', '前半の計算'), '(1) 冒頭：.sb の先頭');
  ok(order(out, 'x=1', '</span></div><figure class="sfig" data-sfig="T-1:b"', '</figure></div></section><section class="solsec" data-part="(2)"><div class="sh">(2)</div>'), '(1) 末尾：「答」の枠の後、(1) の節の中、(2) の前');
  ok(order(out, 'y=2', 'data-sfig="T-1:c"', 'data-sfig="T-1:d"', 'data-sfig="T-1:f"'), '同じ置き場所の2つの図は配列の順');
  ok(!/<div class="ansrow">(?:(?!<\/span><\/div>)[\s\S])*<figure/.test(out), '「答」の枠の中には入れない');
  ok(/<section class="solsec" data-part="\(1\)">/.test(out) && /<section class="solsec" data-part="\(2\)">/.test(out), '図を置いた節に data-part');
  ok(!placeFigures(H, [F('e', '', 'end')]).includes('data-part'), '全体だけなら節に data-part を付けない');
  ok((out.match(/<figure/g) || []).length === 6 && (out.match(/<figcaption/g) || []).length === 6, '図の数と figcaption の数（1つの図に1つ）');
  ok(checkSections(out.replace(/<figure[\s\S]*?<\/figure>/g, '').replace(/ data-part="[^"]*"/g, '')) && out.replace(/<figure[\s\S]*?<\/figure>/g, '').replace(/ data-part="[^"]*"/g, '') === H, '図と data-part を除くと元の解説');
}
// 別解
{
  const B = secHtml('(1) 計算する．<br><b>別解</b>：別の方法．<br>よって $\\boldsymbol{x=1}$．');
  ok(JSON.stringify(sectionParts(B)) === '["(1)","別解"]', '別解の節の part');
  const out = placeFigures(B, [F('s', '別解', 'start'), F('t', '別解', 'end')], { pid: 'T' });
  ok(order(out, 'aria-label="別解" data-part="別解">', '<div class="sh">別解</div><div class="sb"><figure class="sfig" data-sfig="T:s"', '別の方法', 'data-sfig="T:t"'), '別解の冒頭・末尾');
  const two = '<section class="solsec bekkai" aria-label="別解"><div class="sh">別解</div><div class="sb">A</div></section><section class="solsec bekkai" aria-label="別解"><div class="sh">別解2</div><div class="sb">B</div></section>';
  ok(JSON.stringify(sectionParts(two)) === '["別解",null]', '2つ目の別解は指せない');
}
// 続きの節（cont）
{
  const C = secHtml('(1) 前半の計算．<br>（別解：別の方法で求める．）<br>よって $\\boldsymbol{x=1}$．<br>(2) 後半の計算．<br>よって $\\boldsymbol{y=2}$．');
  ok(/class="solsec bekkai"[^]*class="solsec cont nohead"/.test(C), '作った例：別解の直後に続きの節がある');
  ok(JSON.stringify(sectionParts(C)) === '["(1)","別解","(1)","(2)"]', '続きの節は別解を飛ばして (1) に戻る');
  const out = placeFigures(C, [F('m', '(1)', 'end'), F('h', '(1)', 'start')], { pid: 'T' });
  ok(order(out, 'data-sfig="T:h"', '前半の計算', '別の方法で求める', 'x=1', 'data-sfig="T:m"', '後半の計算'), '(1) 末尾は続きの節の末尾（別解の後）、(1) 冒頭は最初の節');
  const two = '<section class="solsec"><div class="sh">(1)</div><div class="sb">A</div></section><section class="solsec bekkai" aria-label="別解"><div class="sh">別解</div><div class="sb">B</div></section><section class="solsec cont nohead"><div class="sb">C</div></section><section class="solsec bekkai" aria-label="別解"><div class="sh">別解</div><div class="sb">D</div></section><section class="solsec cont nohead"><div class="sb">E</div></section>';
  ok(JSON.stringify(sectionParts(two)) === '["(1)","別解","(1)",null,"(1)"]', '続きの節が2つあっても (1) に戻る');
  // 実データ III-LIM-194（content から。配信の有無に関係なく確かめる）：続きの節は前置きに戻るので、置けるのは全体と別解だけ
  ok(typeof SOLS['III-LIM-194'] === 'string' && SOLS['III-LIM-194'].length > 0, 'III-LIM-194 の解説を content から作った');
  const R = secHtml(SOLS['III-LIM-194']);
  ok(JSON.stringify(sectionParts(R)) === '[null,"別解",null]', 'III-LIM-194：前置き・別解・続き（前置きに戻るので null）');
  ok([...availableParts(R)].join(',') === ',別解', 'III-LIM-194：置けるのは全体と別解');
}
// 前置き
{
  const P = secHtml('はじめに準備をする．<br>(1) 計算する．<br>(2) 続ける．');
  ok(JSON.stringify(sectionParts(P)) === '[null,"(1)","(2)"]', '前置きの節は対象にならない');
  ok([...availableParts(secHtml('小問の無い解説．'))].join(',') === '', '小問の無い解説は全体だけ');
}
// 失敗
{
  const warns = [];
  const warn = (m) => warns.push(m);
  const out = placeFigures(H, [F('x', '(3)', 'start')], { pid: 'T', warn });
  ok(warns.length === 1 && /置き場所「\(3\)」/.test(warns[0]) && out.endsWith('</figure>') && out.startsWith(H.slice(0, 40)), '置き場所の節が無い → 全体 末尾と警告');
  const broken = {
    '開始と終了の数': H.replace('</section>', ''),
    '終わりの後に余り': H + 'x',
    '入れ子': H.replace('前半の計算', '<section>前半</section>'),
    '節の形（.sb が無い）': H.replace('<div class="sb">', '<div class="sx">'),
    '節の形（知らないクラス）': H.replace('class="solsec"', 'class="solsec other"'),
    'nohead なのに見出し': H.replace('class="solsec"', 'class="solsec nohead"'),
    '見出しが無いのに nohead でない': H.replace('<div class="sh">(1)</div>', ''),
    'bekkai に aria-label が無い': H.replace('class="solsec"', 'class="solsec bekkai"'),
    'aria-label だけある': H.replace('class="solsec">', 'class="solsec" aria-label="別解">'),
    '続きの節に見出し': H.replace('class="solsec">', 'class="solsec cont">'),
    'ふつうの節の見出しが (数字) でない': H.replace('(1)</div>', 'その1</div>'),
  };
  for (const [name, h] of Object.entries(broken)) {
    const w = [];
    const o = placeFigures(h, [F('a', '(1)', 'start'), F('b', '', 'start')], { pid: 'T', warn: (m) => w.push(m) });
    ok(checkSections(h) === null && sectionParts(h) === null && [...availableParts(h)].join(',') === '', `構造の点検に合わない：${name}`);
    ok(o.startsWith(h) && (o.match(/<figure/g) || []).length === 2 && w.length === 1 && !o.includes('data-part'), `${name} → 図をすべて末尾に置き、警告は1回`);
  }
}
// エスケープ
{
  const nasty = `a<b>&"c'`;
  const ALT = `代替だけの文<"&'>`;
  const f = { id: 'x"y', type: 'plot', place: { part: '', at: 'end' }, title: nasty, caption: `${nasty} $x<1$`, alt: ALT, fallback: nasty, mode: '2d', view: [0, 1, 0, 1], exprs: [`y=x`] };
  const h = figureHTML(f, `P'1"`);
  ok(h.includes(`data-sfig="P&#39;1&quot;:x&quot;y"`), '属性値 data-sfig のエスケープ（" と \'）');
  ok(h.includes(`<div class="sfig-title">a&lt;b&gt;&amp;"c'</div>`), '見出しは要素の中身のエスケープ');
  ok(h.includes(`<figcaption class="sfig-cap">a&lt;b&gt;&amp;"c' $x&lt;1$</figcaption>`), '説明のエスケープ（$ はそのまま）');
  ok(h.includes(`<p class="sfig-fallback">a&lt;b&gt;&amp;"c'</p>`), '代わりの文のエスケープ');
  // alt は data-sf の JSON の中（エンコード済み）にだけ入り、要素の中身や他の属性値には生のまま・エスケープした形のどちらでも出ない（読み上げの名前は描くときに canvas に付ける）
  const outside = h.replace(/ data-sf="[^"]*"/, '');
  ok(!outside.includes('代替だけの文') && !outside.includes(text(ALT)) && !outside.includes(attr(ALT)), 'alt は data-sf の外（要素の中身・ほかの属性値）に出ない');
  const m = h.match(/data-sf="([^"]*)"/);
  const unAttr = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
  ok(m && JSON.stringify(JSON.parse(decodeURIComponent(unAttr(m[1])))) === JSON.stringify(f), 'data-sf を読み戻すと元の JSON');
  ok(m && JSON.parse(decodeURIComponent(unAttr(m[1]))).alt === ALT && !m[1].includes('代替だけの文'), 'alt は data-sf の中にエンコードして入る（生の文字は出ない）');
  ok(!/'/.test(m[1]), "data-sf の ' も属性値のエスケープを通る");
  ok(/^<figure class="sfig" data-sfig="[^"]*" data-type="plot"><div class="sfig-title">/.test(h) && /<div class="sfig-body" data-sf="[^"<>]*"><p class="sfig-fallback">/.test(h), '属性値が閉じずに HTML が壊れない');
  ok(text('<&>') === '&lt;&amp;&gt;' && attr(`"'`) === '&quot;&#39;', 'text と attr');
  ok(!figureHTML(F('a', '', 'end')).includes('sfig-title') && !figureHTML(F('a', '', 'end')).includes('sfig-steps'), '見出し・段階が無ければその枠を出さない');
  ok(figureHTML({ ...F('a', '', 'end'), steps: [{ show: [0] }, { show: [0] }] }).includes('<div class="sfig-steps" hidden></div>'), '段階があれば隠した枠');
  ok(figureHTML({ ...F('a', '', 'end'), type: 'geom' }).includes('data-type="geom"') && figureHTML({ ...F('a', '', 'end'), type: '"><x' }).includes('data-type="plot"'), 'data-type は plot か geom だけ');
}

console.log(`solfig: ${pass} OK${fail ? `, ${fail} NG` : ''}`);
if (fail) process.exit(1);
