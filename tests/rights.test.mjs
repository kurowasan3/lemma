// 権利状態と公開状態（v0.70.16・lemma.rights/2。content/rights.json・tools/check_rights.py・build の配信の止め方）
//   node tests/rights.test.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import * as ST from '../js/store.js';
import * as RV from '../js/revisions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const py = process.env.PYTHON || 'python3';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const run = (script, args = [], env = {}) => {
  try { return { code: 0, out: execFileSync(py, [script, ...args], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, ...env } }) }; }
  catch (x) { return { code: x.status, out: String(x.stdout || '') + String(x.stderr || '') }; }
};

// ---------------------------------------------------------------- 実データ
const led = JSON.parse(fs.readFileSync(path.join(root, 'content/rights.json'), 'utf8'));
const idx = JSON.parse(fs.readFileSync(path.join(root, 'data/index.json'), 'utf8'));
const inData = new Set(idx.problems.map(e => e.id));
const content = new Map();
for (const f of fs.readdirSync(path.join(root, 'content/problems'))) for (const p of JSON.parse(fs.readFileSync(path.join(root, 'content/problems', f), 'utf8'))) content.set(p.id, p);
const base = fs.readFileSync(path.join(root, 'tools/rights_baseline.txt'), 'utf8').trim().split('\n');
const riskOf = new Map(); for (const [c, ids] of Object.entries(led.risk.ids)) for (const id of ids) riskOf.set(id, c);
const approved = new Map(); for (const [aid, a] of Object.entries(led.approvals)) for (const id of a.ids) approved.set(id, aid);
const builtin = new Set([...content.values()].filter(p => p.kind === 'interactive').map(p => p.id));
const served = id => inData.has(id) || (builtin.has(id) && approved.has(id));

ok(run(path.join(root, 'tools/check_rights.py')).code === 0, '実データの権利・公開の台帳が点検を通る');
ok(base.length === 5532 && base.every(id => content.has(id)), '既存の 5,532 問の ID はすべて問題データに残っている（削除していない）');
ok(base.every(id => riskOf.has(id)) && riskOf.size === 5532, '既存問題はすべて出典の区分を持つ（不明は U 区分未確認として明示）');
ok(led.default.publish === 'hidden' && led.default.rights === 'pending', '既存問題の既定値は「権利確認待ち・非公開」（無条件の暫定配信は無い）');
const cgh = base.filter(id => ['C', 'G', 'H'].includes(riskOf.get(id)));
ok(cgh.length === 3558 && cgh.every(id => !inData.has(id) && !approved.has(id)), `C・G・H の ${cgh.length} 問は配信しない`);
const d = base.filter(id => riskOf.get(id) === 'D');
ok(d.filter(id => served(id)).length === 121 && d.filter(id => !served(id)).length === 154, 'D は作り直した121問だけ暫定配信、残り154問は配信しない');
ok([...inData].every(id => approved.has(id)), 'データに出す問題はすべて運営者の承認（期限つき）を通っている');
ok(Object.values(led.approvals).every(a => a.approver && a.approved && a.review && a.expires && a.reason && a.checked && a.risk), '承認には承認日・見直し日・期限・理由・リスク区分・判断者・確認結果がある');
ok(!Object.values(led.problems).some(e => ['original', 'licensed', 'public_domain'].includes(e.rights) || e.publish === 'public'), '推測で権利確認済み（original・licensed・public）にした問題は無い');
ok(!/契約|許諾料|大数|宿題|チャート|Z会|examist|出版社名/.test(JSON.stringify({ ...led, note: '' }).replace('出版社・著者', '')), '公開の台帳に書名・契約などの内部情報を書いていない');
{
  const rev = fs.readFileSync(path.join(root, 'content/revisions.json'), 'utf8');
  ok(!/考え抜く|新作問題集|大学への数学|大数|チャート|Z会|examist|受験の月/.test(rev), '内容の版の台帳（content/revisions.json）にも書名を書いていない');
}
ok(content.has('III-INT-001') && !inData.has('III-INT-001') && riskOf.get('III-INT-001') === 'U', '区分が分からない書き問題（III-INT-001）は配信しない');

// ---------------------------------------------------------------- 配信を止めた問題の学習記録・ブックマークは消さない
{
  const entryById = new Map(idx.problems.map(e => [e.id, e]));
  for (const pid of [cgh[0], d.find(id => !served(id)), 'III-INT-001']) {
    const t = Date.UTC(2026, 10, 1);
    const s = { ...ST.freshState(), log: [{ p: pid, t, g: 4 }, { p: pid, t: t + 1000, g: 2, note: 'メモ' }], problems: { [pid]: { last: t + 1000, n: 2 } }, pstat: { [pid]: { S: 3, D: 5, last: t + 1000, reps: 2, lapses: 0 } }, bookmarks: { [pid]: { on: true, t } }, explains: { [pid]: [{ t, text: '説明' }] } };
    const rep = ST.audit(s, { problemIds: inData, now: t + 86400000 });
    ok(rep.errors.length === 0 && rep.warnings.some(w => w.code === 'log_unknown_problem'), `${pid}：配信を止めた問題の記録は誤りにせず、警告（今のデータに無い問題）として残す`);
    const { state } = ST.repair(s);
    ok(state.log.length === 2 && state.bookmarks[pid].on && state.pstat[pid] && state.problems[pid].n === 2 && state.explains[pid].length === 1, `${pid}：自動の修復でも記録・ブックマーク・メモを消さない`);
    const view = RV.currentView(state, entryById);
    ok(view.log.length === 2 && view.pstat[pid] && view.bookmarks[pid].on, `${pid}：画面の読み出し（版の絞り込み）でも記録・ブックマークが残る`);
    const m = ST.mergeState(state, ST.freshState());
    ok(m.log.length === 2 && m.bookmarks[pid]?.on && m.pstat[pid], `${pid}：同期の合流でも記録・ブックマークが残る`);
  }
}

// ---------------------------------------------------------------- 点検ツールの規則（一時フォルダで）
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-rights-'));
  fs.mkdirSync(path.join(tmp, 'content/problems'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'tools'));
  const B = ['a1', 'a2', 'c1', 'g1', 'h1', 'd1', 'd2', 'u1'];
  const sha = crypto.createHash('sha256').update(B.join('\n')).digest('hex');
  const src = fs.readFileSync(path.join(root, 'tools/check_rights.py'), 'utf8').replace(/BASELINE_COUNT = \d+/, `BASELINE_COUNT = ${B.length}`).replace(/BASELINE_SHA256 = '[0-9a-f]+'/, `BASELINE_SHA256 = '${sha}'`);
  const tool = path.join(tmp, 'tools/check_rights.py');
  fs.writeFileSync(tool, src);
  fs.writeFileSync(path.join(tmp, 'tools/rights_baseline.txt'), B.join('\n') + '\n');
  // 作り直した問題（d1 だけ）
  fs.writeFileSync(path.join(tmp, 'content/revisions.json'), JSON.stringify({ problems: { d1: { epoch: 2, history: [{ level: 'major' }] } } }));
  const probs = B.map(id => ({ id, kind: id === 'u1' ? 'interactive' : 'written' }));
  const labels = Object.fromEntries('ABCDEFGHU'.split('').map(c => [c, c]));
  const appr = (risk, ids, o = {}) => ({ kind: 'audit', risk, approver: '運営者', approved: '2026-12-15', review: '2027-02-15', expires: '2027-03-15', reason: '理由', checked: '個別の権利確認は未実施', ids, ...o });
  const fresh = () => ({
    schema: 'lemma.rights/2', default: { rights: 'pending', publish: 'hidden' },
    risk: { status: 'estimated', basis: '推定', labels, ids: { A: ['a1', 'a2'], C: ['c1'], G: ['g1'], H: ['h1'], D: ['d1', 'd2'], U: ['u1'] } },
    approvals: { 'x-A': appr('A', ['a1', 'a2']), 'x-U': appr('U', ['u1']) }, problems: {},
  });
  let L = fresh();
  const write = () => { fs.writeFileSync(path.join(tmp, 'content/problems/X.json'), JSON.stringify(probs)); fs.writeFileSync(path.join(tmp, 'content/rights.json'), JSON.stringify(L)); };
  const chk = (today = '2026-12-15') => { write(); return run(tool, [], { LEMMA_TODAY: today }); };
  const code = (t) => chk(t).code;
  ok(code() === 0, '承認のある既存問題だけ暫定配信、ほかは既定で非公開、で通る');

  // C・G・H は無条件に暫定配信されない
  L.approvals['x-C'] = appr('C', ['c1']);
  ok(code() === 1, '区分 C の問題は承認があっても暫定配信にできない');
  delete L.approvals['x-C']; L.approvals['x-G'] = appr('G', ['g1']); ok(code() === 1, '区分 G も暫定配信にできない');
  delete L.approvals['x-G']; L.approvals['x-H'] = appr('H', ['h1']); ok(code() === 1, '区分 H も暫定配信にできない');
  delete L.approvals['x-H']; L.approvals['x-A'].ids.push('c1'); ok(code() === 1, '区分の違う問題（C）を A の承認に紛れ込ませられない');
  L = fresh(); L.problems.c1 = { publish: 'audit' }; ok(code() === 1, '問題ごとに publish: audit と直接書けない（承認を通さない暫定配信は無い）');
  L = fresh(); L.default = { rights: 'pending', publish: 'audit' }; ok(code() === 1, '既定値を暫定配信にできない（無条件の暫定配信の禁止）');
  L = fresh(); L.approvals['x-D'] = appr('D', ['d2']); ok(code() === 1, '区分 D は作り直していない問題を暫定配信にできない');
  L.approvals['x-D'].ids = ['d1']; ok(code() === 0, '区分 D は作り直した問題なら承認して暫定配信にできる');

  // 承認の記録
  for (const k of ['approved', 'review', 'expires', 'reason', 'risk', 'approver', 'checked']) {
    L = fresh(); delete L.approvals['x-A'][k]; ok(code() === 1, `承認に ${k} が無いと失敗する`);
  }
  L = fresh(); L.approvals['x-A'].review = '2027-04-01'; ok(code() === 1, '見直し日が期限より後だと失敗する');
  L = fresh(); L.approvals['x-A'].expires = '2028-03-15'; ok(code() === 1, '1 年を超える承認は失敗する');
  L = fresh(); L.approvals['x-A'].approved = '2027-01-01'; ok(code() === 1, '未来の承認日は失敗する');

  // 期限
  L = fresh();
  ok(code('2027-03-15') === 0, '期限の日までは通る');
  const near = chk('2027-02-20'); ok(near.code === 0 && /期限 2027-03-15 まで/.test(near.out) && /見直し日/.test(near.out), '見直し日を過ぎ、期限が近いと警告する');
  const exp = chk('2027-03-16'); ok(exp.code === 1 && /期限 2027-03-15 を過ぎています/.test(exp.out), '期限切れの暫定配信を検出して失敗する');

  // 新しい問題
  L = fresh(); probs.push({ id: 'n1', kind: 'written' });
  ok(code() === 1, '新しい問題は権利状態・公開状態が無いと失敗する');
  L.approvals['x-A'].ids.push('n1'); L.risk.ids.A.push('n1'); ok(code() === 1, '新しい問題は承認に入れても暫定配信にできない');
  L = fresh(); L.problems.n1 = { rights: 'pending', publish: 'audit' }; ok(code() === 1, '新しい問題に publish: audit と書けない');
  L.problems.n1 = { rights: 'pending', publish: 'public' }; ok(code() === 1, '権利確認待ちの新しい問題は public にできない');
  L.problems.n1 = { rights: 'pending', publish: 'hidden' }; ok(code() === 0, '権利確認待ちの新しい問題は非公開なら追加できる');

  // 権利確認済みへの誤分類
  L.problems.n1 = { rights: 'original', publish: 'public', basis: '一から作成' };
  ok(code() === 1, '確認の記録（判断者・日付）が無いと original にできない');
  L.problems.n1.confirmed = { by: '運営者', date: '2026-12-15' }; ok(code() === 0, '根拠と確認の記録がある新しい独自作成は public にできる');
  L.problems.c1 = { rights: 'original', publish: 'public', basis: '独自', confirmed: { by: '運営者', date: '2026-12-15' } };
  ok(code() === 1, '出典の記録がある問題（C）は作り直していなければ original にできない');
  L.problems.c1 = { rights: 'licensed', publish: 'public', confirmed: { by: '運営者', date: '2026-12-15' } };
  ok(code() === 1, '範囲 scope の無い licensed は失敗する');
  L.problems.c1.scope = { web: true, ios: true, offline: true, commercial: true, modify: false, redistribute: false, checked: '2026-12-15' };
  ok(code() === 1, '許諾の期間 until が無い licensed は失敗する（無期限なら null と明示）');
  L.problems.c1.scope.until = null; ok(code() === 0, '範囲・期間・確認の記録がそろった licensed は public にできる');
  L.problems.c1.scope.web = false; ok(code() === 1, '許諾の範囲に Web が無ければ public にできない（Web と App Store は別）');
  L.problems.c1.scope.web = true; L.problems.c1.scope.until = '2026-12-31';
  ok(code('2027-01-01') === 1, '許諾の期間を過ぎた licensed は public のまま通らない');
  L.problems.c1 = { rights: 'pending', publish: 'public' }; ok(code() === 1, '権利確認待ちを public にできない');
  L.problems.c1 = { rights: 'prohibited', publish: 'public' }; ok(code() === 1, '利用不可の問題は配信できない');
  L.problems.c1 = { rights: 'prohibited', publish: 'hidden' }; ok(code() === 0, '利用不可の問題は非公開で残す');

  // ID・区分・一覧
  L = fresh(); probs.splice(probs.findIndex(p => p.id === 'n1'), 1);
  const g = probs.splice(probs.findIndex(p => p.id === 'g1'), 1);
  ok(code() === 1, '既存問題を問題データから消すと失敗する'); probs.push(...g);
  L.risk.ids.H.push('g1'); ok(code() === 1, '1 問に区分が 2 つあると失敗する');
  L = fresh(); L.risk.ids.G = []; ok(code() === 1, '区分の無い既存問題があると失敗する');
  L = fresh(); L.problems.gone = { rights: 'pending', publish: 'hidden' }; ok(code() === 1, '問題データに無い ID を台帳に書くと失敗する');
  L = fresh(); probs.push({ id: 'n1', kind: 'written' }); L.problems.n1 = { rights: 'pending', publish: 'hidden' };
  fs.writeFileSync(path.join(tmp, 'tools/rights_baseline.txt'), [...B, 'n1'].join('\n') + '\n');
  ok(code() === 1, '既存問題の一覧に新しい問題を足すと失敗する（暫定配信の抜け道を防ぐ）');
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---------------------------------------------------------------- データの作成：期限切れは配信しない
{
  const out = execFileSync(py, ['-c', `
import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(root, 'tools'))})
import check_rights as CR
from datetime import date
led = json.load(open(${JSON.stringify(path.join(root, 'content/rights.json'))}))
a = CR.Ledger(led, CR.baseline_ids(), date(2027, 3, 15)); b = CR.Ledger(led, CR.baseline_ids(), date(2027, 3, 16))
ids = CR.baseline_ids()
print(sum(map(a.served, ids)), sum(map(b.served, ids)))`], { encoding: 'utf8' }).trim().split(' ').map(Number);
  ok(out[0] === 1819 && out[1] === 0, `データの作成では、期限の日まで配信（${out[0]}問）し、期限を過ぎた承認の問題は配信しない（${out[1]}問）`);
}

console.log(`rights: ${pass} OK${fail ? `, ${fail} NG` : ''}`);
if (fail) process.exit(1);
