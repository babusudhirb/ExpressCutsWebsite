"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { bringOn, register, remeasure, skip as skipStage, turnTo, type Stage } from "@/lib/scroll-engine";

/**
 * Where cards stand in a plain list or grid instead of on a stage: for reduced motion, and
 * on a phone held sideways, which is not high enough to show a whole card.
 */
export const usePlainCards = () =>
  useMediaQuery("(prefers-reduced-motion: reduce), (orientation: landscape) and (max-height: 479.98px)");

/** Where a card is while a stop is on show. "prev" and "next" wait right beside the stage */
export type Spot = "before" | "prev" | "on" | "next" | "after";

/** The same for a stage that shows one card at a time */
export const spotOf = (index: number, at: number): Spot =>
  index === at ? "on" : index === at - 1 ? "prev" : index === at + 1 ? "next" : index < at ? "before" : "after";

/**
 * Photographs waiting off stage are out of sight, so the browser never sees them coming:
 * have them loaded. Done on the elements, because rendering every card again for it would
 * fall into the middle of a move of the page.
 */
function fetchPhotos(zone: HTMLElement) {
  for (const img of zone.querySelectorAll<HTMLImageElement>('img[loading="lazy"]')) img.loading = "eager";
}

/** Pictures that have been decoded, or never will be */
const painted = new WeakSet<HTMLImageElement>();

async function decodePhoto(img: HTMLImageElement) {
  img.loading = "eager";
  /* Asked too early, `decode` gives up on a picture that is still on its way */
  if (!img.complete)
    await new Promise((done) => {
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", done, { once: true });
    });
  await img.decode().catch(() => {});
  painted.add(img);
}

/** Have the pictures of some cards ready to paint; null if they are */
function decodePhotos(zone: HTMLElement, ...spots: Spot[]) {
  const cards = spots.map((spot) => `[data-at="${spot}"] img`).join();
  const waiting = [...zone.querySelectorAll<HTMLImageElement>(cards)].filter((img) => !painted.has(img));
  return waiting.length ? Promise.all(waiting.map(decodePhoto)) : null;
}

/**
 * A pinned stage that always shows whole cards, one gesture at a time. The behaviour
 * is in lib/scroll-engine, the motion in globals.css under "Card stage"; this only
 * keeps the stop on show in React.
 *
 * `zoneRef` is the tall block, `frameRef` the sticky frame inside it.
 */
export function useCardStage(
  zoneRef: RefObject<HTMLElement | null>,
  frameRef: RefObject<HTMLElement | null>,
  stops: number,
  { enabled = true, lead = 0, bars }: { enabled?: boolean; lead?: number; bars?: number } = {},
) {
  const [on, setOn] = useState({ at: 0, cut: false });
  const stageRef = useRef<Stage | null>(null);
  const last = Math.max(0, stops - 1);

  useEffect(() => {
    const zone = zoneRef.current;
    const frame = frameRef.current;
    if (!enabled || !zone || !frame || last === 0) return;
    const at = Math.min(stageRef.current?.at ?? 0, last);
    const stage: Stage = {
      zone,
      frame,
      last,
      at,
      lead: 0,
      render: (at, cut) => setOn({ at, cut }),
      ready: (way) => decodePhotos(zone, way > 0 ? "next" : "prev"),
    };
    stageRef.current = stage;
    return register(stage);
  }, [zoneRef, frameRef, last, enabled]);

  useEffect(() => {
    if (!stageRef.current) return;
    Object.assign(stageRef.current, { lead, bars });
    remeasure(stageRef.current);
  }, [lead, bars, last, enabled]);

  useEffect(() => {
    const zone = zoneRef.current;
    if (!enabled || !zone) return;
    /* Two screens off, the photographs are fetched; close by, the cards at hand are decoded
       and get layers of their own (globals.css) */
    const far = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) fetchPhotos(zone);
      },
      { rootMargin: "200% 0px" },
    );
    const near = new IntersectionObserver(
      (entries) => {
        const close = entries[entries.length - 1].isIntersecting;
        zone.toggleAttribute("data-near", close);
        if (close) void decodePhotos(zone, "on", "prev", "next");
      },
      { rootMargin: "40% 0px" },
    );
    far.observe(zone);
    near.observe(zone);
    return () => {
      far.disconnect();
      near.disconnect();
      zone.removeAttribute("data-near");
    };
  }, [zoneRef, enabled]);

  /* The neighbours of the card on show are always ready for the next change */
  useEffect(() => {
    const zone = zoneRef.current;
    if (enabled && zone?.hasAttribute("data-near")) void decodePhotos(zone, "prev", "next");
  }, [zoneRef, enabled, on.at]);

  /** Bring a stop on: from a step button, or at once for a card that has the keyboard's focus */
  const goTo = useCallback((index: number, smooth = true) => {
    if (stageRef.current) (smooth ? turnTo : bringOn)(stageRef.current, index);
  }, []);

  /** On to the section after this one, at any time */
  const skip = useCallback(() => {
    if (stageRef.current) skipStage(stageRef.current);
  }, []);

  return { active: Math.min(on.at, last), cut: on.cut, last, goTo, skip };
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
    /** The track's sideways offset at a stop, in pixels. On phones the cards share one place */
    xAt: (stop: number) => -(measured?.positions[stop] ?? 0),
    /** Where a card is while a stop is on show */
    spotAt: (index: number, stop: number): Spot => {
      const first = paged ? stop * per : stop;
      const beside = paged ? per : 1;
      if (index < first) return index < first - beside ? "before" : "prev";
      if (index < first + per) return "on";
      return index < first + per + beside ? "next" : "after";
    },
    /** The nearest stop that shows a card */
    stopFor: (index: number, from: number) =>
      paged ? Math.floor(index / per) : Math.min(index, Math.max(index - per + 1, from)),
  };
}
