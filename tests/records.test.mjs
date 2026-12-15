// records.js（定着度の4つの数・日ごとの履歴・記録の分布）と tools/log_stats.mjs の単体テスト（Phase 7・計画 v3 §6.7・§6.8）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { resultOf, latestByProblem, fourCounts, dayHistory, logStats } from '../js/records.js';
import { dayKey } from '../js/scheduler.js';
import { makeBackup } from '../js/store.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameObj = (a, b) => eq(Object.entries(a).sort(), Object.entries(b).sort());

// ---------- 1回の結果（§6.7.2）：sg 優先、無ければ g
ok(resultOf({ sg: 'full', g: 2 }) === 'full', 'sg=full・g=2（ヒントあり・自信なしの完答）は完答');
ok(resultOf({ sg: 'part', g: 2 }) === 'part', 'sg=part は一部');
ok(resultOf({ sg: 'none', g: 1 }) === 'none', 'sg=none は解けず');
ok(resultOf({ sg: 'part', g: 4 }) === 'part', 'sg と g が食い違うときは sg（作った値でも sg を優先）');
ok(resultOf({ g: 4 }) === 'full' && resultOf({ g: 3 }) === 'full' && resultOf({ g: 2 }) === 'part' && resultOf({ g: 1 }) === 'none', 'sg が無い記録（内蔵の問題・古い記録）は g で分ける');
ok(resultOf({ sg: 'xx', g: 3 }) === 'full', '知らない sg は無いものとして g で');
// CSV の書き出し（app.js の testLogCSV の mark）と同じ規則であること：書き出しの式をそのまま写して全組み合わせで比べる
{
  const mark = (l) => l.sg ? { full: '○', part: '△', none: '×' }[l.sg] : (l.g >= 3 ? '○' : l.g === 2 ? '△' : '×');
  const M = { full: '○', part: '△', none: '×' };
  let same = 0, n = 0;
  for (const sg of [undefined, 'full', 'part', 'none']) for (const g of [1, 2, 3, 4]) { n++; if (mark({ sg, g }) === M[resultOf({ sg, g })]) same++; }
  ok(same === n, `CSV の ○△× と同じ（${same}/${n}）`);
}

// ---------- 問題ごとの最後の記録
{
  const log = [{ p: 'a', t: 10, g: 1 }, { p: 'a', t: 30, g: 3 }, { p: 'a', t: 20, g: 2 }, { p: 'b', t: 5, g: 2 }, { p: 'b', t: 5, g: 4 }];
  const m = latestByProblem(log);
  ok(m.get('a').t === 30 && m.get('b').g === 4, '最後の記録は t が最大（同じ t なら後ろ）。配列の順が時刻順でなくてもよい');
}

// ---------- 4つの数
{
  const ids = ['b1', 'b2', 'b3', 'b4', 'b5', 'q01', 'q02', 'x1'];
  const log = [
    { p: 'b1', t: 1, g: 1, sg: 'none' }, { p: 'b1', t: 2, g: 2, sg: 'full', h: 1 },          // 最後はヒントありの完答 → 完答
    { p: 'b2', t: 3, g: 3, sg: 'full' }, { p: 'b2', t: 4, g: 2, sg: 'part', disp: ['理由'] },  // 判定を直した記録（書き換え後の値）→ 一部
    { p: 'b3', t: 5, g: 1, sg: 'none' },
    { p: 'q01', t: 6, g: 2, ok: true, h: 1 },                                                 // 内蔵の問題（sg 無し）、g=2 → 一部
    { p: 'q02', t: 7, g: 4, ok: true },                                                        // 内蔵、g=4 → 完答
    { p: 'zz', t: 8, g: 3, sg: 'full' },                                                       // 今の問題データに無い ID：数えない
  ];
  const c = fourCounts(log, ids, { b1: {}, b2: {}, b3: {}, q01: {}, q02: {}, x1: {} });
  ok(eq(c, { full: 2, part: 2, none: 1, fresh: 2, other: 1, total: 8 }), `4つの数：sg あり・無し・内蔵・判定を直した記録・記録の無い解いた問題（${JSON.stringify(c)}）`);
  ok(c.full + c.part + c.none + c.fresh + c.other === ids.length, '合計は数える問題の数');
}

// ---------- 日ごとの履歴（§6.8）。端末の時刻での日付（dayKey）。23:59 と 0:00 の境目
{
  const T = (d, h, m) => new Date(2026, 11, d, h, m).getTime();   // 端末の時刻
  const log = [
    { p: 'a', t: T(1, 9, 0), g: 1, sg: 'none' },
    { p: 'b', t: T(1, 10, 0), g: 3, sg: 'full' },
    { p: 'a', t: T(1, 23, 59), g: 2, sg: 'full', h: 1 },   // 同じ日に2回目：解けず → 完答
    { p: 'c', t: T(2, 0, 0), g: 2, sg: 'part' },           // 0:00 は次の日
    { p: 'a', t: T(2, 0, 1), g: 1, sg: 'none' },           // 別の日に同じ問題 → その日に出る
    { p: 't1', t: T(2, 8, 0), g: 3, sg: 'full', k: 't' }, // 解法の演習も入る
    { p: 'q01', t: T(2, 9, 0), g: 4, ok: true },          // 内蔵の問題も入る
  ];
  const H = dayHistory(log);
  ok(eq(H.map(d => d.day), [dayKey(T(2, 0, 0)), dayKey(T(1, 0, 0))]), `新しい日が先・0:00 で日が変わる（${H.map(d => d.day)}）`);
  const d1 = H[1], d2 = H[0];
  ok(d1.n === 3 && d1.count === 2 && d1.full === 2 && d1.part === 0 && d1.none === 0, `12/1：延べ3回・2問・その日の最後の結果で完答2（${JSON.stringify({ n: d1.n, c: d1.count, f: d1.full, p: d1.part, x: d1.none })}）`);
  const pa = d1.problems.find(p => p.p === 'a');
  ok(eq(pa.results, ['none', 'full']) && pa.last === 'full' && d1.problems[0].p === 'a', '同じ日の同じ問題は1行・結果の流れ（解けず → 完答）・最初に解いた順');
  ok(d2.n === 4 && d2.count === 4 && d2.full === 2 && d2.part === 1 && d2.none === 1, `12/2：延べ4回・4問（解法の演習・内蔵を含む）・完答2・一部1・解けず1（${JSON.stringify({ n: d2.n, c: d2.count, f: d2.full, p: d2.part, x: d2.none })}）`);
  ok(H.every(d => d.full + d.part + d.none === d.count), '完答・一部・解けずを足すと問題数');
  ok(H.reduce((s, d) => s + d.n, 0) === log.length, '延べ回数の合計は記録の件数');
  // 「今日 n / 8問」の n（app.js：state.log.filter(l => dayKey(l.t) === today).length）と同じ
  const today = dayKey(T(2, 12, 0));
  ok(H.find(d => d.day === today).n === log.filter(l => dayKey(l.t) === today).length, '今日の延べ回数はホームの「今日 n問」と同じ数え方');
  // 記録の配列が時刻順でなくても同じ
  ok(eq(dayHistory([...log].reverse()).map(d => [d.day, d.n, d.full, d.part, d.none]), H.map(d => [d.day, d.n, d.full, d.part, d.none])), '記録の順に依らない');
  ok(eq(dayHistory([]), []) && eq(dayHistory(null), []), '記録が無いときは空');
}

// ---------- 記録の分布（logStats）と tools/log_stats.mjs：テスト用の記録（計画 v3 §6.7.4 の表の数と一致すること）
{
  const v06 = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/state-v0.6.json'), 'utf8'));
  // 書き問題の ID（配信を止めた問題も含む。権利の台帳で非公開にしても記録の上では書き問題のまま。v0.70.16）
  const { bankIds } = await import('../tools/log_stats.mjs');
  const bank = bankIds();
  const s = logStats(v06.log, { isBank: (id) => bank.has(id) });
  ok(s.total === 43 && s.disp.records === 1, `v0.6 の記録：43件・disp 1件（${s.total}・${s.disp.records}）`);
  ok(sameObj(s.bySgG, { 'full/1': 11, 'full/3': 11, 'part/2': 11, 'part/4': 10 }), `v0.6 の記録の (sg, g)（${JSON.stringify(s.bySgG)}）`);
  ok(s.g2.part === 11 && s.g2.full === 0, 'g=2 の内訳');
  const ui = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/state-ui.json'), 'utf8'));
  const u = logStats(ui.log, { isBank: (id) => bank.has(id) });
  ok(sameObj(u.bySgG, { 'full/2': 12, 'full/3': 6, 'full/4': 6, 'none/1': 6, 'part/2': 12 }) && u.byMd.self.n === 42 && u.byMd.self.none === 6, `画面の確認用の記録（${JSON.stringify(u.bySgG)}）`);
  const syn = logStats([{ p: 'b1', g: 2 }, { p: 'b1', g: 2, sg: 'full', md: 'input' }, { p: 'b2', g: 1, sg: 'none', md: 'choice' }, { p: 'q1', g: 3, k: 't' }], { isBank: (id) => id.startsWith('b') });
  ok(syn.noSg.bank === 1 && syn.noSg.builtin === 1 && syn.g2.noSg === 1 && syn.g2.full === 1 && syn.byMd['-'].n === 1 && syn.byMd.choice.none === 1 && syn.tech === 1 && syn.builtin === 1, `作った記録：sg 無し・md 無し・内蔵・解法の演習（${JSON.stringify(syn)}）`);
  // ツール：バックアップの形式（makeBackup）を読み、読むだけでファイルを変えない
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-ls-'));
  const f = path.join(dir, 'backup.json');
  const text = JSON.stringify(makeBackup(ui, 'test'));
  fs.writeFileSync(f, text);
  const out = execFileSync('node', [path.join(root, 'tools/log_stats.mjs'), f], { encoding: 'utf8' });
  ok(out.includes('解答の記録 42件') && out.includes('self\t42件') && out.includes('g = 2 の記録 24件：sg=full 12（50.0%）'), 'tools/log_stats.mjs がバックアップのファイルを集計する');
  const js = JSON.parse(execFileSync('node', [path.join(root, 'tools/log_stats.mjs'), f, '--json'], { encoding: 'utf8' }));
  ok(sameObj(js.bySgG, u.bySgG), '--json の結果が関数の結果と同じ');
  ok(fs.readFileSync(f, 'utf8') === text, 'ファイルを書き換えない');
  let bad = '';
  try { execFileSync('node', [path.join(root, 'tools/log_stats.mjs'), path.join(root, 'data/collections.json')], { encoding: 'utf8' }); } catch (e) { bad = String(e.stdout); }
  ok(/受け付けられない|読めません/.test(bad), `Lemma の記録でないファイルは断る（${bad.trim().slice(0, 40)}）`);
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`記録の集計（records.js・log_stats.mjs）：${pass} 件 OK${fail ? `、${fail} 件失敗` : ''}`);
process.exit(fail ? 1 : 0);
