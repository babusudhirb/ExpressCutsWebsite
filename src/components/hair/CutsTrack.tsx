"use client";

import { useMemo, useRef } from "react";
import Image from "next/image";
import { MessageCircle } from "lucide-react";
import { CUT_STYLES, type CutStyle } from "@/data/hair";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useCardStage, useTrackStops } from "@/hooks/useCardStage";
import { SnapStops, StageCounter, StageTrack, stageHeight } from "@/components/motion/CardStage";
import { Eyebrow } from "@/components/ui/button";
import { StepButtons } from "@/components/ui/StepButtons";
import { WaBtn2 } from "@/components/offer-card/actions";
import { waLink } from "@/lib/site";

const N = CUT_STYLES.length;
const SIZES =
  "(min-width: 1280px) 400px, (min-width: 1024px) 32vw, (min-width: 768px) 31vw, 84vw";

/**
 * The page's strongest interaction. Vertical scroll brings on the ten styles one
 * whole card at a time — three in frame from 768px, one on phones — on the shared
 * card stage (hooks/useCardStage). The browser's own scrolling is never intercepted.
 */
export function CutsTrack() {
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");
  return (
    <section id="cuts" aria-labelledby="cuts-title" className="bg-ivory pt-16 lg:pt-20">
      <div className="shell flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <div>
          <Eyebrow>The looks</Eyebrow>
          <h2
            id="cuts-title"
            className="mt-5 font-display text-[clamp(2.2rem,3.8vw,3.1rem)] font-semibold leading-[1.04] tracking-[-0.015em]"
          >
            Cuts Made For You<span className="text-champagne">.</span>
          </h2>
          <p className="mt-4 max-w-[46ch] text-[17px] leading-snug text-ink-soft">
            From classic to modern, choose the style that feels like you.
          </p>
        </div>
        <WaBtn2 size="md" href={waLink("Hi, I'd like to book a men's haircut at Express Cuts.")} />
      </div>

      {reduce ? <CutsGrid /> : <CutsPinned />}
    </section>
  );
}

/* ───────────────────────── Pinned track ───────────────────────── */

function CutsPinned() {
  const trio = useMediaQuery("(min-width: 768px)");
  const zoneRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);

  const track = useTrackStops(viewportRef, trackRef, { count: N, guess: trio ? 3 : 1 });
  const { active, last, near, primed, goTo } = useCardStage(zoneRef, frameRef, track.stops);

  /* The cards never re-render while the stage moves */
  const cards = useMemo(() => CUT_STYLES.map((cut, i) => <CutCard key={cut.id} cut={cut} eager={primed || i < 3} />), [primed]);

  return (
    <div ref={zoneRef} data-near={near} className="relative" style={{ height: stageHeight(track.stops) }}>
      <SnapStops stops={track.stops} />
      <div
        ref={frameRef}
        className="sticky top-0 flex h-svh flex-col justify-center overflow-hidden pb-7 pt-[var(--nav-h)]"
      >
        <div className="w-full">
          <StageTrack
            viewportRef={viewportRef}
            trackRef={trackRef}
            id="cuts-track"
            label="Haircut styles"
            x={track.xAt(active)}
            isOn={(i) => track.isOn(i, active)}
            onFocusCard={(i) => {
              if (!track.isOn(i, active)) goTo(track.stopFor(i, active), false);
            }}
            viewportClassName="cuts-viewport pb-7 pt-2"
            trackClassName="px-shell gap-4 md:gap-6"
            cardClassName="cuts-card"
          >
            {cards}
          </StageTrack>

          <div className="shell flex items-center justify-between gap-6">
            <StageCounter first={active} per={track.per} count={N} progress={(active + track.per) / N} />
            <StepButtons
              onStep={(dir) => goTo(active + dir)}
              atStart={active === 0}
              atEnd={active === last}
              controls="cuts-track"
              label="style"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Card ───────────────────────── */

function CutCard({ cut, eager }: { cut: CutStyle; eager?: boolean }) {
  return (
    <figure className="group relative aspect-[3/4] overflow-hidden rounded-[18px] bg-charcoal shadow-card transition-shadow duration-500 ease-editorial hover:shadow-float">
      <div className="absolute inset-0 transition-transform duration-[1400ms] ease-editorial group-hover:scale-[1.05]">
        <Image
          src={cut.image}
          alt={cut.alt}
          fill
          sizes={SIZES}
          loading={eager ? "eager" : "lazy"}
          className="object-cover"
          style={{
            objectPosition: cut.focus.position,
            transform: cut.focus.scale ? `scale(${cut.focus.scale})` : undefined,
            transformOrigin: cut.focus.origin,
          }}
        />
      </div>

      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
      />

      <figcaption className="absolute inset-x-0 bottom-0 flex items-end gap-4 p-5">
        <div className="min-w-0 flex-1">
          <p className="tabular text-[11px] font-semibold tracking-[0.14em] text-ivory-muted">
            {cut.number}
          </p>
          <h3 className="mt-1.5 text-[17px] font-semibold leading-tight text-ivory">{cut.name}</h3>
          <p className="mt-1 text-[12.5px] leading-snug text-ivory-soft">{cut.descriptor}</p>
        </div>
        {/* The card's focusable element — also what makes keyboard paging meaningful */}
        <a
          href={waLink(`Hi, I'd like to book the ${cut.name} haircut at Express Cuts.`)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Message Express Cuts on WhatsApp about the ${cut.name} haircut`}
          className="grid size-10 shrink-0 place-items-center rounded-full border border-ivory/35 text-ivory transition-colors duration-300 hover:border-ivory hover:bg-ivory hover:text-ink"
        >
          <MessageCircle aria-hidden className="size-4" strokeWidth={1.8} />
        </a>
      </figcaption>
    </figure>
  );
}

/* ───────────────────────── Reduced motion: static grid ───────────────────────── */

function CutsGrid() {
  return (
    <div className="shell pb-16 pt-10 lg:pb-20">
      <ul
        aria-label="Haircut styles"
        className={cn("grid gap-4 sm:grid-cols-2 md:grid-cols-3 md:gap-6 xl:grid-cols-5")}
      >
        {CUT_STYLES.map((cut) => (
          <li key={cut.id}>
            <CutCard cut={cut} />
          </li>
        ))}
      </ul>
    </div>
  );
}
