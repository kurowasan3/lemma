// 計算の手応え（js/drillfeel.js・js/drill.js の drillFeel。v0.67.0）の単体テスト
//   node tests/drill_feel.test.mjs
// ・記録なし・記録が少ない・練習中・手応えあり・復習どき の判定（しきい値の境目）
// ・直近 FEEL.window 回だけを見る・ヒントを開いた正解は独力に数えない・答えを見た（h=4）は不正解
// ・古い混合・実戦の記録の扱い（v0.69.0）・直近3回のうち2回の誤り・並べる順
// ・テンプレートの解法カード（req・short）と、問題ごとの指定（int.classic の cards）で数える
import { cardFeel, feelText, FEEL, FEEL_LABELS } from '../js/drillfeel.js';
import { drillFeel, makeFromTemplate, templateById, TEMPLATES } from '../js/drill.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL', msg); } };
const DAY = 86400000, NOW = Date.UTC(2026, 11, 7, 12);
// 1枚のカード 'c' だけを使う、目安 60 秒のテンプレート 'x.t' の記録を作る
const opts = { now: NOW, cardsOf: (e) => (e.d === 'x.t' ? ['c'] : e.d === 'y.t' ? ['c', 'd'] : []), secOf: (id) => (id === 'x.t' || id === 'y.t' ? 60 : null) };
const E = (k, extra = {}) => ({ d: 'x.t', s: k, t: NOW - (100 - k) * 60000, ok: 1, ms: 50000, ...extra });
const one = (log, o = opts) => cardFeel(log, o).find(f => f.card === 'c');

// ---------------------------------------------------------------- 状態
ok(cardFeel([], opts).length === 0 && cardFeel(undefined, opts).length === 0, '記録が無ければ空');
ok(one([E(1), E(2), E(3), E(4)]).status === 'few', '4回は「記録が少ない」');
ok(one([E(1), E(2), E(3), E(4), E(5)]).status === 'good', '5回すべて独力・時間内なら「手応えあり」');
{
  const f = one(Array.from({ length: 10 }, (_, k) => E(k, { ms: 60000 * 1.5 })));
  ok(f.status === 'good' && Math.abs(f.timeRatio - 1.5) < 1e-9, '時間の比 1.5 ちょうどは「手応えあり」');
  ok(one(Array.from({ length: 10 }, (_, k) => E(k, { ms: 60000 * 1.6 }))).status === 'practice', '時間の比 1.6 は「練習中」');
}
{
  // 10回のうち独力の正解 8 回（0.8 ちょうど）・ヒントを開いた 2 回（0.2 ちょうど）
  const log = Array.from({ length: 10 }, (_, k) => E(k, k < 2 ? { h: 1 } : {}));
  const f = one(log);
  ok(f.soloN === 8 && f.soloRate === 0.8 && f.hintRate === 0.2 && f.status === 'good', `独力 0.8・ヒント 0.2 ちょうどは「手応えあり」（${JSON.stringify(f)}）`);
  ok(one(Array.from({ length: 10 }, (_, k) => E(k, k < 3 ? { h: 1 } : {}))).status === 'practice', 'ヒントを開いた正解が3回（独力 0.7）は「練習中」');
}
{
  const f = one([E(1), E(2), E(3), E(4), E(5, { ok: 0, h: 4 })]);
  ok(f.soloN === 4 && f.hintRate === 0.2, '答えを見た（h=4）は独力の正解に数えない');
}
// 直近 window 回だけ：古い誤りは数えない
{
  const old = Array.from({ length: 10 }, (_, k) => E(k, { ok: 0 }));
  const recent = Array.from({ length: 10 }, (_, k) => E(20 + k));
  const f = one([...old, ...recent]);
  ok(f.n === 20 && f.w === FEEL.window && f.status === 'good', `直近${FEEL.window}回だけを見る`);
}
// 直近3回のうち2回が誤り
{
  const log = [...Array.from({ length: 10 }, (_, k) => E(k)), E(11, { ok: 0 }), E(12), E(13, { ok: 0 })];
  const f = one(log);
  ok(f.recentMiss && f.status === 'practice', '直近3回のうち2回が誤りなら「練習中」');
}
// 復習どき：手応えはあるが、最後から 14 日以上
{
  const log = Array.from({ length: 6 }, (_, k) => E(k, { t: NOW - 20 * DAY + k }));
  ok(one(log).status === 'review', '手応えがあっても 14 日以上空けば「復習どき」');
  const log2 = Array.from({ length: 6 }, (_, k) => E(k, { t: NOW - 13 * DAY + k }));
  ok(one(log2).status === 'good', '13 日なら「手応えあり」');
  ok(one(Array.from({ length: 6 }, (_, k) => E(k, { ok: 0, t: NOW - 30 * DAY + k }))).status === 'practice', '手応えが無いまま空いたら「練習中」のまま');
}
// 以前の混合（md:'C'・pk・pc）・実戦（md:'D'）の記録（v0.69.0 でモードを外した）：ふつうの1回として数え、解法の選択の誤りでは止めない
{
  const base = Array.from({ length: 6 }, (_, k) => E(k));
  const C = (k, pc) => E(10 + k, { md: 'C', pk: pc ? 'c' : 'z', pc });
  const f = one([...base, C(1, 0), C(2, 0), C(3, 0)]);
  ok(f.n === 9 && f.status === 'good' && !('pickN' in f), `古い混合の記録も数え、選択の誤りで「練習中」にしない（${f.n}・${f.status}）`);
  ok(one([...base, E(20, { md: 'D' }), E(21, { md: 'D' })]).n === 8, '古い実戦の記録も数える');
  ok(one([...base, C(1, 0)].map(e => ({ ...e, md: 'C' }))).status === 'good', 'すべて古い混合の記録でも動く');
}
// 1つの記録が複数のカードに数えられる・知らないテンプレートは数えない
{
  const fs = cardFeel([{ ...E(1), d: 'y.t' }, { ...E(2), d: 'no.such' }], opts);
  ok(fs.map(f => f.card).sort().join() === 'c,d', 'req・short の各カードに数える。知らないテンプレートは数えない');
  ok(cardFeel([{ d: 1, t: 1 }, null, { d: 'x.t' }], opts).length === 0, '形の壊れた記録は数えない');
}
// 並べる順：復習どき → 練習中 → 記録が少ない → 手応えあり
{
  const o2 = { ...opts, cardsOf: (e) => [e.d], secOf: () => 60 };
  const mk = (card, n, extra = {}) => Array.from({ length: n }, (_, k) => ({ d: card, s: k, t: NOW - (50 - k) * 60000, ok: 1, ms: 30000, ...extra }));
  const log = [...mk('good', 6), ...mk('few', 2), ...mk('practice', 6, { ok: 0 }), ...mk('review', 6).map(e => ({ ...e, t: e.t - 30 * DAY }))];
  ok(cardFeel(log, o2).map(f => f.status).join() === 'review,practice,few,good', `並べる順（${cardFeel(log, o2).map(f => f.status)}）`);
}
// 要約の文字
{
  const f = one([...Array.from({ length: 5 }, (_, k) => E(k)), E(9, { md: 'C', pk: 'c', pc: 1 })]);
  ok(feelText(f) === '独力の正解 6/6・時間 0.8倍・ヒント 0%', `要約（古い混合の記録があっても見分けは出さない）：${feelText(f)}`);
  ok(Object.keys(FEEL_LABELS).join() === 'none,few,practice,good,review', '言葉は5つ');
}

// ---------------------------------------------------------------- drill.js の drillFeel（実際のテンプレート）
{
  const p = makeFromTemplate('int.partial-fraction', 5);
  const sec = templateById('int.partial-fraction').sec;
  const log = Array.from({ length: 5 }, (_, k) => ({ d: p.id, s: 5 + k, t: NOW - k * 1000, ok: 1, ms: sec * 500 }));
  const f = drillFeel(log, NOW).find(x => x.card === 'partial-frac');
  ok(f && f.n === 5 && f.status === 'good' && Math.abs(f.timeRatio - 0.5) < 1e-9, `int.partial-fraction は partial-frac に数え、目安の秒数で時間の比を出す（${JSON.stringify(f)}）`);
  // int.classic は問題ごとのカード（cards）で数える
  const seeds = [];
  for (let s = 0; seeds.length < 2 && s < 500; s++) { const q = makeFromTemplate('int.classic', s); if (q.cards[0] === 'trig-subst') seeds.push(s); }
  const lc = seeds.map((s, k) => ({ d: 'int.classic', s, t: NOW - k, ok: 1, ms: 1000 }));
  const fc = drillFeel(lc, NOW);
  ok(seeds.length === 2 && fc.length === 1 && fc[0].card === 'trig-subst', `int.classic は問題ごとのカードに数える（${fc.map(f => f.card)}）`);
  // 解法カードの無いテンプレートは数えない
  const none = TEMPLATES.find(t => !t.tech.req.length && !t.tech.short.length);
  ok(drillFeel([{ d: none.id, s: 1, t: NOW, ok: 1, ms: 1 }], NOW).length === 0, '解法カードの無いテンプレートは数えない');
}

console.log(`drill_feel: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
