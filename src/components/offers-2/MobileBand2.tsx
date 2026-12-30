"use client";

import { useMemo, useRef } from "react";
import type { Section2 } from "@/data/offers-2";
import { spotOf, useCardStage } from "@/hooks/useCardStage";
import { StageZone } from "@/components/motion/CardStage";
import { Card2 } from "./Card2";

/** Shared navigation (72) + tab bar (58) */
const TOP = 130;
/** The pinned frame: a screen less the bars above it */
const FRAME = `calc(100svh - ${TOP}px)`;

/**
 * Phone layout for an offer band. The big intro scrolls away first; then the band
 * pins and shows one card at a time with a compact label above it.
 *
 * The cards are a deck: a swipe sends one up and away and brings on the next from
 * below, so a resting card is always whole and centred.
 */
export function MobileBand2({ section, plain }: { section: Section2; /** A list instead of the stage */ plain: boolean }) {
  const n = section.offers.length;
  const dark = section.tone === "dark";
  const zoneRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const { active, cut, goTo } = useCardStage(zoneRef, frameRef, n, { enabled: !plain });

  /* The cards never re-render while the stage moves */
  const cards = useMemo(
    () => section.offers.map((offer) => <Card2 key={offer.id} offer={offer} sizes="92vw" still />),
    [section.offers],
  );

  const bg = dark ? "bg-[#29241f]" : "bg-[#f5efe6]";
  const label = dark ? "text-[#f3ece1]" : "text-[#29241f]";

  if (plain) {
    return (
      <section id={section.id} aria-labelledby={`${section.id}-title`} style={{ scrollMarginTop: TOP }} className={bg}>
        <Intro section={section} />
        <ul aria-label={`${section.title} offers`} className="grid gap-5 px-4 pb-10 sm:grid-cols-2">
          {section.offers.map((offer) => (
            <li key={offer.id}>
              <Card2 offer={offer} sizes="92vw" />
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section id={section.id} aria-labelledby={`${section.id}-title`} style={{ scrollMarginTop: TOP }} className={bg}>
      <Intro section={section} />

      <StageZone ref={zoneRef} stops={n} bars={`${TOP}px`} cut={cut}>
        <div
          ref={frameRef}
          className="sticky flex flex-col bg-inherit [--card-max-h:calc(100svh-206px)]"
          style={{ top: TOP, height: FRAME }}
        >
          {/* Compact label while pinned: the long intro has already scrolled away */}
          <div className="stage-lid flex shrink-0 items-center gap-2.5 px-4 pb-3 pt-3">
            <span className="tabular grid size-7 place-items-center rounded-[6px] bg-[linear-gradient(180deg,#9a744c,#76522f)] text-[11.5px] font-bold text-white">
              {section.number}
            </span>
            <p className={`font-[family-name:var(--font-o2-serif)] text-[15.5px] font-semibold uppercase tracking-[0.06em] ${label}`}>
              {section.title}
            </p>
            <span aria-hidden className={`tabular ml-auto text-[11.5px] font-medium ${section.tone === "dark" ? "text-gold" : "text-bronze"}`}>
              {String(active + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}
            </span>
          </div>

          <ul
            aria-label={`${section.title} offers`}
            className="stage-deck mx-4 mb-4 min-h-0 flex-1 grid-rows-[minmax(0,1fr)]"
            style={{ "--stage-pitch": `calc(100lvh - ${TOP}px)` } as React.CSSProperties}
          >
            {cards.map((card, i) => (
              <li
                key={card.key}
                data-at={spotOf(i, active)}
                onFocusCapture={() => {
                  if (i !== active) goTo(i, false);
                }}
                className="flex min-h-0 items-center [&_article]:h-auto [&_article]:w-full"
              >
                {card}
              </li>
            ))}
          </ul>
        </div>
      </StageZone>
    </section>
  );
}

function Intro({ section }: { section: Section2 }) {
  const dark = section.tone === "dark";
  return (
    <div className="px-4 pb-6 pt-9">
      <span className="tabular grid size-10 place-items-center rounded-[8px] bg-[linear-gradient(180deg,#9a744c,#76522f)] text-[15px] font-bold text-white">
        {section.number}
      </span>
      <h2
        id={`${section.id}-title`}
        className={`mt-4 font-[family-name:var(--font-o2-serif)] text-[26px] font-semibold uppercase leading-[1.1] ${
          dark ? "text-[#f3ece1]" : "text-[#29241f]"
        }`}
      >
        {section.title}
      </h2>
      <p className={`mt-2.5 max-w-[32ch] text-[14.5px] leading-snug ${dark ? "text-[#bfb4a5]" : "text-[#4f463e]"}`}>
        {section.description}
      </p>
      <span aria-hidden className="mt-5 block h-px w-12 bg-[#b0834f]" />
      <p
        aria-hidden
        className={`mt-3 text-[11px] font-semibold uppercase leading-[1.9] tracking-[0.24em] ${dark ? "text-gold" : "text-bronze"}`}
      >
        {section.accent[0]}
        <br />
        {section.accent[1]}
      </p>
    </div>
  );
}
