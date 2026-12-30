import { memo, useId } from 'react';
import { HEIGHT, INNER, MIDDLE, PUCK, WIDTH, type Frame, type Table } from '@/lib/bank/physics';

// The brass rails, felt, bumpers and scoring rings never move during a shot.
// Keep the static layer separate from the puck and its short wake.
export const TableArt = memo(function TableArt({ table }: { table: Table }) {
  const id = useId();
  const url = (name: string) => 'url(#' + id + name + ')';
  const { target, radius: r } = table;
  return (
    <g aria-hidden="true">
      <defs>
        <radialGradient id={id + 'sea'} cx=".48" cy=".35" r=".77">
          <stop stopColor="#186374" />
          <stop offset=".55" stopColor="#103851" />
          <stop offset="1" stopColor="#101632" />
        </radialGradient>
        <linearGradient id={id + 'rail'} x2=".5" y2="1">
          <stop stopColor="#81adce" />
          <stop offset=".19" stopColor="#334969" />
          <stop offset=".53" stopColor="#192444" />
          <stop offset="1" stopColor="#364776" />
        </linearGradient>
        <linearGradient id={id + 'metal'} x2=".82" y2="1">
          <stop stopColor="#ffe29a" />
          <stop offset=".35" stopColor="#ff8666" />
          <stop offset=".7" stopColor="#ed5064" />
          <stop offset="1" stopColor="#892a68" />
        </linearGradient>
        <linearGradient id={id + 'gold'} x2=".25" y2="1">
          <stop stopColor="#ffffc6" />
          <stop offset=".72" stopColor="#ffd76b" />
          <stop offset="1" stopColor="#ff995d" />
        </linearGradient>
        <radialGradient id={id + 'glow'}>
          <stop offset=".38" stopColor="#ffd775" stopOpacity=".45" />
          <stop offset="1" stopColor="#ffac5a" stopOpacity="0" />
        </radialGradient>
        <pattern id={id + 'water'} width="26" height="26" patternUnits="userSpaceOnUse">
          <path d="M0 26V0H26" fill="none" stroke="#abeaf6" strokeOpacity=".105" strokeWidth="1" />
          <circle cx="13" cy="13" r=".85" fill="#adefff" opacity=".25" />
        </pattern>
        <clipPath id={id + 'rink'}>
          <rect x="24" y="24" width="372" height="462" rx="10" />
        </clipPath>
      </defs>
      <rect x="3" y="3" width="414" height="504" rx="31" fill={url('rail')} stroke="#6788a7" strokeWidth="2" />
      <rect x="11" y="11" width="398" height="488" rx="24" fill="#0a1632" stroke="#131a2f" strokeWidth="5" />
      <rect x="21" y="21" width="378" height="468" rx="15" stroke="#247e98" strokeWidth="7" fill={url('sea')} />
      <g clipPath={url('rink')}>
        <path fill={url('water')} d="M0 0H420V510H0Z" />
        <g stroke="#47c7dc" strokeOpacity=".22" fill="none" strokeWidth="1.3">
          <circle cx="210" cy="255" r="73" />
          <circle cx="210" cy="255" r="62" strokeDasharray="1 5" strokeWidth="6" />
          <path d="M24 251H136M24 259H136M284 251H396M284 259H396" />
          <path
            d="M210 204L220 244L256 255L220 266L210 306L200 266L164 255L200 244Z"
            fill="#58ecff"
            fillOpacity=".08"
          />
          <path d="M210 204V306M164 255H256" />
          <path d="M24 356Q210 394 396 356M24 365Q210 403 396 365M24 149Q210 111 396 149" />
        </g>
        {[-1, 1].map((k) => (
          <g key={k} transform={k > 0 ? 'translate(420 0) scale(-1 1)' : ''}>
            <path d="M24 72Q67 67 72 24H24Z M24 438Q67 443 72 486H24Z" fill="#349cab" opacity=".18" />
            <path d="M32 34V52L50 34ZM32 476V458L50 476Z" fill="#4ce3e2" opacity=".45" />
            <path d="M51 255H58M362 255H369M68 255H75" stroke="#aafcee" strokeWidth="2" />
          </g>
        ))}
        <g transform={'translate(' + target.x + ' ' + target.y + ')'}>
          <circle r={r * 1.55} fill={url('glow')} />
          <circle r={r + 6} fill="none" stroke="#fbd683" strokeWidth="3" strokeDasharray="1 6" opacity=".8" />
          <circle r={r} fill="#305e66" stroke="#ffeab3" strokeWidth="2" />
          <circle r={r * MIDDLE} fill="#11666b" stroke="#7dffe6" strokeWidth="2" />
          <circle r={r * INNER} fill={url('gold')} stroke="#fff5c0" strokeWidth="1.5" />
          <g fill="#fffbd7" fontSize={r * 0.23} fontWeight="900" textAnchor="middle">
            <text y={-r * 0.74}>1</text>
            <text y={-r * 0.402}>3</text>
            <text fill="#622e27" fontSize={r * 0.36} y={r * 0.13}>
              5
            </text>
          </g>
          <path
            d={'M-' + (r + 11) + ' 0h15M' + (r - 4) + ' 0h15M0 ' + (r - 4) + 'v15M0 -' + (r + 11) + 'v9'}
            stroke="#ffe89a"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>
        {table.buoys.map(({ x, y, r }, i) => (
          <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
            <circle r={r + 3} cy="4" fill="#060d28" opacity=".7" />
            <circle r={r} fill={url('metal')} stroke="#ffa68b" strokeWidth="1.6" />
            <circle
              r={r * 0.77}
              fill="none"
              stroke="#ffecbc"
              strokeWidth={r * 0.33}
              strokeDasharray=".075 .175"
              pathLength="1"
            />
            <circle r={r * 0.48} fill="#341531" stroke="#ffb07c" strokeWidth="2" />
            <circle r={r * 0.24} fill="#ff596a" stroke="#ff9573" />
          </g>
        ))}
      </g>
      <rect x="24" y="24" width="372" height="462" rx="10" fill="none" stroke="#66e7ea" strokeWidth="2" />
      {[0, 180].map((turn) => (
        <g key={turn} transform={'rotate(' + turn + ' 210 255)'}>
          <g fill="none" strokeLinecap="round">
            <path d="M12 82V199M12 311V428M101 12H319" stroke="#0cdedd" strokeWidth="8" opacity=".24" />
            <path d="M12 82V199M12 311V428M101 12H319" stroke="#9effec" strokeWidth="3" />
            <path d="M12 221V288" stroke="#ffc572" strokeWidth="4" strokeDasharray="2 6" />
          </g>
          {[
            [23, 20],
            [397, 20],
            [72, 12],
            [348, 12],
            [12, 60],
            [12, 450],
          ].map(([x, y], i) => (
            <g transform={'translate(' + x + ' ' + y + ')'} key={i}>
              <circle r="5" cy="1" fill="#07132d" />
              <circle r="3.9" fill="#7892ab" />
              <path d="M-2 2L2 -2" stroke="#293953" strokeWidth="1.6" />
            </g>
          ))}
        </g>
      ))}
    </g>
  );
});

export function Puck({ frame, colour }: { frame: Frame; colour: string }) {
  const { x, y, spin } = frame;
  return (
    <g transform={'translate(' + x + ' ' + y + ')'} aria-hidden="true">
      <circle r={PUCK + 3} cy="3" fill="#060e24" opacity=".74" />
      <circle r={PUCK + 5} fill={colour} opacity=".14" />
      <circle r={PUCK} cy="1.5" fill="#091c3f" stroke={colour} strokeWidth="2" />
      <circle r={PUCK - 1} fill={colour} stroke="#f0fffc" strokeWidth="1.7" />
      <g transform={'rotate(' + spin + ')'}>
        <circle r="7" fill="#172039" />
        <path d="M-4 0L0 -5L4 0L0 5Z" fill={colour} />
        <path d="M-4 -8Q0 -10 4 -8" fill="none" stroke="#fff" strokeWidth="2" />
      </g>
    </g>
  );
}

export const viewBox = '0 0 ' + WIDTH + ' ' + HEIGHT;
