// はじめの設定（js/onboarding.js）の単体テスト（v0.71.0）
//   node tests/onboarding.test.mjs
//   回答の保存形式・未回答と未習の区別・提案の決まり・既存の利用者の判定・同期（LWW）・古い形の読み込み・ツアーの内容
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const O = await import('../js/onboarding.js');
const S = await import('../js/store.js');
const { LEVELS } = await import('../js/catalog.js');

let fail = 0, pass = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL', msg); } };
const T = 1_800_000_000_000;

// 分野は問題データの分類（content/taxonomy.json）そのものを使う（独自の分類を作らない）
const tax = JSON.parse(fs.readFileSync(path.join(root, 'content/taxonomy.json'), 'utf8'));
const taxFields = (tax.fields || []).map(f => ({ key: f.key, subject: f.subject, name: f.name }));
ok(taxFields.length >= 20, `分類の分野を読めた（${taxFields.length}）`);
const fields = O.rangeFields(taxFields);
ok(fields.length === taxFields.filter(f => f.subject !== '融合').length && !fields.some(f => f.subject === '融合'), '既習範囲の対象は融合以外の全分野');
ok(new Set(fields.map(f => f.key)).size === fields.length, '分野IDが重ならない');
const F = (k) => fields.find(f => f.key === k);

// ---------- 状態の種類
ok(O.RANGE_IDS.join() === 'none,learning,done,strong,unsure', '既習範囲は5つの状態（未回答は状態に入れない）');
ok(O.SELF_IDS.join() === 'basic,standard,applied,advanced,explore,unknown', '学力の目安は6つ（わからないを含む）');
const allText = JSON.stringify([O.RANGE_STATES, O.SELF_LEVELS, O.TOUR, O.STEP_NAMES]);
for (const bad of ['学力を判定', '実力を測定', 'あなたに最適', '遅れている', 'この水準では難しい', '偏差値', '東大', '京大', '早稲田', '慶應']) ok(!allText.includes(bad), `禁止の言葉「${bad}」を使わない`);

// ---------- 空の記録・書き込み
let ob = O.emptyOnboarding(T);
ok(ob.status === 'active' && ob.step === 'intro' && !Object.keys(ob.range).length && ob.level === null, '初めは未回答');
let sum = O.rangeSummary(ob, fields);
ok(sum.unanswered.length === fields.length && sum.none.length === 0, '未回答は「未習」に数えない');
ob = O.setRange(ob, ['I-01'], 'unsure', T + 1);
sum = O.rangeSummary(ob, fields);
ok(sum.unsure.length === 1 && sum.none.length === 0 && sum.unanswered.length === fields.length - 1, '「覚えていない」は未習と別');
ob = O.setRange(ob, ['I-01'], null, T + 2);
ok(!('I-01' in ob.range), '同じボタンで未回答に戻せる（キーを消す）');
ob = O.setRange(ob, fields.filter(f => f.subject === '数I').map(f => f.key), 'done', T + 3);
ok(fields.filter(f => f.subject === '数I').every(f => ob.range[f.key].s === 'done'), '科目ごとの一括指定');
ob = O.setRange(ob, ['I-03'], 'learning', T + 4);
ok(ob.range['I-03'].s === 'learning' && ob.range['I-01'].s === 'done', '一括のあとに個別に変えられる');
let threw = false; try { O.setRange(ob, ['I-01'], 'mastered'); } catch { threw = true; }
ok(threw, '知らない状態は書かない');
ob = O.setLevel(ob, 'standard', T + 5);
ok(ob.level.v === 'standard' && ob.level.t === T + 5, '学力の目安を保存（時刻つき）');
ob = O.setLevel(ob, null); ok(ob.level === null, '学力の目安を未回答に戻せる');

// ---------- 正規化（壊れた値・古い値・新しい版）
const n = O.normalizeOnboarding({ v: 1, status: 'weird', step: 'nowhere', range: { 'I-01': { s: 'done', t: 5 }, 'I-02': { s: 'bogus' }, 'Z-99': { s: 'none', t: 1 }, '': { s: 'done' } }, level: { v: 'genius' }, tour: { i: -3 } });
ok(n.status === 'active' && n.step === 'intro', '壊れた状態・段は初めに戻す');
ok(n.range['I-01'].s === 'done' && !n.range['I-02'] && n.range['Z-99'] && !('' in n.range), '読める回答は残し（今の分類に無い分野も）、壊れた回答だけ捨てる');
ok(n.level === null && n.tour.i === 0, '知らない目安・負の位置は捨てる');
ok(O.normalizeOnboarding(null) === null && O.normalizeOnboarding([1]) === null, '記録が無ければ null');
const newer = O.normalizeOnboarding({ v: 9, status: 'done', x: 1 });
ok(newer.newer && newer.x === 1 && newer.status === 'done', '新しい版の値は形を変えずに残す');
ok(!O.shouldAutoOpen({ log: [], onboarding: { v: 9, status: 'active' } }), '新しい版の値では自動で開かない');

// ---------- 提案
const cnt = () => 10;
let sg = O.suggestStart(O.emptyOnboarding(), fields, cnt);
ok(sg.field === null && sg.levels.join() === '0,1,2' && sg.basis === 'nothing', '回答なし：分野を混ぜて 基礎〜入試基礎');
ok(sg.reasons.some(r => r.includes('いつでも変えられ')), '提案は目安で、あとから変えられると書く');
let o2 = O.setRange(O.emptyOnboarding(), ['A-05'], 'learning');
o2 = O.setRange(o2, ['I-01', 'I-02'], 'done');
o2 = O.setLevel(o2, 'applied');
sg = O.suggestStart(o2, fields, cnt);
ok(sg.field === 'A-05' && sg.basis === 'learning', '学習中の分野があれば、そこから');
ok(Math.max(...sg.levels) <= 2, `学習中の分野は目安より1段やさしく（${sg.levels}）`);
let o3 = O.setLevel(O.setRange(O.emptyOnboarding(), ['II-08'], 'done'), 'advanced');
sg = O.suggestStart(o3, fields, cnt);
ok(sg.field === 'II-08' && sg.levels.join() === '3,4', `学習済み＋発展：入試標準・入試発展（${sg.levels}）`);
let o4 = O.setRange(O.emptyOnboarding(), ['I-01'], 'none');
sg = O.suggestStart(O.setLevel(o4, 'explore'), fields, cnt);
ok(sg.field === 'I-01' && sg.levels.join() === '0,1' && sg.basis === 'none', '未習だけ：最初の分野を基礎から（目安が高くても、未習の分野で難しくしない）');
ok(sg.reasons.some(r => r.includes('数学探究')), '数学探究を選んだら、数学探究の問題があることを書く');
let o5 = O.setRange(O.emptyOnboarding(), ['III-16'], 'strong');
sg = O.suggestStart(O.setLevel(o5, 'standard'), fields, cnt);
ok(sg.field === 'III-16' && Math.min(...sg.levels) >= 2, `得意：1段難しい問題（${sg.levels}）`);
sg = O.suggestStart(O.setLevel(O.setRange(O.emptyOnboarding(), ['I-01'], 'unsure'), 'unknown'), fields, cnt);
ok(sg.field === null && sg.reasons.some(r => r.includes('判断できない')) && sg.reasons.some(r => r.includes('「わからない」')), '判断できない・わからない：分野を混ぜ、理由を書く');
for (const lv of ['basic', 'standard', 'applied', 'advanced', 'explore', 'unknown', null]) for (const st of [...O.RANGE_IDS, null]) {
  const o = O.setLevel(st ? O.setRange(O.emptyOnboarding(), ['B-13'], st) : O.emptyOnboarding(), lv);
  const s = O.suggestStart(o, fields, cnt);
  ok(s.levels.length && s.levels.every(x => x in LEVELS), `提案の難易度は 0〜5（${lv}・${st}）`);
}
// 出せる問題が無いときは広げる
sg = O.suggestStart(o3, fields, (k, lv) => (k === 'II-08' && lv.length === 6 ? 3 : 0));
ok(sg.field === 'II-08' && sg.levels.length === 6, '難易度を広げて問題を出せるようにする');
sg = O.suggestStart(o3, fields, (k) => (k === null ? 5 : 0));
ok(sg.field === null, 'その分野に問題が無ければ分野を混ぜる');

// ---------- 既存の利用者には自動で出さない
const fresh = S.freshState();
ok(O.isNewUser(fresh) && O.shouldAutoOpen(fresh), '何も無い：新しい利用者');
ok(!O.shouldAutoOpen({ ...fresh, log: [{ p: 'I-EXP-001', t: 1, r: 1 }] }), '記録がある：出さない');
ok(!O.shouldAutoOpen({ ...fresh, problems: { 'I-EXP-001': {} } }), '問題の記録がある：出さない');
ok(!O.shouldAutoOpen({ ...fresh, bookmarks: { 'I-EXP-001': 1 } }), 'ブックマークがある：出さない');
ok(!O.shouldAutoOpen({ ...fresh, drill: { log: [{ d: 'x', s: 1, t: 1, ok: 1 }] } }), '計算の記録がある：出さない');
ok(!O.shouldAutoOpen({ ...fresh, settingsAt: 5 }), '設定を変えたことがある：出さない');
ok(!O.shouldAutoOpen({ ...fresh, graphExprs: ['x'] }), 'グラフを使った：出さない');
ok(!O.shouldAutoOpen(fresh, { loggedIn: true }), 'ログインしている：出さない（同期で記録が来る前に出さない）');
ok(!O.shouldAutoOpen(fresh, { hasSession: true }), '中断中の演習がある：出さない');
ok(O.shouldAutoOpen({ ...fresh, onboarding: { ...O.emptyOnboarding(), step: 'level' } }), '途中で閉じた新しい利用者：続きから出す');
ok(!O.shouldAutoOpen({ ...fresh, log: [{ p: 'x', t: 1 }], onboarding: O.emptyOnboarding() }), '途中のまま問題を解き始めた：自動では出さない');
ok(!O.shouldAutoOpen({ ...fresh, onboarding: O.dismiss(O.emptyOnboarding()) }), 'やめた：出さない');
ok(!O.shouldAutoOpen({ ...fresh, onboarding: O.finish(O.emptyOnboarding()) }), '完了：出さない');
ok(O.dismiss(O.finish(O.emptyOnboarding())).status === 'done', '完了のあとにやめても完了のまま');
const rs = O.restart(O.setLevel(O.finish(O.emptyOnboarding()), 'basic'));
ok(rs.status === 'active' && rs.step === 'intro' && rs.level.v === 'basic', '最初から：回答は残して初めの段へ');

// ---------- 保存・同期：学習記録に触れない。設定と同じく新しい方を使う（LWW）
ok(S.LWW_KEYS.includes('onboarding'), 'onboarding は設定と同じ合わせ方');
const base = { ...S.freshState(), log: [{ p: 'I-EXP-001', t: 10, r: 1 }], problems: { 'I-EXP-001': { last: 10 } } };
const L = { ...base, settingsAt: 100, onboarding: O.setLevel(O.emptyOnboarding(), 'basic') };
const R = { ...base, settingsAt: 200, onboarding: O.setLevel(O.emptyOnboarding(), 'advanced') };
const m = S.mergeState(L, R);
ok(m.onboarding.level.v === 'advanced', '新しい方の回答を使う');
const m0 = S.mergeState({ ...base, settingsAt: 100 }, { ...base, settingsAt: 200 });
ok(['log', 'problems', 'pstat', 'cards', 'bookmarks'].every(k => JSON.stringify(m[k]) === JSON.stringify(m0[k])), '回答があっても、合わせた学習記録は回答がないときと同じ');
const m2 = S.mergeState({ ...base, settingsAt: 300 }, R);
ok(!('onboarding' in m2), '新しい方に無ければ持ち込まない（古い端末の設定で消えない版の規則どおり）');
// 点検：onboarding があっても記録は壊れていない扱い
const a = S.audit({ ...base, onboarding: L.onboarding });
ok(!a.errors.some(e => (e.path || []).includes('onboarding')), '点検で onboarding をエラーにしない');
// 書き込み関数は学習記録のキーを作らない
const before = JSON.stringify(base);
const st = { ...base };
st.onboarding = O.setRange(O.emptyOnboarding(), ['I-01'], 'strong');
ok(JSON.stringify({ ...st, onboarding: undefined }) === JSON.stringify({ ...JSON.parse(before), onboarding: undefined }), '回答は onboarding だけに入る');

// ---------- 案内（ツアー）：ある機能だけ
const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
for (const t of O.TOUR) {
  ok(['#today', '#map', '#graph', '#drill', '#settings'].includes(t.hash), `案内の画面 ${t.hash} はある`);
  if (t.sel && t.sel.startsWith('#') && !t.sel.includes(' ')) ok(app.includes(`id="${t.sel.slice(1)}"`), `案内の部品 ${t.sel} は app.js にある`);
}
ok(!/PDF|印刷|書き出して印刷/.test(JSON.stringify(O.TOUR)), '案内に PDF・印刷（アプリに無い機能）を書かない');
ok(O.TOUR.length >= 8 && O.TOUR.every(t => t.title && t.text.length > 20), '案内は8画面以上・説明つき');

console.log(`onboarding: ${pass} 件 OK${fail ? `、${fail} 件 失敗` : ''}`);
process.exit(fail ? 1 : 0);
