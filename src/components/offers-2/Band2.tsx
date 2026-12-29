"use client";

import { useMemo, useRef } from "react";
import { motion } from "motion/react";
import type { Section2 } from "@/data/offers-2";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useCardStage, useTrackStops } from "@/hooks/useCardStage";
import { SnapStops, StageTrack, stageHeight } from "@/components/motion/CardStage";
import { Card2, KingsCard2 } from "./Card2";
import { MobileBand2 } from "./MobileBand2";
import { TAB_H } from "./TabBar2";

/* Empty parent variants: the card owns its animation, this only passes the state down */
const relay = { hidden: {}, show: {} };

/** Below the shared navigation and this page's tab bar */
const UNDER_CHROME = `calc(var(--nav-h) + ${TAB_H}px)`;

/** Every band fills the screen under the navigation and the tab bar */
const STAGE = `calc(100svh - var(--nav-h) - ${TAB_H}px)`;

/**
 * One offer band on the shared card stage (hooks/useCardStage): a tall zone, a
 * sticky frame, and vertical scroll that brings on one whole card at a time. Two
 * cards fill the track from 1024px.
 *
 * The frame caps the card's height (`--card-max-h`) so a card — buttons
 * included — always fits. Off-stage cards are transparent and take no clicks.
 *
 * Bands that fit (2 cards on desktop, King's Ritual) are not pinned; they still
 * fill the screen and animate in. Reduced motion → a plain grid.
 */
export function Band2({ section }: { section: Section2 }) {
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");
  const wide = useMediaQuery("(min-width: 1024px)");
  const single = section.offers.length === 1;
  const perView = wide ? 2 : 1;

  /* Phones get their own band: the intro scrolls away, then one card at a time
     holds inside a pinned frame. Desktop keeps the two-up track below, untouched. */
  if (!wide && !single) return <MobileBand2 section={section} reduce={reduce} />;

  if (single || reduce || section.offers.length <= perView) {
    return (
      <Shell section={section}>
        {single ? (
          <motion.div
            initial={reduce ? false : "hidden"}
            whileInView="show"
            viewport={{ once: true, amount: 0.25 }}
            variants={relay}
          >
            {/* The King's Ritual has its own wide card, unless its artwork is
                supplied — a tall card on a one-card band is capped by the stage
                so the whole of it still fits the screen */}
            {section.offers[0].poster ? (
              <div className="mx-auto w-full max-w-[min(100%,calc((var(--stage)-5rem)/1.5))]">
                <Card2 offer={section.offers[0]} sizes="(min-width: 1024px) 460px, 88vw" />
              </div>
            ) : (
              <KingsCard2 offer={section.offers[0]} />
            )}
          </motion.div>
        ) : (
          <ul aria-label={`${section.title} offers`} className="grid gap-5 sm:grid-cols-2">
            {section.offers.map((offer, i) => (
              <motion.li
                key={offer.id}
                initial={reduce ? false : "hidden"}
                whileInView="show"
                viewport={{ once: true, amount: 0.2 }}
                variants={relay}
                /* Card 1 lands first, then card 2 arrives beside it */
                transition={reduce ? undefined : { delayChildren: i * 0.28 }}
                className="min-w-0"
              >
                <Card2 offer={offer} />
              </motion.li>
            ))}
          </ul>
        )}
      </Shell>
    );
  }

  return <Pinned section={section} perView={perView} />;
}

/* ───────────────────────── Shared pieces ───────────────────────── */

function Panel({ section, className }: { section: Section2; className?: string }) {
  const dark = section.tone === "dark";
  return (
    <div className={cn("flex flex-col", className)}>
      <span className="tabular grid size-10 place-items-center rounded-[8px] bg-[linear-gradient(180deg,#9a744c,#76522f)] text-[15px] font-bold text-white">
        {section.number}
      </span>
      <h2
        id={`${section.id}-title`}
        className={cn(
          "mt-4 font-[family-name:var(--font-o2-serif)] text-[clamp(26px,2.6vw,34px)] font-semibold uppercase leading-[1.1] tracking-[0.01em]",
          dark ? "text-[#f3ece1]" : "text-[#29241f]",
        )}
      >
        {section.title}
      </h2>
      <p className={cn("mt-3 max-w-[30ch] text-[14.5px] leading-snug", dark ? "text-[#bfb4a5]" : "text-[#4f463e]")}>
        {section.description}
      </p>
      <span aria-hidden className="mt-6 block h-px w-12 bg-[#b0834f]" />
      <p
        aria-hidden
        className={cn("mt-4 text-[11px] font-semibold uppercase leading-[1.9] tracking-[0.24em]", dark ? "text-gold" : "text-bronze")}
      >
        {section.accent[0]}
        <br />
        {section.accent[1]}
      </p>
    </div>
  );
}

function Script({ text, className }: { text: string; className?: string }) {
  return (
    <p
      aria-hidden
      className={cn(
        "shrink-0 font-[family-name:var(--font-o2-script)] text-[clamp(26px,2.4vw,34px)] leading-[1.25] text-[#7a6a58]",
        className,
      )}
    >
      {text.split(" ").map((word) => (
        <span key={word} className="block">
          {word}
        </span>
      ))}
    </p>
  );
}

/** Non-pinned band: still a full screen, content centred. */
function Shell({ section, children }: { section: Section2; children: React.ReactNode }) {
  const dark = section.tone === "dark";
  return (
    <section
      id={section.id}
      aria-labelledby={`${section.id}-title`}
      style={{ scrollMarginTop: UNDER_CHROME, ["--stage" as string]: STAGE }}
      className={cn(
        "flex items-center py-10 lg:min-h-[var(--stage)] lg:py-8",
        dark ? "bg-[#29241f]" : "bg-[#f5efe6]",
      )}
    >
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-7 px-5 sm:px-6 lg:flex-row lg:items-center lg:gap-10">
        <Panel section={section} className="lg:w-[270px] lg:shrink-0" />
        <div className="min-w-0 flex-1">{children}</div>
        {section.script && <Script text={section.script} className="hidden text-right xl:block" />}
      </div>
    </section>
  );
}

/* ───────────────────────── Pinned track ───────────────────────── */

function Pinned({ section, perView }: { section: Section2; perView: number }) {
  const dark = section.tone === "dark";
  const zoneRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);

  const track = useTrackStops(viewportRef, trackRef, { count: section.offers.length, guess: perView });
  const { active, near, primed, goTo } = useCardStage(zoneRef, frameRef, track.stops);

  /* The cards never re-render while the stage moves */
  const cards = useMemo(
    () => section.offers.map((offer) => <Card2 key={offer.id} offer={offer} eager={primed} still />),
    [section.offers, primed],
  );

  return (
    <section
      id={section.id}
      aria-labelledby={`${section.id}-title`}
      style={{ scrollMarginTop: UNDER_CHROME }}
      className={cn(dark ? "bg-[#29241f]" : "bg-[#f5efe6]")}
    >
      <div ref={zoneRef} data-near={near} className="relative" style={{ height: stageHeight(track.stops) }}>
        <SnapStops stops={track.stops} />
        <div
          ref={frameRef}
          className="sticky top-0 flex h-svh flex-col justify-center overflow-hidden pb-8 pt-[calc(var(--nav-h)+58px)] [--card-max-h:calc(100svh-var(--nav-h)-58px-4rem)]"
        >
          <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-5 sm:px-6 lg:flex-row lg:items-center lg:gap-10">
            <Panel section={section} className="lg:w-[270px] lg:shrink-0" />
            <StageTrack
              viewportRef={viewportRef}
              trackRef={trackRef}
              id={`${section.id}-track`}
              label={`${section.title} offers`}
              x={track.xAt(active)}
              isOn={(i) => track.isOn(i, active)}
              onFocusCard={(i) => {
                if (!track.isOn(i, active)) goTo(track.stopFor(i, active), false);
              }}
              viewportClassName="@container flex-1 py-2"
              trackClassName="items-stretch gap-5"
              /* One card per screen below 1024px, exactly two from 1024px */
              cardClassName="w-[100cqw] lg:w-[calc((100cqw-1.25rem)/2)]"
            >
              {cards}
            </StageTrack>
            {section.script && <Script text={section.script} className="hidden text-right xl:block" />}
          </div>
        </div>
      </div>
    </section>
  );
}
