import { STAGE_STEP } from "@/hooks/useCardStage";
import { cn } from "@/lib/cn";

/**
 * The parts every pinned card stage is built from. The behaviour is in
 * hooks/useCardStage, the motion in globals.css under "Card stage".
 */

/** How tall a stage's zone is: one screen, plus one step of scroll per extra stop */
export const stageHeight = (stops: number) => `calc(100svh + ${Math.max(0, stops - 1) * STAGE_STEP}svh)`;

/**
 * Native snap points, one per stop: on touch screens the browser itself brings a
 * swipe to rest on the next card. They are inert until useCardStage switches them
 * on for a swipe, and always with a mouse and for reduced motion.
 */
export function SnapStops({ stops, top = 0, className }: { stops: number; /** The frame's sticky offset */ top?: number | string; className?: string }) {
  return Array.from({ length: stops }, (_, i) => (
    <span
      key={i}
      aria-hidden
      data-snap-stop={i === 0 ? "first" : i === stops - 1 ? "last" : ""}
      className={cn("stage-stop", className)}
      style={{ top: `${i * STAGE_STEP}svh`, scrollMarginTop: top }}
    />
  ));
}

/** A sideways track; only whole cards are ever at rest on it */
export function StageTrack({
  viewportRef,
  trackRef,
  id,
  label,
  x,
  isOn,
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
  isOn: (index: number) => boolean;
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
        className={cn("stage-track flex w-max", trackClassName)}
        style={{ transform: `translate3d(${x}px, 0, 0)` }}
      >
        {children.map((child, i) => (
          <li
            key={i}
            data-on={isOn(i)}
            className={cn("stage-card shrink-0", cardClassName)}
            onFocusCapture={() => onFocusCard(i)}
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
