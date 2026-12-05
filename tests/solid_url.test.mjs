// 空間の断面 P4c：リンク（js/solid/url.js）を読む・作る
//   node tests/solid_url.test.mjs [--verbose]
// 確かめること：作って読み戻すと元どおり（簡単な式・文字の定数と範囲・対応表の 33 問すべて）・手で書いたリンク（+・<=・空白）・
//   読めない所と直した所の知らせ（壊れた %・範囲・軸・知らない項目・式に無い文字・数でない値・おかしい範囲）・典型例の名前はリンクではない・
//   決まりの範囲が画面と同じ・url.js は保存も URL の書き換えもしない（ソースを確かめる）
import fs from 'node:fs';
import * as UL from '../js/solid/url.js';
import * as LK from '../js/solid/links.js';
import * as V from '../js/solid/view.js';
import * as IQ from '../js/solid/ineq.js';

const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const back = (frag) => UL.parseSolidLink(frag.slice('solid='.length));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- 作って読み戻す
{
  const f = UL.solidLink({ src: 'x^2+y^2<=1, 0<=z<=x', box: 3, axis: 'z' });
  ok(f === 'solid=src=x%5E2%2By%5E2%3C%3D1%2C%200%3C%3Dz%3C%3Dx&box=3&axis=z', `くさびのリンク：${f}`);
  const r = back(f);
  ok(r.src === 'x^2+y^2<=1, 0<=z<=x' && r.box === 3 && r.axis === 'z' && same(r.params, {}) && r.notes.length === 0, '読み戻すと元どおり（知らせなし）');
  const g = UL.solidLink({ src: 'x^2+y^2<=r^2, 0<=z<=h', box: 2.5, axis: 'x', params: { r: 1.5, h: 1 }, pspec: { r: { min: 0.1, max: 3 }, h: { min: 0.5, max: 2 } } });
  ok(g.endsWith('&box=2.5&axis=x&h=1~0.5~2&r=1.5'), `文字はアルファベット順・決まりの範囲（0.1〜3）は書かない：${g}`);
  const s = back(g);
  ok(s.box === 2.5 && s.axis === 'x' && same(s.params, { h: { value: 1, min: 0.5, max: 2 }, r: { value: 1.5, min: 0.1, max: 3 } }) && s.notes.length === 0, '文字の値と範囲も元どおり');
  // 対応表の 33 問：開いたときの式・範囲・軸・文字（値と範囲）がリンクで元どおり
  let all = true, n = 0;
  for (const id of Object.keys(LK.LINKS)) {
    const L = LK.linkFor(id), params = {}, pspec = {};
    for (const [k, o] of Object.entries(L.params || {})) { params[k] = o.value; pspec[k] = { min: o.min, max: o.max }; }
    const r2 = back(UL.solidLink({ src: L.src, box: L.box, axis: L.axis, params, pspec }));
    const want = Object.fromEntries(Object.entries(L.params || {}).map(([k, o]) => [k, { value: o.value, min: o.min, max: o.max }]));
    if (!(r2.src === L.src && r2.box === L.box && r2.axis === L.axis && same(Object.fromEntries(Object.keys(r2.params).sort().map(k => [k, r2.params[k]])), Object.fromEntries(Object.keys(want).sort().map(k => [k, want[k]]))) && r2.notes.length === 0)) { all = false; console.log('   ', id, JSON.stringify(r2)); }
    n++;
  }
  ok(all && n === 33, `対応表の ${n} 問すべて、リンクにして読み戻すと元どおり`);
  // 数の書き方：丸めの誤差を出さない（0.1+0.2 のような値も短く）
  ok(UL.solidLink({ src: 'x<=a', box: 3, axis: 'z', params: { a: 0.1 + 0.2 } }).endsWith('&a=0.3'), '数は 12 桁で書く（0.30000000000000004 → 0.3）');
}

// ---------- 手で書いたリンク
{
  const r = UL.parseSolidLink('src=x+y+z<=1, x>=0, y>=0, z>=0');
  ok(r.src === 'x+y+z<=1, x>=0, y>=0, z>=0' && r.notes.length === 0, '+ は空白にしない・<= の = で分けない・空白もそのまま');
  const r2 = UL.parseSolidLink('src=x^2+y^2<=r^2,%200<=z<=1&r=0.5&axis=y');
  ok(r2.src === 'x^2+y^2<=r^2, 0<=z<=1' && r2.axis === 'y' && r2.params.r.value === 0.5, '一部だけエスケープしたものも読める');
  ok(UL.parseSolidLink('src=x%2By%3C%3D1').src === 'x+y<=1', 'エスケープした + と <= も読める');
}

// ---------- 典型例の名前・空はリンクではない
ok(UL.parseSolidLink('cyl3') === null && UL.parseSolidLink('') === null && UL.parseSolidLink(null) === null && UL.parseSolidLink('sphere&src=x<=1') === null, '#solid=cyl3・空・src= で始まらないものはリンクではない（今までどおり典型例の名前）');

// ---------- 読めない所・直した所の知らせ
{
  const r = UL.parseSolidLink('src=x%E0');
  ok(r.src === '' && r.notes.some(t => t.includes('% の並びが壊れています')) && r.notes.includes('式（src）がありません'), `壊れた %：${r.notes.join('／')}`);
  const b = UL.parseSolidLink('src=x<=1&box=40&axis=w&foo=1');
  ok(b.box === 20 && b.axis === 'z' && same(b.notes, ['範囲は 1〜20 です（20 にしました）', '軸「w」は使えません（z にしました）', '知らない項目「foo」は使いません']), `範囲・軸・知らない項目：${b.notes.join('／')}`);
  ok(UL.parseSolidLink('src=x<=1&box=0.2').box === 1 && UL.parseSolidLink('src=x<=1&box=abc').box === 3 && UL.parseSolidLink('src=x<=1&box=').box === 3, '範囲：小さすぎれば 1、数でなければ 3');
  const p = UL.parseSolidLink('src=x^2+y^2<=r^2+a&r=abc&a=5~3~1&q=2');
  ok(same(p.params, { a: { value: 5, min: 0.1, max: 5 } }) && p.notes.some(t => t.includes('文字 r の値「abc」は数ではありません')) && p.notes.some(t => t.includes('文字 a の範囲「3〜1」は使えません')) && p.notes.some(t => t.includes('文字「q」は式にありません')),
    `文字：数でない値は使わず（画面で 1）・おかしい範囲は決まりの範囲を値が入るまで広げる・式に無い文字は使わない（${p.notes.join('／')}）`);
  ok(same(UL.parseSolidLink('src=x<=a&a=4').params, { a: { value: 4, min: 0.1, max: 4 } }), '範囲の外の値：決まりの範囲を値まで広げる（画面の「打ち込んだ値」と同じ）');
  ok(UL.parseSolidLink('src=x<=1&src=x<=2').src === 'x<=2', '同じ名前が 2 つあれば後のもの');
}

// ---------- 決まりの範囲が画面と同じ・保存も URL の書き換えもしない
ok(UL.PARAM_RANGE.min === V.PARAM_DEFAULT.min && UL.PARAM_RANGE.max === V.PARAM_DEFAULT.max && UL.BOX_DEFAULT === IQ.DEFAULT_BOX, '決まりの範囲（0.1〜3）と範囲 3 は画面・エンジンと同じ');
{
  const src = fs.readFileSync(new URL('../js/solid/url.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  ok(!/localStorage|sessionStorage|indexedDB|document\.cookie|location\.|history\./.test(src), 'url.js は保存も URL の書き換えもしない（ソースに無い）');
  const vsrc = fs.readFileSync(new URL('../js/solid/view.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  ok(!/location\.hash\s*=|history\.(push|replace)State|localStorage|sessionStorage/.test(vsrc), 'view.js も URL の書き換え・保存をしない（ソースに無い）');
}

console.log(`solid_url: ${pass} OK, ${fail} NG`);
if (fail) process.exit(1);
