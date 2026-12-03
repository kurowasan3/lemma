// Lemma の検査をまとめて実行する（GitHub Actions でも同じものを実行）
//   node tests/run.mjs          データと単体テスト
//   node tests/run.mjs --e2e    ブラウザでの通し操作も（Playwright が必要）
// どれか1つでも失敗したら終了コード 1。
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const py = process.env.PYTHON || 'python3';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-'));

const steps = [
  ['データの監査（ID の重複・消えた ID・一覧と本文の一致）', py, ['tools/audit_data.py']],
  ['正規データの Schema', py, ['tools/check_schema.py']],
  ['content/ から data/ を作り直すと同じになる', py, ['-c', `
import json, sys, subprocess
sys.path.insert(0, 'tools')
import build_app_data as BA, compare_data as CD
r = BA.build('content', ${JSON.stringify(path.join(tmp, 'data'))})
ok = CD.report(CD.compare('data', ${JSON.stringify(path.join(tmp, 'data'))}))
v = json.load(open('data/index.json')).get('dataVersion')
if v != r['dataVersion']:
    print('data/ の dataVersion', v, 'と content/ から作った', r['dataVersion'], 'が違う → python3 tools/build_app_data.py'); ok = False
sys.exit(0 if ok else 1)`]],
  ['内蔵問題の書き出し（builtin.json・methods.json）が js/content.js と同じ', 'node', ['-e', `
const { execFileSync } = require('child_process'); const fs = require('fs'); const p = require('path');
const t = ${JSON.stringify(path.join(tmp, 'content'))};
fs.mkdirSync(t, { recursive: true }); fs.copyFileSync('content/taxonomy.json', p.join(t, 'taxonomy.json'));
execFileSync('node', ['tools/builtin_to_content.mjs', t]);
let ok = true;
for (const f of ['problems/builtin.json', 'methods.json']) {
  if (fs.readFileSync(p.join(t, f), 'utf8') !== fs.readFileSync(p.join('content', f), 'utf8')) { console.log(f + ' が古い → node tools/builtin_to_content.mjs'); ok = false; }
}
process.exit(ok ? 0 : 1);`]],
  ['解法カードと問題の結びつき（参照先・循環・ID の消失・索引との整合）', py, ['tools/audit_techniques.py']],
  ['入力用の答え（読める・正解を入れると正解になる）', 'node', ['tools/check_answers.mjs', 'data']],
  ['選択式の選択肢（content/choices.json）が入力用の答えと合っている', 'node', ['tools/make_choices.mjs', 'content', '--check']],
  ['問題の図（content/figures.json）が問題文と合っている', 'node', ['tools/make_figures.mjs', 'content', '--check']],
  ['すべての数式を KaTeX で描画できる', 'node', ['tools/check_katex.cjs']],
  ['自動採点の回帰テスト', 'node', ['tests/answer.test.mjs']],
  ['catalog.js の単体テスト（getProblem・v0.6 の学習記録）', 'node', ['tests/catalog.test.mjs']],
  ['解法の習熟度（mastery.js）の単体テスト', 'node', ['tests/mastery.test.mjs']],
  ['品質監査（人の記入の検証・優先順）の単体テスト', py, ['tests/audit_problems_test.py']],
  ['自動検証（verify_math）の単体テスト', py, ['tests/verify_math_test.py']],
  ['管理表の「答えの図」列の読み取り', py, ['tests/answer_figures_test.py']],
  ['取り込みの安全装置（古い管理表で項目が消えるのを止める）', py, ['tests/import_guard_test.py']],
  ['本文の置き方と監査ツールの異常系（compare_data・check_answers・build_dist・validate_new）', py, ['tests/data_tools_test.py']],
  ['解法カードの主な解法（問題ごとに確かめた結びつき）', py, ['tests/technique_links_test.py']],
  ['自動検証の記録が今のデータと合っているか（内容が変わった問題の数）', py, ['tools/verify_math.py', '--status']],
  ['推薦のストレステスト（架空の学習者8人）', 'node', ['tests/recommend.test.mjs']],
  ['同期の単体テスト（記録の合わせ方・にせ Supabase との通信）', 'node', ['tests/sync.test.mjs']],
  ['学習記録の保存・点検・バックアップ・移行（store.js）の単体テスト', 'node', ['tests/store.test.mjs']],
  ['学習記録の保全の境界条件（新しい schema・バックアップ形式・保存先の障害・複数タブ・移行の再試行）', 'node', ['tests/store_edge.test.mjs']],
  ['学習記録の点検ツール（v0.6 の実際の記録にエラーが無い）', 'node', ['tools/audit_state.mjs', 'tests/fixtures/state-v0.6.json']],
  ['サーバー側の書き込み制限（supabase/guard.sql を PostgreSQL＝PGlite で）', 'node', ['tests/server_guard.test.mjs']],
  ['CSS の変数に定義の無いものが無い', 'node', ['tools/css_unused.mjs', '--check']],
  ['解説の小問見出し（全問を画面と同じ関数で組み立てて、崩れが0）', 'node', ['tools/solution_stats.mjs', '--check']],
  ['グラフの標本の取り方（跳び・端・速い振動）と後片付け（graph.js・graph3d.js）', 'node', ['tests/graph_sampling.test.mjs']],
  ['記録の集計（4つの数・日ごとの履歴・記録の分布。records.js・tools/log_stats.mjs）', 'node', ['tests/records.test.mjs']],
  ['立体の切断（S2a）：三角関数の表の独立検証 U1（BigInt の区間演算）', 'node', ['tests/solid_u1.mjs']],
  ['立体の切断（S2a）：検査・符号・断面・誤差の上限・数え上げ（凸包の方法と照合）', 'node', ['tests/solid.test.mjs']],
  ['立体の切断（S2a）：描く物の一覧（層・線の種類・二重に描かない）', 'node', ['tests/solid_scene.test.mjs']],
  ['空間の断面 P2a：不等式で表す立体の数値の S(t)・体積（方法 A の値・方法 B の範囲・多面体の厳密な値と手で求めた式との照合・見落とし・範囲の端）', 'node', ['tests/solid_region.test.mjs']],
  ['空間の断面 P1：座標平面の断面の厳密な点・S(t) の区間ごとの2次式・∫S(t)dt と体積の一致', 'node', ['tests/solid_profile.test.mjs']],
  ['立体の切断（S2b）：直方体・三角柱の検査・§C-14〜16・整数の道と乱数の照合・全向きの数え上げ・X1・一覧の不変条件・X2', 'node', ['tests/solid_s2b.test.mjs']],
  ['立体の切断（S2a）：視点の刻み X2・線の種類の変化 T-V1・6通りの組 T-V2・決定的 T-V3・描画', 'node', ['tests/solid_view.test.mjs']],
  ['複素数平面・ベクトルの式（plane.js）の単体テスト', 'node', ['tests/plane.test.mjs']],
  ['問題の図（自動で取り出した式・管理表の「図の式」）', 'node', ['tests/figures.test.mjs']],
  ['配信用の dist/（必要なファイルだけ・js がすべて sw.js の FILES に・版が揃う・CSP・配信してはいけないものが無い）', py, ['tools/build_dist.py', path.join(tmp, 'dist')]],
];
if (process.argv.includes('--e2e')) steps.push(['ブラウザでの通し操作', 'node', ['tests/e2e.mjs']], ['解答の形式（記述式・選択式・自己採点）', 'node', ['tests/e2e_modes.mjs']], ['配信用の dist/ を CSP つきで動かす', 'node', ['tests/e2e_dist.mjs']], ['画面の測定（コントラスト・フォーカス・aria-pressed。自動で測れる範囲だけ）', 'node', ['tests/e2e_ui.mjs']], ['演習画面の配置とキーパッド（Chromium）', 'node', ['tests/e2e_player.mjs']], ['検索の遷移と復元・絞り込み（Phase 6）', 'node', ['tests/e2e_search.mjs']], ['定着度・日ごとの履歴・PC の配置（Phase 7）', 'node', ['tests/e2e_map.mjs']], ['立体の切断（S2a）：誤差の無い変換と境目（Chromium）', 'node', ['tests/e2e_solid_eft.mjs']], ['U2 の e2e の準備：保存の見張りと前提', 'node', ['tests/e2e_u2_prep.mjs']], ['立体の切断（S2a）：画面の操作・後片付け・データの保護 D1〜D4・44px とコントラスト・オフライン・壊れた立体・T-V4（Chromium）', 'node', ['tests/e2e_solid.mjs']]);

let failed = 0;
for (const [name, cmd, args] of steps) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8' });
  const ok = r.status === 0;
  const out = ((r.stdout || '') + (r.stderr || '')).split('\n')
    .filter(l => l.trim() && !/No character metrics|UserWarning|warn\(msg\)/.test(l));
  console.log(`${ok ? '✓' : '✗'} ${name}（${((Date.now() - t0) / 1000).toFixed(1)}秒）`);
  if (!ok) {
    failed++;
    console.log(out.slice(-25).map(l => '    ' + l).join('\n') || `    ${r.error || '終了コード ' + r.status}`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} 件失敗しました` : '\nすべて通りました');
process.exitCode = failed ? 1 : 0;
