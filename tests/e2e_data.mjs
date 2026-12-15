// 画面の通し操作（e2e）で使う「テスト用の問題データ」（v0.70.16）
//
// e2e は画面の動き（演習・検索・空間の断面など）を、決まった問題（I-EXP-001・A-COM-020・III-INT-097 など）で確かめている。
// それらの多くは権利の台帳（content/rights.json）で配信を止めたので、配信用の data/ には無い。
// そこで e2e では、content/ を一時フォルダに写して権利の台帳を外し、全問を入れたデータを一時フォルダに作って配る。
//   - このデータはテストの間だけ一時フォルダにあり、リポジトリにも配信物（dist/）にも入らない。
//   - 配信用の data/ そのもので画面が動くことは tests/e2e_rights_data.mjs と tests/e2e_dist.mjs で確かめる。
//   - 権利の台帳の規則（どの問題を配信するか）は tests/rights.test.mjs で確かめる。
// このファイルを import すると、環境変数 LEMMA_E2E_DATA_DIR にデータのフォルダを入れる（作るのは1回だけ）。
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const py = process.env.PYTHON || 'python3';

function contentHash() {
  const h = crypto.createHash('sha256');
  const walk = (d) => { for (const f of fs.readdirSync(d).sort()) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else { h.update(p.slice(root.length)); h.update(fs.readFileSync(p)); } } };
  walk(path.join(root, 'content'));
  for (const f of ['tools/build_app_data.py', 'tools/latex_html.py', 'tools/tags.py']) if (fs.existsSync(path.join(root, f))) h.update(fs.readFileSync(path.join(root, f)));
  return h.digest('hex').slice(0, 16);
}

export function e2eDataDir() {
  if (process.env.LEMMA_E2E_DATA_DIR && fs.existsSync(path.join(process.env.LEMMA_E2E_DATA_DIR, 'index.json'))) return process.env.LEMMA_E2E_DATA_DIR;
  const base = path.join(os.tmpdir(), `lemma-e2e-data-${contentHash()}`);
  const out = path.join(base, 'data');
  if (!fs.existsSync(path.join(out, 'index.json'))) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lemma-e2e-content-'));
    fs.cpSync(path.join(root, 'content'), path.join(tmp, 'content'), { recursive: true });
    fs.rmSync(path.join(tmp, 'content/rights.json'));   // 権利の台帳を外す（全問をテスト用に入れる）
    const work = path.join(base, 'work');
    fs.rmSync(work, { recursive: true, force: true });
    execFileSync(py, [path.join(root, 'tools/build_app_data.py'), path.join(tmp, 'content'), work], { stdio: 'pipe' });
    fs.rmSync(out, { recursive: true, force: true });
    fs.renameSync(work, out);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  process.env.LEMMA_E2E_DATA_DIR = out;
  return out;
}

// 配る側：URL の /data/... を、テスト用のデータのフォルダのファイルに置き換える（それ以外は f のまま）
export function mapData(p, f) {
  const dir = process.env.LEMMA_E2E_DATA_DIR;
  if (!dir || !p.startsWith('/data/')) return f;
  const g = path.join(dir, p.slice('/data/'.length));
  return g.startsWith(dir) ? g : f;
}

e2eDataDir();
