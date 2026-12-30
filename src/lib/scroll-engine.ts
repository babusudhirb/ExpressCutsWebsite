import { cubicBezier } from "motion/react";

/**
 * The site's scroll engine. There is one per page; every card stage registers with it.
 *
 * Away from the stages the browser scrolls, untouched. On a stage one gesture is one card:
 *
 *   idle ──gesture──▶ transitioning ──settled──▶ locked ──1s──▶ idle
 *
 * Only `idle` listens to a gesture. Whatever is made in the other two is ignored, not kept
 * for later, and nothing ever moves on by itself. How long or how fast a gesture was makes
 * no difference: the change is a CSS transition of fixed length (globals.css, "Card stage").
 *
 * How the page is held. The frame is sticky, and under a finger its zone is a good deal
 * taller than the frame (`--stage-run`): there the page can move with nothing on the screen
 * moving. The run has a native stop (`scroll-snap-stop: always`) at each end and in the
 * middle, so the browser itself ends the momentum of any flick at the stage. At rest the
 * page is stood in the middle, with room to either side.
 *
 * Three things about iPhones that this rests on, all of them learnt the hard way:
 *
 * - A touch that lands on a page still running on is not reported to the page at all. Such a
 *   swipe scrolls natively and script never hears of it, so it has to be harmless.
 * - `scrollTo` does not end momentum: the page runs on from its new place. Putting a page
 *   back while it runs is a fight that leaves blank screens. Script never does it; only a
 *   smooth `scrollTo` takes the place of momentum, and only inside the run, out of sight.
 * - Momentum is limited only by what the browser knew when the finger left the glass.
 *   Hence the native stops: nothing done in script afterwards comes in time.
 */

/** Down the page, or up it */
type Way = 1 | -1;

type Phase = "idle" | "transitioning" | "locked";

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
  /** Settles once the pictures of the card next to come this way can be painted; null if they can */
  ready: (way: Way) => Promise<unknown> | null;
  /** Where the page is: before the stage, on it, or past it */
  side?: -1 | 0 | 1;
};

/** ms a change of cards takes: --stage-time in globals.css */
const CHANGE = 550;
/** ms the page takes to glide to a stage, or off it */
const GLIDE = 550;
/** ms a card that has settled keeps the stage */
const LOCK = 1000;
/** ms a change waits at most for a picture that is still loading. After that the card comes with
    its preview: a swipe that seems to do nothing is worse than a soft picture */
const PATIENCE = 700;
/** ms of its way that the page makes good in one frame at most. After a frame that took long it
    goes on from where it was: later is better than a leap */
const STRIDE = 34;
/** The curve of both: --stage-ease */
const ease = cubicBezier(0.32, 0.72, 0, 1);

/** px of finger travel that make a swipe; anything less is a tap, or a finger that trembles */
const SWIPE = 18;
/** px of a trackpad push that make one; less is only a finger being put down */
const NUDGE = 6;
/** A thumb swipes in an arc: how far sideways one may go for its height and still count as up or down */
const SLANT = 1.7;
/** Share of the screen a stage must fill for a gesture towards it to bring it in whole... */
const REACH = 0.3;
/** ...or, if it is a small one, share of itself that must be in sight */
const PART = 0.6;
/** Share of a screen from its place at which the page finishes the way by itself, as native snapping does */
const NEAR = 0.3;
/** ...and which has to lie between a page at rest and a stage, or it would be drawn there: browsers
    snap from up to a third of a screen away */
const CLEAR = 0.36;
/** Share of a screen by which the page may stop short of a section's heading to keep that distance */
const SHORT = 0.1;
/** px from the middle of the run that make a page moved by something else than a seen finger a gesture */
const STRAY = 24;
/** px before its place at which a stage that a flick brings in is taken over: the last of the
    momentum creeps for most of a second, and for as long no swipe would be reported */
const CREEP = 16;
/** ms a smooth move to the middle of the run may take */
const HOMING = 700;
/** ms without a scroll event that count as rest */
const STILL = 140;
/** ms of rest after which a page that moves again is moved by something new. A busy phone may leave
    gaps in one and the same momentum */
const ANEW = 300;
/** ms after the engine has set the page moving in which the browser's own move may still die away */
const HANDOVER = 100;
/** ms of silence between two pushes of the wheel... */
const PAUSE = 200;
/** ...and the most a busy page may keep back the events of one that is still going on */
const BUSY = 800;
/** ms between two notches of a mouse wheel that a hand makes one by one */
const NOTCH = 60;
/** px per ms below which a push has died away */
const FAINT = 0.12;

const stages = new Set<Stage>();
let running = false;
/** The stage whose frame is pinned now */
let pinned: Stage | null = null;

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const root = () => document.documentElement;
const modal = () => root().classList.contains("modal-open");
const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.05;
const limit = () => root().scrollHeight - window.innerHeight;

/* ───────────────────────── The state ───────────────────────── */

let phase: Phase = "idle";
let phaseTimer = 0;
/** Every change has its own number, so that one that was called off cannot finish */
let turn = 0;

function enter(next: Phase) {
  window.clearTimeout(phaseTimer);
  turn++;
  phase = next;
  if (pinned) pinned.zone.dataset.phase = next;
}

function lock() {
  enter("locked");
  phaseTimer = window.setTimeout(() => enter("idle"), LOCK);
}

function show(stage: Stage, at: number, cut = false) {
  if (stage.at === at) return;
  stage.at = at;
  stage.render(at, cut);
  keep(stage);
}

/** Bring on another stop of the pinned stage. The card on show stays until the next one can be painted */
function change(stage: Stage, at: number) {
  enter("transitioning");
  const mine = turn;
  const go = () => {
    if (mine !== turn) return;
    show(stage, at);
    /* Two frames: the first paints the new state, the transition starts with the second */
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (mine === turn) phaseTimer = window.setTimeout(lock, CHANGE);
      }),
    );
  };
  const wait = stage.ready(at > stage.at ? 1 : -1);
  if (!wait) return go();
  void Promise.race([wait, new Promise((done) => window.setTimeout(done, PATIENCE))]).then(go, go);
}

/** What every gesture comes down to: one step this way, or nothing */
function ask(way: Way) {
  if (!pinned) {
    const next = inReach(way);
    if (next) arrive(next, way);
    return;
  }
  if (phase !== "idle") return;
  const at = pinned.at + way;
  if (at < 0 || at > pinned.last) leave(pinned, way);
  else change(pinned, at);
}

/* The card a stage was left on, for "back" from another page: the page is then put where it was */
const memo = (stage: Stage) => `stage:${location.pathname}#${stage.zone.closest("section")?.id ?? ""}`;
function keep(stage: Stage) {
  try {
    sessionStorage.setItem(memo(stage), String(stage.at));
  } catch {}
}
function kept(stage: Stage) {
  try {
    return clamp(Number(sessionStorage.getItem(memo(stage))) || 0, 0, stage.last);
  } catch {
    return 0;
  }
}

/* ───────────────────────── Geometry ───────────────────────── */

/** The most a phone's screen can show, with the address bar away (100lvh) */
let tallest = 0;

let probe: HTMLElement | null = null;

/** It stays in the page and is watched for its size: an address bar that comes and goes costs nothing */
function measureScreen() {
  if (!probe) {
    probe = document.createElement("div");
    probe.style.cssText = "position:fixed;top:0;width:0;height:100lvh;visibility:hidden;pointer-events:none";
    document.body.append(probe);
  }
  tallest = probe.offsetHeight || window.innerHeight;
}

type Span = {
  pin: number;
  height: number;
  bars: number;
  /** Page positions at which the frame pins, and lets go */
  start: number;
  free: number;
  /** The run: between these two only the stage is on the screen, and the page may move unseen */
  from: number;
  to: number;
  /** Its middle, where the page stands at rest */
  home: number;
};

/** Measured once and kept until the layout changes: a page that scrolls is never measured */
const spans = new Map<Stage, Span>();

function spanOf(stage: Stage): Span {
  const known = spans.get(stage);
  if (known) return known;
  const css = getComputedStyle(stage.frame);
  const pin = parseFloat(css.top) || 0;
  const height = stage.frame.offsetHeight;
  const start = stage.zone.getBoundingClientRect().top + window.scrollY - pin;
  const free = start + stage.zone.offsetHeight - height;
  const from = Math.min(free, start + stage.lead);
  const to = Math.max(from, free - Math.max(0, tallest - pin - height));
  const bars = stage.bars ?? pin + (parseFloat(css.paddingTop) || 0);
  const span = { pin, height, bars, start, free, from, to, home: Math.round((from + to) / 2) };
  spans.set(stage, span);
  return span;
}

/** The end of the run a page going this way comes in at */
const entry = (span: Span, way: Way) => (way > 0 ? span.from : span.to);

const sideOf = (span: Span, y: number) => (y < span.start - 2 ? -1 : y > span.free + 2 ? 1 : 0);

/** How many pixels of a frame that is not pinned are on the screen */
function seenOf(span: Span, y: number) {
  const seen =
    y < span.start
      ? window.innerHeight - (span.pin + span.start - y)
      : span.pin + span.height - (y - span.free) - span.bars;
  return clamp(seen, 0, span.height);
}

/** The stage this way that a gesture brings in: enough of it is in sight, and it is no further off than this */
function inReach(way: Way, share = 1) {
  const y = window.scrollY;
  for (const stage of stages) {
    if (stage === pinned) continue;
    const span = spanOf(stage);
    if (sideOf(span, y) !== -way) continue;
    const room = window.innerHeight - span.bars;
    const enough = seenOf(span, y) >= Math.min(span.height * PART, room * REACH) - 1;
    if (enough && way * (entry(span, way) - y) <= share * room) return stage;
  }
  return null;
}

/** Is there a stage at all this way? If not, the page belongs to the browser */
function ahead(way: Way) {
  const y = window.scrollY;
  for (const stage of stages) if (sideOf(spanOf(stage), y) === -way) return true;
  return false;
}

/** Where the page goes when a gesture leaves a stage: the next section, or the stage next door */
function exitOf(stage: Stage, way: Way) {
  const span = spanOf(stage);
  const screen = tallest - span.bars;
  const box = stage.zone.closest("section")?.getBoundingClientRect();
  let to = way > 0 ? span.to + screen : span.from - screen;
  if (box && way > 0) to = Math.max(to, box.bottom + window.scrollY - span.bars);
  if (box && way < 0) {
    /* Upwards, to the section's own heading, if it is far enough up */
    const top = box.top + window.scrollY - span.bars;
    if (top > to && span.from - top > CLEAR * tallest) to = top;
  }
  for (const other of stages) {
    if (other === stage) continue;
    const door = entry(spanOf(other), way);
    if (way * (door - span.home) <= 0) continue;
    const lacks = CLEAR * tallest - way * (door - to);
    if (lacks > 0) return lacks <= SHORT * tallest ? to - way * lacks : door;
  }
  return to;
}

/* ───────────────────────── Moving the page ───────────────────────── */

let raf = 0;
/** On a fixed way of fixed length. Nothing else moves the page meanwhile, and no gesture counts */
let gliding = false;
/** Following the wheel, away from the stages */
let chasing = false;
/** On the way to the middle of the run, natively and unseen */
let homing = 0;
let homedAt = 0;
let setOut = 0;
let aim = 0;
/** Where the engine itself last put the page: a scroll event from there is its own */
let put = NaN;
let input: "finger" | "wheel" = "finger";

/** Native stops are for fingers. A page that the engine moves would be caught by them on the way */
let stopsOff = false;
function setStops() {
  const off = input === "wheel" || gliding || chasing;
  if (off === stopsOff) return;
  stopsOff = off;
  root().style.scrollSnapType = off ? "none" : "";
}

function halt() {
  cancelAnimationFrame(raf);
  window.clearTimeout(homing);
  homing = 0;
  gliding = chasing = false;
}

function jump(y: number) {
  put = y;
  window.scrollTo({ top: y, behavior: "instant" });
}

/** What lies between here and there with a frame pinned: nothing would be seen to move */
function cutsTo(to: number) {
  const y = window.scrollY;
  const cuts: [door: number, length: number][] = [];
  for (const stage of stages) {
    const span = spanOf(stage);
    const low = Math.max(span.from, Math.min(y, to));
    const high = Math.min(span.to, Math.max(y, to));
    if (high - low > 1) cuts.push([to > y ? low : high, high - low]);
  }
  return cuts.sort((a, b) => (to > y ? a[0] - b[0] : b[0] - a[0]));
}

/** Fixed length, fixed curve: the page moves the way the cards do. Runs on the way are left out */
function glide(target: number, then?: () => void, ms = GLIDE) {
  halt();
  gliding = true;
  thrown = false;
  enter("transitioning");
  setStops();
  window.addEventListener("touchmove", swallow, { passive: false });
  const from = window.scrollY;
  const to = (aim = clamp(target, 0, limit()));
  const way = to > from ? 1 : -1;
  const cuts = cutsTo(to);
  const length = to - from - way * cuts.reduce((sum, cut) => sum + cut[1], 0);
  let clock = 0;
  beat = 0;
  setOut = performance.now();
  const tick = (now: number) => {
    if (beat) clock += Math.min(STRIDE, now - beat);
    beat = now;
    const t = Math.min(1, clock / ms);
    let y = from + length * ease(t);
    for (const [door, cut] of cuts) if (way * (y - door) > -0.5) y += way * cut;
    jump(t < 1 ? y : to);
    if (t < 1) raf = requestAnimationFrame(tick);
    else {
      land();
      then?.();
    }
  };
  raf = requestAnimationFrame(tick);
}

/** The page has got there, or something else has taken it over */
function land() {
  halt();
  track();
  if (pinned) {
    lock();
    settle();
  } else enter("idle");
  setStops();
}

let pos = 0;
let speed = 0;
let beat = 0;
let grip = 9;

/** A critically damped spring towards a target that the wheel keeps moving: no jolts, no overshoot */
function chase(target: number, stiffness: number) {
  aim = clamp(target, 0, limit());
  grip = stiffness;
  if (chasing) return;
  halt();
  chasing = true;
  setStops();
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
      halt();
      track();
      setStops();
      bringIn();
      return;
    }
    jump(pos);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

/** Stand a page at rest in the middle of the run. Unseen */
function settle() {
  if (!pinned || finger || thrown || gliding || chasing || zoomed()) return;
  const { home } = spanOf(pinned);
  if (Math.abs(window.scrollY - home) >= 1) jump(home);
}

/** The same for a page that still runs on: this takes the place of its momentum */
function bringHome(stage: Stage) {
  window.clearTimeout(homing);
  homedAt = performance.now();
  homing = window.setTimeout(() => {
    homing = 0;
    rest();
  }, HOMING);
  window.scrollTo({ top: spanOf(stage).home, behavior: "smooth" });
}

/** Bring a stage in whole */
function arrive(stage: Stage, way: Way) {
  spent = true;
  glide(entry(spanOf(stage), way));
}

/** Past the first or last card the page goes on to the section next door */
function leave(stage: Stage, way: Way) {
  spent = true;
  glide(exitOf(stage, way));
}

/* ───────────────────────── Following the page ───────────────────────── */

/** Which way the page last moved, and where it was */
let heading: Way = 1;
let lastY = 0;
/** Thrown by a finger and not at rest since. A page that sets off by itself is following something
    else: the scrollbar, "find in page", a tap on an iPhone's clock. That is let through */
let thrown = false;
/** What moves the page natively has had its answer: a card, its arrival, or, if it began while the
    stage was not idle, none. It stays that way for as long as the momentum lasts, lock or no lock */
let answered = false;
let movedAt = -Infinity;
let restTimer = 0;

/** The stage on which a finger does not scroll the page */
function hold() {
  for (const stage of stages) stage.zone.toggleAttribute("data-paging", stage === pinned && !zoomed());
}

function pin(next: Stage | null) {
  if (pinned) delete pinned.zone.dataset.phase;
  pinned = next;
  /* The gesture that has brought it in is not one for its cards as well */
  answered = true;
  hold();
  /* On its way in, or by: that is settled when the page has got there */
  if (gliding) return;
  if (next) lock();
  else enter("idle");
}

function track() {
  const y = window.scrollY;
  let now: Stage | null = null;
  for (const stage of stages) {
    const span = spanOf(stage);
    const side = (stage.side = sideOf(span, y));
    if (side === 0) now = stage;
    /* Out of sight, it goes back to the end the page will come in from */
    else if (seenOf(span, y) === 0) show(stage, side < 0 ? 0 : stage.last, true);
  }
  if (now !== pinned) pin(now);
}

function onScroll() {
  const y = window.scrollY;
  const own = Math.abs(y - put) <= 2;
  if (Math.abs(y - lastY) >= 1) heading = y > lastY ? 1 : -1;
  const before = pinned;
  const last = lastY;
  lastY = y;
  if (gliding || chasing) {
    if (own || performance.now() - setOut < HANDOVER) {
      if (gliding) track();
      return;
    }
    /* Something else has taken the page: a link, the scrollbar, the browser */
    halt();
    enter("idle");
    setStops();
  }
  track();
  if (own) return;
  const now = performance.now();
  if (before && now - movedAt > ANEW && !finger) answered = phase !== "idle";
  movedAt = now;
  watch();
  if (finger || zoomed()) return;
  if (!pinned) {
    const next = thrown && !homing && coming(y);
    if (next) bringHome(next);
    return;
  }
  const { home } = spanOf(pinned);
  /* "Back" from another page has put the page where it was: on the card that was on show */
  if (!before && !thrown && Math.abs(y - home) < 3) show(pinned, kept(pinned), true);
  if (!thrown) return;
  if (before && !homing && Math.abs(y - home) >= STRAY) stray(y - home);
  if (!pinned || gliding) return;
  if (!homing) return bringHome(pinned);
  const since = performance.now() - homedAt;
  /* Away from there all the same: one more swipe that was not reported. Or momentum still has it */
  const away = since > 100 && Math.abs(y - home) > Math.abs(last - home) + 1;
  if (away) stray(y - home);
  if (!gliding && (away || (since > 350 && Math.abs(y - home) > CREEP))) bringHome(pinned);
}

/** The stage that momentum has all but brought into its place */
function coming(y: number) {
  for (const stage of stages) {
    const { start, free } = spanOf(stage);
    const off = heading > 0 ? start - y : y - free;
    if (off > 0 && off <= CREEP) return stage;
  }
  return null;
}

/** The page has moved on a stage, and no finger was seen: a swipe that was not reported, or a screen reader's */
function stray(by: number) {
  if (answered) return;
  answered = true;
  ask(by > 0 ? 1 : -1);
}

/** At rest is a page that has not moved for a while, and in the next frame still has not: a busy
    phone may report the time before the scrolling */
function watch() {
  window.clearTimeout(restTimer);
  const mine = window.setTimeout(() => {
    requestAnimationFrame(() => {
      if (restTimer === mine) rest();
    });
  }, STILL);
  restTimer = mine;
}

/** Nothing is on the glass that is known of, and nothing runs on */
function rest() {
  if (finger || gliding || chasing || modal() || zoomed()) return;
  window.clearTimeout(homing);
  homing = 0;
  const swiped = thrown;
  thrown = false;
  if (pinned) {
    const by = window.scrollY - spanOf(pinned).home;
    if (Math.abs(by) >= STRAY) stray(by);
    settle();
  } else if (swiped) bringIn();
}

/** A stage that is nearly in place comes in the rest of the way */
function bringIn() {
  const next = inReach(heading, NEAR);
  if (next) arrive(next, heading);
}

/* ───────────────────────── Fingers ───────────────────────── */

let finger = false;

type Swipe = {
  x: number;
  y: number;
  /** It began on a stage, where it can be kept from scrolling the page */
  held: boolean;
  /** Not known yet; the engine's; answered; or the browser's own */
  is: "new" | "ours" | "done" | "free";
};
let swipe: Swipe | null = null;

/** A finger that lands on a gliding page does not take it off its way */
function swallow(e: TouchEvent) {
  if (gliding && e.cancelable) e.preventDefault();
}

function letGo() {
  finger = false;
  swipe = null;
  if (!gliding) window.removeEventListener("touchmove", swallow);
}

function onTouchStart(e: TouchEvent) {
  /* Two fingers are a pinch, and the browser's */
  if (e.touches.length > 1) {
    swipe = null;
    return;
  }
  input = "finger";
  if (chasing) halt();
  setStops();
  finger = true;
  const { clientX: x, clientY: y } = e.touches[0];
  const held = e.target instanceof Element && !!e.target.closest("[data-stage]");
  swipe = { x, y, held, is: gliding ? "done" : "new" };
}

/** Whose is this finger? Settled with its first move, and for good */
function judge(e: TouchEvent) {
  if (swipe?.is !== "new") return;
  const dx = swipe.x - e.touches[0].clientX;
  const dy = swipe.y - e.touches[0].clientY;
  if (!dx && !dy) return;
  if (modal() || zoomed()) swipe.is = "free";
  else if (pinned) swipe.is = "ours";
  else swipe.is = swipe.held && e.cancelable && Math.abs(dy) > Math.abs(dx) && inReach(dy > 0 ? 1 : -1) ? "ours" : "free";
}

/** On the stages only, so the rest of the page never waits for script */
function onStageMove(e: TouchEvent) {
  judge(e);
  if (swipe && swipe.is !== "free" && e.cancelable) e.preventDefault();
}

function isSwipe(from: Swipe, to: Touch) {
  const dy = from.y - to.clientY;
  return Math.abs(dy) >= SWIPE && Math.abs(dy) * SLANT > Math.abs(from.x - to.clientX) ? (dy > 0 ? 1 : -1) : 0;
}

function onTouchMove(e: TouchEvent) {
  if (!swipe || e.touches.length > 1) return;
  judge(e);
  if (gliding && !e.cancelable) {
    /* The browser scrolls with this finger all the same: then it has the page */
    halt();
    enter("idle");
    setStops();
    swipe.is = "free";
  }
  if (swipe.is !== "ours") return;
  const way = isSwipe(swipe, e.touches[0]);
  if (!way) return;
  swipe.is = "done";
  answered = true;
  ask(way);
}

function onTouchEnd(e: TouchEvent) {
  if (e.touches.length > 0) return;
  const was = swipe;
  const way = was && e.changedTouches[0] ? isSwipe(was, e.changedTouches[0]) : 0;
  letGo();
  if (!was) return;
  /* A flick can be over before a single move was reported */
  if (way && (was.is === "new" || was.is === "ours") && e.type === "touchend" && !modal() && !zoomed()) {
    if (pinned || (was.held && inReach(way))) {
      if (e.cancelable) e.preventDefault();
      answered = true;
      ask(way);
    }
  }
  thrown = was.is === "free" && (!!way || e.type === "touchcancel");
  watch();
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
/** This push has brought a stage in, or left one. What is still to come of it is only its tail */
let spent = false;

/**
 * What an event of the wheel stands for. `fresh`: a new push. `click`: a notch of a mouse
 * wheel, made by the hand. Neither: the tail of a push on a trackpad, which goes on long
 * after the fingers have left it and has been answered already.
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
  /* Notches in quick succession are one turn of the wheel */
  return { fresh: click ? fresh || gap >= NOTCH : before < NUDGE && nudge >= NUDGE, click };
}

/** Is the pointer over something that scrolls by itself, with room left this way? */
function nested(target: EventTarget | null, way: Way) {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (way > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop > 1 : el.scrollTop > 1) return true;
  }
  return false;
}

/** Between the stages: on by this much, or on to the stage that comes first */
function roll(way: Way, size: number, stiffness: number) {
  /* Turned round, it goes from where the page is, not from where it was heading */
  if (!chasing || way * (aim - window.scrollY) < 0) aim = window.scrollY;
  const to = clamp(aim + way * size, 0, limit());
  let next = inReach(way);
  if (!next)
    for (const stage of stages) {
      const door = entry(spanOf(stage), way);
      if (stage !== pinned && way * (door - aim) > 0 && way * (to - door) >= 0) next = stage;
    }
  if (next) arrive(next, way);
  else chase(to, stiffness);
}

/** Does this belong to the engine? Not where there is no stage this way: there the browser scrolls */
const takes = (way: Way) => !!pinned || gliding || chasing || ahead(way);

function onWheel(e: WheelEvent) {
  if (e.defaultPrevented || e.ctrlKey || modal() || zoomed() || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  const way: Way = e.deltaY > 0 ? 1 : -1;
  if (nested(e.target, way)) return;
  const size = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 34 : e.deltaMode === 2 ? window.innerHeight * 0.85 : 1);
  const { fresh, click } = read(e, size, way);
  if (fresh || click) spent = false;
  if (!e.cancelable || !(spent || takes(way))) return;
  e.preventDefault();
  input = "wheel";
  setStops();
  if (gliding) return;
  if (pinned) {
    if (fresh) ask(way);
    return;
  }
  /* A trackpad is smooth already and only needs a light touch */
  if (!spent) roll(way, size, click ? 9 : 26);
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
  if (nested(el, way) || !takes(way)) return;
  e.preventDefault();
  input = "wheel";
  setStops();
  if (gliding) return;
  /* One press is one card, however long the key is held */
  if (pinned) {
    if (!e.repeat) ask(way);
  } else roll(way, Math.abs(by) * window.innerHeight, 11);
}

/* ───────────────────────── Links within the page ───────────────────────── */

/**
 * A link that leads past a stage. Scrolled natively, the page would seem to hang there for
 * as long as the frame stays pinned; `glide` leaves that part of the way out.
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
  const cuts = cutsTo(to);
  if (!cuts.length) return;
  e.preventDefault();
  const length = Math.abs(to - y) - cuts.reduce((sum, cut) => sum + cut[1], 0);
  /* The address last, because the router has some work to do with it */
  glide(to, () => window.history.pushState(null, "", link.hash), clamp(GLIDE + (length - 800) * 0.3, GLIDE, 1300));
}

/* ───────────────────────── Life ───────────────────────── */

let width = 0;
let turnedAt = -Infinity;
let layout: ResizeObserver | null = null;

/** The card that was on show when its stage went, as long as nobody has moved the page since */
let lost: { id: string; at: number } | null = null;

/** Something has changed its size: what was measured is void, and the page stays with its card */
function onLayout() {
  measureScreen();
  spans.clear();
  if (gliding || chasing) return;
  if (pinned && !finger && !homing) settle();
  track();
}

function onResize() {
  if (window.innerWidth === width) return;
  width = window.innerWidth;
  turnedAt = performance.now();
}

export function startEngine() {
  running = true;
  measureScreen();
  spans.clear();
  width = window.innerWidth;
  lastY = window.scrollY;
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("touchmove", onTouchMove, { passive: true });
  window.addEventListener("touchend", onTouchEnd, { passive: false });
  window.addEventListener("touchcancel", onTouchEnd);
  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize);
  window.addEventListener("click", onClick, true);
  /* Out of sight, a finger may leave the glass without a word */
  document.addEventListener("visibilitychange", letGo);
  window.visualViewport?.addEventListener("resize", hold);
  layout = new ResizeObserver(onLayout);
  layout.observe(document.body);
  if (probe) layout.observe(probe);
  for (const stage of stages) layout.observe(stage.frame);
  track();

  return () => {
    running = false;
    letGo();
    halt();
    window.clearTimeout(restTimer);
    pin(null);
    thrown = false;
    input = "finger";
    setStops();
    layout?.disconnect();
    layout = null;
    probe?.remove();
    probe = null;
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("touchstart", onTouchStart);
    window.removeEventListener("touchmove", onTouchMove);
    window.removeEventListener("touchmove", swallow);
    window.removeEventListener("touchend", onTouchEnd);
    window.removeEventListener("touchcancel", onTouchEnd);
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("click", onClick, true);
    document.removeEventListener("visibilitychange", letGo);
    window.visualViewport?.removeEventListener("resize", hold);
  };
}

export function register(stage: Stage) {
  stages.add(stage);
  spans.clear();
  if (!tallest) measureScreen();
  stage.zone.addEventListener("touchmove", onStageMove, { passive: false });
  layout?.observe(stage.frame);
  /* A page that opens on a stage opens on the card that was on show there */
  const span = spanOf(stage);
  const side = sideOf(span, window.scrollY);
  if (stage.at === 0 && side >= 0) show(stage, side ? stage.last : kept(stage), true);
  if (running) track();

  const id = stage.zone.closest("section")?.id ?? "";
  if (lost?.id === id) {
    bringOn(stage, lost.at);
    lost = null;
  }
  return () => {
    stages.delete(stage);
    spans.clear();
    stage.zone.removeEventListener("touchmove", onStageMove);
    layout?.unobserve(stage.frame);
    if (pinned !== stage) return;
    pin(null);
    if (window.innerWidth === width && performance.now() - turnedAt > 1000) return;
    /* Turned on its side, a phone has a plain list in place of the stage: stay with the card */
    const mine = (lost = { id, at: stage.at });
    requestAnimationFrame(() => {
      const card = lost === mine && document.getElementById(id)?.querySelector("ul")?.children[mine.at];
      if (card) jump(card.getBoundingClientRect().top + window.scrollY - span.bars - 16);
    });
  };
}

/** Its measures have changed */
export const remeasure = (stage: Stage) => spans.delete(stage);

/** The arrow buttons. They keep to the state like any other gesture */
export function turnTo(stage: Stage, index: number) {
  const at = clamp(index, 0, stage.last);
  if (phase !== "idle" || at === stage.at) return;
  if (pinned === stage) change(stage, at);
  else {
    /* On a laptop the buttons can be reached before the stage is in place */
    show(stage, at);
    glide(entry(spanOf(stage), window.scrollY > spanOf(stage).from ? -1 : 1));
  }
}

/** Keyboard focus has gone to a card that is off stage: it comes on at once, whatever goes on */
export function bringOn(stage: Stage, index: number) {
  halt();
  show(stage, clamp(index, 0, stage.last), true);
  jump(spanOf(stage).home);
  track();
  lock();
  setStops();
}

/** Straight on to the section after the stage: at any time, whatever goes on */
export function skip(stage: Stage) {
  leave(stage, 1);
}
