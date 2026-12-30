// Service Worker の activate：古い Lemma のキャッシュだけを消し，同じオリジンの別アプリのキャッシュは残す（v0.70.17）
//   node tests/sw_activate.test.mjs
// GitHub Pages では FARADAYA・butsuriba なども同じオリジン（https://kurowasan3.github.io/）にあり，CacheStorage を共有している。
// 本物の sw.js を偽の self・caches の中で動かし，activate のあとに残ったキャッシュの名前を確かめる。
import fs from 'fs';
import vm from 'vm';

let fail = 0, pass = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL', msg); } };

const src = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const VERSION = (src.match(/^const VERSION = '([^']+)';/m) || [])[1];
ok(/^lemma-v/.test(VERSION || ''), `sw.js の VERSION が lemma-v で始まる（${VERSION}）`);

// names のキャッシュがある端末で activate を動かし，残った名前を返す
async function activate(names) {
  const store = new Set(names), handlers = {};
  let claimed = false;
  const caches = { keys: async () => [...store], delete: async (k) => store.delete(k) };
  const self = { addEventListener: (type, fn) => { handlers[type] = fn; }, clients: { claim: async () => { claimed = true; } } };
  vm.runInNewContext(src, { self, caches, URL, Request, Response, location: { origin: 'https://kurowasan3.github.io' } });
  let done = null;
  handlers.activate({ waitUntil: (p) => { done = p; } });
  await done;
  return { left: [...store], claimed };
}

const old = ['lemma-v0.6.0', 'lemma-v0.31.0', 'lemma-v0.70.15'];
const current = [VERSION, 'lemma-chunks', 'lemma-data-abc123'];
const others = ['faradaya-v0.1.15', 'butsuriba-v1', 'spinoza-v1', 'other-app', 'not-lemma-v1'];
const { left, claimed } = await activate([...old, ...current, ...others]);
for (const k of old) ok(!left.includes(k), `古い Lemma のキャッシュ ${k} を消す`);
for (const k of current) ok(left.includes(k), `いまの Lemma のキャッシュ ${k} を残す`);
for (const k of others) ok(left.includes(k), `別アプリのキャッシュ ${k} を残す`);
ok(claimed, '消したあとに clients.claim() を呼ぶ');

console.log(`sw_activate: ${pass} 件 OK / ${fail} 件 NG`);
process.exitCode = fail ? 1 : 0;
