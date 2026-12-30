import type { Spot } from "@/hooks/useCardStage";
import { cn } from "@/lib/cn";

/**
 * The parts every pinned card stage is built from. The behaviour is in
 * lib/scroll-engine, the motion in globals.css under "Card stage".
 */

/**
 * The page a stage lives on while its frame is pinned: 52svh for every change of
 * cards. Touch screens never have less than `--stage-run`, so that a flick's
 * momentum always runs out before the end.
 */
export const stageRun = (stops: number) => (stops > 1 ? `max(${(stops - 1) * 52}svh, var(--stage-run))` : "0px");

/** The tall block a stage lives in; its frame, sticky, is the only child */
export function StageZone({
  ref,
  stops,
  frame = "100svh",
  cut,
  children,
}: {
  ref: React.Ref<HTMLDivElement>;
  stops: number;
  /** Height of the frame */
  frame?: string;
  cut: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={ref}
      data-stage
      data-cut={cut}
      className="relative bg-inherit"
      style={{ height: `calc(${frame} + ${stageRun(stops)})` }}
    >
      {children}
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
}) {
  const dark = tone === "dark";
  const end = Math.min(count, first + per);
  return (
    <div aria-hidden className={cn("flex items-center", accent ? "gap-5 md:gap-7" : "gap-4", className)}>
      <p className={cn("tabular", accent ? "text-[15px]" : "text-[13.5px]", dark ? "text-ivory-muted" : "text-ink-muted")}>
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
