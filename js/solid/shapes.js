// 立体の切断（S2a）の立体のデータ。座標は整数（検査 V2）、面は外から見て反時計回り。
// 立方体：下の面 ABCD・上の面 EFGH、A の真上が E（S1・v3 §C-0、計画 §2.2）。1辺 1
export const FILE_VERSION = '0.43.0';

export const CUBE = Object.freeze({
  id: 'cube',
  name: '立方体',
  names: 'ABCDEFGH',
  //      A          B          C          D          E          F          G          H
  V: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  F: [
    [0, 3, 2, 1],   // 下 ABCD（z=0、外向き −z）
    [4, 5, 6, 7],   // 上 EFGH（z=1）
    [0, 1, 5, 4],   // 手前 ABFE（y=0）
    [1, 2, 6, 5],   // 右 BCGF（x=1）
    [2, 3, 7, 6],   // 奥 CDHG（y=1）
    [3, 0, 4, 7],   // 左 DAEH（x=0）
  ],
});
export const SHAPES = Object.freeze([CUBE]);
