"use client";

import { useMemo, useRef } from "react";
import type { Section2 } from "@/data/offers-2";
import { useCardStage } from "@/hooks/useCardStage";
import { SnapStops, stageHeight } from "@/components/motion/CardStage";
import { Card2 } from "./Card2";

/** Shared navigation (72) + tab bar (58) */
const TOP = 130;

/**
 * Phone layout for an offer band. The big intro scrolls away first; then the band
 * pins and shows one card at a time with a compact label above it.
 *
 * Cards are stacked, not travelling sideways, so a resting card is always whole
 * and centred. The pin holds until the last card has had its turn.
 */
export function MobileBand2({ section, reduce }: { section: Section2; reduce: boolean }) {
  const n = section.offers.length;
  const dark = section.tone === "dark";
  const zoneRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const { active, near, primed, goTo } = useCardStage(zoneRef, frameRef, n, !reduce);

  /* The cards never re-render while the stage moves */
  const cards = useMemo(
    () => section.offers.map((offer) => <Card2 key={offer.id} offer={offer} sizes="92vw" eager={primed} still />),
    [section.offers, primed],
  );

  const bg = dark ? "bg-[#29241f]" : "bg-[#f5efe6]";
  const label = dark ? "text-[#f3ece1]" : "text-[#29241f]";

  if (reduce) {
    return (
      <section id={section.id} aria-labelledby={`${section.id}-title`} style={{ scrollMarginTop: TOP }} className={bg}>
        <Intro section={section} />
        <ul aria-label={`${section.title} offers`} className="flex flex-col gap-5 px-4 pb-10">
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

      {/* The frame is a screen less the bars above it, so the zone is that much shorter too */}
      <div
        ref={zoneRef}
        data-near={near}
        className="relative"
        style={{ height: `calc(${stageHeight(n)} - ${TOP}px)` }}
      >
        <SnapStops stops={n} top={TOP} />
        <div
          ref={frameRef}
          className="sticky flex flex-col [--card-max-h:calc(100svh-206px)]"
          style={{ top: TOP, height: `calc(100svh - ${TOP}px)` }}
        >
          {/* Compact label while pinned: the long intro has already scrolled away */}
          <div className="flex shrink-0 items-center gap-2.5 px-4 pb-3 pt-3">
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

          <ul aria-label={`${section.title} offers`} className="stage-stack relative mx-4 mb-4 min-h-0 flex-1">
            {cards.map((card, i) => (
              <li
                key={card.key}
                data-on={i === active}
                data-side={i < active ? "past" : "next"}
                onFocusCapture={() => {
                  if (i !== active) goTo(i, false);
                }}
                className="stage-card absolute inset-0 flex items-center [&_article]:h-auto [&_article]:w-full"
              >
                {card}
              </li>
            ))}
          </ul>
        </div>
      </div>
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
