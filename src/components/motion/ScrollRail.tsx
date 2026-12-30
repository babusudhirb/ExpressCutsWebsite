"use client";

import { Children, useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, type Variants } from "motion/react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { spotOf, useCardStage, usePlainCards } from "@/hooks/useCardStage";
import { StepButtons } from "@/components/ui/StepButtons";
import { SkipButton, StageCounter, StageStops } from "./CardStage";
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
 * frame pins between the navigation and the action bar, and every swipe brings on
 * the next whole card.
 * Reduced motion, or a phone held sideways: a plain stack.
 */
export function ScrollRail({
  children,
  label,
  gridClassName,
  tone = "light",
  itemNoun,
}: {
  /** One child per item */
  children: React.ReactNode;
  /** Accessible name of the list */
  label: string;
  /** Grid columns/gaps from 768px up */
  gridClassName: string;
  /** Counter colours for rails on a night ground */
  tone?: "light" | "dark";
  /** Singular noun for an item. With it the phone stage gets step buttons and "Skip" beside its
      counter. For rails on the ivory ground */
  itemNoun?: string;
}) {
  const items = useMemo(() => Children.toArray(children), [children]);
  const n = items.length;
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");
  const plain = usePlainCards();
  const phone = useMediaQuery("(max-width: 767px)");
  /* Phone layout is CSS (max-md:), so it paints correctly before hydration */
  const rail = !plain && n > 1;
  const pinned = phone && rail;

  const id = useId();
  const zoneRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);
  const imgH = useRef(0);
  /** The frame's place on the screen, and the height of the navigation above it */
  const [box, setBox] = useState<{ top: number; bars: number } | null>(null);
  const { active, last, cut, goTo, skip } = useCardStage(zoneRef, frameRef, n, {
    enabled: pinned,
    /* Until the page has gone this much further, the section's heading may show above the frame */
    lead: box ? box.top - box.bars : 0,
    bars: box?.bars,
  });

  useEffect(() => {
    const frame = frameRef.current;
    const track = trackRef.current;
    if (!pinned || !frame || !track) return;

    const measure = () => {
      const bars = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 72;
      /* The small viewport height: steady while the address bar comes and goes */
      const room = svh() - bars - BAR_ALLOWANCE;

      /* Cards that size their photograph from `--offer2-img-max` (the offer card)
         give it up first, so a whole card — buttons included — fits one screen.
         Cards that ignore the variable are unaffected. */
      const cardW = track.clientWidth;
      const current = imgH.current || cardW * 0.75;
      const next = Math.round(Math.min(cardW * 0.75, Math.max(MIN_IMG_H, current + room - frame.offsetHeight)));
      if (Math.abs(next - imgH.current) > 1) {
        imgH.current = next;
        frame.style.setProperty("--offer2-img-max", `${next}px`);
      }

      const top = Math.round(bars + Math.max(12, (room - frame.offsetHeight) / 2));
      setBox((prev) => (prev && prev.top === top && prev.bars === bars ? prev : { top, bars }));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(frame);
    ro.observe(track);
    return () => {
      ro.disconnect();
      frame.style.removeProperty("--offer2-img-max");
      imgH.current = 0;
    };
  }, [pinned]);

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
    <div
      ref={zoneRef}
      data-stage={rail || undefined}
      data-cut={cut}
      /* The height is there from the first paint, so nothing below ever jumps */
      className={cn("relative", rail && "motion-safe:max-md:h-[calc(100lvh-var(--nav-h)+var(--stage-run))]")}
      style={
        rail
          ? ({ "--stage-bars": "var(--nav-h)", "--stage-pitch": `calc(100lvh - ${top})` } as React.CSSProperties)
          : undefined
      }
    >
      <div
        ref={frameRef}
        className={cn(
          rail && "max-md:sticky",
          /* Room for the buttons: the cards as tall as the combos' */
          rail && itemNoun && "max-md:[--card-max-h:calc(100svh-var(--nav-h)-5.75rem)]",
        )}
        style={rail ? { top } : undefined}
      >
        <motion.ul
          ref={trackRef}
          id={id}
          aria-label={label}
          initial={reduce ? false : "hidden"}
          whileInView="show"
          viewport={{ once: true, amount: 0.1 }}
          variants={list}
          /* `rail-still`: on phones the stage does the moving, so the cards are simply there */
          className={cn("grid gap-4", gridClassName, rail ? "rail-still relative z-[1] max-md:stage-deck" : "sm:max-md:grid-cols-2")}
        >
          {cards.map((card, i) => (
            <li
              key={i}
              data-at={rail ? spotOf(i, active) : undefined}
              onFocusCapture={() => {
                if (pinned && i !== active) goTo(i, false);
              }}
            >
              {card}
            </li>
          ))}
        </motion.ul>
        {rail && itemNoun && (
          <div className="stage-foot mt-4 flex items-center justify-between gap-3 bg-ivory md:hidden">
            <StageCounter first={active} count={n} progress={(active + 1) / n} tone={tone} lineClassName="max-sm:w-10 max-[374px]:w-6" />
            <div className="flex items-center gap-2">
              <StepButtons
                onStep={(dir) => goTo(active + dir)}
                atStart={active === 0}
                atEnd={active === last}
                controls={id}
                label={itemNoun}
                deck
              />
              <SkipButton onSkip={skip} />
            </div>
          </div>
        )}
        {rail && !itemNoun && (
          <StageCounter
            first={active}
            count={n}
            progress={(active + 1) / n}
            tone={tone}
            className="mt-5 justify-center md:hidden"
          />
        )}
      </div>
      {rail && <StageStops className="md:hidden" />}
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
