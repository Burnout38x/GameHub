import type { Course } from './engine';

export type FortTier = 3 | 4 | 5 | 6 | 7;
type Material = 'wood' | 'stone' | 'glass';
type Frame = 'oak' | 'ice' | 'rock' | 'hinge' | 'shield' | 'arch' | 'vault' | 'span';
type Plan = {
  name: string;
  // Floors are listed bottom first. Each pair places a frame at its left edge.
  floors: [left: number, frame: Frame][][];
  crew: [floor: number, center: number][];
  // Exposed ledges carry loose masonry that can fall into neighbouring bays.
  crowns: [floor: number, center: number][];
};

// All dimensions are in bays. A brace can support two different roof sections.
// A broad span has no middle post, while arches carry loads through a key pier.
const frames: Record<Frame, { width: number; posts: Material[]; roof: Material }> = {
  oak:    { width: 1, posts: ['wood','wood'], roof: 'wood' },
  ice:    { width: 1, posts: ['glass','glass'], roof: 'wood' },
  rock:   { width: 1, posts: ['stone','stone'], roof: 'wood' },
  hinge:  { width: 1, posts: ['glass','wood'], roof: 'wood' },
  shield: { width: 1, posts: ['stone','wood'], roof: 'stone' },
  arch:   { width: 2, posts: ['wood','stone','wood'], roof: 'wood' },
  vault:  { width: 2, posts: ['stone','wood','stone'], roof: 'wood' },
  span:   { width: 2, posts: ['glass','wood'], roof: 'wood' },
};

export const forts: Record<FortTier, Record<Course, Plan>> = {
  3: {
    jetty: {
      name: 'Salt Wharf',
      floors: [
        [[0,'oak'],[1,'arch'],[3,'rock']],
        [[1,'hinge'],[2,'oak']],
        [[1.5,'ice']],
      ],
      crew: [[0,.5],[1,1.5],[2,2],[1,3.5]],
      crowns: [[2,1.22],[2,2.78]],
    },
    arches: {
      name: 'Toll Bridge',
      floors: [
        [[0,'rock'],[1,'arch'],[3,'oak']],
        [[0,'ice'],[1,'span'],[3,'hinge']],
      ],
      crew: [[1,.5],[0,1.5],[2,2],[1,3.5]],
      crowns: [[2,.5],[2,3.5]],
    },
    spire: {
      name: 'Lantern Pier',
      floors: [
        [[0,'arch'],[2,'rock'],[3,'hinge']],
        [[.5,'oak'],[2,'hinge']],
        [[2,'ice']],
      ],
      crew: [[1,1],[0,2.5],[3,2.5],[1,3.5]],
      crowns: [[2,1],[1,.23]],
    },
  },
  4: {
    jetty: {
      name: 'Dry Dock',
      floors: [
        [[0,'rock'],[1,'vault'],[3,'oak']],
        [[0,'oak'],[1,'span'],[3,'rock']],
        [[0,'ice'],[3,'hinge']],
      ],
      crew: [[2,.5],[1,2],[0,3.5],[3,3.5]],
      crowns: [[3,.5],[2,1.35],[2,2.65]],
    },
    arches: {
      name: 'East Viaduct',
      floors: [
        [[0,'vault'],[2,'arch']],
        [[0,'oak'],[1,'rock'],[2,'hinge'],[3,'oak']],
        [[.5,'span'],[2.75,'ice']],
      ],
      crew: [[0,.5],[2,1.15],[1,2.5],[2,3.25]],
      crowns: [[3,1.5],[3,3.25],[2,.23]],
    },
    spire: {
      name: 'Signal Hill',
      floors: [
        [[0,'shield'],[1,'arch'],[3,'hinge']],
        [[0,'oak'],[1,'vault']],
        [[.5,'ice'],[2,'hinge']],
        [[2,'ice']],
      ],
      crew: [[1,.5],[2,1],[3,2.5],[1,3.5]],
      crowns: [[3,1],[4,2.5]],
    },
  },
  5: {
    jetty: {
      name: 'Customs House',
      floors: [
        [[0,'vault'],[2,'rock'],[3,'oak']],
        [[0,'hinge'],[1,'arch'],[3,'hinge']],
        [[.5,'oak'],[1.5,'hinge'],[2.5,'ice']],
      ],
      crew: [[1,.5],[0,1.5],[2,2],[2,3],[1,3.5]],
      crowns: [[3,1],[3,2],[3,3]],
    },
    arches: {
      name: 'Lock Gates',
      floors: [
        [[0,'rock'],[1,'oak'],[2,'oak'],[3,'rock']],
        [[0,'vault'],[2,'arch']],
        [[0,'ice'],[1,'span'],[3,'hinge']],
      ],
      crew: [[0,.5],[2,.5],[1,1.5],[2,2.5],[1,3.5]],
      crowns: [[3,.5],[3,3.5],[3,2]],
    },
    spire: {
      name: 'Night Watch',
      floors: [
        [[0,'arch'],[2,'vault']],
        [[0,'rock'],[1,'hinge'],[2,'rock'],[3,'oak']],
        [[0,'oak'],[2,'arch']],
        [[0,'ice'],[2.5,'hinge']],
      ],
      crew: [[3,.5],[1,1.5],[0,2.5],[3,3],[1,3.5]],
      crowns: [[4,.5],[2,1.5],[4,3]],
    },
  },
  6: {
    jetty: {
      name: 'The Seawall',
      floors: [
        [[0,'shield'],[1,'oak'],[2,'arch']],
        [[0,'rock'],[1,'vault'],[3,'hinge']],
        [[0,'oak'],[1,'hinge'],[2,'oak']],
        [[0,'ice'],[1,'span']],
      ],
      crew: [[2,.5],[0,1.5],[3,1.6],[2,2.5],[1,3.5]],
      crowns: [[4,.5],[4,2.5],[2,3.5]],
    },
    arches: {
      name: 'Copper Court',
      floors: [
        [[0,'vault'],[2,'vault']],
        [[0,'rock'],[1,'oak'],[2,'oak'],[3,'rock']],
        [[0,'arch'],[2,'hinge'],[3,'hinge']],
        [[.5,'ice'],[1.5,'span']],
      ],
      crew: [[1,.5],[3,1],[2,1.5],[3,2.5],[0,3.5]],
      crowns: [[4,1],[4,2],[4,3],[3,3.76]],
    },
    spire: {
      name: 'Twin Beacons',
      floors: [
        [[0,'rock'],[1,'arch'],[3,'shield']],
        [[0,'oak'],[1,'span'],[3,'rock']],
        [[0,'hinge'],[1,'ice'],[2,'hinge'],[3,'oak']],
        [[0,'ice'],[3,'hinge']],
      ],
      crew: [[3,.5],[0,1.5],[2,1.5],[2,2.5],[1,3.5]],
      crowns: [[4,.5],[3,2],[4,3.5]],
    },
  },
  7: {
    jetty: {
      name: 'Fort Marina',
      floors: [
        [[0,'shield'],[1,'rock'],[2,'arch']],
        [[0,'vault'],[2,'oak'],[3,'rock']],
        [[0,'oak'],[1,'hinge'],[2,'oak'],[3,'hinge']],
        [[0,'ice'],[1,'span'],[3,'ice']],
      ],
      crew: [[1,.5],[3,.5],[2,1.5],[0,2.5],[3,2.5],[1,3.5]],
      crowns: [[4,.5],[4,2],[4,3.5]],
    },
    arches: {
      name: 'Admiralty',
      floors: [
        [[0,'rock'],[1,'arch'],[3,'rock']],
        [[0,'shield'],[1,'oak'],[2,'hinge'],[3,'oak']],
        [[0,'arch'],[2,'vault']],
        [[0,'ice'],[1,'hinge'],[2,'oak'],[3,'ice']],
      ],
      crew: [[0,.5],[2,.5],[3,1.5],[1,2.5],[3,2.5],[2,3.5]],
      crowns: [[4,.5],[4,1.5],[4,2.5],[4,3.5]],
    },
    spire: {
      name: 'Star Citadel',
      floors: [
        [[0,'shield'],[1,'rock'],[2,'rock'],[3,'oak']],
        [[0,'hinge'],[1,'vault'],[3,'rock']],
        [[0,'oak'],[1,'rock'],[2,'hinge'],[3,'oak']],
        [[.5,'ice'],[1.5,'hinge'],[2.5,'ice']],
      ],
      crew: [[1,.5],[3,1],[0,1.5],[2,2.5],[3,3],[1,3.5]],
      crowns: [[4,1],[4,2],[4,3],[3,3.76]],
    },
  },
};

type Piece = (piece: 'column' | 'beam', material: Material, x: number, y: number, w: number, h: number) => void;
export function buildFort(plan: Plan, floor: number, gap: number, block: Piece, pig: (x: number, bottom: number) => void) {
  const bay = 5.6, clearance = 3.18, beam = .55;
  const x = (cell: number) => 75 + (cell-2)*bay;
  const y = (level: number) => floor + beam + gap + level*(clearance+beam+2*gap);
  // Split foundations let one wing fall while another stays standing.
  for (let i=0; i<4; i++) block('beam','stone',x(i+.5),floor,bay-.08,beam);
  plan.floors.forEach((row,level) => {
    for (const [left,type] of row) {
      const { width, posts, roof } = frames[type];
      const center = x(left+width/2);
      const spread = width*bay/2-.61;
      posts.forEach((material,i) => {
        const dx = spread*(2*i/(posts.length-1)-1);
        block('column',material,center+dx,y(level),material === 'glass' ? .5 : material === 'stone' ? .84 : .65,clearance);
      });
      block('beam',roof,center,y(level)+clearance+gap,width*bay-.08,beam);
    }
  });
  for (const [level,cell] of plan.crew) pig(x(cell),y(level));
  for (const [level,cell] of plan.crowns) {
    for (const sign of [-1,1]) block('column','stone',x(cell)+sign*.68,y(level),.76,1.03);
  }
}
