import { memo, useId } from 'react';
import type { Ball } from '@/lib/lagoon/engine';

const ink = '#231b39';
const pearl = '#fffae5';

const plumage = {
  stone: { light: '#9ffff1', crown: '#0dc2bf', shade: '#056079', flight: '#124078', breast: '#ff802e', bib: '#ffdf84', scarf: '#ef4254', trim: '#ffb347' },
  iron:  { light: '#ead1ff', crown: '#a074eb', shade: '#573b9a', flight: '#362965', breast: '#b79af1', bib: '#fff0cf', scarf: '#2ecfae', trim: '#c2ffda' },
  bomb:  { light: '#ffffb6', crown: '#ffcf30', shade: '#e67517', flight: '#a74826', breast: '#ffb925', bib: '#fff0a3', scarf: '#307c99', trim: '#75f5dd' },
};

// A single profile eye reads clearly even on the small projectile in the playfield.
function Eye() {
  return <g stroke="none">
    <ellipse rx="3.55" ry="3.95" fill={pearl} stroke={ink} strokeWidth=".72" />
    <ellipse cx=".64" cy=".12" rx="2.58" ry="3.14" fill={ink} />
    <path d="M-1 1.07Q.65 2.59 2.76 1.1C2.13 3.43-.54 3.42-1 1.07" fill="#77548c" />
    <circle cx="-.21" cy="-1.08" r="1.02" fill="white" />
    <circle cx="1.95" cy=".26" r=".45" fill="white" />
  </g>;
}

function Bill({ ammo }: { ammo: Ball }) {
  if (ammo === 'iron') return <>
    {/* A high casque and a downward hook give the hornbill its silhouette. */}
    <path d="M6.47-1.2Q8.56-7.71 12.1-7.4Q13.65-7.07 12.17-4.62L9.8-1Z" fill="#ffa134" />
    <path d="M9.08-5.45Q10.36-6.7 11.92-6.53" fill="none" stroke="#ffdd85" strokeWidth=".56" />
    <path d="M6.65-.9C8.35-5.35 15.65-6.45 14.15 3.9Q13.15 1.15 10.2 1.15Q7.35 2.75 6.65-.9Z" fill={pearl} />
    <path d="M7.2-.2Q11.45-2.08 13.65 1.3" fill="none" strokeWidth=".65" />
    <path d="M12.5-3.63Q13.8-1.59 12.74 1L14.15 3.65Q15.41-2.71 12.5-3.63" fill={ink} stroke="none" />
  </>;
  if (ammo === 'bomb') return <>
    <path d="M6.65-1.18C10.91-1.58 14.7 1.05 15.05 5.68Q12.95 1.14 7.14 1.11Z" fill="#513452" />
    <path d="M7.36-.67Q11.44-.34 13.5 2.02Q11.15.52 7.45.46Z" fill="#ffb261" stroke="none" />
  </>;
  return <>
    <path d="M6.8-.15Q7.55-2.05 9.65-1.98L15.1-1.08L9.2 1.61Q7.19 1.18 6.8-.15Z" fill="#ff853e" />
    <path d="M7.16-.2L14.68-1.08L9.46-.99Z" fill="#ffdd8b" stroke="none" />
    <path d="M7.48.28L14.55-1.01" fill="none" strokeWidth=".65" />
  </>;
}

export const BirdArt = memo(function BirdArt({ ammo }: { ammo: Ball }) {
  const id = useId();
  const c = plumage[ammo];
  const coat = `url(#${id}-coat)`;
  const fisher = ammo === 'stone';
  const sunbird = ammo === 'bomb';

  return <g stroke={ink} strokeWidth="1" strokeLinejoin="round" strokeLinecap="round">
    <defs>
      <radialGradient id={`${id}-coat`} cx=".58" cy=".08" r=".94">
        <stop stopColor={c.light} /><stop offset=".49" stopColor={c.crown} /><stop offset="1" stopColor={c.shade} />
      </radialGradient>
      <radialGradient id={`${id}-breast`} cx=".74" cy=".25" r=".85">
        <stop stopColor={c.bib} /><stop offset=".7" stopColor={c.breast} /><stop offset="1" stopColor={c.shade} />
      </radialGradient>
    </defs>

    {/* Tail feathers and the flying ends of the neckerchief. */}
    <path d={sunbird
      ? 'M-6 4Q-10 9-15 10.6Q-12.2 11.5-9 10.5L-12 14Q-6.4 13.1-3.6 7Z'
      : 'M-6 3L-14.2 5Q-13.4 7.1-10.8 7.3L-13 9Q-9.5 10.6-4.5 7Z'} fill={c.flight} />
    <path d="M-5 .45Q-11-1.2-15-5L-14.3-1.9L-15.24-.93Q-12.2 1.05-8.25 1.15L-13.6 2.45L-12.55 3.42L-13.13 5Q-9 5.25-4 2.8Z" fill={c.scarf} />

    {/* A swept crown, with a different leading edge and feather profile per species. */}
    <path d={fisher
      ? 'M-9.9 1Q-10-3-7.2-6L-12.8-7Q-10-9.1-5.67-8.6L-10.92-11.73Q-7.84-12.35-3.46-10.66L-6.7-14Q-1.42-13.38 2-10.57C10.88-9.11 11.48 1.8 7 6.6C1 13.7-9.5 9.6-9.9 1Z'
      : sunbird
        ? 'M-9.45 1.2Q-9.9-4-5-7.93Q-9-8.55-10.38-12.9Q-6.72-10.5-2.1-10.22Q-4.58-11.97-4.35-14.7Q-1.75-12.05 2.48-10.43C9.46-8.18 10.08-1.25 8.09 4.59C4.54 14-9.1 11.6-9.45 1.2Z'
        : 'M-10.24.8Q-10.4-4.66-6.82-7Q-10.07-7.32-11.32-10Q-7.78-9.34-4.6-10.1Q-7-11.2-7.53-13.38Q-4.61-11.52-.45-11C8.3-10.92 10.53-5.43 9.24 1.22C8.87 6.6 4.72 10.3-.6 10.3Q-9.77 10.3-10.24.8Z'}
      fill={coat} />

    <g stroke="none">
      <path d="M-4.8 4C-2 .4 4.34 1.45 8.86-.9Q9.96 5.43 4.55 8.55Q-1.15 11.49-6.32 7.28Z" fill={`url(#${id}-breast)`} />
      <path d="M-7.85-3.78Q-4.39-3.16-.87-5.77C3.1-9.02 8.2-6.99 8.61-3.3L7.83.71Q5.65 3.37 1.1 1.87Q-4.26.6-7.85-3.78" fill={sunbird ? '#713153' : c.flight} />
      {fisher ? <>
        <path d="M-8.12-2.61Q-5.45-.64-1.09-1.06Q.14 1.44 1.95 2.4Q-4.41 2.77-8.12-2.61" fill="#ff9044" />
        <path d="M-6.64-5.63L-4.42-5.52L-5.34-4.53ZM-4.2-7.8L-1.53-7.4L-2.97-6.27ZM-.35-9.56L2.15-8.69L.28-8.04Z" fill="#d0ffed" />
      </> : sunbird ? <>
        <path d="M-.25.9Q4.55 2.8 8.33.36Q8.61 5.35 3.63 7.28Q.74 6.17-.25.9Z" fill="#11565e" />
        <path d="M1 2.45Q4.92 3.25 7.54 1.95Q6.36 4.46 3.52 5.28Z" fill="#45e2ca" />
      </> : <path d="M-7.89-1.1Q-3.21.78-.35-1Q1.86 2.59 7.61.4L7.22 3.16Q1.34 6.18-7.89-1.1Z" fill={pearl} />}
      <path d="M-1.85-9.71Q2.38-10.92 5.04-8.1Q1.86-9.67-1.85-9.71Z" fill={pearl} opacity=".7" />
    </g>

    <Bill ammo={ammo} />
    <g transform="translate(2.62 -2.97)"><Eye /></g>
    <path d="M-6.67-.04Q.82 4.05 8.57 1.67L7.7 4.11Q1.3 6.63-6.78 2.64Z" fill={c.scarf} strokeWidth=".78" />
    <path d="M-4.07 2.52Q-.05 4.4 4.97 3.96" stroke={c.trim} fill="none" strokeWidth=".73" />
    <path d="M-4.14 1.3C-9.33-1.4-10.53 3.21-13.38 3.46Q-12.64 5.28-10.61 5.84L-11.73 6.54C-7.57 10.68-1.61 7.76-1.35 4.7Q-1.23 2.53-4.14 1.3Z" fill={c.flight} />
    <path d="M-11 3.78Q-9.44 4.61-7.25 3.67L-8.65 5.21Q-6.41 5.78-4.94 4.39L-5.55 6.02Q-1.92 5.45-3.32 3.19Q-5.81.42-8.13 2.28Z" fill={c.crown} stroke="none" />
    <path d="M-7.58 2.42Q-5.88 1.12-4.02 2.74Q-5.94 2.09-7.58 2.42" fill={c.light} stroke="none" />
    <path d="M-6.13.01L-7.01 1.58L-8.97 1.21L-8.76-.66L-7.28-1.28Z" fill={c.scarf} strokeWidth=".72" />
  </g>;
});

export const PigArt = memo(function PigArt() {
  const id = useId();
  return <g stroke={ink} strokeWidth="1" strokeLinejoin="round" strokeLinecap="round">
    <defs>
      <radialGradient id={`${id}-rose`} cx=".37" cy=".27" r=".76">
        <stop stopColor="#ffecd8" /><stop offset=".6" stopColor="#ff9eb2" /><stop offset="1" stopColor="#e75485" />
      </radialGradient>
      <linearGradient id={`${id}-cap`} x2=".45" y2="1">
        <stop stopColor="#6899cd" /><stop offset=".65" stopColor="#283968" /><stop offset="1" stopColor="#1d254f" />
      </linearGradient>
    </defs>

    <path d="M-8 3Q-8 8-5 10L.5 12.96L6.95 9.2L9 4.65Z" fill="#233b6c" />
    <path d="M-6.45 7L.46 11.43L7.6 7.21" fill="none" stroke={pearl} />
    <path d="M-8-2Q-13.4-4.7-11.6-11.41Q-7.08-11.6-4.03-6.21M5.93-6.63Q9.82-12.38 12.67-9.68Q13.65-4 8.87-1" fill="#ff91a7" />
    <path d="M-8.36-4.12Q-11-5.76-10.67-9.25L-6.39-6.4M7.02-5.39Q9.04-9.36 11.47-8.78L9.37-3.55" fill="#c44876" stroke="none" />
    <path d="M-10.14.53C-10.24-6.2-5.15-9.45.23-9.33Q9.43-9.46 10.36-.12C14.09 12.43-12.46 14.19-10.14.53Z" fill={`url(#${id}-rose)`} />
    <g transform="translate(-2 -1.29) scale(.6)">
      <g transform="translate(-7 0)"><Eye /></g>
      <g transform="translate(8.82 -.2)"><Eye /></g>
    </g>
    <path d="M-7.43-4.13Q-6.05-5.19-4.99-4.45M1.65-4.7Q3.07-5.36 4.46-4.28" fill="none" strokeWidth=".73" />
    <path d="M-8.04 1.01l-.71 1.16M-6.45 1.63l-.67 1.1M5.77 1.7l-.64 1.07M7.33 1.4l-.65 1.06" stroke="#de5377" strokeWidth=".78" />
    <path d="M-4.35 4Q-1.55 10.94 3.89 3.7Q-.43 5.54-4.35 4Z" fill="#692949" strokeWidth=".74" />
    <path d="M-2.59 5.77Q-.29 4.97 1.64 5.61Q-.42 8.06-2.59 5.77Z" fill="#ff8c9f" stroke="none" />
    <g transform="translate(-1.73 2.01) rotate(-5)">
      <ellipse rx="4.68" ry="3.05" fill="#ff899d" stroke="#722445" strokeWidth=".88" />
      <path d="M-3.57-1.05Q-.91-3.22 2.31-1.8" stroke="#ffd7c8" fill="none" strokeWidth=".71" />
      <ellipse cx="-1.94" rx=".78" ry="1.25" fill="#772340" stroke="none" />
      <ellipse cx="1.48" rx=".8" ry="1.25" fill="#772340" stroke="none" />
    </g>

    <g transform="rotate(8 1 -8)">
      <path d="M-5.83-8.7C-9.88-14.97 5.99-16.07 8.21-12Q8.91-9.62 6.04-8.18Z" fill={`url(#${id}-cap)`} />
      <path d="M-6.73-9.94Q.53-11.11 6.77-9.36L6.11-6.91Q.06-8.08-6.54-7.55Z" fill={pearl} strokeWidth=".85" />
      <path d="M-5.4-7.67Q-9.11-7.14-8.3-6.1Q-5.48-4.82 2.93-7.42Q-1.1-8.28-5.4-7.67Z" fill="#26335e" strokeWidth=".82" />
      <circle cx=".6" cy="-10.75" r="2.4" fill="#ffcf5b" strokeWidth=".63" />
      <path d="M.6-12.06v2.68M-.25-11.32h1.7M-.85-10.35Q.56-8.28 2.06-10.35" fill="none" strokeWidth=".62" />
    </g>
  </g>;
});

export function Portrait({ ammo }: { ammo: Ball | 'pig' }) {
  return <svg viewBox="-16 -16 32 32" width="48" height="48" aria-hidden="true">
    {ammo === 'pig' ? <PigArt /> : <BirdArt ammo={ammo} />}
  </svg>;
}
