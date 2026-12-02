// U1（S2a 実装計画 v3 §7.4）：三角関数の固定の表（js/solid/geom.js の SIN_TABLE、sin 0°〜90° の 91 個）の各値が、
// 真の値 sin(k°) を IEEE 754 binary64 の「最も近い偶数への丸め」で丸めた値であることを、Math.sin・Math.PI・浮動小数の計算を使わずに確かめる。
//   node tests/solid_u1.mjs            合否だけ
//   node tests/solid_u1.mjs --table    k ごとの精度・項数・区間の幅・余白を表で出す
// 方法：
//   ・k = 0・30・90 は定理（sin 0 = 0、sin 30° = 1/2、sin 90° = 1）で厳密に決まる。表の値がビットで 0・0.5・1 であることを確かめる（閾値は使わない）
//   ・残り 88 個：真の値は無理数（ニーブンの定理：整数の度で sin が有理数になるのは 0・±1/2・±1 だけ）なので、丸めの境目（隣り合う
//     2つの倍精度の中点＝有理数）とは一致しない。真の値を必ず含む区間を、丸めの区間 [(c⁻+c)/2, (c+c⁺)/2] の内側に収めれば合格
//   ・区間：2進の固定小数点（W ビット）で、下端は切り捨て・上端は切り上げ（tests/solid_oracle.mjs）。π はマチンの公式の交代級数、
//     sin はテイラー級数（0 < x < 2 で項の大きさが単調に減る交代級数）で、打ち切りの誤差も区間に含める
//   ・中点に触れたら（端を含む場合も）決着しないとして W を倍にしてやり直す。W = 4096 まで決着しなければ失敗。区間が丸めの区間の外なら表の誤りで失敗
//   ・表が 0 ≤ c ≤ 1 で、k について単調に増えること（真の sin は狭義単調なので、正しく丸めた値は単調非減少）
// 独立性：表を作った方法（tools/solid_sin_table.py の mpmath）・Math.sin・geom.js の計算とコードを共有しない。geom.js からは表の値（データ）だけを読む。
import { SIN_TABLE } from '../js/solid/geom.js';
import { Q, fromFloat, bitsNeighbor, bitsOf, sinDegInterval, fixQ } from './solid_oracle.mjs';

const showTable = process.argv.includes('--table');
const t0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const rows = [];

ok(SIN_TABLE.length === 91, `表は 91 個（${SIN_TABLE.length}）`);
// 厳密な値の3つ：ビットで照合
ok(bitsOf(SIN_TABLE[0]) === bitsOf(0), 'sin 0° はビットで +0');
ok(bitsOf(SIN_TABLE[30]) === bitsOf(0.5), 'sin 30° はビットで 0.5');
ok(bitsOf(SIN_TABLE[90]) === bitsOf(1), 'sin 90° はビットで 1');

// 1つの値 c が sin(k°) を正しく丸めた値か。{ ok:true, … } / { ok:false, wrong|undecided }
function checkEntry(k, c) {
  const cq = fromFloat(c), lo = fromFloat(bitsNeighbor(c, -1)), hi = fromFloat(bitsNeighbor(c, 1));
  const midLo = lo.add(cq).div(2n), midHi = cq.add(hi).div(2n), ulp = hi.sub(cq);
  for (let W = 64; W <= 4096; W *= 2) {
    const iv = sinDegInterval(k, W), L = fixQ(iv.lo, W), H = fixQ(iv.hi, W);
    // 区間が丸めの区間の外（中点に触れる場合を除く）：表の値が誤り
    if (H.cmp(midLo) < 0 || L.cmp(midHi) > 0) return { ok: false, wrong: true, k, W, terms: iv.terms };
    // 内側（中点に触れない）：合格
    if (midLo.cmp(L) < 0 && H.cmp(midHi) < 0) {
      const mL = L.sub(midLo), mH = midHi.sub(H);
      return { ok: true, k, W, terms: iv.terms, width: H.sub(L), margin: mL.cmp(mH) < 0 ? mL : mH, ulp };
    }
  }
  return { ok: false, undecided: true, k };
}
for (let k = 1; k < 90; k++) {
  if (k === 30) continue;
  const r = checkEntry(k, SIN_TABLE[k]);
  ok(r.ok, r.wrong ? `sin ${k}°：表の値 ${SIN_TABLE[k]} は正しく丸めた値でない（W=${r.W}）` : `sin ${k}°：W = 4096 まで決着しない`);
  if (r.ok) rows.push(r);
}
// 検査の検査：表の値を1ビットずらすと「正しく丸めた値でない」になること（k = 1・17・45・52・89、上と下の両方）
for (const k of [1, 17, 45, 52, 89]) for (const dlt of [-1, 1]) {
  const r = checkEntry(k, bitsNeighbor(SIN_TABLE[k], dlt));
  ok(!r.ok && r.wrong, `検査の検査：sin ${k}° を ${dlt > 0 ? '+' : '−'}1 ビットずらした値を誤りと判定する`);
}
// 範囲と単調性
ok(SIN_TABLE.every(c => c >= 0 && c <= 1), '表は 0 ≤ c ≤ 1');
let mono = true; for (let k = 1; k < 91; k++) if (!(fromFloat(SIN_TABLE[k]).cmp(fromFloat(SIN_TABLE[k - 1])) > 0)) mono = false;
ok(mono, '表は k について狭義に増える（正しく丸めた値は単調非減少。隣どうしが同じ値になる k も無い）');

const log2q = (q) => { const n = q.n.toString(2).length, d = q.d.toString(2).length; return n - d; };   // おおよその log2（±1）
if (showTable) {
  console.log('k\tW\t項数\t区間の幅（log2）\t余白（ulp に対する log2）');
  for (const r of rows) console.log(`${r.k}\t${r.W}\t${r.terms}\t${log2q(r.width)}\t${log2q(r.margin.div(r.ulp))}`);
}
const Ws = rows.map(r => r.W), minMargin = rows.reduce((m, r) => { const x = r.margin.div(r.ulp); return !m || x.cmp(m.x) < 0 ? { k: r.k, x } : m; }, null);
console.log(`U1：88 個を区間で決着（使った W：${[...new Set(Ws)].sort((a, b) => a - b).join('・')} ビット）、厳密な値 3 個をビットで照合。` +
  `丸めの境目までの余白の最小は k=${minMargin.k} で ulp の 2^${log2q(minMargin.x)} 程度。${((Date.now() - t0) / 1000).toFixed(2)} 秒`);
console.log(`U1（三角関数の固定の表の独立検証）：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
