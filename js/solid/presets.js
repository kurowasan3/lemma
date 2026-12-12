// 空間の断面の典型例（大学受験でよく出る立体）。選ぶと、式・計算の範囲・最初の軸が入る。#solid=<id> で開くこともできる。
//   volume：式で求めた体積（導出は docs/audit/2026-12-04/solid-section-p3a.md に〔証明〕として書いた）。
//     画面には、入力欄の式と計算の範囲が典型例と完全に同じときだけ「式で求めた値」として出す（数値の計算は確かめとして並べる）。
//     tests/solid_region.test.mjs で、数値の体積（全軸）との相対誤差 1e-6 以内と、範囲が含むことを確かめる
export const FILE_VERSION = '0.70.14';

export const PRESETS = Object.freeze([
  { id: 'sphere', name: '球', src: 'x^2+y^2+z^2<=1', box: 3, axis: 'z', volume: { text: '4π/3', value: 4 * Math.PI / 3 } },
  { id: 'cyl2', name: '2つの円柱の共通部分', src: 'x^2+y^2<=1, x^2+z^2<=1', box: 3, axis: 'x', volume: { text: '16/3', value: 16 / 3 } },
  { id: 'cyl3', name: '3つの円柱の共通部分', src: 'x^2+y^2<=1, y^2+z^2<=1, z^2+x^2<=1', box: 3, axis: 'z', volume: { text: '8(2 − √2)', value: 8 * (2 - Math.SQRT2) } },
  { id: 'balls2', name: '2つの球の共通部分', src: 'x^2+y^2+z^2<=1, (x-1)^2+y^2+z^2<=1', box: 3, axis: 'x', volume: { text: '5π/12', value: 5 * Math.PI / 12 } },
  { id: 'cone', name: '円錐', src: 'x^2+y^2<=(1-z)^2, 0<=z<=1', box: 3, axis: 'z', volume: { text: 'π/3', value: Math.PI / 3 } },
  { id: 'paraboloid', name: '回転放物面', src: 'x^2+y^2<=z<=1', box: 3, axis: 'z', volume: { text: 'π/2', value: Math.PI / 2 } },
  { id: 'rot-sin', name: '回転体（y = sin x を x 軸のまわりに）', src: 'y^2+z^2<=sin(x)^2, 0<=x<=pi', box: 4, axis: 'x', volume: { text: 'π²/2', value: Math.PI ** 2 / 2 } },
  { id: 'wedge', name: '円柱を斜めの平面で切った立体', src: 'x^2+y^2<=1, 0<=z<=x', box: 3, axis: 'y', volume: { text: '2/3', value: 2 / 3 } },
  { id: 'octahedron', name: '正八面体', src: 'abs(x)+abs(y)+abs(z)<=1', box: 3, axis: 'z', volume: { text: '4/3', value: 4 / 3 } },
  { id: 'cube-cut', name: '立方体を平面 x+y+z=3/2 で切った立体', src: '0<=x<=1, 0<=y<=1, 0<=z<=1, x+y+z<=3/2', box: 3, axis: 'z', volume: { text: '1/2', value: 1 / 2 } },
  { id: 'ball-cyl', name: '球と円柱の共通部分', src: 'x^2+y^2<=1, x^2+y^2+z^2<=4', box: 3, axis: 'z', volume: { text: '(4π/3)(8 − 3√3)', value: 4 * Math.PI / 3 * (8 - 3 * Math.sqrt(3)) } },
]);
export const presetById = (id) => PRESETS.find(p => p.id === id) || null;
// 入力欄の式と計算の範囲が、典型例と完全に同じか（文字の並びのまま比べる）
export const presetFor = (src, box) => PRESETS.find(p => p.src === src && p.box === box) || null;
