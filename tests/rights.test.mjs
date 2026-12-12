// 権利状態と公開状態（v0.70.16。content/rights.json・tools/check_rights.py・build の配信の止め方）
//   node tests/rights.test.mjs
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import * as ST from '../js/store.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const py = process.env.PYTHON || 'python3';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const run = (script, args = []) => { try { return { code: 0, out: execFileSync(py, [script, ...args], { encoding: 'utf8', stdio: 'pipe' }) }; } catch (x) { return { code: x.status, out: String(x.stdout || '') + String(x.stderr || '') }; } };

// ---------------------------------------------------------------- 実データ
const led = JSON.parse(fs.readFileSync(path.join(root, 'content/rights.json'), 'utf8'));
const idx = JSON.parse(fs.readFileSync(path.join(root, 'data/index.json'), 'utf8'));
const inData = new Set(idx.problems.map(e => e.id));
const content = new Map();
for (const f of fs.readdirSync(path.join(root, 'content/problems'))) for (const p of JSON.parse(fs.readFileSync(path.join(root, 'content/problems', f), 'utf8'))) content.set(p.id, p);
const hidden = Object.entries(led.problems).filter(([, e]) => ({ ...led.default, ...e }).publish === 'hidden').map(([id]) => id);
ok(run(path.join(root, 'tools/check_rights.py')).code === 0, '実データの権利・公開の台帳が点検を通る');
ok(hidden.length === 154, `権利区分 D の残り154問を配信しない（${hidden.length}問）`);
ok(hidden.every(id => content.has(id) && !inData.has(id)), '配信しない問題は content に残り（ID も消えない）、data/index.json には出ない');
ok(Object.values(led.problems).every(e => ({ ...led.default, ...e }).rights !== 'original' && ({ ...led.default, ...e }).publish !== 'public'), '推測で権利確認済み（original・public）にした問題は無い');
ok(!Object.entries(led.problems).some(([, e]) => /契約|許諾料|問題集|大数|宿題|出版社名/.test(JSON.stringify(e).replace('出版社・著者', ''))), '公開の台帳に書名・契約などの内部情報を書いていない');
ok(fs.readFileSync(path.join(root, 'tools/rights_baseline.txt'), 'utf8').trim().split('\n').length === 5532, '既存問題の一覧は 5,532 問');

// ---------------------------------------------------------------- 配信を止めた問題の学習記録は消さない
{
  const pid = hidden[0], t = Date.UTC(2026, 10, 1);
  const s = { ...ST.freshState(), log: [{ p: pid, t, g: 4 }], problems: { [pid]: { last: t, n: 1 } }, pstat: {}, bookmarks: { [pid]: { on: true, t } } };
  const rep = ST.audit(s, { problemIds: inData, now: t + 86400000 });
  ok(rep.errors.length === 0 && rep.warnings.some(w => w.code === 'log_unknown_problem'), '配信を止めた問題の記録は誤りにせず、警告（今のデータに無い問題）として残す');
  const { state } = ST.repair(s);
  ok(state.log.length === 1 && state.bookmarks[pid].on, '自動の修復でも、配信を止めた問題の記録・ブックマークを消さない');
}

// ---------------------------------------------------------------- 点検ツールの規則（一時フォルダで）
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-rights-'));
  fs.mkdirSync(path.join(tmp, 'content/problems'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'tools'));
  const base = ['b1', 'b2', 'b3'];
  // 一時フォルダ用に基準の一覧の値を差し替えた点検ツール
  const crypto = await import('crypto');
  const sha = crypto.createHash('sha256').update(base.join('\n')).digest('hex');
  const src = fs.readFileSync(path.join(root, 'tools/check_rights.py'), 'utf8').replace(/BASELINE_COUNT = \d+/, `BASELINE_COUNT = ${base.length}`).replace(/BASELINE_SHA256 = '[0-9a-f]+'/, `BASELINE_SHA256 = '${sha}'`);
  const tool = path.join(tmp, 'tools/check_rights.py');
  fs.writeFileSync(tool, src);
  fs.writeFileSync(path.join(tmp, 'tools/rights_baseline.txt'), base.join('\n') + '\n');
  const probs = base.map(id => ({ id, kind: 'written' }));
  let L = { schema: 'lemma.rights/1', default: { rights: 'pending', publish: 'audit' }, problems: {} };
  const write = () => { fs.writeFileSync(path.join(tmp, 'content/problems/X.json'), JSON.stringify(probs)); fs.writeFileSync(path.join(tmp, 'content/rights.json'), JSON.stringify(L)); };
  const chk = () => { write(); return run(tool).code; };
  ok(chk() === 0, '既存問題は既定値（権利確認待ち・監査中の暫定配信）で通る');
  probs.push({ id: 'n1', kind: 'written' });
  ok(chk() === 1, '新しい問題は権利状態・公開状態が無いと失敗する');
  L.problems.n1 = { rights: 'pending', publish: 'audit' };
  ok(chk() === 1, '新しい問題に「監査中の暫定配信」は使えない');
  L.problems.n1 = { rights: 'pending', publish: 'public' };
  ok(chk() === 1, '権利確認待ちの問題は public にできない');
  L.problems.n1 = { rights: 'pending', publish: 'hidden' };
  ok(chk() === 0, '権利確認待ちの新しい問題は非公開なら追加できる');
  L.problems.n1 = { rights: 'original', publish: 'public' };
  ok(chk() === 1, '独自作成を public にするには根拠 basis が要る');
  L.problems.n1 = { rights: 'original', publish: 'public', basis: '運営者が一から作成（出典なし）' };
  ok(chk() === 0, '根拠のある独自作成は public にできる');
  L.problems.n1 = { rights: 'licensed', publish: 'public' };
  ok(chk() === 1, '許諾取得済みには範囲 scope が要る');
  L.problems.n1 = { rights: 'licensed', publish: 'public', scope: { web: false, ios: true, offline: true, commercial: true, modify: false, redistribute: false, checked: '2026-12-12' } };
  ok(chk() === 1, '許諾の範囲に Web が無ければ public にできない（Web と App Store の許諾は別）');
  L.problems.n1.scope.web = true;
  ok(chk() === 0, '範囲を満たす許諾取得済みは public にできる');
  L.problems.b2 = { rights: 'prohibited', publish: 'audit' };
  ok(chk() === 1, '利用不可の問題は配信できない');
  L.problems.b2 = { rights: 'prohibited', publish: 'hidden' };
  ok(chk() === 0, '利用不可の問題は非公開で残す');
  L.problems.gone = { rights: 'pending', publish: 'hidden' };
  ok(chk() === 1, '問題データに無い ID を台帳に書くと失敗する');
  delete L.problems.gone;
  fs.writeFileSync(path.join(tmp, 'tools/rights_baseline.txt'), [...base, 'n1'].join('\n') + '\n');
  ok(chk() === 1, '既存問題の一覧に新しい問題を足すと失敗する（暫定配信の抜け道を防ぐ）');
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`rights: ${pass} OK${fail ? `, ${fail} NG` : ''}`);
if (fail) process.exit(1);
