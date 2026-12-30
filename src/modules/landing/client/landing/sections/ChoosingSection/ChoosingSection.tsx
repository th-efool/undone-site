'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import clsx from 'clsx';
import { Check, Play } from 'lucide-react';
import { swallowClick, buzz } from '@/src/client/feel/still';
import { MOMENTS, PIECES, fitting, places, turnTo } from './pieces';
import { Screens } from '../Screens';
import { HandChoosing } from './HandChoosing';
import { OnPlay } from './OnPlay';
import styles from './ChoosingSection.module.css';

/** The windows circle her while the feed goes through its reasons, the one that is left lights up in front of her, and it opens into the player. */
type Phase = 'spin' | 'lit' | 'open';
/** Milliseconds: all of them turn, then a reason each, then one is lit, it plays, it goes back to its place. */
const LOOK = 1800;
const REASON = 1650;
const LIT = 950;
const PLAYS = 5600;
const BACK = 650;
/** How far the windows drift in a second while she watches. */
const DRIFT = 4;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (x: number) => x * x * (3 - 2 * x);

function ChoosingWide({ id = 'why-the-feed', className }: { id?: string; className?: string }) {
  const root = useRef<HTMLElement>(null);
  const ring = useRef<HTMLUListElement>(null);
  const tiles = useRef<(HTMLElement | null)[]>([]);
  const screen = useRef<HTMLDivElement>(null);
  const hovered = useRef(false);
  const drag = useRef({ down: false, dragged: false, x: 0, angle: 0, lastX: 0, lastT: 0, vx: 0, coast: 0 });
  const clock = useRef({ at: 0, time: 0, angle: 0, from: 0, by: 0, turn: 1, step: 0, phase: 'spin' as Phase, shut: false });
  const [{ at, step, phase }, setNow] = useState<{ at: number; step: number; phase: Phase }>({ at: 0, step: 0, phase: 'spin' });
  const [answered, setAnswered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const seats = places(MOMENTS[at]);
  const fits = fitting(MOMENTS[at], step);
  const left = fits.filter(Boolean).length;
  const picked = MOMENTS[at].orders[2][0];

  /** The windows turn as a whole, and each turns back by as much, to keep facing us. */
  const turn = useCallback((angle: number) => {
    clock.current.angle = angle;
    if (!ring.current) return;
    ring.current.style.transform = `rotateX(var(--tilt)) rotate(${angle.toFixed(2)}deg)`;
    const deg = `rotate(${(-angle).toFixed(2)}deg)`;
    for (const node of tiles.current) if (node) node.style.transform = deg;
  }, []);

  const begin = useCallback((index: number) => {
    screen.current?.getAnimations?.().forEach((animation) => animation.cancel());
    const now = clock.current;
    const by = turnTo(MOMENTS[index], MOMENTS[index].orders[2][0], now.angle);
    Object.assign(now, { at: index, time: 0, from: now.angle, by, turn: LOOK + REASON * MOMENTS[index].why.length, step: 0, phase: 'spin', shut: false });
    if (still()) { turn(now.angle + by); now.phase = 'open'; now.step = MOMENTS[index].why.length; setAnswered(true); }
    setNow({ at: index, step: now.step, phase: now.phase });
  }, [turn]);

  /** Between the window it was and the player it becomes, one way or the other. */
  const morph = useCallback((back: boolean) => {
    const player = screen.current;
    const tile = ring.current?.querySelector('[data-picked] b')?.getBoundingClientRect();
    if (!player || !tile) return;
    player.getAnimations().forEach((animation) => animation.cancel());
    const box = player.getBoundingClientRect();
    const small = { transform: `translate(${tile.left - box.left}px, ${tile.top - box.top}px) scale(${tile.width / box.width}, ${tile.height / box.height})`, opacity: 0.6 };
    player.animate(back ? [{ transform: 'none', opacity: 1 }, small] : [small, { opacity: 1, offset: 0.25 }, { transform: 'none', opacity: 1 }], { duration: back ? BACK : 850, easing: back ? 'cubic-bezier(0.5, 0, 0.7, 0.4)' : 'cubic-bezier(0.3, 0, 0.1, 1)', fill: 'forwards' });
  }, []);

  const openNow = useCallback(() => {
    const now = clock.current;
    const by = turnTo(MOMENTS[now.at], MOMENTS[now.at].orders[2][0], now.angle);
    turn(now.angle + by);
    now.from = now.angle;
    now.by = 0;
    now.time = now.turn + LIT + 1;
    now.step = MOMENTS[now.at].why.length;
    now.phase = 'open';
    now.shut = false;
    setAnswered(true);
    morph(false);
    setNow({ at: now.at, step: now.step, phase: 'open' });
  }, [morph, turn]);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    begin(0);
    if (still()) return;
    let frame = 0;
    let last = 0;
    const tick = (time: number) => {
      const now = clock.current;
      const passed = Math.min(64, time - last);
      last = time;
      if (!drag.current.dragged && !(now.phase === 'open' && hovered.current)) {
        now.time += passed;
        turn(now.time < now.turn ? now.from + now.by * ease(now.time / now.turn) : now.angle + (DRIFT * passed) / 1000);
        const since = now.time - now.turn;
        const known = Math.min(MOMENTS[now.at].why.length, Math.max(0, Math.ceil((now.time - LOOK) / REASON)));
        if (known !== now.step) { now.step = known; if (known) setAnswered(true); setNow({ at: now.at, step: known, phase: now.phase }); }
        if (now.phase === 'spin' && since > 0) { now.phase = 'lit'; setNow({ at: now.at, step: now.step, phase: 'lit' }); }
        if (now.phase === 'lit' && since > LIT) { morph(false); now.phase = 'open'; setNow({ at: now.at, step: now.step, phase: 'open' }); }
        if (now.phase === 'open' && !now.shut && since > LIT + PLAYS) { now.shut = true; morph(true); }
        if (now.shut && since > LIT + PLAYS + BACK) begin((now.at + 1) % MOMENTS.length);
      }
      frame = requestAnimationFrame(tick);
    };
    // It lives through her four moments, over and over, while somebody can see it.
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry.isIntersecting) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.45 });
    seen.observe(node);
    return () => { seen.disconnect(); cancelAnimationFrame(frame); cancelAnimationFrame(drag.current.coast); };
  }, [begin, morph, turn]);

  const onRingDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || still()) return;
    cancelAnimationFrame(drag.current.coast);
    drag.current = { down: true, dragged: false, x: event.clientX, angle: clock.current.angle, lastX: event.clientX, lastT: event.timeStamp, vx: 0, coast: 0 };
  };
  const onRingMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.down) return;
    const dx = event.clientX - d.x;
    if (!d.dragged) {
      if (Math.abs(dx) < 8) return;
      d.dragged = true;
      setDragging(true);
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
    }
    const dt = Math.max(8, event.timeStamp - d.lastT);
    d.vx = ((event.clientX - d.lastX) / dt) * 0.25;
    d.lastX = event.clientX;
    d.lastT = event.timeStamp;
    turn(d.angle + dx * 0.25);
  };
  const onRingUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d.down) return;
    d.down = false;
    const wasDragged = d.dragged;
    d.dragged = false;
    setDragging(false);
    try { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
    if (!wasDragged) return;
    swallowClick();
    let v = d.vx;
    const glide = () => {
      v *= 0.92;
      if (Math.abs(v) < 0.02) {
        clock.current.from = clock.current.angle;
        clock.current.by = turnTo(MOMENTS[clock.current.at], MOMENTS[clock.current.at].orders[2][0], clock.current.angle);
        return;
      }
      turn(clock.current.angle + v * 16);
      d.coast = requestAnimationFrame(glide);
    };
    d.coast = requestAnimationFrame(glide);
  };

  const open = phase === 'open';
  return (
    <section ref={root} id={id} aria-labelledby={`${id}-heading`} className={clsx(styles.section, className)} data-moment={MOMENTS[at].id} data-phase={phase} data-answered={answered || undefined}>
      {MOMENTS.map(({ id: key }) => <i key={key} className={styles.air} data-air={key} />)}

      <div className={styles.copy}>
        <p className={styles.first} aria-hidden="true">Ten minutes free. <em>Nine spent choosing.</em></p>
        <p className={styles.ask}>Ten minutes free. Nine spent choosing.</p>
        <h2 id={`${id}-heading`}>Undone chooses for her. <em>And it has its reasons.</em></h2>
        <div className={styles.moments} role="group" aria-label="Pick a moment">
          {MOMENTS.map((option, index) => (
            <button key={option.id} type="button" aria-pressed={index === at} onClick={() => { buzz(8); if (index === at && phase !== 'open') openNow(); else begin(index); }}>{option.name}</button>
          ))}
        </div>
      </div>

      <div className={styles.stage} aria-hidden="true">
        <i className={styles.halo} /><i className={styles.rug} />
        <div
          className={styles.world}
          data-dragging={dragging || undefined}
          onPointerDown={onRingDown}
          onPointerMove={onRingMove}
          onPointerUp={onRingUp}
          onPointerCancel={onRingUp}
        >
          <ul ref={ring}>
            {PIECES.map((piece, index) => (
              <li
                key={piece.title}
                data-ring={seats[index].ring}
                data-out={!fits[index] || undefined}
                data-picked={index === picked || undefined}
                style={{ '--angle': `${seats[index].angle}deg`, '--x': index % 5, '--y': Math.floor(index / 5), '--late': `${((index * 7) % 20) * 10}ms` } as CSSProperties}
                onClick={index === picked && phase !== 'open' ? openNow : undefined}
              >
                <i ref={(node) => { tiles.current[index] = node; }}><b><em><Play fill="currentColor" /></em></b></i>
              </li>
            ))}
          </ul>
          {MOMENTS.map(({ id: key }) => (
            // eslint-disable-next-line @next/next/no-img-element -- a plane in the 3D scene, already the right size
            <img key={key} className={styles.her} data-her={key} src={`/images/landing/after/home-${key}.webp`} alt="" loading="lazy" />
          ))}
        </div>
        <div
          ref={screen}
          className={styles.screen}
          data-shown={open || undefined}
          onMouseEnter={() => { hovered.current = true; }}
          onMouseLeave={() => { hovered.current = false; }}
        ><OnPlay key={at} moment={MOMENTS[at]} on={open} /></div>
      </div>

      <div className={styles.reason} aria-hidden="true">
        <p key={`${at}-${step}`}>
          {step > 0 && <strong>{MOMENTS[at].why[step - 1].says}</strong>}
          <span>{step === 0 ? `${PIECES.length} things she saved` : left > 1 ? `${left} still fit` : 'This one.'}</span>
        </p>
      </div>
      <ul className={styles.ticks} data-on={open || undefined} aria-label="Why this one">
        {MOMENTS[at].why.map(({ tick }) => <li key={tick}><Check aria-hidden="true" />{tick}</li>)}
      </ul>
    </section>
  );
}

export function ChoosingSection(props: { id?: string; className?: string }) {
  return <Screens wide={<ChoosingWide {...props} />} hand={<HandChoosing {...props} />} />;
}
