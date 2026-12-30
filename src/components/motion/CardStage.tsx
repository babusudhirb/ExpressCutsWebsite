import { ArrowDown } from "lucide-react";
import type { Spot } from "@/hooks/useCardStage";
import { cn } from "@/lib/cn";

/**
 * The parts every pinned card stage is built from. The behaviour is in
 * lib/scroll-engine, the motion in globals.css under "Card stage".
 */

/**
 * Where a flick ends, natively: the first and the last page position at which only the
 * stage is on the screen, and the middle between them, where the page rests.
 */
export function StageStops({ className }: { className?: string }) {
  return ["0px", "calc(var(--stage-run) / 2)", "var(--stage-run)"].map((top) => (
    <i key={top} aria-hidden className={cn("stage-stop", className)} style={{ top }} />
  ));
}

/** The tall block a stage lives in, with its sticky frame */
export function StageZone({
  ref,
  stops,
  bars = "0px",
  cut,
  children,
}: {
  ref: React.Ref<HTMLDivElement>;
  stops: number;
  /** Height of the bars above the frame, if it does not reach up behind them */
  bars?: string;
  cut: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={ref}
      data-stage
      data-cut={cut}
      className="relative bg-inherit"
      /* A screen without the address bar, so the next section never shows below the frame */
      style={
        {
          "--stage-bars": bars,
          height: stops > 1 ? "calc(100lvh - var(--stage-bars) + var(--stage-run))" : "calc(100svh - var(--stage-bars))",
        } as React.CSSProperties
      }
    >
      {children}
      {stops > 1 && <StageStops />}
    </div>
  );
}

/**
 * The cards. From 768px they stand on one sideways track; on phones they share one
 * place and change there, up or down with the finger. Only whole cards are at rest.
 */
export function StageTrack({
  viewportRef,
  trackRef,
  id,
  label,
  x,
  spotAt,
  onFocusCard,
  viewportClassName,
  trackClassName,
  cardClassName,
  children,
}: {
  viewportRef: React.Ref<HTMLDivElement>;
  trackRef: React.Ref<HTMLUListElement>;
  id: string;
  label: string;
  x: number;
  spotAt: (index: number) => Spot;
  /** Keyboard users: a focused card that is off stage must be brought on */
  onFocusCard: (index: number) => void;
  viewportClassName?: string;
  trackClassName?: string;
  cardClassName?: string;
  children: React.ReactNode[];
}) {
  return (
    <div
      ref={viewportRef}
      /* Browsers without `overflow: clip` scroll this box to a focused card; undo it */
      onScroll={(e) => {
        e.currentTarget.scrollLeft = 0;
      }}
      className={cn("stage-viewport relative min-w-0", viewportClassName)}
    >
      <ul
        ref={trackRef}
        id={id}
        aria-label={label}
        className={cn("stage-track max-md:stage-deck", trackClassName)}
        style={{ "--x": `${x}px` } as React.CSSProperties}
      >
        {children.map((child, i) => (
          <li
            key={i}
            data-at={spotAt(i)}
            className={cn("stage-card", cardClassName)}
            onFocusCapture={() => {
              if (spotAt(i) !== "on") onFocusCard(i);
            }}
          >
            {child}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Out of the cards and on to the next section, at any time */
export function SkipButton({ onSkip, className }: { onSkip: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onSkip}
      aria-label="Skip to the next section"
      className={cn(
        "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-champagne/55 bg-paper px-4 text-[13px] font-semibold text-bronze transition-colors duration-300 hover:border-bronze hover:bg-bronze hover:text-ivory",
        className,
      )}
    >
      Skip
      <ArrowDown aria-hidden className="size-3.5" strokeWidth={2} />
    </button>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "03 / 09" and a line that fills as the stage advances */
export function StageCounter({
  first,
  per = 1,
  count,
  progress,
  tone = "light",
  accent = false,
  className,
  lineClassName,
}: {
  /** Zero-based index of the first card on stage */
  first: number;
  per?: number;
  count: number;
  /** 0–1 */
  progress: number;
  tone?: "light" | "dark";
  /** Champagne bar, larger type */
  accent?: boolean;
  className?: string;
  /** Length of the line */
  lineClassName?: string;
}) {
  const dark = tone === "dark";
  const end = Math.min(count, first + per);
  return (
    <div aria-hidden className={cn("flex items-center", accent ? "gap-5 md:gap-7" : "gap-4", className)}>
      <p className={cn("tabular whitespace-nowrap", accent ? "text-[15px]" : "text-[13.5px]", dark ? "text-ivory-muted" : "text-ink-muted")}>
        <span className={cn("font-semibold", dark ? "text-ivory" : "text-ink")}>
          {end > first + 1 ? `${pad(first + 1)}–${pad(end)}` : pad(first + 1)}
        </span>{" "}
        / {pad(count)}
      </p>
      <div
        className={cn(
          "relative overflow-hidden rounded-full",
          accent ? "h-[3px] w-28 md:w-40" : "h-px w-24",
          dark ? "bg-ivory/20" : accent ? "bg-line" : "bg-ink/15",
          lineClassName,
        )}
      >
        <span
          className={cn("stage-bar absolute inset-0 origin-left", dark ? "bg-ivory" : accent ? "bg-champagne" : "bg-ink")}
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
    </div>
  );
}
