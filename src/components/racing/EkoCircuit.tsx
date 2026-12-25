'use client';
import { useEffect, useRef, useState } from 'react';
import LocalSetup from '../local/LocalSetup';
import Image from 'next/image';
import { CURRENT, lengthFor, ticksFor, HZ, decodeRun, encodeRun, timeLabel, type Run } from '@/lib/racing/engine';
import Track, { type Race, type Result } from './Track';
import styles from './race.module.css';

const BEST = 'gamehub:eko:3';

export default function EkoCircuit({ mode = 'solo', onBack }: { mode?: 'solo' | 'local'; onBack?: () => void }) {
  const local = mode === 'local';
  const [best, setBest] = useState<Run | null>(null);
  const [invitation, setInvitation] = useState<Run | null>(null);
  const [race, setRace] = useState<Race | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [notice, setNotice] = useState('');
  const [record, setRecord] = useState(false);
  const [copy, setCopy] = useState('');
  const [url, setUrl] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    function receive() {
      const hash = local ? window.location.hash : '';
      const run = decodeRun(hash);
      setInvitation(run);
      setNotice(hash && !run ? 'That challenge is incomplete. Ask your friend for a fresh race link.' : '');
      setRace(null);
      setResult(null);
      try { setBest(decodeRun(localStorage.getItem(BEST) ?? '')); }
      catch { setNotice('Best times are only available while this page stays open.'); }
    }
    const timer = window.setTimeout(receive, 0);
    window.addEventListener('hashchange', receive);
    return () => { clearTimeout(timer); window.removeEventListener('hashchange', receive); };
  }, [local]);
  function start(against: Run | null, opponent = 'Friend') {
    setResult(null);
    setNotice('');
    setCopy('');
    setRace({ against, opponent, timeTrial: local && !against });
  }
  function quit() {
    setRace(null);
    setResult(null);
    setCopy('');
  }
  function finish(outcome: Result) {
    setResult(outcome);
    const run = outcome.run;
    const isBest = !!run && run.version === CURRENT && (!best || run.ms < best.ms);
    setRecord(isBest);
    if (run) {
      const hash = encodeRun(run.inputs, run.version);
      setUrl(location.origin + location.pathname + hash);
      if (isBest) {
        setBest(run);
        try { localStorage.setItem(BEST, hash); }
        catch { setNotice('Your best run is available until you close this page.'); }
      }
    }
    requestAnimationFrame(() => heading.current?.focus());
  }
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Beat my time on Eko Circuit', url });
      else { await navigator.clipboard.writeText(url); setCopy('Copied. Send the link to a friend.'); }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setCopy('Select and copy your link below.');
    }
  }
  const run = result?.run;
  const version = race?.against?.version ?? invitation?.version ?? CURRENT;
  const seconds = ticksFor(version) / HZ;
  const length = lengthFor(version) / 1000;
  const gap = run && race?.against ? run.ms - race.against.ms : null;
  const title = !run ? 'Time’s up' : gap !== null ?
    gap === 0 ? 'Dead heat' : gap < 0 ? 'You won!' : 'Just behind' : result?.total === 1 ? 'Time to beat' : result?.place === 1 ? 'First place!' : 'Across the line';
  const back = onBack && <button type="button" onClick={onBack} className="btn-secondary mt-3">Change game mode</button>;
  if (!result) return <>
    <LocalSetup slug="eko-circuit" caption={local ? 'Pass & play · 2 drivers' : 'Solo · Six-car sprint'}
      rules={local ? 'Set a time, then pass the phone or send your race link. The second driver races a replay of the first. Faster time wins.'
        : 'Beat five rivals on the Lagos waterfront. Finish in 180 seconds. Each car drives its own line without collisions.'}
      summary={length + ' km · ' + seconds + ' seconds · Landscape'}
      error={notice}
      action={invitation ? 'Race a friend · ' + timeLabel(invitation.ms) + (invitation.version !== CURRENT ? ' · Classic' : '') : 'Start sprint'}
      onStart={() => start(invitation)}
      extra={<>
        {invitation && <button type="button" className="btn-secondary mt-3" onClick={() => start(null)}>Set a new time</button>}
        {!local && best && <button type="button" className="btn-secondary mt-3" onClick={() => start(best, 'Best')}>Chase your best</button>}
        {back}
      </>}>
      <div className={styles.how}>
        <strong>Auto acceleration · Non-contact</strong>
        <p>Hold the arrows to steer and brake before bends. Tap Nitro for a burst of speed. Stay on the road to recharge.</p>
        <p>Keyboard · ← → steer, ↓ brake, Space boost, C camera in 3D, P pause.</p>
        {!local && <strong>Personal best · {best ? timeLabel(best.ms) : 'No time yet'}</strong>}
      </div>
    </LocalSetup>
    {race && <Track race={race} quit={quit} finish={finish} />}
  </>;
  return <div className={styles.game}>
    <div className={styles.card}>
      <div className={styles.cover}>
        <Image src="/covers/eko-circuit.webp" alt="Two sports cars racing along the Lagos waterfront at sunset" width={960} height={540} priority />
        <span>Lagos <i/> Waterfront sprint</span>
      </div>
      <div className={styles.details}>
        <span className={styles.eyebrow}>{run ? 'Race result' : seconds + ' seconds elapsed'}</span>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {run ? <>
          <div className={styles.finish}><b>{timeLabel(run.ms)}</b> {result.total > 1 && result.place + ' / ' + result.total}</div>
          <p>{gap === null ? result.total === 1 ? 'First driver' : 'Six-car sprint' : gap === 0 ? 'Same time to the millisecond' :
            (Math.abs(gap) / 1000).toFixed(3) + ' seconds ' + (gap < 0 ? 'ahead' : 'behind')} {record && ' · Personal best'}</p>
          {local && <button onClick={() => start(run, 'Last run')}>Pass to the next driver →</button>}
          {!local && <button onClick={() => start(race!.against, race!.opponent)}>Race again</button>}
          <button onClick={share}>Share race link</button>
          <input aria-label="Race link" readOnly value={url} onFocus={event => event.currentTarget.select()} />
          <p role="status">{copy || 'Race this exact run on another screen. Your link contains only driving inputs.'}</p>
        </> : <p>Get back on the asphalt quickly. The gravel slows you down.</p>}
        {(local || !run) && <button onClick={() => start(race!.against, race!.opponent)}>Race again</button>}
        <button onClick={quit}>Back to grid</button>
        {back}
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>
  </div>;
}
