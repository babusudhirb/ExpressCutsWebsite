"use client";

import { Children, useEffect, useMemo, useRef, useState } from "react";
import { motion, type Variants } from "motion/react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { STAGE_STEP, useCardStage } from "@/hooks/useCardStage";
import { SnapStops, StageCounter } from "./CardStage";
import { cn } from "@/lib/cn";

const EASE = [0.22, 1, 0.36, 1] as const;
/** Kept clear under a pinned rail for the phone action bar */
const BAR_ALLOWANCE = 72;
/** A card photograph never shrinks below this, however short the screen */
const MIN_IMG_H = 130;

/* Desktop entrance: the same clip-wipe stagger as the services grid */
const list: Variants = { show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } } };
const reveal: Variants = {
  hidden: { clipPath: "inset(22% 0% 0% 0% round 18px)", y: 28, opacity: 0.001 },
  show: {
    clipPath: "inset(0% 0% 0% 0% round 18px)",
    y: 0,
    opacity: 1,
    transition: { duration: 1.15, ease: EASE },
  },
};

/**
 * ≥768px: every item in one grid, all visible together.
 * Phones: one item per screen on the shared card stage (hooks/useCardStage). The
 * frame pins between the navigation and the action bar while vertical scroll
 * brings on one whole card at a time.
 * Reduced motion: a plain vertical stack.
 */
export function ScrollRail({
  children,
  label,
  gridClassName,
  tone = "light",
}: {
  /** One child per item */
  children: React.ReactNode;
  /** Accessible name of the list */
  label: string;
  /** Grid columns/gaps from 768px up */
  gridClassName: string;
  /** Counter colours for rails on a night ground */
  tone?: "light" | "dark";
}) {
  const items = useMemo(() => Children.toArray(children), [children]);
  const n = items.length;
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");
  const phone = useMediaQuery("(max-width: 767px)");
  /* Phone layout is CSS (max-md:), so it paints correctly before hydration */
  const rail = !reduce;
  const pinned = phone && rail;

  const zoneRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);
  const imgH = useRef(0);
  const [box, setBox] = useState<{ top: number; pitch: number } | null>(null);
  const { active, near, primed, goTo } = useCardStage(zoneRef, frameRef, n, pinned);

  useEffect(() => {
    const frame = frameRef.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!pinned || !frame || !viewport || !track) return;

    const measure = () => {
      const cards = Array.from(track.children) as HTMLElement[];
      const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 72;
      /* The small viewport height: steady while the address bar comes and goes */
      const screen = svh();
      const room = screen - navH - BAR_ALLOWANCE;

      /* Cards that size their photograph from `--offer2-img-max` (the offer card)
         give it up first, so a whole card — buttons included — fits one screen.
         Cards that ignore the variable are unaffected. */
      const cardW = cards[0]?.offsetWidth ?? viewport.clientWidth;
      const current = imgH.current || cardW * 0.75;
      const next = Math.round(Math.min(cardW * 0.75, Math.max(MIN_IMG_H, current + room - frame.offsetHeight)));
      if (Math.abs(next - imgH.current) > 1) {
        imgH.current = next;
        frame.style.setProperty("--offer2-img-max", `${next}px`);
      }

      const top = Math.round(navH + Math.max(12, (room - frame.offsetHeight) / 2));
      const pitch = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : 0;
      setBox((prev) => (prev && prev.top === top && prev.pitch === pitch ? prev : { top, pitch }));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(frame);
    ro.observe(viewport);
    ro.observe(track);
    return () => ro.disconnect();
  }, [pinned]);

  /* Lazy photographs waiting off stage are clipped, so the browser never sees them
     coming; ask for them once the page is near */
  useEffect(() => {
    if (!pinned || !primed) return;
    trackRef.current?.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((img) => {
      img.loading = "eager";
    });
  }, [pinned, primed]);

  const cards = useMemo(
    () =>
      items.map((child, i) => (
        <motion.div key={i} variants={reveal} className="h-full">
          {child}
        </motion.div>
      )),
    [items],
  );

  const top = box ? `${box.top}px` : "calc(var(--nav-h) + 12px)";

  return (
    <div ref={zoneRef} data-near={near && pinned} className="relative">
      {rail && n > 1 && <SnapStops stops={n} top={top} className="md:hidden" />}
      <div ref={frameRef} className={cn(rail && "max-md:sticky")} style={rail ? { top } : undefined}>
        <div ref={viewportRef} className={cn(rail && "stage-viewport max-md:-mx-[var(--gutter)] md:overflow-visible")}>
          <div
            className={cn(rail && "max-md:w-max", pinned && "stage-track")}
            style={pinned ? { transform: `translate3d(${-(box?.pitch ?? 0) * active}px, 0, 0)` } : undefined}
          >
            <motion.ul
              ref={trackRef}
              aria-label={label}
              /* On phones the stage does the moving, so the cards are simply there */
              initial={reduce ? false : "hidden"}
              animate={pinned ? "show" : undefined}
              whileInView="show"
              viewport={{ once: true, amount: 0.1 }}
              variants={list}
              className={cn("grid gap-4", gridClassName, rail && "max-md:flex max-md:w-max max-md:px-[var(--gutter)]")}
            >
              {cards.map((card, i) => (
                <li
                  key={i}
                  data-on={pinned ? i === active : undefined}
                  onFocusCapture={() => {
                    if (pinned && i !== active) goTo(i, false);
                  }}
                  className={cn(rail && "max-md:w-[calc(100vw_-_2*var(--gutter))] max-md:shrink-0", pinned && "stage-card")}
                >
                  {card}
                </li>
              ))}
            </motion.ul>
          </div>
        </div>
        {rail && n > 1 && (
          <StageCounter
            first={active}
            count={n}
            progress={(active + 1) / n}
            tone={tone}
            className="mt-5 justify-center md:hidden"
          />
        )}
      </div>
      {/* The scroll the stage lives on: in the page from the first paint, so nothing below ever jumps */}
      {rail && n > 1 && (
        <div aria-hidden className="motion-reduce:hidden md:hidden" style={{ height: `${(n - 1) * STAGE_STEP}svh` }} />
      )}
    </div>
  );
}

/** 100svh in pixels */
function svh() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;height:100svh;visibility:hidden;pointer-events:none";
  document.body.append(probe);
  const h = probe.offsetHeight;
  probe.remove();
  return h || window.innerHeight;
}
