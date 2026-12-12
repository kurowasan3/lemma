// 空間の断面のリンク（P4c、v0.56.0）：#solid=src=<式>&box=<範囲>&axis=<軸>&<文字>=<値>[~<最小>~<最大>]
//   開いたときに一度だけ読む（画面の操作では URL を書き換えない）。何も保存しない。DOM を使わない（node で確かめる）
//   - #solid= の後ろが src= で始まるときだけリンクとして読む。それ以外（#solid=cyl3 など）は今までどおり典型例の名前
//   - 読み方：エスケープされたままの文字列を & で分け、それぞれ最初の = で名前と値に分けてから、値ごとに元に戻す
//     （式の中の <= の = で分けない。+ は空白にしない。手で書いたリンクも読める）
//   - 1 文字の名前は文字の定数（a〜w。e・t を除く）。「値」だけか「値~最小~最大」
//   - 読めない所・直した所は notes に（画面が 1 行で知らせる）。式そのものが読めるかは画面が確かめる
//   曲面（v0.58.0・P4d-1）：#solid=f=<曲面の式>&d=<定義域>&box=…&axis=x|y|z&<文字>=…（f= で始まるとき）。読み方は立体と同じ
import { PARAM_LETTERS, paramNames } from './ineq.js';
export const FILE_VERSION = '0.70.12';
export const BOX_DEFAULT = 3, BOX_MIN = 1, BOX_MAX = 20;
// 文字の定数の決まりの範囲（view.js の PARAM_DEFAULT と同じ値）。リンクを作るとき、これと違う範囲だけを書く
export const PARAM_RANGE = Object.freeze({ min: 0.1, max: 3 });

const num = (v) => String(+(+v).toPrecision(12));
const dec = (s) => { try { return { ok: true, v: decodeURIComponent(s) }; } catch { return { ok: false, v: '' }; } };

// raw：URL の #solid= の後ろ（エスケープされたまま）。リンクでなければ null
//   返す：{ src, box, axis, params: { 文字: { value, min, max } }, notes: [文…] }
export function parseSolidLink(raw) {
  raw = String(raw || '');
  if (!raw.startsWith('src=')) return null;
  const notes = [], seen = {};
  for (const seg of raw.split('&')) {
    if (!seg) continue;
    const i = seg.indexOf('='), key = i < 0 ? seg : seg.slice(0, i), d = dec(i < 0 ? '' : seg.slice(i + 1));
    if (!d.ok) { notes.push(`「${dec(key).v || key}」の値を読めませんでした（% の並びが壊れています）`); continue; }
    seen[key] = d.v;
  }
  const out = { src: seen.src || '', box: BOX_DEFAULT, axis: 'z', params: {}, notes };
  if (!out.src) notes.push('式（src）がありません');
  if ('box' in seen) {
    const b = Number(seen.box);
    if (!Number.isFinite(b) || seen.box.trim() === '') notes.push(`範囲「${seen.box}」は数ではありません（${BOX_DEFAULT} にしました）`);
    else if (b < BOX_MIN || b > BOX_MAX) { out.box = Math.max(BOX_MIN, Math.min(BOX_MAX, b)); notes.push(`範囲は ${BOX_MIN}〜${BOX_MAX} です（${out.box} にしました）`); }
    else out.box = b;
  }
  if ('axis' in seen) {
    if (['x', 'y', 'z'].includes(seen.axis)) out.axis = seen.axis;
    else notes.push(`軸「${seen.axis}」は使えません（z にしました）`);
  }
  const names = out.src ? paramNames(out.src).names : [];
  for (const [key, v] of Object.entries(seen)) {
    if (['src', 'box', 'axis'].includes(key)) continue;
    if (!(key.length === 1 && PARAM_LETTERS.includes(key))) { notes.push(`知らない項目「${key}」は使いません`); continue; }
    if (!names.includes(key)) { notes.push(`文字「${key}」は式にありません（使いません）`); continue; }
    const [sv, smin, smax] = v.split('~'), value = Number(sv);
    if (!Number.isFinite(value) || String(sv).trim() === '') { notes.push(`文字 ${key} の値「${v}」は数ではありません（1 にしました）`); continue; }
    let min = PARAM_RANGE.min, max = PARAM_RANGE.max;
    if (smin !== undefined || smax !== undefined) {
      const a = Number(smin), b = Number(smax);
      if (Number.isFinite(a) && Number.isFinite(b) && String(smin).trim() !== '' && String(smax).trim() !== '' && a < b) { min = a; max = b; }
      else notes.push(`文字 ${key} の範囲「${smin ?? ''}〜${smax ?? ''}」は使えません（${PARAM_RANGE.min}〜${PARAM_RANGE.max} にしました）`);
    }
    out.params[key] = { value, min: Math.min(min, value), max: Math.max(max, value) };
  }
  return out;
}

// 今の立体からリンク（# の後ろ）を作る。文字の範囲は決まりの範囲と違うときだけ書く。文字はアルファベット順
export function solidLink({ src, box, axis, params = {}, pspec = {} }) {
  let s = `solid=src=${encodeURIComponent(src)}&box=${num(box)}&axis=${axis}`;
  for (const n of Object.keys(params).sort()) {
    const sp = pspec[n];
    s += `&${n}=${num(params[n])}`;
    if (sp && (sp.min !== PARAM_RANGE.min || sp.max !== PARAM_RANGE.max)) s += `~${num(sp.min)}~${num(sp.max)}`;
  }
  return s;
}

// ---------------------------------------------------------------------------------------------
// 曲面のリンク（v0.58.0・P4d-1）：#solid=f=<式>&d=<定義域>&box=<範囲>&axis=<x|y|z>&<文字>=<値>[~<最小>~<最大>]
//   raw が f= で始まらなければ null。返す：{ f, d, box, axis, params, notes }。文字の定数は曲面の式と定義域を合わせて数える
export function parseSurfaceLink(raw) {
  raw = String(raw || '');
  if (!raw.startsWith('f=')) return null;
  const notes = [], seen = {};
  for (const seg of raw.split('&')) {
    if (!seg) continue;
    const i = seg.indexOf('='), key = i < 0 ? seg : seg.slice(0, i), d = dec(i < 0 ? '' : seg.slice(i + 1));
    if (!d.ok) { notes.push(`「${dec(key).v || key}」の値を読めませんでした（% の並びが壊れています）`); continue; }
    seen[key] = d.v;
  }
  const out = { f: seen.f || '', d: seen.d || '', box: BOX_DEFAULT, axis: 'x', params: {}, notes };
  if (!out.f) notes.push('曲面の式（f）がありません');
  if ('box' in seen) {
    const b = Number(seen.box);
    if (!Number.isFinite(b) || seen.box.trim() === '') notes.push(`範囲「${seen.box}」は数ではありません（${BOX_DEFAULT} にしました）`);
    else if (b < BOX_MIN || b > BOX_MAX) { out.box = Math.max(BOX_MIN, Math.min(BOX_MAX, b)); notes.push(`範囲は ${BOX_MIN}〜${BOX_MAX} です（${out.box} にしました）`); }
    else out.box = b;
  }
  if ('axis' in seen) {
    if (['x', 'y', 'z'].includes(seen.axis)) out.axis = seen.axis;
    else notes.push(`軸「${seen.axis}」は使えません（x にしました）`);
  }
  const names = out.f ? paramNames([out.f, out.d].filter(Boolean).join(', ')).names : [];
  for (const [key, v] of Object.entries(seen)) {
    if (['f', 'd', 'box', 'axis'].includes(key)) continue;
    if (!(key.length === 1 && PARAM_LETTERS.includes(key))) { notes.push(`知らない項目「${key}」は使いません`); continue; }
    if (!names.includes(key)) { notes.push(`文字「${key}」は式にありません（使いません）`); continue; }
    const [sv, smin, smax] = v.split('~'), value = Number(sv);
    if (!Number.isFinite(value) || String(sv).trim() === '') { notes.push(`文字 ${key} の値「${v}」は数ではありません（1 にしました）`); continue; }
    let min = PARAM_RANGE.min, max = PARAM_RANGE.max;
    if (smin !== undefined || smax !== undefined) {
      const a = Number(smin), b = Number(smax);
      if (Number.isFinite(a) && Number.isFinite(b) && String(smin).trim() !== '' && String(smax).trim() !== '' && a < b) { min = a; max = b; }
      else notes.push(`文字 ${key} の範囲「${smin ?? ''}〜${smax ?? ''}」は使えません（${PARAM_RANGE.min}〜${PARAM_RANGE.max} にしました）`);
    }
    out.params[key] = { value, min: Math.min(min, value), max: Math.max(max, value) };
  }
  return out;
}
export function surfaceLink({ f, d = '', box, axis, params = {}, pspec = {} }) {
  let s = `solid=f=${encodeURIComponent(f)}`;
  if (d) s += `&d=${encodeURIComponent(d)}`;
  s += `&box=${num(box)}&axis=${axis}`;
  for (const n of Object.keys(params).sort()) {
    const sp = pspec[n];
    s += `&${n}=${num(params[n])}`;
    if (sp && (sp.min !== PARAM_RANGE.min || sp.max !== PARAM_RANGE.max)) s += `~${num(sp.min)}~${num(sp.max)}`;
  }
  return s;
}
