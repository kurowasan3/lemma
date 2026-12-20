// 台帳（content/revisions.json）の解説の図の値（figure_hashes）と図の記録（figures, level "figure"）
//   node tests/solution_figures_ledger.test.mjs
// 確かめること
//   ・今までの台帳（figure_hashes・figures が無い）をそのまま読めて、minor・major の記録で形が変わらない（後方互換）
//   ・図の追加・変更・削除は記録するまで点検が失敗し、--record figure で通る。epoch・since・hashes・problems は変わらない
//   ・図の値は内容の値（content hash）と別で、図を変えても minor・major の点検には現れない
//   ・台帳の形の誤り（level・to・時刻順）を見つける
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

// tools/check_revisions.py の figure_hash と同じ計算（キーを並べた詰めた JSON の sha256 の先頭16文字）を別に実装して照合する
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object'
  ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v);
const fhash = (figs) => crypto.createHash('sha256').update(canon(figs)).digest('hex').slice(0, 16);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const py = process.env.PYTHON || 'python3';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// ---- 実データ：今の台帳には図の記録が無く、点検が通る
{
  const raw = fs.readFileSync(path.join(root, 'content/revisions.json'), 'utf8');
  const led = JSON.parse(raw);
  ok(!('figure_hashes' in led) && !('figures' in led), '今の台帳には figure_hashes・figures が無い（図は0件）');
  const out = execFileSync(py, [path.join(root, 'tools/check_revisions.py')], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  ok(/5532問すべて一致/.test(out) && !/解説の図/.test(out), `今の台帳の点検が通り、図の表示が出ない（${out.trim()}）`);
}

// ---- 図が0件の今の台帳は、点検しても読み書きの往復でも1バイトも変わらない
{
  const real = path.join(root, 'content/revisions.json');
  const b0 = fs.readFileSync(real);
  execFileSync(py, [path.join(root, 'tools/check_revisions.py')], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  ok(Buffer.compare(b0, fs.readFileSync(real)) === 0, '点検の実行で今の台帳のファイルは変わらない');
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-figrt-'));
  const code = 'import sys,json\nsys.path.insert(0,sys.argv[1])\nimport check_revisions as C\nfrom pathlib import Path\n'
    + 'C.LEDGER=Path(sys.argv[2])\nC.save_ledger(json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")))';
  const copy = path.join(t, 'revisions.json');
  fs.writeFileSync(copy, b0);
  execFileSync(py, ['-c', code, path.join(root, 'tools'), copy], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  ok(Buffer.compare(b0, fs.readFileSync(copy)) === 0, '今の台帳を読んで書き直しても1バイトも変わらない（図の項目を足さない）');
  fs.rmSync(t, { recursive: true, force: true });
}

// ---- 一時的な複製で
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-figled-'));
fs.mkdirSync(path.join(tmp, 'content/problems'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
fs.copyFileSync(path.join(root, 'tools/check_revisions.py'), path.join(tmp, 'tools/check_revisions.py'));
const LED = path.join(tmp, 'content/revisions.json');
const probs = [
  { id: 'z1', kind: 'written', statement: { tex: 'A' }, answer: { tex: '1' }, solutions: [{ id: 'main', kind: 'main', tex: 's' }] },
  { id: 'z2', kind: 'written', statement: { tex: 'B' }, answer: { tex: '2' } },
];
const write = () => fs.writeFileSync(path.join(tmp, 'content/problems/X.json'), JSON.stringify(probs));
const tr = (args) => {
  try { return { code: 0, out: execFileSync(py, [path.join(tmp, 'tools/check_revisions.py'), ...args], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }) }; }
  catch (x) { return { code: x.status, out: String(x.stdout || '') + String(x.stderr || '') }; }
};
const L = () => JSON.parse(fs.readFileSync(LED, 'utf8'));
write();
ok(tr(['--init']).code === 0 && tr([]).code === 0, '台帳を作ると点検が通る');
ok(!('figure_hashes' in L()) && !('figures' in L()), '図が無ければ figure_hashes・figures を書かない');

// 後方互換：今までの形の台帳で minor・major を記録しても、図の欄は増えず、形も今までどおり
probs[1].statement.tex = 'B（誤字）'; write();
ok(tr(['--record', 'minor', 'z2', '--reason', '誤字', '--at', '2026-12-01T00:00:00Z']).code === 0 && tr([]).code === 0, '今までの形の台帳で minor を記録できる');
ok(Object.keys(L()).join(',') === 'schema,note,hashes,problems', `minor の記録で台帳の項目は今までどおり（${Object.keys(L()).join(',')}）`);
probs[1].answer.tex = '3'; write();
ok(tr(['--record', 'major', 'z2', '--reason', '答えの変更', '--at', '2026-12-02T00:00:00Z']).code === 0 && tr([]).code === 0, '今までの形の台帳で major を記録できる');
ok(Object.keys(L()).join(',') === 'schema,note,hashes,problems' && L().problems.z2.epoch === 2, 'major の記録でも項目は今までどおり、版は 2');
const before = L();

// 図の追加：記録するまで失敗し、figure で記録すると通る
const FIG = [{ id: '共通接線', type: 'plot', place: { part: '', at: 'end' }, caption: 'c', alt: 'a', mode: '2d', exprs: ['y=x^2'], view: [-1, 1, -1, 1] }];
probs[0].solution_figures = FIG; write();
let r = tr([]);
ok(r.code === 1 && /解説の図が台帳と違う問題が 1問/.test(r.out) && /--record figure/.test(r.out), '図を足すと、記録するまで点検が失敗する');
ok(!/内容が台帳と違う/.test(r.out), '図の追加は内容の値（minor・major の点検）には現れない');
ok(tr(['--record', 'figure', 'z1']).code !== 0, '理由の無い図の記録は断る');
ok(tr(['--record', 'figure', 'z1', '--reason', '追加', '--force']).code !== 0, '図の記録に --force は使えない');
ok(tr(['--record', 'figure', 'zz', '--reason', '追加']).code !== 0, '無い問題の図は記録できない');
ok(tr(['--record', 'figure', 'z1', '--reason', '共通接線の図を追加', '--at', '2026-12-03T00:00:00Z']).code === 0 && tr([]).code === 0, '図の記録で点検が通る');
let led = L();
ok(JSON.stringify(led.hashes) === JSON.stringify(before.hashes) && JSON.stringify(led.problems) === JSON.stringify(before.problems),
  '図の記録で hashes・problems（epoch・since・history）は変わらない');
ok(typeof led.figure_hashes.z1 === 'string' && led.figure_hashes.z1.length === 16, 'figure_hashes に図の値が入る');
const h1 = led.figures.z1.history;
ok(h1.length === 1 && h1[0].level === 'figure' && h1[0].from === null && h1[0].to === led.figure_hashes.z1 && h1[0].reason === '共通接線の図を追加',
  '図の記録：level figure・from null（追加）・to＝図の値・理由');
ok(tr(['--record', 'figure', 'z1', '--reason', '同じ']).code !== 0, '図が台帳と同じなら記録することが無い');
ok(led.figure_hashes.z1 === fhash(FIG), '追加：figure_hashes の値は図の内容から別に計算した値と一致');
{
  const b = fs.readFileSync(LED);
  ok(tr([]).code === 0 && Buffer.compare(b, fs.readFileSync(LED)) === 0, '図のある台帳も、点検だけではファイルが変わらない');
}

// 図の変更・削除
probs[0].solution_figures = [{ ...FIG[0], exprs: ['y=x^2', 'y=2x-1'] }]; write();
ok(tr([]).code === 1, '図を変えると記録するまで点検が失敗する');
ok(tr(['--record', 'figure', 'z1', '--reason', '接線を追加', '--at', '2026-12-03T01:00:00Z']).code === 0 && tr([]).code === 0, '図の変更を記録すると通る');
{
  const l2 = L(), h = l2.figures.z1.history;
  ok(h.length === 2 && h[1].from === fhash(FIG) && h[1].to === fhash(probs[0].solution_figures) && l2.figure_hashes.z1 === h[1].to,
    '変更：from＝前の図の値・to＝今の図の値・figure_hashes を更新');
  ok(h[0].to === h[1].from, '変更：記録が前の記録の to からつながる');
  // 別の問題にも図を足す。z1 の記録・値は変わらない。2問をまとめて記録もできる
  probs[1].solution_figures = [{ ...FIG[0], id: '別の図' }];
  probs[0].solution_figures = [{ ...FIG[0], exprs: ['y=x^2', 'y=2x-1', 'y=0'] }];
  write();
  const r2 = tr([]);
  ok(r2.code === 1 && /解説の図が台帳と違う問題が 2問/.test(r2.out), '2問の図の変更を両方見つける');
  ok(tr(['--record', 'figure', 'z1', 'z2', '--reason', '図をそろえる', '--at', '2026-12-03T01:30:00Z']).code === 0 && tr([]).code === 0, '2問をまとめて記録できる');
  const l3 = L();
  ok(l3.figure_hashes.z2 === fhash(probs[1].solution_figures) && l3.figures.z2.history.length === 1 && l3.figures.z2.history[0].from === null,
    '2問目：追加として記録（from null）');
  ok(l3.figures.z1.history.length === 3 && l3.figures.z1.history[2].from === h[1].to, '1問目：前の記録からつながる3件目');
  ok(l3.problems.z2.epoch === 2 && JSON.stringify(l3.hashes) === JSON.stringify(before.hashes), '図の記録で版・内容の値は変わらない');
  // z2 の図は外して元に戻す（以下の削除のテストを z1 だけで行うため）
  delete probs[1].solution_figures; write();
  ok(tr(['--record', 'figure', 'z2', '--reason', '外す', '--at', '2026-12-03T01:40:00Z']).code === 0, '2問目の図を外して記録');
  ok(!('z2' in L().figure_hashes) && L().figures.z2.history.length === 2, '2問目：figure_hashes から外れ、記録は2件残る');
}
delete probs[0].solution_figures; write();
ok(tr([]).code === 1, '図を消すと記録するまで点検が失敗する');
ok(tr(['--record', 'figure', 'z1', '--reason', '図を外す', '--at', '2026-12-03T02:00:00Z']).code === 0 && tr([]).code === 0, '図の削除を記録すると通る');
led = L();
ok(!('z1' in led.figure_hashes) && led.figures.z1.history.length === 4 && led.figures.z1.history[3].to === null
  && led.figures.z1.history[3].from === led.figures.z1.history[2].to, '削除で figure_hashes から外れ、記録（from＝最後の値・to null）は残る');
ok(Object.keys(led.figure_hashes).length === 0 && 'figure_hashes' in led, '図が全部外れても figure_hashes は空の項目として残る（記録との対応のため）');
ok(led.problems.z2.epoch === 2 && !('z1' in led.problems), 'どの図の記録でも版（epoch）は変わらない');

// 図を消した後も minor・major はそのまま記録できる（図の欄が残っていても読める）
probs[0].statement.tex = 'A（誤字）'; write();
ok(tr(['--record', 'minor', 'z1', '--reason', '誤字', '--at', '2026-12-04T00:00:00Z']).code === 0 && tr([]).code === 0, '図の欄のある台帳でも minor を記録できる');

// 台帳の形の誤りを見つける
const bad = (mut, msg, word) => {
  const good = fs.readFileSync(LED, 'utf8');
  const o = JSON.parse(good); mut(o); fs.writeFileSync(LED, JSON.stringify(o));
  const x = tr([]);
  ok(x.code === 1 && x.out.includes(word), `${msg}（${x.out.split('\n').find(l => l.includes(word)) || x.out.trim()}）`);
  fs.writeFileSync(LED, good);
};
bad(o => { o.figures.z1.history[0].level = 'minor'; }, '図の記録の level が figure でない', 'level minor は figure');
bad(o => { o.figures.z1.history[3].to = 'ffffffffffffffff'; }, '図の記録の最後の to が figure_hashes と違う', '最後の to');
bad(o => { o.figures.z1.history.reverse(); }, '図の記録が時刻順でない', '時刻順');
bad(o => { o.figures.z1.history[1].reason = ''; }, '図の記録に理由が無い', 'reason');
bad(o => { o.figure_hashes.z9 = 'aaaaaaaaaaaaaaaa'; }, 'figures に記録の無い figure_hashes', 'figures に図の記録がありません');
bad(o => { o.problems.z2.history.push({ level: 'figure', at: '2026-12-05T00:00:00Z', from: 'a', to: o.hashes.z2, reason: 'x' }); }, 'problems の履歴に figure を混ぜない', 'level figure は minor か major');

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`solution_figures_ledger: ${pass} OK${fail ? `, ${fail} NG` : ''}`);
if (fail) process.exit(1);
