"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** Page scroll spent on one card, in svh. The same everywhere, so every stage feels alike. */
export const STAGE_STEP = 52;

/** Share of a step the page travels before the next card is called on */
const LEAD = 0.4;
/** Scroll must reverse by this many pixels before it counts as a change of direction */
const TURN = 6;
/** Pixels either side of a stage that still count as standing on its first or last card */
const EDGE = 4;
/** Finger travel, in pixels, that makes a touch a swipe: just under what browsers use */
const SLOP = 8;
/** Finger travel that is enough to ask for the next card */
const ASK = 40;
/** Share of a stage that momentum from outside may run into */
const KEEP = 0.3;
/** The devices the scroll-snap rules in globals.css apply to */
const SWIPED = "(pointer: coarse) and (prefers-reduced-motion: no-preference)";

/**
 * A pinned stage that always shows whole cards.
 *
 * The page scrolls natively and is never moved, slowed or cancelled while it is
 * moving. Scroll position decides one thing only: which stop is current. The
 * hand-over between two stops is a CSS transition of fixed length (`.stage-track`,
 * `.stage-card`), so it runs on the compositor and always finishes on a full
 * card, wherever the page comes to rest.
 *
 * On touch screens one swipe is one card, however hard or gentle:
 * - the stops are native scroll-snap points (`SnapStops`), switched on by
 *   `data-snap` only for a swipe that needs them: "all" (mandatory) between two
 *   cards, "first" / "last" (proximity) on the way in. Off the ends, and at every
 *   other moment, nothing snaps, so nothing holds the page back or pulls a link's
 *   jump off its target.
 * - lifting the finger settles the card: one that has come on stays on, and a short
 *   flick brings on the next one even where the browser would spring back.
 * - a flick that comes in from outside opens on the nearest end, and is kept on the
 *   stage: a hard one would otherwise run past every card.
 * Once the page rests, its position is brought to the card on show. The frame is
 * pinned throughout, so that correction cannot be seen; where the frame is shorter
 * than the screen and the page shows beside it, the correction glides.
 *
 * `zoneRef` is the tall block, `frameRef` the sticky frame inside it. Distances
 * come from those two boxes, never from `window.innerHeight`, which changes while
 * a phone's address bar slides away.
 */
export function useCardStage(
  zoneRef: RefObject<HTMLElement | null>,
  frameRef: RefObject<HTMLElement | null>,
  stops: number,
  enabled = true,
) {
  const [current, setCurrent] = useState(0);
  /* The stage is close: its cards get their own layers */
  const [near, setNear] = useState(false);
  /* It has been close once: its photographs load now and stay loaded */
  const [primed, setPrimed] = useState(false);
  /* The same as `current`, for the listeners */
  const shown = useRef(0);
  const last = Math.max(0, stops - 1);
  const active = Math.min(current, last);

  useEffect(() => {
    const zone = zoneRef.current;
    const frame = frameRef.current;
    if (!enabled || !zone || !frame) return;

    let raf = 0;
    let dir = 0;
    let turn: number | null = null;
    /* The cards a swipe may show, from the first touch until the page rests */
    let reach: [number, number] | null = null;
    /* The swipe itself */
    let held = false;
    let moved = false;
    let gliding = false;
    let kept = false;
    let startY = 0;
    let endY = 0;
    let began = 0;
    let place: "above" | "inside" | "below" = "inside";
    let timer = 0;

    /** How far the page is into the stage, and how long the stage is */
    const read = () => {
      const pinTop = parseFloat(getComputedStyle(frame).top) || 0;
      return { y: pinTop - zone.getBoundingClientRect().top, distance: zone.offsetHeight - frame.offsetHeight, pinTop };
    };
    const snap = (to: "all" | "first" | "last" | null) => {
      if (to) zone.dataset.snap = to;
      else delete zone.dataset.snap;
    };

    /** Momentum from outside goes no deeper than the first stretch of the stage */
    const keep = (y: number, distance: number, pinTop: number) => {
      const depth = place === "above" ? y : distance - y;
      if (depth > distance) return;
      /* The page beside a short frame: stay clear of it, so nothing is seen to move */
      const strip = place === "above" ? pinTop : document.documentElement.clientHeight - pinTop - frame.offsetHeight;
      const back = Math.min(Math.max(0, strip), distance * KEEP);
      if (depth < Math.max(back + 40, distance * KEEP)) return;
      kept = true;
      snap(null);
      window.scrollTo({ top: window.scrollY + (place === "above" ? back - depth : depth - back), behavior: "instant" });
    };

    const pick = () => {
      raf = 0;
      const { y, distance, pinTop } = read();
      if (distance <= 0 || last === 0) return;
      if (reach && !held && !gliding && place !== "inside") keep(y, distance, pinTop);
      const at = (y / distance) * last;

      let next: number;
      if (turn === null) {
        /* First look: a reload or a jump can land anywhere */
        turn = y;
        next = Math.round(at);
      } else {
        if (y > turn + (dir < 0 ? TURN : 0)) {
          dir = 1;
          turn = y;
        } else if (y < turn - (dir > 0 ? TURN : 0)) {
          dir = -1;
          turn = y;
        }
        next = dir < 0 ? Math.ceil(at - 1 + LEAD) : Math.floor(at + 1 - LEAD);
      }
      if (reach) next = Math.min(reach[1], Math.max(reach[0], next));
      next = Math.min(last, Math.max(0, next));
      shown.current = next;
      setCurrent(next);
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(pick);
    };

    queue();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);

    const swiped = window.matchMedia(SWIPED);
    /* A pause in the scroll events also counts as rest: not every browser sends `scrollend` */
    const pause = "onscrollend" in window ? 400 : 160;

    const show = (card: number) => {
      shown.current = card;
      setCurrent(card);
    };
    /** The page is at rest: stand exactly on the card on show, and let go */
    const rest = () => {
      window.clearTimeout(timer);
      if (held || !reach) return;
      const { y, distance } = read();
      const target = (shown.current / last) * distance;
      if (!gliding && y > -EDGE && y < distance + EDGE && Math.abs(target - y) > 1) {
        const top = window.scrollY + target - y;
        if (frame.offsetHeight < document.documentElement.clientHeight - 2) {
          /* Hold the card on show until the glide itself comes to rest */
          gliding = true;
          reach = [shown.current, shown.current];
          snap(null);
          window.scrollTo({ top, behavior: "smooth" });
          return wait();
        }
        window.scrollTo({ top, behavior: "instant" });
        turn = target;
        dir = 0;
      }
      gliding = false;
      reach = null;
      snap(null);
    };
    const wait = () => {
      window.clearTimeout(timer);
      if (!held && reach) timer = window.setTimeout(rest, kept ? 200 : pause);
    };
    /* `keep` moves the page under a running flick, which sends a `scrollend` of its
       own; from then on only a pause means rest */
    const onScrollEnd = () => {
      if (!kept) rest();
    };
    const onStart = (e: TouchEvent) => {
      if (last === 0 || !swiped.matches || e.touches.length > 1) return;
      window.clearTimeout(timer);
      held = true;
      moved = false;
      gliding = false;
      kept = false;
      startY = endY = e.touches[0].clientY;
      began = shown.current;
      const { y, distance } = read();
      turn = y;
      dir = 0;
      place = y <= -EDGE ? "above" : y >= distance + EDGE ? "below" : "inside";
      reach =
        place === "above" ? [0, 0] : place === "below" ? [last, last] : [Math.max(0, began - 1), Math.min(last, began + 1)];
      snap(place === "inside" && began > 0 && began < last ? "all" : null);
    };
    const onMove = (e: TouchEvent) => {
      if (!held || !reach) return;
      endY = e.touches[0].clientY;
      const by = startY - endY;
      /* A tap that wobbles is still a tap */
      if (moved || Math.abs(by) < SLOP) return;
      moved = true;
      if (place === "above") snap(by > 0 ? "first" : null);
      else if (place === "below") snap(by < 0 ? "last" : null);
      else snap((by > 0 ? began < last : began > 0) ? "all" : null);
    };
    const onEnd = (e: TouchEvent) => {
      if (!held || e.touches.length > 0) return;
      held = false;
      if (!moved) return rest();
      if (place === "inside") {
        const by = startY - endY;
        const way = Math.sign(by);
        if (shown.current === began && Math.abs(by) >= ASK && (dir === 0 || dir === way)) {
          show(Math.min(last, Math.max(0, began + way)));
        }
        if (shown.current !== began) reach = [shown.current, shown.current];
      }
      wait();
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    window.addEventListener("scroll", wait, { passive: true });
    window.addEventListener("scrollend", onScrollEnd);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      delete zone.dataset.snap;
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      window.removeEventListener("scroll", wait);
      window.removeEventListener("scrollend", onScrollEnd);
    };
  }, [zoneRef, frameRef, last, enabled]);

  useEffect(() => {
    const zone = zoneRef.current;
    if (!zone) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setNear(entry.isIntersecting);
        if (entry.isIntersecting) setPrimed(true);
      },
      { rootMargin: "150% 0px" },
    );
    io.observe(zone);
    return () => io.disconnect();
  }, [zoneRef]);

  /** Scroll the page to a stop (step buttons, keyboard focus) */
  const goTo = useCallback(
    (index: number, smooth = true) => {
      const zone = zoneRef.current;
      const frame = frameRef.current;
      if (!zone || !frame) return;
      const pinTop = parseFloat(getComputedStyle(frame).top) || 0;
      const start = zone.getBoundingClientRect().top + window.scrollY - pinTop;
      const distance = zone.offsetHeight - frame.offsetHeight;
      const stop = Math.min(last, Math.max(0, index));
      window.scrollTo({
        top: start + (last ? stop / last : 0) * distance,
        behavior: smooth ? "smooth" : "instant",
      });
    },
    [zoneRef, frameRef, last],
  );

  return { active, last, near, primed, goTo };
}

type TrackGeometry = { positions: number[]; per: number };

/**
 * Where a sideways track rests: one offset per stop, measured from the cards.
 * `guess` is how many cards the CSS fits per screen, so the page has its final
 * length before anything is measured. `paged` moves a whole screenful at a time.
 */
export function useTrackStops(
  viewportRef: RefObject<HTMLElement | null>,
  trackRef: RefObject<HTMLElement | null>,
  { count, guess, paged = false }: { count: number; guess: number; paged?: boolean },
) {
  const [measured, setMeasured] = useState<TrackGeometry | null>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;

    const measure = () => {
      const cards = Array.from(track.children) as HTMLElement[];
      const width = cards[0]?.offsetWidth ?? 0;
      if (!width) return;
      const cs = getComputedStyle(track);
      const gap = parseFloat(cs.columnGap) || 0;
      const inner = viewport.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const per = Math.min(cards.length, Math.max(1, Math.floor((inner + gap + 2) / (width + gap))));
      const stops = paged ? Math.ceil(cards.length / per) : cards.length - per + 1;
      const positions = Array.from({ length: stops }, (_, i) => cards[paged ? i * per : i].offsetLeft - cards[0].offsetLeft);
      setMeasured((prev) => (prev && prev.per === per && prev.positions.join() === positions.join() ? prev : { positions, per }));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(viewport);
    ro.observe(track);
    return () => ro.disconnect();
  }, [viewportRef, trackRef, count, paged]);

  const per = measured?.per ?? guess;
  const stops = measured?.positions.length ?? (paged ? Math.ceil(count / per) : count - per + 1);

  return {
    per,
    stops,
    /** The track's sideways offset at a stop, in pixels */
    xAt: (stop: number) => -(measured?.positions[stop] ?? 0),
    /** Is this card one of the whole cards shown at a stop? */
    isOn: (index: number, stop: number) => {
      const first = paged ? stop * per : stop;
      return index >= first && index < first + per;
    },
    /** The nearest stop that shows a card */
    stopFor: (index: number, from: number) =>
      paged ? Math.floor(index / per) : Math.min(index, Math.max(index - per + 1, from)),
  };
}
