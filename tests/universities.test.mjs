// 志望大学の傾向データ（下書き。docs/drafts/universities-2026-12.json）の点検
//   - 分野のキー・解法カードの ID・難易度が、Lemma のデータに実在する
//   - 20 分野すべてに 0〜3 の重みがある・出典が1つ以上ある・未確認の事項を書く欄がある
//   - 重み 2 以上の分野 × 難易度の帯に入る問題が、PDF 1冊を作れるだけある
// 運営者の確認は 2026-12-25 に済んだ。大学名は画面・PDF に出さない（display の方針）
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)));

const idx = read('data/index.json');
const tech = read('data/techniques.json');
const draft = read('docs/drafts/universities-2026-12.json');
const FIELDS = idx.fields.map(f => f.key);
const TECH = new Set(tech.techniques.map(t => t.id));
const MIN_PROBLEMS = 40;   // PDF 1冊（20問前後）を2冊以上作れる目安

ok(draft.status === 'reviewed', '運営者の確認済み status: "reviewed"');
ok(/大学名は.*出さない/.test(draft.display || ''), '大学名を出さない方針が書いてある');
ok(Array.isArray(draft.universities) && draft.universities.length === 10, `10校（${draft.universities?.length}）`);
const ids = new Set();
for (const u of draft.universities || []) {
  const tag = u.id || '?';
  ok(u.id && !ids.has(u.id), `${tag}: ID が一意`); ids.add(u.id);
  ok(u.name && u.track, `${tag}: 名前と系統`);
  const keys = Object.keys(u.fieldWeights || {});
  ok(keys.length === FIELDS.length && FIELDS.every(k => keys.includes(k)), `${tag}: 20 分野すべてに重み`);
  ok(keys.every(k => Number.isInteger(u.fieldWeights[k]) && u.fieldWeights[k] >= 0 && u.fieldWeights[k] <= 3), `${tag}: 重みは 0〜3 の整数`);
  const [lo, hi] = u.levelBand || [];
  ok(Number.isInteger(lo) && Number.isInteger(hi) && 0 <= lo && lo <= hi && hi <= 5, `${tag}: 難易度の帯 ${lo}〜${hi}`);
  ok((u.techniques || []).length <= 8 && (u.techniques || []).every(t => TECH.has(t)), `${tag}: 解法カードの ID が実在（${(u.techniques || []).filter(t => !TECH.has(t)).join(',')}）`);
  ok((u.sources || []).length >= 1 && u.sources.every(s => /^https?:\/\//.test(s.url)), `${tag}: 出典の URL`);
  ok(typeof u.unverified === 'string', `${tag}: 未確認の事項の欄`);
  ok(u.reviewed === true, `${tag}: 運営者の確認済み（reviewed: true）`);
  const strong = new Set(keys.filter(k => u.fieldWeights[k] >= 2));
  const n = idx.problems.filter(p => strong.has(p.f) && p.lv >= lo && p.lv <= hi).length;
  ok(n >= MIN_PROBLEMS, `${tag}: 重み2以上の分野×難易度の帯の問題が ${n} 問（${MIN_PROBLEMS} 問以上）`);
}

console.log(`universities: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
