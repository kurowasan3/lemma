// 弱点補強の問題集（印刷・PDF）の問題選び（js/records.js の pickWeakPrint）
import { readFileSync } from 'node:fs';
import { pickWeakPrint, latestByProblem, WEAK_PRINT_SIZE } from '../js/records.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// 1. 小さな例
const E = [
  { id: 'a1', f: 'A', lv: 4, kind: 'bank', ep: 2 }, { id: 'a2', f: 'A', lv: 3, kind: 'bank', ep: 2 },
  { id: 'a3', f: 'A', lv: 3, kind: 'bank', ep: 2 }, { id: 'a9', f: 'A', lv: 3, kind: 'bank' },        // ep なし：入れない
  { id: 'b1', f: 'B', lv: 4, kind: 'bank', ep: 2 }, { id: 'b2', f: 'B', lv: 5, kind: 'bank', ep: 2 },
  { id: 'c1', f: 'C', lv: 3, kind: 'builtin', ep: 2 },                                              // 内蔵：入れない
];
const log = [{ p: 'a1', t: 1, g: 1 }, { p: 'a3', t: 2, g: 3 }, { p: 'a3', t: 3, g: 4 }, { p: 'b1', t: 4, g: 2 }];
const r = pickWeakPrint(E, [{ key: 'A', score: 0.2 }, { key: 'B', score: 0.4 }], latestByProblem(log), 3);
ok(r.eligible === 5, `入れてよい問題は ep のある bank だけ（${r.eligible}）`);
ok(r.items.map(x => x.e.id).join() === 'a1,a2,b1', `苦手な分野から・完答できなかった問題が先・完答は除く・足りなければ次の分野（${r.items.map(x => x.e.id)}）`);
ok(r.items[0].retry === true && r.items[1].retry === false, '解き直しかどうかの印');
ok(r.fields.map(f => f.key + f.n).join() === 'A2,B1', `使った分野と問題の数（${r.fields.map(f => f.key + f.n)}）`);
ok(pickWeakPrint(E, [], new Map()).items.length === 0, '苦手の判定が無ければ空');
ok(pickWeakPrint(E, [{ key: 'Z', score: 0 }], new Map()).items.length === 0, '入れてよい問題の無い分野だけなら空');

// 記録の結果は sg を優先する（g が 3 でも sg が part なら解き直しに入れる。g が 1 でも sg が full なら除く）
const L2 = latestByProblem([{ p: 'a1', t: 1, g: 4, sg: 'part' }, { p: 'a2', t: 2, g: 1, sg: 'full' }]);
const r2 = pickWeakPrint(E, [{ key: 'A', score: 0.1 }], L2, 10);
ok(r2.items.map(x => x.e.id).join() === 'a1,a3', `sg を優先（${r2.items.map(x => x.e.id)}）`);
ok(pickWeakPrint(E, [{ key: 'A', score: 0.1 }, { key: 'B', score: 0.2 }], new Map(), 1).items.length === 1, 'size を守る');
ok(pickWeakPrint(null, null, undefined).items.length === 0, '入力が無くても落ちない');

// 2. 実データ：入れてよいのは類題化した121問、重複なし、size を超えない
const idx = JSON.parse(readFileSync(new URL('../data/index.json', import.meta.url)));
const all = idx.problems.map(e => ({ ...e, kind: 'bank' }));
const ranked = idx.fields.map((f, i) => ({ key: f.key, score: i / 100 }));
const big = pickWeakPrint(all, ranked, new Map());
ok(big.eligible === all.filter(e => e.ep).length && big.eligible > 0, `実データの入れてよい問題 ${big.eligible}問`);
ok(big.items.length === WEAK_PRINT_SIZE, `既定の ${WEAK_PRINT_SIZE}問`);
ok(new Set(big.items.map(x => x.e.id)).size === big.items.length, '重複なし');
ok(big.items.every(x => x.e.ep), 'すべて類題化した問題');

console.log(`weakprint: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
