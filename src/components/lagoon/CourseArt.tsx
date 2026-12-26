import { useId } from 'react';
import type { Variant } from '@/lib/lagoon/series';
import { PLATEAU_Y } from '@/lib/fortress/content';
import { buildCourse, type Course } from '@/lib/lagoon/engine';
import type { Crew } from './animals';

// The three times of day in coast.ts, framed to leave the towers in silhouette.
const light = {
  jetty: {
    sky: '#1384dd', mist: '#68daff', horizon: '#ffedbb', cloud: '#fffdf2', city: '#3088a8', cables: '#fff8ce',
    sea: '#067ab7', surf: '#0fd3c6', deep: '#006ea2', glow: '#ffda77', shine: '#fffbc3', sun: 73, height: 26,
  },
  arches: {
    sky: '#c65e99', mist: '#ff956a', horizon: '#ffdf83', cloud: '#ffdaaa', city: '#995674', cables: '#ffdf93',
    sea: '#6852ab', surf: '#217eb3', deep: '#233582', glow: '#ff9a28', shine: '#fff5c4', sun: 134, height: 27,
  },
  spire: {
    sky: '#161956', mist: '#494da6', horizon: '#eb87b0', cloud: '#8d8ac1', city: '#27265c', cables: '#d5beef',
    sea: '#252a7c', surf: '#086598', deep: '#12184a', glow: '#91baff', shine: '#d8faff', sun: 194, height: 28,
  },
};

const posts = {
  wood:  { face: '#cd6229', light: '#ffb34b', side: '#823422', line: '#502337' },
  stone: { face: '#748daa', light: '#bfd4d7', side: '#445176', line: '#263258' },
  glass: { face: '#49d9e6', light: '#e4ffec', side: '#168ca9', line: '#135474' },
};

function Post({ x, y, height, material, width = 9 }: {
  x: number; y: number; height: number; material: keyof typeof posts; width?: number;
}) {
  const p = posts[material];
  return <g transform={`translate(${x - width / 2} ${y})`}>
    <path d={`M0 0H${width + 5}V${height - 3}l-5 3H0Z`} fill={p.side} stroke={p.line} strokeWidth="2"/>
    <rect width={width} height={height} fill={p.face}/>
    <path d={`M1 2V${height - 1}`} stroke={p.light} strokeWidth="2"/>
    {material === 'glass' ? <path d={`M0 11l${width}-7v5L0 16Zm0 8  ${width}-7v2L0 21Z`} fill="#fff" opacity=".9"/> :
      material === 'wood' ? <path d="M4 8q4 5 1 12l-1-6Z" fill={p.side} opacity=".65"/> :
        <path d={`M0 13h${width}l5-3M0 ${height - 3}h${width}l5-3`} stroke={p.side} strokeWidth="2"/>}
    <path d={`M0 0h${width + 5}l-5 5H0Z`} fill="#321835" opacity=".35"/>
  </g>;
}

function Plank({ x, y, width }: { x: number; y: number; width: number }) {
  return <g transform={`translate(${x - width / 2} ${y})`}>
    <path d={`M0 0l6-4h${width}v7l-6 4H0Z`} fill="#833124" stroke="#502537" strokeWidth="2"/>
    <path d={`M0 0l6-4h${width}l-6 4Z`} fill="#ffd378"/>
    <rect width={width} height="6" fill="#dd6925"/>
    <path d={`M0 1h${width}`} stroke="#ffac4a" strokeWidth="2"/>
    <circle cx="4" cy="4" r="1.4" fill="#632731"/><circle cx={width - 4} cy="4" r="1.4" fill="#632731"/>
  </g>;
}

function Pier({ x, base, top, width, material }: {
  x: number; base: number; top: number; width: number; material: keyof typeof posts;
}) {
  const offset = width / 2 - 9;
  return <>
    {[-offset, offset].map(dx => <Post key={dx} x={x + dx} y={top + 6} height={base - top - 6} material={material}/>)}
    <Plank x={x} y={top} width={width}/>
  </>;
}

// Single-course layouts. The lowest landing gets the sailor, the highest
// gets the captain. Ties are assigned from left to right, as in arena3d.ts.
const landings: Record<Course, [number, Crew][]> = {
  jetty: [[93, 'sailor'], [68, 'lookout'], [43, 'captain']],
  arches: [[55, 'lookout'], [91, 'sailor'], [55, 'captain']],
  spire: [[96, 'sailor'], [43, 'captain'], [96, 'lookout']],
};

function Towers({ course, pig }: { course: Course; pig: string }) {
  return <>
    {course === 'jetty' ? <>
      <Pier x={72} base={123} top={93} width={55} material="wood"/>
      <Pier x={135} base={123} top={93} width={55} material="stone"/>
      <Pier x={135} base={93} top={68} width={49} material="glass"/>
      <Pier x={198} base={123} top={93} width={55} material="stone"/>
      <Pier x={198} base={93} top={68} width={49} material="wood"/>
      <Pier x={198} base={68} top={43} width={44} material="wood"/>
    </> : course === 'arches' ? <>
      {[41, 104, 166, 229].map(x => <Post key={x} x={x} y={97} height={26} width={14} material="stone"/>)}
      {[72, 135, 198].map(x => <g key={x}>
        <path d={`M${x - 24} 114v-17h48v17q-2-13-24-13t-24 13`} fill="#723122" stroke="#4b2637" strokeWidth="1.5"/>
        <Plank x={x} y={91} width={62}/>
      </g>)}
      <Pier x={72} base={91} top={55} width={53} material="glass"/>
      <Pier x={198} base={91} top={55} width={53} material="glass"/>
    </> : <>
      <Pier x={72} base={123} top={96} width={48} material="glass"/>
      <Pier x={198} base={123} top={96} width={48} material="glass"/>
      <Pier x={135} base={123} top={94} width={66} material="stone"/>
      <Pier x={135} base={94} top={67} width={53} material="wood"/>
      <Pier x={135} base={67} top={43} width={41} material="glass"/>
    </>}
    {landings[course].map(([y, rank], i) => <g key={rank} transform={`translate(${72 + i * 63} ${y - 1})`}>
      <use href={pig} fill={rank === 'lookout' ? '#b91946' : rank === 'captain' ? '#22244f' : '#193e75'}/>
      <Uniform rank={rank}/>
    </g>)}
  </>;
}

const tricorn = 'M-21-34C-9-28-9-38 0-38S10-28 21-34Q18-24 0-26Q-18-24-21-34Z';
function Uniform({ rank }: { rank: Crew }) {
  if (rank === 'captain') return <g>
    <path d="M-18-8q2-4 6-2v4l-5 1zm36 0q-2-4-6-2v4l5 1Z" fill="#ffc644" stroke="#6c3847"/>
    <path d="M-13-27q14 5 26 0" fill="none" stroke="#b62039" strokeWidth="4"/>
    <path d="M12-31Q13-37 22-38Q21-33 12-31Z" fill="#00edbc" stroke="#015556" strokeWidth="1.5"/>
    <path d="M14-32l6-5" stroke="#acfff6"/>
    <path d={tricorn} fill="#1c1d40" stroke="#522334" strokeWidth="3"/>
    <path d={tricorn} fill="none" stroke="#ffc644" strokeWidth="1.9"/>
    <g fill="none" stroke="#fff4bf" strokeWidth="1.5">
      <circle cy="-34" r="1.4"/>
      <path d="M0-33v5m-3-2 3 2 3-2"/>
    </g>
  </g>;
  if (rank === 'lookout') return <g>
    <circle cx="17" cy="-21" r="3.3" fill="none" stroke="#ffbe34" strokeWidth="2"/>
    <g stroke="#7a1c40" strokeWidth="1.6">
      <path d="M12-29q6-9 15-8l-7 8q6 0 7 5l-12-1Z" fill="#fa2742"/>
      <path d="M-15-27Q-16-36-1-36T15-27Q0-24-15-27Z" fill="#c41336"/>
      <path d="M-16-31q16 3 32 0v5q-16 3-32 0Z" fill="#ff3844"/>
      <circle cx="15" cy="-28" r="3" fill="#ffbd2a"/>
    </g>
    <path d="M-12-28l6 1h11l5-1" fill="none" stroke="#fff9d1" strokeWidth="2.2" strokeDasharray=".1 5.5"/>
  </g>;
  return <g transform="rotate(9 0 -28)" stroke="#202445" strokeWidth="1.8">
    <path d="M-11-25v-7h22v7Z" fill="#193e75"/>
    <ellipse cy="-33" rx="13" ry="4.4" fill="#fffff3"/>
    <circle cy="-37.4" r="1.7" fill="#193e75" stroke="none"/>
    <circle cy="-28" r="2.3" fill="#ffd95d" stroke="none"/>
  </g>;
}

function Pig({ id }: { id: string }) {
  return <g id={id}>
    <ellipse rx="18" ry="3" fill="#51253b" opacity=".6"/>
    <path d="M14-8c11 4 10-9 5-6-3 2 0 5 3 3" fill="none" stroke="#a93862" strokeWidth="2"/>
    <g stroke="#54213d" strokeWidth="1.8">
      <path d="M-16-12q-1 11 16 11t16-11"/>
      <ellipse cx="-8" cy="-3.5" rx="4.4" ry="3.5" fill="#fb7890"/>
      <ellipse cx="8" cy="-3.5" rx="4.4" ry="3.5" fill="#fb7890"/>
      <path d="M-14-16Q-22-28-18-30Q-14-32-7-25L8-25Q15-33 19-30Q22-28 15-16Z" fill="#ff7798"/>
      <path d="M-17-27l6 4-3 2zm34 0-6 4 3 2Z" fill="#ae3155" stroke="none"/>
      <path d="M-16-16C-16-31 15-33 16-16C19 1-20 1-16-16Z" fill={`url(#${id}-skin)`}/>
      <circle cy="-4" r="1.6" fill="#ffbd2a" stroke="none"/>
    </g>
    {[-1, 1].map(side => <g key={side} transform={`translate(${side * 6 - 1} -18)`}>
      <ellipse rx="3.7" ry="4.4" fill="#fffae5" stroke="#3b1a38" strokeWidth="1.5"/>
      <ellipse cx="-.7" rx="2.8" ry="3.6" fill="#221637"/>
      <circle cy="-1.7" r="1.2" fill="white"/>
      <ellipse cx={side * 5} cy="4" rx="2.4" ry="1.4" fill="#df476c"/>
    </g>)}
    <ellipse cx="-1" cy="-11.3" rx="7.1" ry="4.6" fill="#ff8c94" stroke="#892448" strokeWidth="1.5"/>
    <path d="M-6-13q4-3 9-1" stroke="#ffdcbd" strokeWidth="1.4" fill="none"/>
    <ellipse cx="-3.5" cy="-11" rx="1.45" ry="2.05" fill="#76213c"/>
    <ellipse cx="1.6" cy="-11" rx="1.45" ry="2.05" fill="#76213c"/>
  </g>;
}

function Palm() {
  return <>
    <path d="M-13 50Q-15 24-1 0Q-7 22-4 50Z" fill="#a4522b" stroke="#613138" strokeWidth="2"/>
    <path d="M-12 40l6-3m-6-7 5-2m-3-6 4-2" stroke="#ffb944" strokeWidth="3"/>
    <path d="M0 0Q-28-16-38 14Q-24 5-17 6l3-4 1 4 13-4Q19-4 31 17Q17-12 0 0" fill="#075956"/>
    <path d="M-2 2Q5-19 29-12L17-8l-4-1 1 3L1 3Q16-1 24 20Q7 10 0 4Q-2 18-17 27Q-15 10-6 4L-27-9Q-11-13-2 2Z" fill="#0f995a"/>
    <path d="M-2 2Q-1-14-16-22Q2-22 1-4Q7-15 29-12Q8-8 0 3Q15 0 23 18Q10 6-2 2Z" fill="#a4d633"/>
    <circle cx="-3" cy="3" r="3.4" fill="#753422"/><circle cx="3" cy="4" r="3" fill="#ce681f"/>
  </>;
}

// Use the actual beams, supports and target positions in the next-stage preview.
function FortArt({ course, variant, pig }: { course: Course; variant: Variant; pig: string }) {
  const x = (n: number) => 135 + (n - 75) * 8.7;
  const y = (n: number) => 123 - (n - PLATEAU_Y) * 6.45;
  return buildCourse(course, variant).bodies.map(body => {
    if (body.kind === 'royal') return <g key={body.id} transform={`translate(${x(body.x)} ${y(body.y-body.r)}) scale(.6 .5)`}>
      <use href={pig} fill="#193e75"/><Uniform rank="sailor"/>
    </g>;
    const p = posts[body.material === 'steel' ? 'stone' : body.material];
    const w = body.w*8.7, h = body.h*6.45;
    return <g key={body.id} transform={`translate(${x(body.x)-w/2} ${y(body.y)-h/2})`}>
      <rect width={w} height={h} rx=".6" fill={p.face} stroke={p.line} strokeWidth="1.2"/>
      <path d={`M1 ${h-1}V1H${w-1}`} fill="none" stroke={p.light} strokeWidth="1.1"/>
    </g>;
  });
}

export default function CourseArt({ course, variant = 0 }: { course: Course; variant?: Variant }) {
  const id = useId();
  const c = light[course];
  const pig = `${id}-pig`;
  const night = course === 'spire';
  return <svg viewBox="0 0 270 150" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"
    aria-hidden="true" focusable="false" strokeLinejoin="round" strokeLinecap="round" style={{ display: 'block' }}>
    <defs>
      <linearGradient id={`${id}-sky`} x2="0" y2="1">
        <stop stopColor={c.sky}/><stop offset=".54" stopColor={c.mist}/><stop offset="1" stopColor={c.horizon}/>
      </linearGradient>
      <linearGradient id={`${id}-sea`} x2="0" y2="1">
        <stop stopColor={c.sea}/><stop offset=".6" stopColor={c.surf}/><stop offset="1" stopColor={c.deep}/>
      </linearGradient>
      <radialGradient id={`${id}-glow`}>
        <stop offset=".34" stopColor={c.shine}/><stop offset=".55" stopColor={c.glow} stopOpacity=".68"/>
        <stop offset="1" stopColor={c.glow} stopOpacity="0"/>
      </radialGradient>
      <radialGradient id={`${pig}-skin`} cx=".32" cy=".12" r=".9">
        <stop stopColor={night ? '#ffe8f6' : '#ffd6b5'}/><stop offset=".6" stopColor="#ff8ca0"/>
        <stop offset="1" stopColor={night ? '#bc5084' : '#dc477a'}/>
      </radialGradient>
      <Pig id={pig}/>
      <g id={`${id}-palm`}><Palm/></g>
    </defs>
    <path d="M0 0H270V90H0Z" fill={`url(#${id}-sky)`}/>
    <g transform={`translate(${c.sun} ${c.height})`}>
      <circle r="46" fill={`url(#${id}-glow)`}/>
      <circle r="17" fill={c.shine}/>
      {night && <path d="M-12-4A14 14 0 0 0 7 11A13 13 0 0 1-12-4" fill="#97dbff"/>}
    </g>
    <path d="M-8 28Q-1 19 11 19Q21 1 38 15Q47 13 53 22L68 27ZM208 32Q210 25 219 25Q224 17 234 22Q249 5 261 20Q272 19 278 31Z"
      fill={c.cloud} opacity={night ? .47 : .84}/>
    {night ? <g fill="#fffbe2">
      <path d="M73 13l1 5 5 1-5 1-1 5-1-5-5-1 5-1ZM222 7l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>
      <path d="M20 6h.1M55 12h.1M85 39h.1M97 9h.1M170 38h.1M238 46h.1" stroke="#fffbe2" strokeWidth="2.4"/>
    </g> : <path d="M93 12q6-1 9 4q2-6 9-6M159 18q4-1 6 2q2-4 6-4" fill="none" stroke="#fffde1" strokeWidth="2.4"/>}
    <path d="M0 75V59h31V49h12v18h7V58h14v14h29V52h14v14h33V57h11V45h11V65h12V54h8V69h23V52h14v15h11V43h11V63h29V90H0Z"
      fill={c.city} opacity={night ? .72 : .42}/>
    <path d="M34 55h5m55 3h9m-9 5h5m55-11h5m17 9h3m54-12h5" stroke={c.cables} strokeWidth="2"/>
    <g fill="none" stroke={c.cables} opacity={night ? .6 : .82}>
      <path d="M21 73L47 42L106 73M32 73L47 49L88 73M47 55L70 73"/>
      <path d="M47 40V82M26 73H116" strokeWidth="3"/>
    </g>
    <path d="M0 84Q25 76 66 79T140 82Q220 70 270 80V88H0Z" fill={c.city}/>
    <path d="M0 85H270V150H0Z" fill={`url(#${id}-sea)`}/>
    <g transform={`translate(${c.sun} 85)`}>
      <ellipse cy="20" rx="54" ry="19" fill={`url(#${id}-glow)`} opacity=".32"/>
      <path d="M-9 1h22m-31 4h23m4 1h12m-30 4h29m-43 4h29m6 2h14m-42 3h27m-20 7h34m-50 4h24"
        stroke={c.shine} strokeWidth="2" opacity=".78"/>
    </g>
    <path d="M0 98l56-3-41 5 32 4-47 2Zm270-1-42-2 29 5-16 3 29 1Z" fill={c.deep} opacity=".38"/>
    <path d="M9 90h57m18 5h37m28-4h69m-79 14h41m21 6h56M32 112h60m144 25h33M-6 140h61m26 4h54" fill="none" stroke="#dbffed" opacity=".72" strokeWidth="2.5"/>
    <path d="M0 92q25-7 74-2l-38 3 10 4-46 8ZM270 79q-24-3-56 12l56 5Z" fill={night ? '#dcaa98' : '#ffdb80'}/>
    <g opacity={night ? .79 : 1}>
      <use href={`#${id}-palm`} transform="translate(20 46)"/>
      <use href={`#${id}-palm`} transform="translate(254 47) scale(-.83 .85)"/>
      <path d="M0 84l9-10 3 7 10-8-2 10 16-6-5 8 7 4H0ZM270 83l-8-13-3 11-9-8 2 9-10-5-5 10h33Z" fill={night ? '#07605a' : '#238952'}/>
    </g>
    <path d="M12 130L42 119H228L254 131L224 144L48 145Z" fill={c.deep} opacity=".64"/>
    {[43, 101, 167, 224].map(x => <g key={x} transform={`translate(${x} 130)`}>
      <rect width="10" height="17" rx="3" fill="#69332c"/>
      <path d="M0 7h10" stroke="#efa344" strokeWidth="3"/>
      <path d="M-3 16h15" stroke="#a0fff6" strokeWidth="2"/>
    </g>)}
    <path d="M27 127l14-11h189l13 11-5 9H33Z" fill="#783630" stroke="#552237" strokeWidth="2"/>
    <path d="M27 127l14-11h189l13 11Z" fill="#ffc96f"/>
    {[46,67,88,109,130,151,172,193,214].map(x => <path key={x} d={`M${x} 127l${(135 - x) * .07}-10`} stroke="#be6535" strokeWidth="2"/>)}
    <path d="M29 129H241" stroke="#e67a28" strokeWidth="4"/>
    {variant >= 3 ? <FortArt course={course} variant={variant} pig={`#${pig}`}/> : <Towers course={course} pig={`#${pig}`}/>}
    <path d="M18 99l2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM252 115l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill={c.shine}/>
  </svg>;
}
