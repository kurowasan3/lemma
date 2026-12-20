// Lemma の検査をまとめて実行する（GitHub Actions でも同じものを実行）
//   node tests/run.mjs          データと単体テスト
//   node tests/run.mjs --e2e    ブラウザでの通し操作も（Playwright が必要）
//   --skip=a,b  名前（テストのファイル名。例 solid_region.test.mjs）が一致する工程をとばす
//   --only=a,b  名前が一致する工程だけを実行する（GitHub Actions で、工程を並行するジョブに分けるため。.github/workflows/ci.yml）
//   --list      工程の名前（ファイル名）を並べるだけ
//   --skip・--only の名前がどの工程にも一致しないときは、書き間違いとして失敗にする（分けた工程が黙って抜けないように）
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
  ['解説の図の点検（点の参照・直角・式・スライダー・置き場所・段階）', 'node', ['tools/solution_figures_check.mjs']],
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
  ['計算トレーニングのテンプレート（捨てられる問題が無い・採点の答えが正しく読める）', 'node', ['tests/drill_templates.test.mjs']],
  ['計算の解答の記録 drill.log（足す・上限・合わせ方・消した印・旧版の端末との同期・点検と修復）', 'node', ['tests/drill_log.test.mjs']],
  ['計算の手応え（解法カードごとの目安・しきい値の境目・混合の見分け・問題ごとのカード）', 'node', ['tests/drill_feel.test.mjs']],
  ['ホーム画面アプリのはね返り止め（端でさらに引っぱる動きだけを止める）', 'node', ['tests/page_bounce.test.mjs']],
  ['catalog.js の単体テスト（getProblem・v0.6 の学習記録）', 'node', ['tests/catalog.test.mjs']],
  ['解法の習熟度（mastery.js）の単体テスト', 'node', ['tests/mastery.test.mjs']],
  ['品質監査（人の記入の検証・優先順）の単体テスト', py, ['tests/audit_problems_test.py']],
  ['自動検証（verify_math）の単体テスト', py, ['tests/verify_math_test.py']],
  ['管理表の「答えの図」列の読み取り', py, ['tests/answer_figures_test.py']],
  ['管理表の「解説の図」列の読み取りと Schema', py, ['tests/solution_figures_import_test.py']],
  ['取り込みの安全装置（古い管理表で項目が消えるのを止める）', py, ['tests/import_guard_test.py']],
  ['管理表の解法の列（旧列からの変換・2列の差分更新・止まるべき入力・書いたあとの確かめ）', py, ['tests/xlsx_technique_columns_test.py']],
  ['本文の置き方と監査ツールの異常系（compare_data・check_answers・build_dist・validate_new）', py, ['tests/data_tools_test.py']],
  ['解法カードの主な解法（問題ごとに確かめた結びつき）', py, ['tests/technique_links_test.py']],
  ['解法カードの解説の拡張項目（単元・公式・使える条件・典型例・誤用・習得段階）の形', py, ['tests/technique_fields_test.py']],
  ['解法カードの公式と条件（回転体・互除法・ド・モアブル・漸化式の具体例と境界）', py, ['tests/technique_math_test.py']],
  ['自動検証の記録が今のデータと合っているか（内容が変わった問題の数）', py, ['tools/verify_math.py', '--status']],
  ['推薦のストレステスト（架空の学習者8人）', 'node', ['tests/recommend.test.mjs']],
  ['同期の単体テスト（記録の合わせ方・にせ Supabase との通信）', 'node', ['tests/sync.test.mjs']],
  ['学習記録の保存・点検・バックアップ・移行（store.js）の単体テスト', 'node', ['tests/store.test.mjs']],
  ['学習記録の保全の境界条件（新しい schema・バックアップ形式・保存先の障害・複数タブ・移行の再試行）', 'node', ['tests/store_edge.test.mjs']],
  ['学習記録の点検ツール（v0.6 の実際の記録にエラーが無い）', 'node', ['tools/audit_state.mjs', 'tests/fixtures/state-v0.6.json']],
  ['サーバー側の書き込み制限（supabase/guard.sql を PostgreSQL＝PGlite で）', 'node', ['tests/server_guard.test.mjs']],
  ['問題の内容の版と学習記録（台帳の点検・改題前の記録を習熟・復習に使わない・消さない・合わせ方・サーバー制限）', 'node', ['tests/revisions.test.mjs']],
  ['台帳の解説の図の値（figure_hashes・level figure・今までの台帳との互換）', 'node', ['tests/solution_figures_ledger.test.mjs']],
  ['問題の内容の版と学習記録：実データでの監査（解説・解法・難易度の変更・古いアプリ・異なる版の端末・メモ・復元）', 'node', ['tests/revisions_audit.test.mjs']],
  ['CSS の変数に定義の無いものが無い', 'node', ['tools/css_unused.mjs', '--check']],
  ['解説の小問見出し（全問を画面と同じ関数で組み立てて、崩れが0）', 'node', ['tools/solution_stats.mjs', '--check']],
  ['グラフの標本の取り方（跳び・端・速い振動）と後片付け（graph.js・graph3d.js）', 'node', ['tests/graph_sampling.test.mjs']],
  ['記録の集計（4つの数・日ごとの履歴・記録の分布。records.js・tools/log_stats.mjs）', 'node', ['tests/records.test.mjs']],
  ['空間の断面：不等式で表す立体の数値の S(t)・体積（方法 A の値・方法 B の範囲・多面体と手で求めた式との照合・見落とし・範囲の端・箱・輪郭）', 'node', ['tests/solid_region.test.mjs']],
  ['空間の断面 P3b：問題の解説から開く立体の対応表（台帳の ID・式・体積が答えと一致・問題データの答えが変わっていない）', 'node', ['tests/solid_links.test.mjs']],
  ['空間の断面：視点の刻み・座標の範囲と丸め・画面の組み立てと後片付け・描画（DOM の代役）', 'node', ['tests/solid_view.test.mjs']],
  ['空間の断面 P4c：リンクを読む・作る（読み戻すと元どおり・手で書いたリンク・読めない所の知らせ・保存も URL の書き換えもしない）', 'node', ['tests/solid_url.test.mjs']],
  ['空間の断面 P4d-1：曲面の切り口（読み込み・細い切り口・予選決勝法の最小・最大が答えと一致・必ず含む範囲・等高線・曲面のリンク）', 'node', ['tests/solid_surface.test.mjs']],
  ['複素数平面・ベクトルの式（plane.js）の単体テスト', 'node', ['tests/plane.test.mjs']],
  ['問題の図（自動で取り出した式・管理表の「図の式」）', 'node', ['tests/figures.test.mjs']],
  ['解説の図の意味の点検（tools/solution_figures_check.mjs）', 'node', ['tests/solution_figures.test.mjs']],
  ['解説の図の差し込み（js/solfig.js。全問の節の構造・図が無ければ同じ HTML・置ける節が今までと同じ）', 'node', ['tests/solfig.test.mjs']],
  ['配信用の dist/（必要なファイルだけ・js がすべて sw.js の FILES に・版が揃う・CSP・配信してはいけないものが無い）', py, ['tools/build_dist.py', path.join(tmp, 'dist')]],
];
if (process.argv.includes('--e2e')) steps.push(['ブラウザでの通し操作', 'node', ['tests/e2e.mjs']], ['解答の形式（記述式・選択式・自己採点）', 'node', ['tests/e2e_modes.mjs']], ['配信用の dist/ を CSP つきで動かす', 'node', ['tests/e2e_dist.mjs']], ['画面の測定（コントラスト・フォーカス・aria-pressed。自動で測れる範囲だけ）', 'node', ['tests/e2e_ui.mjs']], ['演習画面の配置とキーパッド（Chromium）', 'node', ['tests/e2e_player.mjs']], ['検索の遷移と復元・絞り込み（Phase 6）', 'node', ['tests/e2e_search.mjs']], ['定着度・日ごとの履歴・PC の配置（Phase 7）', 'node', ['tests/e2e_map.mjs']], ['U2 の e2e の準備：保存の見張りと前提', 'node', ['tests/e2e_u2_prep.mjs']], ['空間の断面：画面の操作・後片付け・データの保護 D1〜D4・44px とコントラスト・オフライン・読み込みの失敗・Worker（Chromium）', 'node', ['tests/e2e_solid.mjs']], ['解説の図：位置・描画と失敗・後片付け・大きく開く・既存のグラフの動き（Chromium）', 'node', ['tests/e2e_solfig.mjs']]);

// 工程の名前：実行するファイル（tests/… や tools/… の最後の部分）。python -c などの式だけの工程は、表示名の頭
const keyOf = ([name, , args]) => { const f = args.find(a => /\.(mjs|js|py)$/.test(a)); return f ? path.basename(f) : name; };
const listArg = (k) => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3).split(',').map(x => x.trim()).filter(Boolean) : null; };
const skip = listArg('skip'), only = listArg('only');
if (process.argv.includes('--list')) { for (const st of steps) console.log(keyOf(st)); process.exit(0); }
let failed = 0;
for (const [k, names] of [['skip', skip], ['only', only]]) {
  for (const n of names || []) if (!steps.some(st => keyOf(st) === n)) { console.log(`✗ --${k} の「${n}」に一致する工程がありません（書き間違い？ --list で確かめる）`); failed++; }
}
const run = steps.filter(st => (!only || only.includes(keyOf(st))) && !(skip || []).includes(keyOf(st)));
if (skip || only) console.log(`${run.length} / ${steps.length} 工程を実行する（${only ? `--only=${only.join(',')}` : `--skip=${skip.join(',')}`}）`);
for (const [name, cmd, args] of run) {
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
