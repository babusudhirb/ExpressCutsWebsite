"use client";

import { useMemo, useRef } from "react";
import { motion } from "motion/react";
import { Phone } from "lucide-react";
import { HOME_OFFERS } from "@/data/home-offers";
import { SITE, TEL } from "@/lib/site";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useCardStage, usePlainCards, useTrackStops } from "@/hooks/useCardStage";
import { SkipButton, StageCounter, StageTrack, StageZone } from "@/components/motion/CardStage";
import { Eyebrow } from "@/components/ui/button";
import { StepButtons } from "@/components/ui/StepButtons";
import { OfferCard2 } from "@/components/offer-card/OfferCard2";
import { OFFER_CARD_FONTS } from "@/components/offer-card/fonts";

const N = HOME_OFFERS.length;

type Layout = "side" | "stacked";

/**
 * At every size, a scroll or a swipe brings on the next of the nine packages, always
 * whole cards (see hooks/useCardStage): two side by side from 768px, one on phones.
 * Wide and tall → intro beside the pinned track. Otherwise → intro above it.
 * Reduced motion, or a phone held sideways → a static grid.
 */
export function OffersSection() {
  /* useSyncExternalStore-backed, so hydration renders the server branch first (no mismatch) */
  const plain = usePlainCards();
  const side = useMediaQuery("(min-width: 1024px) and (min-height: 760px)");
  if (plain) return <OffersGrid />;
  const layout: Layout = side ? "side" : "stacked";
  /* Keyed so scroll tracking re-attaches to the new zone when the layout swaps */
  return <OffersPinned key={layout} layout={layout} />;
}

/* ───────────────────────── Shared pieces ───────────────────────── */

function OffersIntro({ className }: { className?: string }) {
  return (
    <div className={className}>
      <Eyebrow>Combo offers</Eyebrow>
      <h2
        id="offers-title"
        className="mt-5 font-display text-[clamp(2.5rem,4.2vw,3.7rem)] font-semibold uppercase leading-[0.96] tracking-[-0.01em]"
      >
        Grooming
        <br />
        Packages
      </h2>
      <p className="mt-5 text-[17px] font-medium leading-snug text-ink">
        The right combo.
        <br />
        The right price.
      </p>
      <p className="mt-4 max-w-[32ch] text-[15px] leading-relaxed text-ink-soft">
        Nine combinations from our menu, each priced below its regular rate.
      </p>
    </div>
  );
}

function CallLine() {
  return (
    <a href={TEL} className="inline-flex items-center gap-2.5 text-[14px] text-ink-soft transition-colors hover:text-ink">
      <span className="grid size-8 place-items-center rounded-full border border-ink/20">
        <Phone aria-hidden className="size-3.5" strokeWidth={1.6} />
      </span>
      Call to book · {SITE.phoneDisplay}
    </a>
  );
}

/* ───────────────────────── Pinned track (all sizes) ───────────────────────── */

function OffersPinned({ layout }: { layout: Layout }) {
  const side = layout === "side";
  const pair = useMediaQuery("(min-width: 768px)");
  const zoneRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);

  const track = useTrackStops(viewportRef, trackRef, { count: N, guess: pair ? 2 : 1 });
  const { active, last, cut, goTo, skip } = useCardStage(zoneRef, frameRef, track.stops);

  const sizes = side ? "(min-width: 1280px) 440px, 36vw" : "(min-width: 768px) 46vw, 92vw";
  /* The cards never re-render while the stage moves */
  const cards = useMemo(
    () =>
      HOME_OFFERS.map((offer) => (
        <motion.div key={offer.id} initial={false} animate="show" className="flex h-full items-center">
          <OfferCard2 offer={offer} sizes={sizes} mediaCap="all" />
        </motion.div>
      )),
    [sizes],
  );

  const stage = (
    <StageTrack
      viewportRef={viewportRef}
      trackRef={trackRef}
      id="offers-track"
      label="Grooming packages"
      x={track.xAt(active)}
      spotAt={(i) => track.spotAt(i, active)}
      onFocusCard={(i) => goTo(track.stopFor(i, active), false)}
      viewportClassName={cn("@container", side ? "flex-1 py-4" : "pb-5 pt-3")}
      trackClassName={cn("items-stretch gap-5", side ? "pl-[88px] pr-[var(--gutter)]" : "px-shell")}
      cardClassName={
        side
          ? /* the side track is inset by 88px on the left and a gutter on the right */
            "w-[calc((100cqw-88px-var(--gutter)-1.25rem)/2)]"
          : "w-[calc(100cqw-2*var(--gutter))] md:w-[calc((100cqw-2*max(var(--gutter),calc((100cqw-82rem)/2+var(--gutter)))-1.25rem)/2)]"
      }
    >
      {cards}
    </StageTrack>
  );

  const counter = (
    <StageCounter first={active} per={track.per} count={N} progress={(active + track.per) / N} lineClassName="max-sm:w-10 max-[374px]:w-6" />
  );
  const stepButtons = (
    <div className="flex items-center gap-2">
      <StepButtons
        onStep={(dir) => goTo(active + dir)}
        atStart={active === 0}
        atEnd={active === last}
        controls="offers-track"
        label="package"
        deck
      />
      <SkipButton onSkip={skip} />
    </div>
  );

  if (side) {
    return (
      /* The frame has room for the navigation: a link here lands with the stage in place */
      <section id="offers" aria-labelledby="offers-title" className={cn(OFFER_CARD_FONTS, "scroll-mt-0! bg-cream")}>
        <StageZone ref={zoneRef} stops={track.stops} cut={cut}>
          <div
            ref={frameRef}
            /* The tallest a card may be here: the frame less the navigation and its own padding */
            className="sticky top-0 flex h-svh items-center overflow-hidden pb-6 pt-[var(--nav-h)] [--card-max-h:calc(100svh-var(--nav-h)-5rem)]"
          >
            <div className="pl-shell flex w-full items-center">
              <div className="w-[clamp(280px,27vw,360px)] shrink-0 pr-10">
                <OffersIntro />
                <div className="mt-10 flex flex-col gap-6">
                  {counter}
                  {stepButtons}
                  <CallLine />
                </div>
              </div>
              {stage}
            </div>
          </div>
        </StageZone>
      </section>
    );
  }

  return (
    <section id="offers" aria-labelledby="offers-title" className={cn(OFFER_CARD_FONTS, "bg-cream pb-8 pt-20 md:pt-24")}>
      <div className="shell flex flex-wrap items-end justify-between gap-x-10 gap-y-7">
        <OffersIntro />
        <CallLine />
      </div>
      <StageZone ref={zoneRef} stops={track.stops} cut={cut}>
        <div
          ref={frameRef}
          /* Navigation, the track's padding, the counter row and the frame's own foot */
          className="sticky top-0 flex h-svh flex-col justify-center pb-3 pt-[var(--nav-h)] [--card-max-h:calc(100svh-var(--nav-h)-5.75rem)] md:overflow-hidden"
        >
          <div className="w-full">
            {stage}
            <div className="shell stage-foot flex items-center justify-between gap-3 bg-cream sm:gap-6">
              {counter}
              {stepButtons}
            </div>
          </div>
        </div>
      </StageZone>
    </section>
  );
}

/* ───────────────────────── Without a stage: static grid ───────────────────────── */

function OffersGrid() {
  return (
    <section id="offers" aria-labelledby="offers-title" className={cn(OFFER_CARD_FONTS, "bg-cream py-20 md:py-24 lg:py-32")}>
      <div className="shell grid gap-12 lg:grid-cols-[minmax(260px,1fr)_3fr]">
        <div>
          <OffersIntro />
          <div className="mt-8">
            <CallLine />
          </div>
        </div>
        <ul aria-label="Grooming packages" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {HOME_OFFERS.map((offer) => (
            <li key={offer.id}>
              <OfferCard2 offer={offer} sizes="(min-width: 1280px) 340px, (min-width: 640px) 44vw, 92vw" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
