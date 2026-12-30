import { PAD_HALF_WIDTH, ROAD, pads } from '@/lib/racing/engine';

// Map road stations to flat quadrilaterals. The 3D mesh and the canvas
// fallback use exactly the same artwork and timing line. Front/back are
// fractions of this 4 m road segment, and side is in metres.
type Point = [side: number, depth: number];
type Stripe = { ink: string; lift: number; points: [Point,Point,Point,Point] };
export const padArt = new Map<number, Stripe[]>();
for (const pad of pads) {
  const centre = pad.x * ROAD, half = PAD_HALF_WIDTH * ROAD;
  for (let d = -60; d < 12; d += 4) {
    const stripes: Stripe[] = [];
    const quad = (ink: string, lift: number, ...points: Stripe['points']) => {
      for (const p of points) p[0] += centre;
      stripes.push({ ink, lift, points });
    };
    if (d < -12) {
      if (d % 8) continue;
      const w = .42 + (60 + d) / 55;
      for (const side of [-1, 1]) {
        quad('#79ffe1', .04, [0,.53], [side*w,.1], [side*w,.32], [0,.75]);
      }
    } else {
      quad('#075268', .03, [-half,0], [half,0], [half,1], [-half,1]);
      for (const side of [-1,1]) {
        const edge = half * side;
        quad('#4cfbea', .046, [edge,0], [edge*.9,0], [edge*.9,1], [edge,1]);
        quad(d === 0 ? '#fff5bf' : '#3affc7', .05, [0,.52], [edge*.81,0], [edge*.81,.4], [0,.92]);
        quad('#effffb', .065, [0,.84], [edge*.81,.32], [edge*.81,.4], [0,.92]);
      }
    }
    padArt.set(pad.at + d, stripes);
  }
}
