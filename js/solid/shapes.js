// 立体の切断（S2a・S2b）の立体のデータ。座標は整数（検査 V2）、面は外から見て反時計回り。
// 立方体：下の面 ABCD・上の面 EFGH、A の真上が E（S1・v3 §C-0、計画 §2.2）。1辺 1
export const FILE_VERSION = '0.45.0';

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
// 直方体（S2b）：立方体と同じ並び ABCD-EFGH。x 方向 2・y 方向 3・z 方向 4（S1・v3 §C-16）
export const CUBOID = Object.freeze({
  id: 'cuboid',
  name: '直方体',
  names: 'ABCDEFGH',
  //      A          B          C          D          E          F          G          H
  V: [[0, 0, 0], [2, 0, 0], [2, 3, 0], [0, 3, 0], [0, 0, 4], [2, 0, 4], [2, 3, 4], [0, 3, 4]],
  F: [
    [0, 3, 2, 1],   // 下 ABCD（z=0）
    [4, 5, 6, 7],   // 上 EFGH（z=4）
    [0, 1, 5, 4],   // 手前 ABFE（y=0）
    [1, 2, 6, 5],   // 右 BCGF（x=2）
    [2, 3, 7, 6],   // 奥 CDHG（y=3）
    [3, 0, 4, 7],   // 左 DAEH（x=0）
  ],
});
// 三角柱（S2b）：底面 ABC（直角二等辺三角形）・上面 DEF、A の真上が D。高さ 2（S1・v3 §C-14・15）
export const PRISM = Object.freeze({
  id: 'prism',
  name: '三角柱',
  names: 'ABCDEF',
  //      A          B          C          D          E          F
  V: [[0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 2], [2, 0, 2], [0, 2, 2]],
  F: [
    [0, 2, 1],      // 下 ABC（z=0、外向き −z）
    [3, 4, 5],      // 上 DEF（z=2）
    [0, 1, 4, 3],   // 手前 ABED（y=0）
    [1, 2, 5, 4],   // 斜めの面 BCFE（x+y=2、外向き (1,1,0)）
    [2, 0, 3, 5],   // 左 CADF（x=0）
  ],
});
// 画面に出す立体（S2b 工程1 では立方体だけ。直方体・三角柱は工程2 で画面に出す）
export const SHAPES = Object.freeze([CUBE]);
// 計算と検査が済んだ立体（工程1 のテストが使う）
export const ALL_SHAPES = Object.freeze([CUBE, CUBOID, PRISM]);
