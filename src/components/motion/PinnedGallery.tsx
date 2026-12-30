"use client";

import { useMemo, useRef } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useCardStage, usePlainCards, useTrackStops } from "@/hooks/useCardStage";
import { StageCounter, StageTrack, StageZone } from "./CardStage";

export type GalleryItemRender = (args: {
  index: number;
  /** First screenful: load it at once, so the stage never opens on blank frames */
  eager: boolean;
}) => React.ReactNode;

type Tone = "light" | "dark";

type GalleryProps = {
  count: number;
  renderItem: GalleryItemRender;
  /** Accessible name of the list */
  label: string;
  /** Champagne progress bar and "next" arrow, larger counter (light tone) */
  accent?: boolean;
  header?: React.ReactNode;
  /** Card width rules for the pinned track (per breakpoint) */
  cardClassName: string;
  tone?: Tone;
  /** id for the track, used by the step buttons' aria-controls */
  id: string;
  /** Cards per screen, below / from 768px */
  perView: { base: number; md: number };
  /** Move a whole screenful at a time instead of one card */
  paged?: boolean;
  /** Singular noun for the step buttons' labels */
  itemNoun?: string;
};

/**
 * Pinned gallery on the shared card stage (hooks/useCardStage): a tall zone, a
 * sticky frame, and whole cards that change with every scroll or swipe.
 *
 * Card width comes from `cardClassName` (CSS), so layout is correct before
 * hydration. `header` renders inside the pinned frame so the section title stays
 * on screen for the whole progression. Without a stage (usePlainCards) → a static grid.
 */
export function PinnedGallery({ gridClassName, ...props }: GalleryProps & { /** Grid columns for the static layout */ gridClassName: string }) {
  const plain = usePlainCards();
  if (!plain) return <Pinned {...props} />;

  const { count, renderItem, label, header } = props;
  return (
    <div className="pb-16 pt-16 lg:pb-20 lg:pt-20">
      {header && <div className="shell">{header}</div>}
      <ul aria-label={label} className={cn("shell mt-10 grid gap-4 md:gap-6", gridClassName)}>
        {Array.from({ length: count }, (_, i) => (
          <li key={i}>{renderItem({ index: i, eager: false })}</li>
        ))}
      </ul>
    </div>
  );
}

function Pinned({
  count: n,
  renderItem,
  label,
  header,
  cardClassName,
  tone = "light",
  id,
  perView,
  paged = false,
  itemNoun = "style",
  accent = false,
}: GalleryProps) {
  const isMd = useMediaQuery("(min-width: 768px)");
  const zoneRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);

  const track = useTrackStops(viewportRef, trackRef, { count: n, guess: isMd ? perView.md : perView.base, paged });
  const { active, last, cut, goTo } = useCardStage(zoneRef, frameRef, track.stops);

  /* The cards never re-render while the stage moves */
  const cards = useMemo(
    () => Array.from({ length: n }, (_, i) => renderItem({ index: i, eager: i < 3 })),
    [n, renderItem],
  );

  const first = paged ? active * track.per : active;
  const dark = tone === "dark";
  const stepCls = cn(
    "grid place-items-center rounded-full border transition-colors duration-300 disabled:pointer-events-none disabled:opacity-35",
    accent ? "size-12" : "size-11",
    dark
      ? "border-ivory/30 text-ivory hover:border-ivory hover:bg-ivory hover:text-ink"
      : accent
        ? "border-champagne text-ink hover:bg-ink hover:border-ink hover:text-ivory disabled:border-ink/25"
        : "border-ink/25 text-ink hover:border-ink hover:bg-ink hover:text-ivory",
  );

  return (
    <StageZone ref={zoneRef} stops={track.stops} cut={cut}>
      <div
        ref={frameRef}
        className="sticky top-0 flex h-svh flex-col justify-center bg-inherit pb-3 pt-[var(--nav-h)] md:overflow-hidden md:pb-6"
      >
        {/* On phones the heading reaches up to the navigation: cards leave behind it */}
        {header && (
          <div className="stage-lid flex flex-col justify-end max-md:grow">
            <div className="shell pb-4 md:pb-6 lg:pb-8">{header}</div>
          </div>
        )}

        <StageTrack
          viewportRef={viewportRef}
          trackRef={trackRef}
          id={id}
          label={label}
          x={track.xAt(active)}
          spotAt={(i) => track.spotAt(i, active)}
          onFocusCard={(i) => goTo(track.stopFor(i, active), false)}
          viewportClassName="cuts-viewport pb-4 pt-1 md:pb-6"
          trackClassName="px-shell gap-4 md:gap-6"
          cardClassName={cardClassName}
        >
          {cards}
        </StageTrack>

        <div className="shell flex items-center justify-between gap-6">
          <StageCounter
            first={first}
            per={track.per}
            count={n}
            progress={Math.min(1, (first + track.per) / n)}
            tone={tone}
            accent={accent}
          />
          <div className="flex gap-2">
            <button
              type="button"
              className={stepCls}
              onClick={() => goTo(active - 1)}
              disabled={active === 0}
              aria-controls={id}
              aria-label={`Previous ${itemNoun}`}
            >
              <ArrowLeft aria-hidden className="size-4 max-md:rotate-90" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              className={stepCls}
              onClick={() => goTo(active + 1)}
              disabled={active === last}
              aria-controls={id}
              aria-label={`Next ${itemNoun}`}
            >
              <ArrowRight aria-hidden className="size-4 max-md:rotate-90" strokeWidth={1.6} />
            </button>
          </div>
        </div>
        {/* As much below as the heading takes above, so the whole stays centred */}
        {header && <div className="max-md:grow" />}
      </div>
    </StageZone>
  );
}
