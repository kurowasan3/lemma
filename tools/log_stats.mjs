// 学習記録の分布の集計（Phase 7 の事前集計・計画 v3 §6.7.4）。配信物には入らない
//   node tools/log_stats.mjs <バックアップ.json>          表で表示
//   node tools/log_stats.mjs <バックアップ.json> --json   JSON で
// 数えるもの：入試問題の記録のうち sg の無いものの割合、g = 2 の full／part の内訳、md（入力・選択・自己採点）ごとの none の割合、
// disp（判定に異議）の件数、(sg, g) の組み合わせ、内蔵の問題・解法の演習（k:'t'）の件数。
// 結果の分け方は画面と同じ js/records.js の resultOf（sg 優先、無ければ g）。
// 読むだけで、ファイルも記録も書き換えない。利用者の記録そのものはリポジトリ・PR に入れないこと。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = await import('../js/store.js');
const R = await import('../js/records.js');
const C = await import('../js/content.js');

// 書き問題の ID。配信を止めた問題（権利の台帳で非公開。v0.70.16）の記録も書き問題として数えるため、content/ があればそれを使う
export function bankIds() {
  const dir = path.join(root, 'content/problems');
  if (fs.existsSync(dir)) {
    const ids = new Set();
    for (const f of fs.readdirSync(dir)) for (const p of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) if (p.kind !== 'interactive') ids.add(p.id);
    return ids;
  }
  const idx = JSON.parse(fs.readFileSync(path.join(root, 'data/index.json'), 'utf8'));
  return new Set(idx.problems.map(p => p.id));
}
const pct = (a, b) => (b ? `${(a / b * 100).toFixed(1)}%` : '—');

export function report(stats) {
  const s = stats, L = [];
  L.push(`解答の記録 ${s.total}件（入試問題 ${s.bank}・内蔵の問題 ${s.builtin}・うち解法の演習 k:'t' ${s.tech}）`);
  L.push(`sg の無い記録：入試問題 ${s.noSg.bank}件（${pct(s.noSg.bank, s.bank)}）・内蔵の問題 ${s.noSg.builtin}件（${pct(s.noSg.builtin, s.builtin)}）`);
  const g2 = s.g2.full + s.g2.part + s.g2.none + s.g2.noSg;
  L.push(`g = 2 の記録 ${g2}件：sg=full ${s.g2.full}（${pct(s.g2.full, g2)}）・sg=part ${s.g2.part}（${pct(s.g2.part, g2)}）・sg=none ${s.g2.none}・sg 無し ${s.g2.noSg}`);
  L.push('入試問題の解答の形式（md）ごと：');
  for (const [md, m] of Object.entries(s.byMd).sort()) L.push(`  ${md === '-' ? '(md 無し)' : md}\t${m.n}件\t完答 ${m.full}・一部 ${m.part}・解けず ${m.none}（解けず ${pct(m.none, m.n)}）`);
  L.push(`判定に異議（disp）：${s.disp.records}件の記録に ${s.disp.items}件`);
  L.push(`結果（sg 優先、無ければ g）：完答 ${s.results.full}・一部 ${s.results.part}・解けず ${s.results.none}`);
  L.push('(sg, g) の組み合わせ：' + Object.entries(s.bySgG).sort().map(([k, v]) => `${k} ${v}`).join('・'));
  return L.join('\n');
}

function main(argv) {
  const file = argv.find(a => !a.startsWith('--'));
  if (!file) { console.log('使い方：node tools/log_stats.mjs <バックアップ.json> [--json]'); return 2; }
  let obj;
  try { obj = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.log(`読めません：${e.message}`); return 1; }
  let state;
  const problemIds = new Set([...bankIds(), ...C.PROBLEMS.map(p => p.id)]);
  try { state = S.readBackup(obj, { problemIds, cardIds: new Set(C.CARDS.map(c => c.id)) }).state; }
  catch (e) {
    if (!e.report) { console.log(`受け付けられないファイルです：${e.message}`); return 1; }
    state = obj.format === S.BACKUP_FORMAT ? obj.state : obj;   // 点検のエラーがあっても分布は数える
  }
  const bank = bankIds();
  const st = R.logStats(state.log, { isBank: (id) => bank.has(id) });
  console.log(argv.includes('--json') ? JSON.stringify(st, null, 1) : report(st));
  return 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
