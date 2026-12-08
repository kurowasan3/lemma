// 計算トレーニングの解答の記録 state.drill.log（v0.60.0）の単体テスト
//   node tests/drill_log.test.mjs
// ・記録を足す・上限で古いものから捨てる
// ・端末どうしの合わせ方（mergeState）：和集合・上限・どちらから合わせても同じ・何度合わせても同じ・壊れた記録を捨てる
// ・消した印 resetAt：どちら側にあっても、印より前の記録を持ち込まない
// ・旧版（v0.59.0 まで）の端末との同期：旧版が古い記録で上書きしても、新しい版の端末が次の同期で戻す／
//   旧版が消した記録を持ち込んでも、新しい版の合わせ方で消える
// ・点検（audit）と修復（repair）・容量
import { mergeState, addDrillLog, mergeDrillLog, DRILL_LOG_MAX, audit, repair, freshState } from '../js/store.js';
import { TEMPLATES, makeFromTemplate } from '../js/drill.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL', msg); } };
const clone = (x) => JSON.parse(JSON.stringify(x));
const T0 = Date.UTC(2026, 11, 6, 12);
const ids = TEMPLATES.map(t => t.id);
const E = (k, extra = {}) => ({ d: ids[k % ids.length], s: (k * 2654435761) >>> 0, t: T0 + k * 1000, ok: k % 3 ? 1 : 0, ms: 20000 + k, ...extra });
const keysOf = (log) => (log || []).map(e => `${e.d}|${e.t}`).join(',');
const withDrill = (log, more = {}) => { const s = freshState(); s.drill = { size: 10, best: {}, ...(log ? { log } : {}) }; return Object.assign(s, more); };

// 旧版（v0.59.0）の合わせ方：drill だけ「手元が優先」（{...相手, ...手元, best}）。dropBefore は drill.log を消さない
function oldMerge(L, R) {
  const out = mergeState(clone(L), clone(R));
  if (L.drill || R.drill) {
    const dl = L.drill || {}, dr = R.drill || {};
    const best = { ...(dr.best || {}) };
    for (const [k, v] of Object.entries(dl.best || {})) { const o = best[k]; if (!o || v.ok / v.n > o.ok / o.n || (v.ok / v.n === o.ok / o.n && v.ms <= o.ms)) best[k] = v; }
    out.drill = clone({ ...dr, ...dl, best });
  }
  return out;
}

// ---------------------------------------------------------------- 足す・上限
{
  const d = { size: 10, best: {} };
  addDrillLog(d, E(1));
  ok(Array.isArray(d.log) && d.log.length === 1 && d.log[0].d === ids[1], 'log が無ければ作って足す');
  for (let k = 2; k <= DRILL_LOG_MAX + 50; k++) addDrillLog(d, E(k));
  ok(d.log.length === DRILL_LOG_MAX, `上限 ${DRILL_LOG_MAX} 件で止まる（${d.log.length}）`);
  ok(d.log[0].t === E(51).t && d.log.at(-1).t === E(DRILL_LOG_MAX + 50).t, '古いものから捨て、新しいものを残す');
  ok(d.log.every((e, i) => !i || d.log[i - 1].t <= e.t), '時刻順');
  const size = JSON.stringify(d.log).length;
  ok(size < 90000, `上限まで入れても 90KB 未満（${size} 文字）`);
  console.log(`  drill.log ${DRILL_LOG_MAX} 件の大きさ：${(size / 1024).toFixed(1)} KB`);
}

// ---------------------------------------------------------------- 記録から問題を作り直せる
{
  const p = makeFromTemplate('int.x-exp-definite', 123456789);
  const d = { size: 10, best: {} };
  addDrillLog(d, { d: p.id, s: p.seed, t: T0, ok: 1, ms: 30000 });
  const r = makeFromTemplate(d.log[0].d, d.log[0].s);
  ok(r.q === p.q && r.ans === p.ans, '記録の d・s から同じ問題を作り直せる');
}

// ---------------------------------------------------------------- 合わせ方
{
  const A = withDrill([E(1), E(2), E(4)]), B = withDrill([E(2), E(3), E(5)]);
  const AB = mergeState(clone(A), clone(B)), BA = mergeState(clone(B), clone(A));
  ok(keysOf(AB.drill.log) === keysOf([E(1), E(2), E(3), E(4), E(5)]), '和集合・時刻順');
  ok(keysOf(AB.drill.log) === keysOf(BA.drill.log), 'どちらから合わせても同じ');
  ok(keysOf(mergeState(clone(AB), clone(B)).drill.log) === keysOf(AB.drill.log), '何度合わせても同じ');
  // 同じ (d, t)：項目の多い方
  const C = withDrill([E(7)]), D = withDrill([E(7, { f: 1 })]);
  ok(mergeState(clone(C), clone(D)).drill.log[0].f === 1 && mergeState(clone(D), clone(C)).drill.log[0].f === 1, '同じ記録は項目の多い方');
  // 片方にしか log が無い・どちらにも無い
  ok(keysOf(mergeState(withDrill(null), clone(B)).drill.log) === keysOf(B.drill.log), '手元に log が無ければ相手の log');
  ok(keysOf(mergeState(clone(B), withDrill(null)).drill.log) === keysOf(B.drill.log), '相手に log が無ければ手元の log');
  const none = mergeState(withDrill(null), withDrill(null));
  ok(none.drill && !('log' in none.drill), 'どちらにも log が無ければ log を作らない');
  ok(!('drill' in mergeState(freshState(), freshState())), 'どちらにも drill が無ければ drill を作らない');
  // 自己ベストの合わせ方は今までどおり
  const P = withDrill([E(1)]), Q = withDrill([E(2)]);
  P.drill.best = { diff: { ok: 9, n: 10, ms: 1 } }; Q.drill.best = { diff: { ok: 10, n: 10, ms: 9 }, lim: { ok: 1, n: 5, ms: 1 } };
  const PQ = mergeState(clone(P), clone(Q));
  ok(PQ.drill.best.diff.ok === 10 && PQ.drill.best.lim && PQ.drill.log.length === 2, '自己ベストは今までどおり、記録は和集合');
  // 上限
  const big1 = withDrill(Array.from({ length: 800 }, (_, k) => E(2 * k))), big2 = withDrill(Array.from({ length: 800 }, (_, k) => E(2 * k + 1)));
  const big = mergeState(clone(big1), clone(big2)).drill.log;
  ok(big.length === DRILL_LOG_MAX && big.at(-1).t === E(1599).t && big[0].t === E(600).t, '合わせても上限まで（新しい方を残す）');
  // 壊れた記録は捨てる（ID・時刻の無いもの）
  const bad = withDrill([E(1), { d: '', t: T0 }, { t: T0 + 5 }, { d: 'diff.tan' }, null, 'x', E(2)]);
  ok(keysOf(mergeState(clone(bad), withDrill([])).drill.log) === keysOf([E(1), E(2)]), 'ID・時刻の無い記録は合わせるときに捨てる');
  ok(mergeDrillLog('not array', undefined).length === 0, '配列でなければ空');
}

// ---------------------------------------------------------------- 消した印 resetAt
{
  const R0 = E(10).t;   // E(0)〜E(9) は消した印より前
  const L = withDrill([E(3), E(11)], { resetAt: R0 }), R = withDrill([E(1), E(2), E(12)]);
  const m = mergeState(clone(L), clone(R));
  ok(keysOf(m.drill.log) === keysOf([E(11), E(12)]), '印の古い側からは、印より前の記録を持ち込まない');
  // 同じ印をもつ両側に、印より前の記録が残っていても（旧版が持ち込んだ）入れない
  const L2 = withDrill([E(11)], { resetAt: R0 }), R2 = withDrill([E(1), E(12)], { resetAt: R0 });
  ok(keysOf(mergeState(clone(L2), clone(R2)).drill.log) === keysOf([E(11), E(12)]), '同じ印でも、印より前の記録は入れない');
  ok(Object.keys(mergeState(clone(L2), clone(R2)).drill.best).length === 0, '自己ベストは今までどおり');
}

// ---------------------------------------------------------------- 旧版の端末との同期
// 端末 B（新しい版）・端末 A（旧版 v0.59.0）・サーバー S。同期＝手元とサーバーを合わせて、手元とサーバーの両方をその結果にする
{
  let S = freshState(), A = freshState(), B = freshState();
  const syncNew = () => { const m = mergeState(clone(B), clone(S)); B = m; S = clone(m); };
  const syncOld = () => { const m = oldMerge(A, S); A = m; S = clone(m); };
  B.drill = { size: 10, best: {} };
  for (let k = 1; k <= 5; k++) addDrillLog(B.drill, E(k));
  syncNew(); syncOld();
  ok(keysOf(A.drill.log) === keysOf([1, 2, 3, 4, 5].map(k => E(k))), '旧版の端末も記録をそのまま持つ（消さない）');
  for (let k = 6; k <= 8; k++) addDrillLog(B.drill, E(k));
  syncNew();
  ok(S.drill.log.length === 8, 'サーバーに 8 件');
  syncOld();
  ok(S.drill.log.length === 5, '〔旧版の弱点〕旧版の端末が古い 5 件で上書きする（設計書 12.2 の想定どおり）');
  syncNew();
  ok(keysOf(S.drill.log) === keysOf([1, 2, 3, 4, 5, 6, 7, 8].map(k => E(k))), '新しい版の端末が次に同期すると 8 件に戻る');
  syncOld();
  ok(S.drill.log.length === 5, '〔旧版の弱点〕旧版が同期するたびに 5 件に戻されるが…');
  syncNew();
  ok(S.drill.log.length === 8 && B.drill.log.length === 8, '…新しい版の端末の手元には 8 件が残り、同期のたびに戻る');

  // 消した記録がよみがえらない：B が「すべて消す」（resetAt）→ 旧版 A は消した印を受け取っても drill.log を消さない
  const R0 = E(100).t;
  B = freshState(); B.resetAt = R0;
  S = clone(B);   // B が消してサーバーを置き換えた
  syncOld();
  ok(S.resetAt === R0 && S.drill && S.drill.log && S.drill.log.length === 5, '〔旧版の弱点〕旧版の端末が消した記録をサーバーに戻す');
  syncNew();
  ok(!S.drill.log || S.drill.log.length === 0, '新しい版の合わせ方で、印より前の記録は消える（よみがえらない）');
  addDrillLog((B.drill = B.drill || { size: 10, best: {} }), E(101));
  syncNew(); syncOld(); syncNew();
  ok(keysOf(S.drill.log) === keysOf([E(101)]), '消したあとの記録だけが残る');
}

// ---------------------------------------------------------------- 点検と修復
{
  const st = withDrill([E(2), E(1), E(1), { d: 'no.such', s: 1, t: T0 + 3, ok: 1, ms: 1 }, { d: ids[0], s: 1.5, t: T0 + 4, ok: 2, ms: -1 }, { t: 5 }]);
  // ヒントの段数（v0.62.0）：1〜4 の整数、4（答えを見た）は不正解
  const hint = withDrill([E(1, { h: 2 }), E(2, { h: 4, ok: 0 })]);
  ok(!audit(hint, { drillIds: new Set(ids), now: T0 + 1e7 }).warnings.some(w => w.code === 'drill_log_bad_value'), 'ヒントの段数 1〜4 は正しい値');
  for (const bad of [{ h: 0 }, { h: 5 }, { h: 1.5 }, { h: '2' }, { h: 4, ok: 1 }])
    ok(audit(withDrill([E(1, bad)]), { drillIds: new Set(ids), now: T0 + 1e7 }).warnings.some(w => w.code === 'drill_log_bad_value'), `ヒントの段数の誤り ${JSON.stringify(bad)}`);
  ok(mergeState(withDrill([E(1)]), withDrill([E(1, { h: 2 })])).drill.log[0].h === 2, '合わせると、ヒントの段数のある方（項目の多い方）が残る');
  // モード（v0.65.0）：集中練習は md:'B'。それ以外の値は誤り
  ok(!audit(withDrill([E(1, { md: 'B' })]), { drillIds: new Set(ids), now: T0 + 1e7 }).warnings.some(w => w.code === 'drill_log_bad_value'), "md:'B' は正しい値");
  // 混合 C の選択（v0.66.0）：pk（カードID）と pc（1|0）は md:'C' のときだけ。
  //   v0.69.0 で混合・実戦のモードは外したが、以前の記録（md:'C'・'D'）は正しい値として受け付け続ける
  ok(!audit(withDrill([E(1, { md: 'C', pk: 'parts', pc: 1 }), E(2, { md: 'D' })]), { drillIds: new Set(ids), now: T0 + 1e7 }).warnings.some(w => w.code === 'drill_log_bad_value'), "md:'C' の pk・pc と md:'D' は正しい値");
  for (const bad of [{ md: 'C', pk: 'parts' }, { md: 'C', pc: 1 }, { md: 'A', pk: 'parts', pc: 1 }, { pk: 'parts', pc: 1 }, { md: 'C', pk: '', pc: 0 }, { md: 'C', pk: 'parts', pc: 2 }])
    ok(audit(withDrill([E(1, bad)]), { drillIds: new Set(ids), now: T0 + 1e7 }).warnings.some(w => w.code === 'drill_log_bad_value'), `混合の選択の誤り ${JSON.stringify(bad)}`);
  for (const bad of [{ md: 'A' }, { md: 'b' }, { md: 1 }])
    ok(audit(withDrill([E(1, bad)]), { drillIds: new Set(ids), now: T0 + 1e7 }).warnings.some(w => w.code === 'drill_log_bad_value'), `モードの誤り ${JSON.stringify(bad)}`);
  const rep = audit(st, { drillIds: new Set(ids), now: T0 + 1e7 });
  const c = [...rep.errors, ...rep.warnings].map(x => x.code);
  for (const code of ['drill_log_unusable', 'drill_log_bad_value', 'drill_log_unknown_template', 'drill_log_duplicate', 'drill_log_unsorted'])
    ok(c.includes(code), `点検：${code}`);
  ok(!rep.errors.length, '計算の記録の不備は警告（エラーにしない）');
  ok(rep.stats.drillLog === 6, '点検の集計に件数');
  const fixed = repair(st).state;
  ok(fixed.drill.log.length === 4 && fixed.drill.log.every((e, i) => !i || fixed.drill.log[i - 1].t <= e.t), '修復：使えない記録を除き、重複をまとめ、時刻順');
  const rep2 = audit(fixed, { drillIds: new Set(ids), now: T0 + 1e7 });
  ok(!rep2.warnings.some(w => ['drill_log_unusable', 'drill_log_duplicate', 'drill_log_unsorted'].includes(w.code)), '修復のあとは自動で直す警告が残らない');
  const badShape = withDrill(null); badShape.drill.log = {};
  ok(audit(badShape, {}).errors.some(e => e.code === 'drill_log_invalid'), 'drill.log が配列でなければエラー');
  const over = withDrill(Array.from({ length: DRILL_LOG_MAX + 3 }, (_, k) => E(k)));
  ok(audit(over, {}).warnings.some(w => w.code === 'drill_log_over') && repair(over).state.drill.log.length === DRILL_LOG_MAX, '上限を超えていれば警告し、修復で切り詰める');
  ok(!audit(freshState(), {}).warnings.some(w => w.code.startsWith('drill')), '計算の記録が無ければ何も言わない');
}

console.log(`drill_log: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
