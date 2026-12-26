// Native sin/cos can differ by one bit across JS engines. During a collapse
// each contact magnifies that small error. Use the same arithmetic everywhere.
// Reduce to the nearest quarter turn, then evaluate on [-pi/4, pi/4].
function component(angle: number, quarter: number) {
  const n = Math.round(angle * (2 / Math.PI));
  const x = (angle - n * (Math.PI / 2)) - n * 6.123233995736766e-17;
  const q = (quarter + n) & 3;
  const k = -x*x;
  const value = q & 1
    ? 1 + k*(1/2 + k*(1/24 + k*(1/720 + k*(1/40320 + k*(1/3628800 + k*(1/479001600 + k*(1/87178291200 + k/20922789888000)))))))
    : x + x*k*(1/6 + k*(1/120 + k*(1/5040 + k*(1/362880 + k*(1/39916800 + k*(1/6227020800 + k*(1/1307674368000 + k/355687428096000)))))));
  return q & 2 ? -value : value;
}
export const fixedRotation = {
  sin: (angle: number) => component(angle,0),
  cos: (angle: number) => component(angle,1),
  // Planck converts the saved orientation back to an angle at spawn.
  // The board stores only four decimals, so discard sub-nanoradian noise.
  atan2: (y: number,x: number) => Math.round(Math.atan2(y,x)*1e10)/1e10,
};
