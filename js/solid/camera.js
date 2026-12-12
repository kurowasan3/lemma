// 空間の断面の視点（平行投影のカメラ）。DOM・canvas を使わない。
//   角度は 2⁻²⁰ ラジアン刻み（同じ操作で同じ絵になるように）、仰ぎ角（pitch）は ±89°。
//   yaw：鉛直の軸まわり、pitch：正で上から見下ろす。画面の x = p·u、y = p·v（上向き）、w は画面の奥向き（u・v・w は正規直交）
//   （v0.49.0 まで scene.js にあったもの。固定の立体をやめたので、隠れた線の判定に使っていた w の丸めはしない）
export const FILE_VERSION = '0.70.14';

export const ANGLE_STEP = 2 ** -20;
export const quantize = (a) => Math.round(a / ANGLE_STEP) * ANGLE_STEP;
export const PITCH_MAX = quantize(89 * Math.PI / 180);
const TWO_PI_Q = quantize(2 * Math.PI);
// yaw を [−π, π) に戻す（刻みの整数のまま引くので、刻みの格子から外れない）
export function wrapYaw(y) {
  let q = quantize(y);
  while (q >= Math.PI) q -= TWO_PI_Q;
  while (q < -Math.PI) q += TWO_PI_Q;
  return q;
}
export const clampPitch = (p) => Math.max(-PITCH_MAX, Math.min(PITCH_MAX, quantize(p)));
export function viewBasis(yaw, pitch) {
  const y = wrapYaw(yaw), p = clampPitch(pitch);
  const sy = Math.sin(y), cy = Math.cos(y), sp = Math.sin(p), cp = Math.cos(p);
  return { yaw: y, pitch: p, u: [cy, sy, 0], v: [-sy * sp, cy * sp, cp], w: [-sy * cp, cy * cp, -sp] };
}
// 向き n（長さは問わない）の平面を正面から見る視点：w = −n/|n|（n の側から見る）。pitch は ±89° に収める
export function faceOnView(n) {
  const L = Math.hypot(n[0], n[1], n[2]);
  const x = n[0] / L, y = n[1] / L, z = n[2] / L;
  const pitch = Math.asin(Math.max(-1, Math.min(1, z)));
  const yaw = Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12 ? 0 : Math.atan2(x, -y);
  return { yaw: wrapYaw(yaw), pitch: clampPitch(pitch) };
}
