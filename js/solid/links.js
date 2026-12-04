// 問題の解説から「空間の断面で見る」で開く立体の対応表（P3b）。問題データ・問題 ID・管理表・スキーマには手を入れず、ここだけに書く。
//   載せるのは、人が問題文と立体の対応を確かめた問題だけ（2026-12-04 確認。docs/audit/2026-12-04/solid-section-p3b.md）。
//   各行：問題 ID → { preset（典型例の名前） } または { src（不等式）, box（計算の範囲）, axis（最初に切る軸） }。
//     part：小問ごとに立体が違う問題で、どの小問の立体か（ボタンに「（(2) の立体）」と出す）
//   tests/solid_links.test.mjs で、ID が問題 ID の台帳にあること・式が読めること・体積が問題の答えと 1e-6 以内で合うことを確かめる
//   （期待する体積はテストの側に持つ）
import { presetById } from './presets.js';
export const FILE_VERSION = '0.52.0';

export const LINKS = Object.freeze({
  // 2つの円柱 x²+y² ≤ 1, x²+z² ≤ 1 の共通部分。答 16/3（x = t の断面は正方形）
  'III-INT-041': { preset: 'cyl2' },
  // 0 ≤ x ≤ π で y = sin x と y = −(1/2)sin x に囲まれた部分を x 軸のまわりに回す → y²+z² ≤ sin²x と同じ。答 π²/2
  'III-INT-035': { preset: 'rot-sin' },
  // 底面の半径 1 の円柱を、底面の直径（y 軸）を含み底面と 60° をなす平面 z = √3 x で切ったくさび（高さ 2 は届かない）。答 2√3/3
  'III-INT-040': { src: 'x^2+y^2<=1, 0<=z<=sqrt(3)*x', box: 3, axis: 'y' },
  // 円柱 x²+y² ≤ 1, 0 ≤ z ≤ 1 を、A・B（x = −1/2 の底面の円周上）と C(1,0,1) を通る平面 3z = 2x+1 で切った下側。(2) の V = 2π/9 + √3/4
  'III-INT-135': { src: 'x^2+y^2<=1, 0<=z<=1, z<=(2*x+1)/3', box: 3, axis: 'x', part: '(2)' },
  // 円柱 x²+y² ≤ 4, 0 ≤ z ≤ 1 を平面 z = y で分けた、B(0,2,0) を含む方 D。(1) の V = 16/3 + 4π/3 − 3√3
  'III-INT-340': { src: 'x^2+y^2<=4, 0<=z<=1, z<=y', box: 3, axis: 'x', part: '(1)' },
  // 円柱 x²+y² ≤ 4, 0 ≤ z ≤ 1 を、直線 y = −1（xy 平面上）を含み (0,0,1) を通る 45° の平面 z = y+1 で分けた、(0,2,0) を含む方。答 8π/3 + 3√3 − 16/3
  'III-INT-496': { src: 'x^2+y^2<=4, 0<=z<=1, z<=y+1', box: 3, axis: 'x' },
  // 正四角錐 PABCD（底面 [−1,1]²・頂点 (0,0,2)）のうち x²+y² ≥ 1 の部分。答 (8+8√2)/3 − 2π
  'III-INT-084': { src: 'z>=0, abs(x)<=1-z/2, abs(y)<=1-z/2, x^2+y^2>=1', box: 3, axis: 'z' },
  // 立体 K = {(x−1)²+y² ≤ 1, 0 ≤ z ≤ 4−x²−y²}。(2) の体積 5π/2（z は 4 まで届くので範囲 5）
  'III-INT-302': { src: '(x-1)^2+y^2<=1, 0<=z<=4-x^2-y^2', box: 5, axis: 'z', part: '(2)' },
  // |x+y| ≤ 1, |y+z| ≤ 1, |z+x| ≤ 1 の立体 K。(1) の体積 4
  'III-INT-624': { src: 'abs(x+y)<=1, abs(y+z)<=1, abs(z+x)<=1', box: 3, axis: 'z', part: '(1)' },
  // 立方体 [0,2]³ のうち x+y ≤ 2, y+z ≤ 2, z+x ≤ 2 をみたす部分 X（x ≤ 2 などはほかの条件から出る）。(1) の体積 2
  'I-TRI-050': { src: '0<=x<=2-y, 0<=y<=2-z, 0<=z<=2-x', box: 3, axis: 'z', part: '(1)' },
  // 円板 x²+y² ≤ 1 を底面とし、x 軸に垂直な断面が弦を1辺とする正方形（高さ 2√(1−x²)）の立体。答 16/3
  'III-INT-443': { src: 'x^2+y^2<=1, z>=0, z^2+4*x^2<=4', box: 3, axis: 'x' },
  // y = x² と y = x に囲まれた部分を底面とし、x 軸に垂直な断面が正方形（1辺 x − x²）の立体。答 1/30
  'III-INT-039': { src: 'x^2<=y<=x, 0<=z<=x-x^2', box: 3, axis: 'x' },
  // ∠APB ≥ 120°（A(1,0,0)・B(−1,0,0)）の点 P 全体：x 軸からの距離 ρ で x² + (ρ + 1/√3)² ≤ 4/3。答 2π(27 − 4√3π)/27
  'III-INT-095': { src: 'x^2+(sqrt(y^2+z^2)+1/sqrt(3))^2<=4/3', box: 3, axis: 'x' },
  // 円柱 C₁: y²+z² ≤ 1 と C₂: z²+x² ≤ 1 の両方に含まれ、C₃: x²+y² ≤ 1 に含まれない点全体。(1) の体積 8√2 − 32/3
  'III-INT-403': { src: 'y^2+z^2<=1, z^2+x^2<=1, x^2+y^2>=1', box: 3, axis: 'z', part: '(1)' },
});

// 問題 ID → { src, box, axis, part, preset }（典型例は式・範囲・軸に直す）。無ければ null
export function linkFor(id) {
  const L = LINKS[id];
  if (!L) return null;
  if (L.preset) { const p = presetById(L.preset); return p ? { src: p.src, box: p.box, axis: p.axis, part: L.part || null, preset: p.id } : null; }
  return { src: L.src, box: L.box, axis: L.axis, part: L.part || null, preset: null };
}
