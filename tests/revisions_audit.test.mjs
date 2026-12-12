// PR #70 マージ前の最終監査の追加テスト（v0.70.14）：実際の data/index.json・content/ の問題と、
// アプリと同じ書き方（recordResult と同じ）で作った学習記録を使って確かめる。
//   node tests/revisions_audit.test.mjs
//  1. 問題文の本質的変更で旧版記録が除外される（実データ：v0.70.12 で作り直した I-EXP-054）
//  2. 解説だけの変更は版を変えない。版を分けるべきときは --force で major にできる（実データの問題を一時フォルダで）
//  3. 解法カードとの対応変更が、習得度（想起）に不正な影響を与えない（想起の回答は尋ねた解法 rk に限る）
//  4. 難易度変更後も、記録は残り、推薦・演習の選び方は新しい難易度で動く（catalog.js を実データで）
//  5. 古い PWA（版の印 v を書かないアプリ）の記録が、改題後の時刻でも新しい版に混ざらない
//  6. オフライン中の改題前データ（古いデータのまま新しいアプリで解いた記録）と改題後データの同期
//  7. 異なるアプリの版の複数端末の同期（古い版の端末が版の印を落としても混ざらない）
//  8. 旧版のメモが新しい問題のメモと誤認されない（消さない）
//  9. バックアップ・復元（合わせる・置き換える）の後も版の整合性が保たれる
// 10. 旧版の記録が消えず、現在の学習評価からのみ除外される
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.fetch = async (url) => {
  const p = path.join(root, String(url).split('?')[0]);
  if (!fs.existsSync(p)) return { ok: false, status: 404, json: async () => { throw new Error('404'); } };
  const text = fs.readFileSync(p, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(text) };
};
const CAT = await import('../js/catalog.js');
const RV = await import('../js/revisions.js');
const ST = await import('../js/store.js');
const { review, retrievability } = await import('../js/scheduler.js');
const { techMastery, makeCtx } = await import('../js/mastery.js');
const { fourCounts, dayHistory } = await import('../js/records.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const clone = (x) => JSON.parse(JSON.stringify(x));
const D = 86400000;

await CAT.loadCatalog();
const E = CAT.entryById;
const led = JSON.parse(fs.readFileSync(path.join(root, 'content/revisions.json'), 'utf8'));
const R1 = E.get('I-EXP-054'), R2 = E.get('I-EXP-055');           // v0.70.12 で作り直した問題（版 2）
const A1 = E.get('A-COM-001'), A2 = E.get('A-COM-002');           // 改題していない問題（版 1）
ok(R1 && R1.ep === 2 && R2 && R2.ep === 2 && A1 && !A1.ep, '前提：実データの改題した問題に版 2、そうでない問題に版の印なし');
const RS = R1.rs;
ok(RS === Date.parse(led.problems['I-EXP-054'].since), '前提：改題の時刻が台帳と一致');

// アプリ（recordResult・メモ）と同じ書き方。legacy は v0.70.13 までのアプリの書き方
function answer(s, e, g, t, { legacy = false, memo = null, r = null, rk = null } = {}) {
  if (legacy) {
    s.pstat[e.id] = review(s.pstat[e.id], g, t);
    s.problems[e.id] = { last: t, n: ((s.problems[e.id] || {}).n || 0) + 1 };
    s.log.push({ p: e.id, t, g, ...(r ? { r } : {}) });
    if (memo) s.explains[e.id] = [...(s.explains[e.id] || []), { t: t + 1, text: memo }].slice(-5);
  } else {
    s.pstat[e.id] = { ...review(RV.currentStat(s.pstat[e.id], e), g, t), ...RV.statTag(e) };
    s.problems[e.id] = { last: t, n: ((s.problems[e.id] || {}).n || 0) + 1, ...RV.statTag(e) };
    s.log.push({ p: e.id, t, g, ...RV.logTag(e), ...(r ? { r } : {}), ...(rk ? { rk } : {}) });
    if (memo) s.explains[e.id] = [...(s.explains[e.id] || []), { t: t + 1, text: memo, ...RV.logTag(e) }].slice(-5);
  }
  s.log.sort((a, b) => a.t - b.t);
  return s;
}
const fresh = () => ({ ...ST.freshState(), log: [], pstat: {}, problems: {}, bookmarks: {}, explains: {} });
const stale = (e) => { const { ep, rs, ...rest } = e; return rest; };   // 改題前のデータを読んでいる端末から見た問題（版の印なし）

// ---------------------------------------------------------------- 1
{
  const s = fresh();
  answer(s, R1, 4, RS - 10 * D, { legacy: true }); answer(s, R1, 4, RS - 3 * D, { legacy: true });
  answer(s, A1, 4, RS - 3 * D, { legacy: true });
  const v = RV.currentView(s, E);
  ok(!v.log.some(l => l.p === R1.id) && v.log.some(l => l.p === A1.id), '1. 実データ：作り直した問題の旧版の記録は除外、改題していない問題は残る');
  ok(!v.problems[R1.id] && !v.pstat[R1.id] && v.problems[A1.id], '1. 「済」の印・復習状態も旧版は除外');
  answer(s, R1, 2, RS + D);
  const v2 = RV.currentView(s, E);
  ok(v2.problems[R1.id].n === 1 && fourCounts(v2.log, [R1.id], v2.problems).part === 1, '1. 改題後の1回だけを数え、結果は改題後のもの');
}

// ---------------------------------------------------------------- 2
{
  const py = process.env.PYTHON || 'python3';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-audit-'));
  fs.mkdirSync(path.join(tmp, 'content/problems'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'tools'));
  fs.copyFileSync(path.join(root, 'tools/check_revisions.py'), path.join(tmp, 'tools/check_revisions.py'));
  const all = JSON.parse(fs.readFileSync(path.join(root, 'content/problems/A-05.json'), 'utf8')).slice(0, 3);   // 実データの問題
  const write = () => fs.writeFileSync(path.join(tmp, 'content/problems/A-05.json'), JSON.stringify(all));
  const tr = (args) => { try { execFileSync(py, [path.join(tmp, 'tools/check_revisions.py'), ...args], { stdio: 'pipe' }); return 0; } catch (x) { return x.status; } };
  write(); tr(['--init']);
  all[0].solutions[0].tex += '\n（解説を書き直した）'; all[0].idea = { tex: '考え方も書き直した' }; all[0].tags = [...all[0].tags, '追加のタグ']; all[0].level = 5; write();
  ok(tr([]) === 0, '2. 解説・考え方・タグ・難易度だけの変更は、版を変えない（記録はそのまま使う）');
  ok(tr(['--record', 'major', all[0].id, '--reason', 'x']) !== 0, '2. 内容の値が同じなら、--force なしに major は記録できない');
  ok(tr(['--record', 'major', all[0].id, '--force', '--reason', '前の解説が誤っていて、自己採点の記録を今の問題に使えない']) === 0 && tr([]) === 0, '2. 版を分けるべき解説の変更は --force で major にでき、点検も通る');
  const L = JSON.parse(fs.readFileSync(path.join(tmp, 'content/revisions.json'), 'utf8'));
  ok(L.problems[all[0].id].epoch === 2 && L.problems[all[0].id].history[0].from === L.problems[all[0].id].history[0].to, '2. 解説の変更による major で版が 2 になる（内容の値は同じまま記録）');
  all[1].answer.tex += ' '; write();
  ok(tr([]) === 1, '2. 答えの変更は記録しないと点検が失敗する');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---------------------------------------------------------------- 3
{
  // 問題 p1 の主な解法が A だったときに「浮かんだ」と答えた。あとで結びつきが B に変わった
  const P = [A1, A2, E.get('A-COM-003'), E.get('A-COM-004')];
  const s = fresh();
  P.forEach((e, i) => answer(s, e, 4, RS + (i + 1) * D, { r: 1, rk: 'tech-A' }));
  const TA = { id: 'tech-A', ids: P.map(e => e.id), main: P.map(e => e.id) }, TB = { id: 'tech-B', ids: P.map(e => e.id), main: P.map(e => e.id) };
  const now = RS + 10 * D;
  const mA = techMastery(RV.currentView(s, E), TA, E, now, makeCtx(TA, E, null));
  const mB = techMastery(RV.currentView(s, E), TB, E, now, makeCtx(TB, E, null));
  ok(mA.recalled.length === 4, '3. 尋ねた解法 A については想起を数える');
  ok(mB.recalled.length === 0 && mB.unanswered.length === 4, '3. 結びつきが変わった解法 B には、A について答えた想起を数えない（未回答）');
  // rk の無い古い記録はそのまま（どの解法について答えたか分からない）
  const s2 = fresh(); P.forEach((e, i) => answer(s2, e, 4, RS + (i + 1) * D, { r: 1 }));
  ok(techMastery(RV.currentView(s2, E), TB, E, now, makeCtx(TB, E, null)).recalled.length === 4, '3. rk の無い古い想起の記録は今までどおり数える');
}

// ---------------------------------------------------------------- 4
{
  const s = fresh();
  answer(s, A1, 1, RS - 40 * D);                       // 解けなかった → 復習の時期
  const now = RS + 10 * D;
  const before = A1.lv;
  const lv2 = before === 5 ? 4 : 5;
  A1.lv = lv2;                                          // データ側で難易度を変えた
  try {
    const v = RV.currentView(s, E);
    ok(v.log.some(l => l.p === A1.id), '4. 難易度を変えても記録は今の版のまま（版は変わらない）');
    ok(CAT.dueEntries(v, {}, now).some(e => e.id === A1.id), '4. 復習の対象は難易度によらず残る');
    const picks = CAT.pickPractice(v, { levels: [before], size: 200 }).map(x => x.pid);
    ok(!picks.includes(A1.id), '4. 演習の難易度の絞り込みは新しい難易度で行う（古い難易度では選ばれない）');
    const picks2 = CAT.pool({ levels: [lv2] }).map(e => e.id);
    ok(picks2.includes(A1.id), '4. 新しい難易度の範囲に入る');
  } finally { A1.lv = before; }
}

// ---------------------------------------------------------------- 5
{
  // 改題の公開後も、更新前のアプリ（古い PWA のキャッシュ）は版の印 v を書かない
  const s = fresh();
  answer(s, R1, 4, RS + 2 * D, { legacy: true });       // 改題後の時刻だが、旧版の問題を解いた可能性がある
  answer(s, R1, 4, RS + 3 * D, { legacy: true });
  const v = RV.currentView(s, E);
  ok(!v.log.some(l => l.p === R1.id) && !v.pstat[R1.id] && !v.problems[R1.id], '5. 古いアプリの記録は改題後の時刻でも新しい版に混ざらない');
  ok(RV.archivedOf(s, R1).count === 2, '5. 旧版の記録として数えて残す');
}

// ---------------------------------------------------------------- 6
{
  // 端末がオフラインのまま古いデータ（改題前の index）を表示して解いた記録：v は 1（その端末が見ていた版）
  const off = fresh();
  answer(off, stale(R1), 4, RS + 1 * D);               // 新しいアプリ・古いデータ
  ok(off.log[0].v === 1, '6. （前提）古いデータで解いた記録には、そのとき表示した版 1 が付く');
  const on = fresh();
  answer(on, R1, 2, RS + 2 * D);                        // 別の端末で改題後の問題
  const m = ST.mergeState(clone(off), clone(on));
  const v = RV.currentView(m, E);
  ok(v.log.filter(l => l.p === R1.id).length === 1 && v.log.find(l => l.p === R1.id).g === 2, '6. 同期後、改題後の記録だけが今の版');
  ok(m.pstat[R1.id].v === 2 && v.pstat[R1.id], '6. 復習状態は改題後の版を採る');
  ok(m.log.length === 2, '6. 両方の記録が残る');
}

// ---------------------------------------------------------------- 7
{
  // 端末A：v0.70.14（版の印を書く）。端末B：v0.70.13 以前（版の印を書かず、合わせるときに problems の v を落とし、
  //   復習状態を旧版の続きとして計算し直す）。B の合わせ方を模して、どの順に同期しても混ざらないこと
  const oldMerge = (L, Rr) => {   // v0.70.13 の mergeState の problems・pstat の扱い（版を知らない）
    const m = ST.mergeState(clone(L), clone(Rr));
    for (const k of Object.keys(m.problems)) delete m.problems[k].v;
    for (const k of Object.keys(m.pstat)) delete m.pstat[k].v;
    return m;
  };
  const base = fresh(); answer(base, R1, 3, RS - 20 * D, { legacy: true });
  const A = clone(base); answer(A, R1, 4, RS + 1 * D);
  const B = clone(base); answer(B, R1, 1, RS + 2 * D, { legacy: true }); answer(B, A2, 4, RS + 2 * D, { legacy: true });
  const viaOld = oldMerge(B, A);                  // B（古い版）が A の記録を取り込んでサーバーへ
  const viaNew = ST.mergeState(clone(A), viaOld); // A がそれを取り込む
  const v = RV.currentView(viaNew, E);
  ok(v.log.filter(l => l.p === R1.id).length === 1 && v.log.find(l => l.p === R1.id).v === 2, '7. 古い版の端末を経由しても、今の版の記録は版の印つきの1件だけ');
  ok(!v.pstat[R1.id] || v.pstat[R1.id].v === 2, '7. 古い版の端末が版の印を落とした復習状態は、今の版として使わない（混ざらない）');
  ok(viaNew.log.length === 4 && viaNew.log.every(l => l.p !== R1.id || l.v === 2 || l.v === undefined), '7. 記録はすべて残る（消えない）');
  ok(ST.audit(viaNew, { problemIds: new Set(E.keys()), now: RS + 5 * D }).errors.length === 0, '7. 合わせた記録が点検を通る');
}

// ---------------------------------------------------------------- 8
{
  const s = fresh();
  answer(s, R1, 2, RS - 5 * D, { legacy: true, memo: '旧版：判別式で詰まった' });
  answer(s, R1, 4, RS + 1 * D, { memo: '新しい問題：補集合で考えた' });
  answer(s, A1, 4, RS - 5 * D, { legacy: true, memo: '改題していない問題のメモ' });
  const ex = RV.explainsOf(s, R1);
  ok(ex.current.length === 1 && ex.current[0].text.startsWith('新しい') && ex.archived.length === 1 && ex.archived[0].text.startsWith('旧版'), '8. メモを今の版と旧版に分ける');
  const v = RV.currentView(s, E);
  ok(v.explains[R1.id].length === 1 && s.explains[R1.id].length === 2, '8. 今の版の見かけの記録には今のメモだけ。保存されているメモは消さない');
  ok(RV.explainsOf(s, A1).current.length === 1, '8. 改題していない問題の古いメモは今のメモのまま');
  const m = ST.mergeState(clone(s), clone(s));
  ok(m.explains[R1.id].some(x => x.v === 2), '8. 合わせてもメモの版の印が残る');
}

// ---------------------------------------------------------------- 9
{
  const s = fresh();
  answer(s, R1, 4, RS - 5 * D, { legacy: true }); answer(s, R1, 3, RS + 1 * D, { memo: 'メモ' }); answer(s, A1, 4, RS + 2 * D);
  const now = RS + 10 * D;
  const bk = JSON.parse(JSON.stringify(ST.makeBackup(s, '0.70.14', now)));
  const back = ST.readBackup(bk, { now });
  const vb = RV.currentView(back.state, E), vs = RV.currentView(s, E);
  ok(JSON.stringify(vb.log) === JSON.stringify(vs.log) && JSON.stringify(vb.pstat) === JSON.stringify(vs.pstat), '9. バックアップを読むと同じ今の版の記録になる');
  const cur0 = fresh(); answer(cur0, R1, 1, RS + 3 * D);
  const merged = ST.restoreState(clone(cur0), back.state, 'merge', now);
  const vm = RV.currentView(merged, E);
  ok(vm.log.filter(l => l.p === R1.id).length === 2 && RV.archivedOf(merged, R1).count === 1, '9. 合わせて復元：今の版2件・旧版1件');
  const rep = ST.restoreState(clone(cur0), back.state, 'replace', now);
  ok(RV.currentView(rep, E).log.filter(l => l.p === R1.id).length === 1 && RV.archivedOf(rep, R1).count === 1, '9. 置き換えて復元：版の印がそのまま残る');
  // 古いアプリ（v0.70.13）で書き出したバックアップ（版の印なし）
  const old = fresh(); answer(old, R1, 4, RS + 1 * D, { legacy: true });
  const ob = ST.readBackup(JSON.parse(JSON.stringify(ST.makeBackup(old, '0.70.13', now))), { now });
  ok(RV.currentView(ob.state, E).log.length === 0 && RV.archivedOf(ob.state, R1).count === 1, '9. 古いアプリのバックアップの記録は旧版として読む');
}

// ---------------------------------------------------------------- 10
{
  const s = fresh();
  for (let i = 0; i < 5; i++) answer(s, R1, i % 2 ? 4 : 1, RS - (10 - i) * D, { legacy: true, memo: `メモ${i}` });
  s.bookmarks[R1.id] = { on: true, t: RS - D };
  answer(s, R1, 4, RS + D);
  const snap = clone(s);
  const v = RV.currentView(s, E);
  ok(JSON.stringify(s) === JSON.stringify(snap), '10. 見かけの記録を作っても保存されている記録は変わらない');
  ok(s.log.filter(l => l.p === R1.id).length === 6 && s.problems[R1.id].n === 6, '10. 旧版の記録 5件・回数は保存されたまま');
  ok(v.log.filter(l => l.p === R1.id).length === 1 && v.problems[R1.id].n === 1, '10. 今の学習評価には改題後の1件だけ');
  const h = dayHistory(s.log, (t) => new Date(t).toISOString().slice(0, 10));
  ok(h.reduce((a, d) => a + d.n, 0) === 6, '10. 学習の履歴（日ごと）には旧版の記録も残る（画面では「改題前の旧版」と示す）');
  ok(ST.audit(s, { problemIds: new Set(E.keys()), now: RS + 5 * D }).errors.length === 0 && v.bookmarks[R1.id].on, '10. 点検を通り、ブックマークも残る');
  const due = (st) => Object.keys(st.pstat).filter(k => retrievability(st.pstat[k], RS + 2 * D) < 0.9);
  ok(!due(v).includes(R1.id), '10. 旧版の「解けず」から計算した復習の予定は使わない');
}

console.log(`revisions_audit: ${pass} OK${fail ? `, ${fail} NG` : ''}`);
if (fail) process.exit(1);
