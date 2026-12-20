// 解説の図（solution_figures）の意味の点検（docs/solution-figures-design.md §1・§4・§5）
//   node tools/solution_figures_check.mjs [content フォルダ]    … すべての問題を点検（誤りがあれば終了コード 1）
//
// 形（欄の型・必須・種類ごとの欄の組み合わせ）は JSON Schema（tools/schema/problem.schema.json・tools/check_schema.py）で調べる。
// ここでは Schema では調べられないことを調べる：
//   図の名前の重なり・置き場所の小問が解説にあるか・グラフの式が読めるか・スライダーの文字（予約文字・式に出る文字との対応・範囲）・
//   図形の点の参照・要素の退化（長さ 0・一直線上の角）・直角の印が直角か・段階の番号と名前・代替テキストに数式を書いていないか
// 置き場所の小問は、アプリと同じ規則（js/solution.js の formatSolution・solutionSections で節に分け、
// js/solfig.js の availableParts で節と小問を対応させる）で確かめる。アプリが図を差し込むときと同じ関数を使う。
// 解説の LaTeX → HTML は tools/latex_html.py（データを作るときと同じ）を使う。
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { analyze } from '../js/graph.js';
import { analyzePlane } from '../js/plane.js';
import { formatSolution, solutionSections } from '../js/solution.js';
import { availableParts } from '../js/solfig.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const RESERVED = { '2d': ['x', 'y', 't', 'θ', 'r'], complex: ['x', 'y', 't', 'θ', 'r', 'z', 'i'] };
export const MAX_STEPS_PER_SLIDER = 2000;
// 値が min から step ずつの目盛りにのるか（小数の誤差を見込む）
const onGrid = (v, min, step) => { const k = (v - min) / step; return Math.abs(k - Math.round(k)) <= 1e-9 * Math.max(1, Math.abs(k)); };
const RIGHT_TOL = 1e-6;          // 直角の印：|cos∠| がこれを超えたら直角でない
const COLLINEAR_TOL = 1e-9;      // 角の印：3点が一直線（外積 / 辺の長さの積）

// 解説の HTML → 置ける節の一覧（'' は解説全体。'(1)' などの小問、'別解'）
//   節と小問の対応は js/solfig.js（アプリの差し込みと同じ）。全問で置きかえる前の版と同じ結果（tests/solfig.test.mjs）
export function partsOf(solutionHtml) {
  return availableParts(solutionSections(formatSolution(solutionHtml || '')));
}

// 式の解析結果から、スライダーになる文字（式に出てくる定数の文字）を集める
function paramsOfAnalysis(a) {
  const out = new Set();
  if (a && a.params instanceof Set) for (const v of a.params) out.add(v);
  return out;
}

function checkPlot(fig, err) {
  const mode = fig.mode || '2d';
  const used = new Set();
  let results;
  if (mode === 'complex') {
    try { results = analyzePlane(fig.exprs, 'complex'); }
    catch (e) { err(`式を読めません：${e.message}`); return; }
  } else {
    results = fig.exprs.map((src) => { try { return { a: analyze(src) }; } catch (e) { return { error: e.message }; } });
  }
  results.forEach((r, i) => {
    const src = fig.exprs[i];
    if (!r || r.error || !r.a) { err(`式 ${i + 1}「${src}」を読めません${r && r.error ? `：${r.error}` : ''}`); return; }
    if (r.a.kind === 'error' || r.a.kind === 'empty') { err(`式 ${i + 1}「${src}」は描けません（${r.a.kind}${r.a.message ? `：${r.a.message}` : ''}）`); return; }
    for (const v of paramsOfAnalysis(r.a)) used.add(v);
  });
  const params = fig.params || {};
  const reserved = RESERVED[mode] || RESERVED['2d'];
  for (const [name, p] of Object.entries(params)) {
    if (reserved.includes(name)) err(`スライダーの文字「${name}」は予約文字なので使えません（${reserved.join('・')} 以外にする）`);
    if (!(p.min < p.max)) err(`スライダー「${name}」：最小 ${p.min} が最大 ${p.max} より小さくありません`);
    if (!(p.step > 0)) err(`スライダー「${name}」：刻み ${p.step} が正ではありません`);
    else if ((p.max - p.min) / p.step > MAX_STEPS_PER_SLIDER) err(`スライダー「${name}」：刻みが細かすぎます（${MAX_STEPS_PER_SLIDER} 段まで）`);
    if (!(p.init >= p.min && p.init <= p.max)) err(`スライダー「${name}」：初期値 ${p.init} が範囲 ${p.min}..${p.max} の外です`);
    else if (p.step > 0 && !onGrid(p.init, p.min, p.step)) err(`スライダー「${name}」：初期値 ${p.init} が刻み ${p.step} の目盛り（${p.min} から ${p.step} ずつ）にのっていません`);
    if (!used.has(name)) err(`スライダー「${name}」の文字は、どの式にも出てきません`);
  }
  for (const v of used) if (!(v in params)) err(`式に出てくる文字「${v}」のスライダーがありません（「スライダー：${v} 最小..最大, 刻み …, 初期 …」を書く）`);
  return fig.exprs.length;
}

const dist = (P, Q) => Math.hypot(P[0] - Q[0], P[1] - Q[1]);

function checkGeom(fig, err) {
  const pts = fig.points || {};
  for (const [n, xy] of Object.entries(pts)) {
    if (!Array.isArray(xy) || xy.length !== 2 || !xy.every(Number.isFinite)) err(`点「${n}」の座標が有限の数2つではありません`);
  }
  const P = (name, where) => {
    if (!(name in pts)) { err(`${where}：点「${name}」が定義されていません（「点：」に書く）`); return null; }
    return pts[name];
  };
  const ids = new Set();
  (fig.items || []).forEach((it, i) => {
    const where = `要素 ${i + 1}（${it.k}）`;
    if (it.id) { if (ids.has(it.id)) err(`${where}：要素の名前「${it.id}」が重なっています`); ids.add(it.id); }
    const refs = (arr, n) => {
      if (!Array.isArray(arr) || (n && arr.length !== n)) { err(`${where}：点の数が ${n} ではありません`); return null; }
      const xs = arr.map(a => P(a, where));
      return xs.every(Boolean) ? xs : null;
    };
    switch (it.k) {
      case 'point': P(it.p, where); break;
      case 'segment': case 'line': case 'len': {
        const xs = refs(it.p, 2);
        if (xs && dist(xs[0], xs[1]) === 0) err(`${where}：2点「${it.p.join(' ')}」が同じ位置です（長さ 0）`);
        if (it.k === 'len' && it.text && it.text.includes('$')) err(`${where}：図の中の文字に数式（$）は使えません`);
        break;
      }
      case 'polygon': {
        if (!Array.isArray(it.p) || it.p.length < 3) { err(`${where}：多角形は3点以上`); break; }
        const xs = refs(it.p, 0);
        if (xs) for (let j = 0; j < xs.length; j++) if (dist(xs[j], xs[(j + 1) % xs.length]) === 0) err(`${where}：隣り合う点「${it.p[j]}」「${it.p[(j + 1) % xs.length]}」が同じ位置です`);
        break;
      }
      case 'circle': {
        const c = P(it.c, where);
        if (('r' in it) === ('through' in it)) err(`${where}：円は半径（r）か通る点（through）のどちらか1つで決める`);
        if ('r' in it && !(it.r > 0)) err(`${where}：半径 ${it.r} が正ではありません`);
        if ('through' in it) { const q = P(it.through, where); if (c && q && dist(c, q) === 0) err(`${where}：通る点が中心と同じ位置です`); }
        break;
      }
      case 'arc': {
        const c = P(it.c, where), a = P(it.from, where), b = P(it.to, where);
        if (c && a && dist(c, a) === 0) err(`${where}：弧の始点が中心と同じ位置です`);
        if (c && b && dist(c, b) === 0) err(`${where}：弧の終点の方向が決まりません（中心と同じ位置）`);
        break;
      }
      case 'angle': case 'right': {
        const xs = refs(it.p, 3);
        if (!xs) break;
        const [A, B, C] = xs;
        const u = [A[0] - B[0], A[1] - B[1]], v = [C[0] - B[0], C[1] - B[1]];
        const lu = Math.hypot(...u), lv = Math.hypot(...v);
        if (lu === 0 || lv === 0) { err(`${where}：頂点「${it.p[1]}」と同じ位置の点があります`); break; }
        const cross = (u[0] * v[1] - u[1] * v[0]) / (lu * lv), cos = (u[0] * v[0] + u[1] * v[1]) / (lu * lv);
        if (Math.abs(cross) <= COLLINEAR_TOL) err(`${where}：3点「${it.p.join(' ')}」が一直線上にあり，角が決まりません`);
        else if (it.k === 'right' && Math.abs(cos) > RIGHT_TOL) err(`${where}：∠${it.p.join('')} は直角ではありません（cos = ${cos.toFixed(6)}）。座標か要素を確かめてください`);
        if (it.label && it.label.includes('$')) err(`${where}：図の中の文字に数式（$）は使えません`);
        break;
      }
      case 'label':
        P(it.at, where);
        if (it.text && it.text.includes('$')) err(`${where}：図の中の文字に数式（$）は使えません`);
        break;
      default: err(`${where}：要素の種類「${it.k}」は使えません`);
    }
  });
  return { count: (fig.items || []).length, ids };
}

// 1つの問題の点検。solutionHtml：その問題の解説の HTML（latex_html.render の結果）。戻り値：誤りの一覧（文字列）
export function checkProblem(p, solutionHtml) {
  const errs = [];
  const figs = p.solution_figures;
  if (figs === undefined) return errs;
  if (!Array.isArray(figs) || !figs.length) return [`${p.id}: solution_figures は1つ以上の図の配列にしてください`];
  const parts = partsOf(solutionHtml);
  const names = new Set();
  figs.forEach((fig, fi) => {
    const tag = `${p.id} 図「${fig.id ?? fi + 1}」`;
    const err = (m) => errs.push(`${tag}: ${m}`);
    if (names.has(fig.id)) err('図の名前が重なっています（問題の中で一意にする）');
    names.add(fig.id);
    if (fig.place && !parts.has(fig.place.part)) {
      err(`置き場所の節「${fig.place.part || '全体'}」が解説にありません（ある節：${[...parts].map(x => x || '全体').join('・')}）`);
    }
    if (fig.view) {
      const [x0, x1, y0, y1] = fig.view;
      if (![x0, x1, y0, y1].every(Number.isFinite) || !(x0 < x1) || !(y0 < y1)) err(`表示範囲 ${JSON.stringify(fig.view)} が正しくありません`);
    }
    if (typeof fig.alt === 'string' && fig.alt.includes('$')) err('代替テキスト（alt）は読み上げ用の平文にしてください（$ の数式は使えない）');
    for (const k of ['caption', 'alt', 'title', 'fallback']) {
      if (k in fig && (typeof fig[k] !== 'string' || !fig[k].trim())) err(`${k} が空です（書かないなら欄ごと省く。caption・alt は必須）`);
    }
    let count = 0, ids = new Set();
    if (fig.type === 'plot') {
      if (fig.points || fig.items) err('グラフ（plot）に図形の欄（points・items）は書けません');
      count = checkPlot(fig, err) || 0;
    } else if (fig.type === 'geom') {
      if (fig.exprs || fig.mode || fig.params) err('図形（geom）にグラフの欄（exprs・mode・params）は書けません');
      ({ count, ids } = checkGeom(fig, err));
    } else {
      err(`種類「${fig.type}」は使えません（plot・geom）`);
      return;
    }
    if (fig.steps) {
      const seen = new Set();
      if (fig.steps.length < 2) err('段階は2つ以上にしてください');
      fig.steps.forEach((st, si) => {
        if (!st.show || !st.show.length) err(`段階 ${si + 1}：表示するものがありません`);
        for (const s of st.show || []) {
          let key;
          if (Number.isInteger(s)) {
            if (s < 0 || s >= count) err(`段階 ${si + 1}：番号 ${s + 1} の${fig.type === 'plot' ? '式' : '要素'}はありません（1〜${count}）`);
            key = `#${s}`;
          } else if (fig.type === 'geom' && ids.has(s)) {
            key = `#${(fig.items || []).findIndex(it => it.id === s)}`;
          } else {
            err(`段階 ${si + 1}：「${s}」という${fig.type === 'plot' ? '式（グラフでは番号で指定）' : '名前の要素'}はありません`);
            continue;
          }
          if (seen.has(key)) err(`段階 ${si + 1}：同じものが2つの段階に入っています（${Number.isInteger(s) ? s + 1 : s}）`);
          seen.add(key);
        }
      });
    }
  });
  return errs;
}

// 解説の LaTeX → HTML（データを作るときと同じ tools/latex_html.py）。{id: tex} → {id: html}
export function renderSolutions(map) {
  const code = 'import json,sys\nsys.path.insert(0, sys.argv[1])\nfrom latex_html import render\n' +
    'd=json.load(sys.stdin)\nprint(json.dumps({k: render(v, {"id": k, "unknown": set()}) for k, v in d.items()}, ensure_ascii=False))';
  const out = execFileSync(process.env.PYTHON || 'python3', ['-c', code, path.join(ROOT, 'tools')],
    { input: JSON.stringify(map), maxBuffer: 64 << 20, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  return JSON.parse(out.toString());
}

function main() {
  const content = path.resolve(process.argv[2] || path.join(ROOT, 'content'));
  const problems = [];
  for (const f of fs.readdirSync(path.join(content, 'problems')).filter(f => f.endsWith('.json')).sort()) {
    for (const p of JSON.parse(fs.readFileSync(path.join(content, 'problems', f), 'utf8'))) problems.push(p);
  }
  const withFig = problems.filter(p => p.solution_figures !== undefined);
  const html = withFig.length ? renderSolutions(Object.fromEntries(withFig.map(p => [p.id, (p.solutions && p.solutions[0] && p.solutions[0].tex) || '']))) : {};
  const errs = withFig.flatMap(p => checkProblem(p, html[p.id]));
  const nfig = withFig.reduce((s, p) => s + (Array.isArray(p.solution_figures) ? p.solution_figures.length : 0), 0);
  if (errs.length) {
    console.log(`解説の図に誤りが ${errs.length}件あります：`);
    errs.forEach(e => console.log('  ' + e));
    process.exit(1);
  }
  console.log(`解説の図：${problems.length}問を点検（図のある問題 ${withFig.length}問・図 ${nfig}個）、誤り 0件`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
