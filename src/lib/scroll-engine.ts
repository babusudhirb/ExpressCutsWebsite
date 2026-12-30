import { cubicBezier } from "motion/react";

/**
 * The site's scroll engine. There is one per page; every pinned card stage registers with it.
 *
 * One gesture is one step. While a stage is pinned, a swipe, a push of the wheel or a key
 * changes the card, and nothing else does: not how far the finger went, not how fast. The
 * change is a CSS transition of fixed length (globals.css, "Card stage"), so it looks the
 * same after a hard flick as after a small one. A card keeps the stage for PACE; a gesture
 * made meanwhile is remembered and answered when that time is up. Past the first or last
 * card the page itself glides on by one screen, on the same curve, so leaving a stage
 * feels like one more card.
 *
 * What holds the page: the frame is sticky in a zone several screens tall. While it is
 * pinned the page can move underneath and nothing on the screen moves. Momentum that comes
 * in from outside therefore runs out unseen, and the page can be put back in its place at
 * any time. Every stop has a place of its own in the zone, the first card at the near end
 * and the last at the far end, so a page moved by the scrollbar, by "find in page" or by a
 * restored position can be read back into a card.
 *
 * Away from a stage, phones scroll natively and untouched; a mouse wheel is smoothed.
 */

/** Down the page, or up it */
type Way = 1 | -1;

export type Stage = {
  /** The tall block the frame is pinned in */
  zone: HTMLElement;
  /** The sticky frame */
  frame: HTMLElement;
  /** Index of the last stop */
  last: number;
  /** The stop on show */
  at: number;
  /** Page travel after pinning until the heading above a short frame is out of sight */
  lead: number;
  /** Height of the fixed bars over the page; by default the frame's own offset and padding */
  bars?: number;
  /** Puts a stop on show. `cut`: without the transition, for a stage nobody can see */
  render: (at: number, cut: boolean) => void;
  /** Where the page is: before the stage, on it, or past it */
  side?: -1 | 0 | 1;
};

/** ms a card keeps the stage before the next one may come */
const PACE = 1000;
/** ms the same for the card a stage opens on */
const WELCOME = 700;
/** ms a change of cards takes: --stage-time in globals.css */
const CHANGE = 750;
/** ms the page takes to glide on to a stage, or off it */
const GLIDE = 750;
/** The curve of both: --stage-ease */
const ease = cubicBezier(0.32, 0.72, 0, 1);

/** px of finger travel that make a swipe; anything less is a tap */
const SWIPE = 12;
/** px of a trackpad push that make one; less is only a finger being put down */
const NUDGE = 6;
/** A thumb swipes in an arc: how far sideways one may go for its height and still count as up or down */
const SLANT = 1.7;
/** Share of the screen a stage must fill for a gesture towards it to bring it in whole... */
const REACH = 0.3;
/** ...or, if it is a small one, share of itself that must be in sight */
const PART = 0.6;
/** Share of a screen from its place at which the page finishes the way by itself */
const NEAR = 0.4;
/** Share of a stage's run that momentum may use up before the page is put back */
const DRIFT = 0.12;
/** ms after the engine has set the page moving in which the browser's own move may still die away */
const HANDOVER = 100;
/** ms without a scroll event that count as rest */
const STILL = 140;
/** ms after a swipe in which its momentum may still move the page, however long a busy screen stalls in between */
const FLIGHT = 4000;
/** ms of silence between two pushes of the wheel... */
const PAUSE = 200;
/** ...and the most a busy page may keep back the events of one that is still going on */
const BUSY = 800;
/** px per ms below which a push, or a page running on, has died away */
const FAINT = 0.12;
/** px of lead up to which the end of a heading is only a sliver, better out of sight */
const SLIVER = 56;

const stages = new Set<Stage>();
let running = false;
/** The stage whose frame is pinned now */
let pinned: Stage | null = null;

/** When the next change may start, and the gesture that is waiting for it */
let openAt = 0;
let wish: Way | 0 = 0;
/** The stage has only just come in: nobody has asked it for another card yet */
let untouched = false;

/** A finger is on the glass */
let finger = false;
/** The page may be running on by itself after a swipe; until then it may also start again, the same way */
let flying = false;
let flightEnds = 0;
let thrown: Way = 1;
/** How fast the page last moved by itself, in px per ms, and when */
let pace = 0;
let movedAt = 0;
let braked = false;
/** Which way the last swipe went, and where the page was */
let heading: Way = 1;
let lastY = 0;
/** Where the engine itself last put the page: a scroll event from there is its own */
let put = NaN;
/** Until then the browser may scroll a focused card into view; that asks for nothing */
let heldUntil = 0;
let input: "finger" | "wheel" = "finger";

const timers = { wish: 0, park: 0, rest: 0, follow: 0 };

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const root = () => document.documentElement;
const modal = () => root().classList.contains("modal-open");
const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.05;

/* ───────────────────────── Geometry ───────────────────────── */

/** The most a phone's screen can show, with the address bar away (100lvh) */
let tallest = 0;

function measureScreen() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;width:0;height:100lvh;visibility:hidden;pointer-events:none";
  document.body.append(probe);
  tallest = Math.max(probe.offsetHeight, window.innerHeight);
  probe.remove();
}

type Span = {
  pin: number;
  height: number;
  bars: number;
  /** Page positions at which the frame pins, and lets go */
  start: number;
  free: number;
  /** Between these two only the frame is on the screen: the page may move here unseen */
  from: number;
  to: number;
};

function spanOf(stage: Stage): Span {
  const css = getComputedStyle(stage.frame);
  const pin = parseFloat(css.top) || 0;
  const height = stage.frame.offsetHeight;
  const start = stage.zone.getBoundingClientRect().top + window.scrollY - pin;
  const free = start + stage.zone.offsetHeight - height;
  const from = Math.min(free, start + stage.lead);
  const to = Math.max(from, free - Math.max(0, tallest - pin - height));
  return { pin, height, bars: stage.bars ?? pin + (parseFloat(css.paddingTop) || 0), start, free, from, to };
}

const placeOf = (stage: Stage, at: number, span: Span) =>
  span.from + (stage.last ? at / stage.last : 0) * (span.to - span.from);

/** The end of the run a page going this way comes in at: from there it has all of it ahead */
const entry = (span: Span, way: Way) => (way > 0 ? span.from : span.to);
/** ...and the end it leaves by */
const exit = (span: Span, way: Way) => (way > 0 ? span.to : span.from);

/** Has a page that is past a stage come through its run, or was it at this end of it already? */
const crossed = (span: Span, way: Way, before: number) =>
  way * (exit(span, way) - before) > (span.to - span.from) * DRIFT;

const sideOf = (span: Span, y: number) => (y < span.start - 1 ? -1 : y > span.free + 1 ? 1 : 0);

/** How many pixels of a frame that is not pinned are on the screen */
function seenOf(span: Span, y: number) {
  const seen =
    y < span.start
      ? window.innerHeight - (span.pin + span.start - y)
      : span.pin + span.height - (y - span.free) - span.bars;
  return clamp(seen, 0, span.height);
}

/** Is enough of a stage in sight for a gesture to bring it in? */
const inSight = (span: Span, y: number) =>
  seenOf(span, y) >= Math.min(span.height * PART, (window.innerHeight - span.bars) * REACH) - 1;

/** The stage this way that a gesture brings in, no further off than this share of a screen */
function inReach(way: Way, share = 1) {
  const y = window.scrollY;
  for (const stage of stages) {
    if (stage === pinned) continue;
    const span = spanOf(stage);
    if (sideOf(span, y) !== -way) continue;
    const off = way > 0 ? span.start - y : y - span.free;
    if (inSight(span, y) && off <= share * (window.innerHeight - span.bars)) return stage;
  }
  return null;
}

/** Where the page goes when a gesture leaves a stage: one screen on, or to the stage next door */
function exitOf(stage: Stage, way: Way): [to: number, stage: Stage | null] {
  const span = spanOf(stage);
  const page = tallest - span.bars;
  let to = way > 0 ? span.to + page : span.start - page;
  if (way < 0) {
    /* Upwards, to the section's own heading, if there is one over the stage and it is not in sight already */
    const top = (stage.zone.closest("section")?.getBoundingClientRect().top ?? 0) + window.scrollY;
    const over = span.start + span.pin - top > 60;
    if (over && top - span.bars < span.start - 60) to = Math.max(to, top - span.bars);
  }
  for (const other of stages) {
    if (other === stage) continue;
    const door = way > 0 ? spanOf(other).start : spanOf(other).to;
    if (way * (door - span.start) > 0 && way * (door - to) < page * REACH) return [door, other];
  }
  return [to, null];
}

/* ───────────────────────── Moving the page ───────────────────────── */

let raf = 0;
let gliding = false;
let chasing = false;
/** The page is following a link past one stage or more */
let touring = false;
let setOut = 0;
/** Where the page is on its way to, and the stage that is there */
let aim = 0;
let bound: Stage | null = null;
/** That stage is coming in by itself, without having been asked for */
let unasked = false;
/** Where the page was going, off a stage, when the next finger stopped it */
let owed = NaN;

function halt() {
  cancelAnimationFrame(raf);
  if (touring) light(pinned);
  gliding = chasing = touring = unasked = false;
  bound = null;
}

function jump(y: number) {
  /* Where it goes on from, too: putting the page in its place is not a direction */
  put = lastY = y;
  window.scrollTo({ top: y, behavior: "instant" });
}

const limit = () => root().scrollHeight - window.innerHeight;

type Trip = {
  /** The stage it leads to */
  stage?: Stage | null;
  then?: () => void;
  ms?: number;
  /** Where the page is after a share of the way (0–1); by default straight there */
  path?: (share: number, from: number) => number;
};

/** Fixed length, fixed curve: the page moves the way the cards do */
function glide(target: number, { stage = null, then, ms = GLIDE, path }: Trip = {}) {
  halt();
  bound = stage;
  const to = (aim = clamp(target, 0, limit()));
  let from = 0;
  let began = 0;
  gliding = true;
  setOut = performance.now();
  const tick = (now: number) => {
    if (!began) {
      began = now;
      from = window.scrollY;
    }
    const t = Math.min(1, (now - began) / ms);
    const share = ease(t);
    jump(path && t < 1 ? path(share, from) : from + (to - from) * share);
    if (t < 1) {
      raf = requestAnimationFrame(tick);
      return;
    }
    land();
    then?.();
  };
  raf = requestAnimationFrame(tick);
}

/** The page has got there. What it stands on now is noted first, while it is known what it came for */
function land() {
  gliding = chasing = unasked = false;
  track(window.scrollY);
  halt();
}

let pos = 0;
let speed = 0;
let beat = 0;
let grip = 9;

/** A critically damped spring towards a target that the wheel keeps moving: no jolts, no overshoot */
function chase(target: number, stage: Stage | null = null, stiffness = 9) {
  aim = clamp(target, 0, limit());
  grip = stiffness;
  if (chasing) {
    bound = stage;
    return;
  }
  halt();
  bound = stage;
  chasing = true;
  setOut = performance.now();
  pos = window.scrollY;
  speed = 0;
  beat = 0;
  const tick = (now: number) => {
    const dt = beat ? Math.min(0.05, (now - beat) / 1000) : 1 / 60;
    beat = now;
    const off = pos - aim;
    const pull = (speed + grip * off) * dt;
    const fade = Math.exp(-grip * dt);
    pos = aim + (off + pull) * fade;
    speed = (speed - grip * pull) * fade;
    if (Math.abs(pos - aim) < 0.4 && Math.abs(speed) < 10) {
      jump(aim);
      land();
      return;
    }
    jump(pos);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

const travel = (to: number, stage: Stage | null = null) => (input === "wheel" ? chase(to, stage) : glide(to, { stage }));

/* ───────────────────────── Cards ───────────────────────── */

function show(stage: Stage, at: number, cut = false) {
  if (stage.at === at) return;
  if (stage === pinned) untouched = false;
  stage.at = at;
  stage.render(at, cut);
}

/** Stand the page where the card on show belongs. Unseen, unless something beside the frame is in sight */
function settle() {
  if (!pinned) return;
  const span = spanOf(pinned);
  const y = window.scrollY;
  let to = placeOf(pinned, pinned.at, span);
  /* The heading over a short frame may stay as it is */
  if (pinned.at === 0 && pinned.lead > SLIVER) to = clamp(y, span.start, span.from);
  if (Math.abs(to - y) < 1) return;
  if (input === "wheel") {
    chase(to);
    return;
  }
  const edge = clamp(y, span.from, span.to);
  if (Math.abs(edge - y) > 1) glide(edge, { stage: pinned, then: () => jump(to) });
  else jump(to);
}

/** The page is about to be stood in its place: nothing else needs to do it */
let parking = false;

function park(after: number) {
  window.clearTimeout(timers.park);
  parking = true;
  timers.park = window.setTimeout(() => {
    parking = false;
    settle();
  }, after);
}

/** Bring a stage in whole, on the card nearest the side it is entered from */
function arrive(stage: Stage, way: Way) {
  wish = 0;
  const span = spanOf(stage);
  show(stage, way > 0 ? 0 : stage.last);
  travel(way < 0 ? span.to : stage.lead > SLIVER ? span.start : span.from, stage);
}

/** Is the page on its way off the stage it still stands on? */
const leaving = () => !!pinned && (gliding || chasing) && sideOf(spanOf(pinned), aim) !== 0;

/** Past the first or last card the page goes on by one screen, or to the stage next door */
function leave(stage: Stage, way: Way) {
  wish = 0;
  untouched = false;
  openAt = quietUntil = performance.now() + GLIDE / 2;
  const [to, next] = exitOf(stage, way);
  /* Wherever the page stands in the run, the way out starts at its near end */
  const run = spanOf(stage);
  if (window.scrollY > run.from && window.scrollY < run.to) {
    halt();
    jump(way > 0 ? run.to : run.from);
  }
  light(null);
  if (next) show(next, way > 0 ? 0 : next.last);
  travel(to, next);
}

function step(way: Way) {
  wish = 0;
  const stage = pinned;
  if (!stage) {
    const next = inReach(way);
    if (next) arrive(next, way);
    return;
  }
  const at = stage.at + way;
  if (at < 0 || at > stage.last) {
    leave(stage, way);
    return;
  }
  openAt = performance.now() + PACE;
  const span = spanOf(stage);
  const unseen = window.scrollY > span.from - 1 && window.scrollY < span.to + 1;
  show(stage, at);
  /* With the page beside the frame in sight, it moves along with the card; otherwise it can wait */
  park(input === "wheel" || !unseen ? 0 : CHANGE);
}

/** Answer a gesture made too early as soon as the card on show has had its time */
function remember(way: Way) {
  wish = way;
  window.clearTimeout(timers.wish);
  /* Still on its way in: change() takes it from here */
  if (!pinned) return;
  timers.wish = window.setTimeout(() => {
    if (!wish || !pinned || modal()) return;
    if (performance.now() < openAt - 4) remember(wish);
    else step(wish);
  }, openAt - performance.now());
}

/** May the card on show go already? Straight back out of a stage, at any time */
const due = (stage: Stage, way: Way) =>
  performance.now() >= openAt || (untouched && stage.at === (way > 0 ? stage.last : 0));

/** What every swipe comes down to: one step this way */
function ask(way: Way) {
  heading = way;
  const back = way * (aim - window.scrollY) < 0;
  if (leaving()) {
    /* It goes, and is not stopped or hurried by one more swipe. Turned round, it comes back at once */
    if (back) {
      halt();
      light(pinned);
      settle();
    } else if (bound) remember(way);
  } else if (pinned) {
    if (due(pinned, way)) step(way);
    else remember(way);
  } else if (!bound) step(way);
  /* A stage is on its way in. Turned round, the page goes back at once */
  else if (back) leave(bound, way);
  /* It came by itself, so this is the gesture that asks for it */
  else if (unasked) unasked = false;
  else remember(way);
}

/* ───────────────────────── Following the page ───────────────────────── */

/** Sets a mark for the stylesheet on one stage at a time */
function marker(name: string) {
  let on: Stage | null = null;
  return (stage: Stage | null) => {
    if (stage === on) return;
    on?.zone.removeAttribute(name);
    on = stage;
    on?.zone.setAttribute(name, "");
  };
}
/** The stage whose waiting cards are painted. Off stage they would show beside the frame */
const light = marker("data-live");
/** The stage on which a finger does not scroll the page */
const hold = marker("data-paging");
const holdPinned = () => hold(zoomed() ? null : pinned);

function change(next: Stage | null) {
  /* What was asked for on the way to a stage is answered when it is there */
  const waiting = bound && (!next || next === bound) ? wish : 0;
  pinned = next;
  untouched = !!next;
  wish = waiting;
  parking = false;
  for (const name of ["wish", "park", "follow"] as const) window.clearTimeout(timers[name]);
  if (next) openAt = performance.now() + WELCOME;
  if (next && waiting) remember(waiting);
  light(touring ? null : next);
  holdPinned();
}

function track(y: number, before = y): void {
  let now: Stage | null = null;
  let reach = false;
  /* In the order in which the page comes by them */
  for (const stage of heading > 0 ? stages : [...stages].reverse()) {
    const span = spanOf(stage);
    const side = sideOf(span, y);
    const was = stage.side;
    stage.side = side;
    if (side === 0) {
      now = stage;
      continue;
    }
    if ((flying || finger) && !gliding && !zoomed() && (was === -side || (was === 0 && crossed(span, side, before)))) {
      /* The browser ran the page on and past while script was busy, and perhaps the next finger is on
         the glass by now. No finger drags a page that far: nobody flies over a stage */
      stage.side = 0;
      jump(entry(span, side));
      /* If a browser has not obeyed, its next report of the page's place brings it here again */
      if (sideOf(span, window.scrollY) === 0) track(window.scrollY);
      return;
    }
    if (inSight(span, y)) reach = true;
    /* Out of sight, it goes back to the end the page will come in from */
    if (seenOf(span, y) === 0 && stage !== bound) show(stage, side < 0 ? 0 : stage.last, true);
  }
  if (now !== pinned) change(now);
  listen(reach || !!now);
}

/** Momentum runs out under the pinned frame and is never let through to the other end */
function brake(y: number, before: number) {
  if (!pinned || gliding || chasing || zoomed()) return;
  const span = spanOf(pinned);
  const home = entry(span, heading);
  /* What there is beside a short frame scrolls out of sight first */
  if (heading * (y - home) < -1) return;
  if (heading * (y - exit(span, heading)) > 1 && !crossed(span, heading, before)) return;
  if (braked && Math.abs(y - home) < (span.to - span.from) * DRIFT) return;
  /* On iPhones this ends the momentum; elsewhere it runs on from here */
  braked = true;
  jump(home);
}

/** The scrollbar, a key or "find in page" moved a pinned stage: the card follows the page */
function follow() {
  window.clearTimeout(timers.follow);
  timers.follow = window.setTimeout(() => {
    if (!pinned || finger || flying || gliding || chasing) return;
    if (performance.now() > heldUntil) {
      const span = spanOf(pinned);
      const at = ((window.scrollY - span.from) / (span.to - span.from || 1)) * pinned.last;
      show(pinned, clamp(Math.round(at), 0, pinned.last));
    }
    if (!zoomed()) park(400);
  }, 90);
}

function onScroll() {
  const y = window.scrollY;
  const own = Math.abs(y - put) <= 2;
  if (!own) {
    const now = performance.now();
    if (y !== lastY) {
      heading = y > lastY ? 1 : -1;
      pace = Math.abs(y - lastY) / Math.max(1, now - movedAt);
      movedAt = now;
    }
    if (!finger && heading === thrown && now < flightEnds) flying = true;
  }
  const before = lastY;
  const stood = pinned || bound;
  lastY = y;
  track(y, before);
  if (own) return;
  if (finger) {
    /* It already has the page in hand: this swipe is the browser's, even if it has just brought a stage in */
    if (swipe?.is === "new" && !stood) swipe.is = "free";
    return;
  }
  if (flying) {
    brake(y, before);
    wait();
    return;
  }
  if (gliding || chasing) {
    if (performance.now() - setOut < HANDOVER) return;
    /* Something else has taken the page: a link, the scrollbar, the browser */
    halt();
  }
  if (pinned) follow();
}

/** After a stall a touch may be reported ahead of the scrolling that came before it: that is dealt with first */
function catchUp() {
  if (Math.abs(window.scrollY - lastY) > 2) onScroll();
}

/** At rest is a page that has not moved for a while, and in the next frame still has not */
function wait() {
  window.clearTimeout(timers.rest);
  const mine = window.setTimeout(() => requestAnimationFrame(() => timers.rest === mine && rested()), STILL);
  timers.rest = mine;
}

/** Nothing is on the glass and nothing runs on */
function letGo() {
  window.clearTimeout(timers.rest);
  timers.rest = flightEnds = 0;
  finger = flying = braked = false;
  swipe = null;
}

function rested() {
  const swiped = flying;
  const goal = owed;
  flying = braked = false;
  owed = NaN;
  /* Momentum dies away. Where it has broken off, the screen has only stalled, and it may go on */
  if (pace < FAINT) flightEnds = 0;
  if (finger || gliding || chasing) return;
  if (pinned) {
    /* Pinched in, the browser pans over the card and on through the stage */
    if (zoomed()) follow();
    else if (!parking) settle();
    return;
  }
  if (zoomed()) return;
  /* A stage that is nearly in place is brought in the rest of the way */
  const next = inReach(heading, NEAR);
  if (next) {
    arrive(next, heading);
    unasked = true;
    return;
  }
  /* A small swipe on top of the one that left a stage does not stop the page half off it */
  const rest = thrown * (goal - window.scrollY);
  if (swiped && rest > 1 && rest < window.innerHeight) glide(goal);
}

/* ───────────────────────── Fingers ───────────────────────── */

type Swipe = {
  x: number;
  y: number;
  /** Not known yet; the engine's; answered; or the browser's own */
  is: "new" | "ours" | "done" | "free";
};
let swipe: Swipe | null = null;

function onTouchStart(e: TouchEvent) {
  if (e.touches.length > 1) {
    swipe = null;
    return;
  }
  catchUp();
  letGo();
  input = "finger";
  finger = true;
  /* A finger on the glass takes hold of a gliding page. But a stage on its way in arrives, and one
     on its way out goes */
  const off = !touring && leaving();
  if (!off && (!bound || touring)) {
    if (gliding && !touring) owed = aim;
    halt();
  }
  swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, is: off ? "ours" : "new" };
}

/** Listened to only while a stage is pinned or in reach, so the rest of the page never waits for script */
function onTouchMove(e: TouchEvent) {
  if (swipe?.is !== "free") catchUp();
  if (!swipe || swipe.is === "free" || e.touches.length > 1) return;
  const dx = swipe.x - e.touches[0].clientX;
  const dy = swipe.y - e.touches[0].clientY;
  const way: Way = dy > 0 ? 1 : -1;
  if (swipe.is === "new") {
    if (modal() || zoomed()) swipe.is = "free";
    else if (pinned || bound) swipe.is = "ours";
    else if (Math.abs(dy) >= Math.abs(dx) && dy !== 0) swipe.is = e.cancelable && inReach(way) ? "ours" : "free";
    else if (Math.abs(dx) > SWIPE) swipe.is = "free";
    if (swipe.is !== "ours") return;
  }
  if (e.cancelable) e.preventDefault();
  if (swipe.is === "ours" && Math.abs(dy) >= SWIPE && Math.abs(dy) * SLANT > Math.abs(dx)) {
    swipe.is = "done";
    ask(way);
  }
}

function onTouchEnd(e: TouchEvent) {
  if (e.touches.length > 0) return;
  catchUp();
  finger = false;
  const was = swipe;
  swipe = null;
  const end = e.changedTouches[0];
  const dy = was && end ? was.y - end.clientY : 0;
  const far = !!was && Math.abs(dy) >= SWIPE;
  /* A flick can be over before a single move was reported */
  if (was && far && e.type === "touchend" && (was.is === "new" || was.is === "ours") && !modal() && !zoomed()) {
    const way: Way = dy > 0 ? 1 : -1;
    if (Math.abs(dy) * SLANT > Math.abs(was.x - end.clientX) && (pinned || bound || inReach(way))) {
      if (e.cancelable) e.preventDefault();
      ask(way);
    }
  }
  /* A tap sets nothing in motion: a page that moves after it is following a link */
  flying = far;
  flightEnds = far ? performance.now() + FLIGHT : 0;
  if (far) {
    thrown = dy > 0 ? 1 : -1;
    lost = null;
  }
  wait();
  track(window.scrollY);
}

let listening = false;

function listen(on: boolean) {
  if (on === listening || (!on && finger)) return;
  listening = on;
  if (on) window.addEventListener("touchmove", onTouchMove, { passive: false });
  else window.removeEventListener("touchmove", onTouchMove);
}

/* ───────────────────────── Wheel and keys ───────────────────────── */

let wheelAt = 0;
let wheelWay: Way = 1;
/** Its speed in px per ms, evened out; the most it has been in this push, and the least since */
let wheelSpeed = 0;
let crest = 0;
let ebb = 0;
/** How far the push has gone, until it counts as one */
let nudge = 0;
/** Until then, what is left of the push that left a stage is ignored */
let quietUntil = 0;

/**
 * What an event of the wheel stands for. `fresh`: a new push. `click`: a notch of a mouse
 * wheel, always made by the hand. Neither: the tail of a push on a trackpad, which goes on
 * long after the fingers have left it and has been answered already.
 */
function read(e: WheelEvent, size: number, way: Way) {
  const gap = e.timeStamp - wheelAt;
  /* A mouse reports whole notches of 120, each a good step; a trackpad one or three for every pixel */
  const notch = Math.abs((e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0);
  const whole = notch > 0 && notch % 120 === 0 && size >= 40;
  const click = e.deltaMode === 1 || (whole && Math.abs(notch - size) > 1 && Math.abs(notch - 3 * size) > 1);
  /* A page that was busy for a moment gets all that came meanwhile as one event. That is no new
     push, which would begin small, if it brings as much as this one would have brought by now */
  const late = !click && gap <= BUSY && wheelSpeed > FAINT && size > wheelSpeed * Math.min(gap, 150) * 0.25;
  let fresh = way !== wheelWay || (gap > PAUSE && !late);
  if (fresh) wheelSpeed = crest = ebb = size / 16;
  else {
    /* A tail only ever slows down. Speed is what counts, not size: browsers merge events */
    wheelSpeed += (size / Math.max(gap, 4) - wheelSpeed) * (1 - Math.exp(-gap / 60));
    if (ebb < crest * 0.75 && wheelSpeed > ebb * 1.7 + 0.15) fresh = true;
    if (fresh || wheelSpeed > crest) crest = ebb = wheelSpeed;
    else ebb = Math.min(ebb, wheelSpeed);
  }
  wheelAt = e.timeStamp;
  wheelWay = way;
  if (fresh) nudge = 0;
  const before = nudge;
  nudge += size;
  return { fresh: click ? fresh : before < NUDGE && nudge >= NUDGE, click };
}

/** Is the pointer over something that scrolls by itself, with room left this way? */
function nested(target: EventTarget | null, way: Way) {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (way > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop > 1 : el.scrollTop > 1) return true;
  }
  return false;
}

function push(way: Way, size: number, { fresh, click }: { fresh: boolean; click: boolean }, stiffness: number) {
  const now = performance.now();
  const hand = fresh || click;
  input = "wheel";
  flightEnds = 0;
  lost = null;
  if (gliding) halt();
  /* Turned round, it goes from where the page is, not from where it was heading */
  if (!chasing || way * (aim - window.scrollY) < 0) aim = window.scrollY;

  /* On a stage: one push, one card */
  const off = leaving();
  if (pinned && !off) {
    if (!hand) return;
    if (due(pinned, way)) step(way);
    else if (fresh && openAt - now < PACE - 300) remember(way);
    return;
  }

  /* On the way to one: it is not run past, however long the wheel turns */
  if (chasing && bound && way * (aim - window.scrollY) > 0) return;

  if (now < quietUntil && !hand) return;

  const to = clamp(aim + way * size, 0, limit());
  let next = off ? null : inReach(way);
  if (!next)
    for (const stage of stages) {
      if (stage === pinned) continue;
      const span = spanOf(stage);
      if (way > 0 ? aim < span.start && to >= span.start : aim > span.free && to <= span.free) next = stage;
    }
  if (next) arrive(next, way);
  else chase(to, null, stiffness);
}

function onWheel(e: WheelEvent) {
  if (e.defaultPrevented || e.ctrlKey || modal() || zoomed() || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  const way: Way = e.deltaY > 0 ? 1 : -1;
  if (nested(e.target, way)) return;
  e.preventDefault();
  const size = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 34 : e.deltaMode === 2 ? window.innerHeight * 0.85 : 1);
  const kind = read(e, size, way);
  /* A trackpad is smooth already and only needs a light touch */
  push(way, size, kind, kind.click ? 9 : 18);
}

/** Shares of a screen */
const KEYS: Record<string, number> = { ArrowDown: 0.12, ArrowUp: -0.12, PageDown: 0.85, PageUp: -0.85, " ": 0.85 };

function onKey(e: KeyboardEvent) {
  const by = KEYS[e.key];
  if (!by || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || modal() || zoomed()) return;
  const el = e.target instanceof Element ? e.target : null;
  if (el?.closest('input, textarea, select, video, audio, [contenteditable], [role="listbox"], [role="menu"]')) return;
  if (e.key === " " && el?.closest('a, button, summary, [role="button"]')) return;
  const way: Way = by > 0 === !(e.key === " " && e.shiftKey) ? 1 : -1;
  if (nested(el, way)) return;
  e.preventDefault();
  /* Held down, a key turns the cards one at a time, like a wheel that keeps turning */
  push(way, Math.abs(by) * window.innerHeight, { fresh: !e.repeat, click: true }, 11);
}

/* ───────────────────────── Links within the page ───────────────────────── */

/**
 * A link that leads past a stage. Scrolled natively, the page would seem to hang there for
 * as long as the frame stays pinned; here that part of the way is left out, unseen.
 */
function onClick(e: MouseEvent) {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = e.target instanceof Element ? e.target.closest("a") : null;
  if (!link?.hash || link.target || link.pathname !== location.pathname || link.origin !== location.origin) return;
  const goal = document.getElementById(decodeURIComponent(link.hash.slice(1)));
  /* Pages may ask for instant jumps instead */
  if (!goal || getComputedStyle(root()).scrollBehavior !== "smooth") return;

  const y = window.scrollY;
  const margin = parseFloat(getComputedStyle(goal).scrollMarginTop) || 0;
  const to = clamp(goal.getBoundingClientRect().top + y - margin, 0, limit());
  const way: Way = to > y ? 1 : -1;
  let onto: Stage | null = null;
  /** What to leave out: where it begins, seen from here, and how much it is */
  const cuts: [door: number, length: number][] = [];
  for (const stage of stages) {
    const span = spanOf(stage);
    if (sideOf(span, to) === 0) onto = stage;
    const low = Math.max(span.from, Math.min(y, to));
    const high = Math.min(span.to, Math.max(y, to));
    if (high - low > 1) cuts.push([way > 0 ? low : high, high - low]);
  }
  if (!cuts.length) return;

  e.preventDefault();
  cuts.sort((a, b) => way * (a[0] - b[0]));
  const skipped = cuts.reduce((sum, cut) => sum + cut[1], 0);
  const length = Math.abs(to - y) - skipped;
  light(null);
  input = "finger";
  if (onto && onto !== pinned) show(onto, 0, true);
  glide(to, {
    stage: onto,
    ms: clamp(GLIDE + (length - 800) * 0.3, GLIDE, 1300),
    path: (share, from) => {
      let at = from + (to - from - way * skipped) * share;
      for (const [door, cut] of cuts) if (way * (at - door) > 0) at += way * cut;
      return at;
    },
    /* Last, because the router has some work to do with it */
    then: () => window.history.pushState(null, "", link.hash),
  });
  touring = true;
}

/* ───────────────────────── Life ───────────────────────── */

let width = 0;
let turnedAt = -Infinity;

/** The card that was on show when its stage went, as long as nobody has moved the page since */
let lost: { id: string; at: number } | null = null;

function onResize() {
  const turned = window.innerWidth !== width;
  if (turned) turnedAt = performance.now();
  width = window.innerWidth;
  measureScreen();
  /* Turned on its side, the page has another length: stay on the same card */
  if (pinned && turned) jump(placeOf(pinned, pinned.at, spanOf(pinned)));
  track(window.scrollY);
}

export function startEngine() {
  running = true;
  measureScreen();
  width = window.innerWidth;
  lastY = window.scrollY;
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("touchend", onTouchEnd, { passive: false });
  window.addEventListener("touchcancel", onTouchEnd, { passive: false });
  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize);
  window.addEventListener("click", onClick, true);
  /* Out of sight, a finger may leave the glass without a word */
  document.addEventListener("visibilitychange", letGo);
  window.visualViewport?.addEventListener("resize", holdPinned);
  track(window.scrollY);

  return () => {
    running = false;
    letGo();
    halt();
    listen(false);
    change(null);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("touchstart", onTouchStart);
    window.removeEventListener("touchend", onTouchEnd);
    window.removeEventListener("touchcancel", onTouchEnd);
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("click", onClick, true);
    document.removeEventListener("visibilitychange", letGo);
    window.visualViewport?.removeEventListener("resize", holdPinned);
  };
}

export function register(stage: Stage) {
  stages.add(stage);
  if (!tallest) measureScreen();
  /* A page that opens in the middle of a stage opens on the card that belongs there */
  const span = spanOf(stage);
  const side = sideOf(span, window.scrollY);
  const at = side || !stage.last ? (side > 0 ? stage.last : 0) : ((window.scrollY - span.from) / (span.to - span.from || 1)) * stage.last;
  if (stage.at === 0) show(stage, clamp(Math.round(at), 0, stage.last), true);
  if (running) track(window.scrollY);

  const id = stage.zone.closest("section")?.id ?? "";
  if (lost?.id === id) {
    goTo(stage, lost.at, false);
    lost = null;
  }
  return () => {
    stages.delete(stage);
    if (pinned !== stage) return;
    change(null);
    if (window.innerWidth === width && performance.now() - turnedAt > 1000) return;
    /* Turned on its side, a phone has a plain list in place of the stage: stay with the card */
    const mine = (lost = { id, at: stage.at });
    requestAnimationFrame(() => {
      const card = lost === mine && document.getElementById(id)?.querySelector("ul")?.children[mine.at];
      if (card) jump(card.getBoundingClientRect().top + window.scrollY - span.bars - 16);
    });
  };
}

/** Bring a stop on from a button or from keyboard focus */
export function goTo(stage: Stage, index: number, smooth: boolean) {
  const at = clamp(index, 0, stage.last);
  heldUntil = performance.now() + 400;
  show(stage, at);
  if (pinned === stage) {
    park(smooth ? CHANGE : 0);
    return;
  }
  const to = placeOf(stage, at, spanOf(stage));
  if (smooth) glide(to, { stage });
  else jump(to);
}
