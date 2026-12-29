import { Allura, Jost, Playfair_Display } from "next/font/google";

/**
 * The offer card's type. Loaded here, next to the card, so every page that shows
 * an offer card gets the same faces without the shared layout being touched:
 * Offer Page 2 applies these on its page wrapper, the homepage on its offers
 * section only. None preloads: on the homepage they sit far below the first screen,
 * and a preload there competes with the hero photograph.
 *
 * Playfair and Jost are the variable files, so no `weight` list: asked for fixed
 * weights, Google now and then answers with font addresses the build cannot read,
 * and the deploy fails.
 */
export const offerSerif = Playfair_Display({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-o2-serif",
  display: "swap",
  preload: false,
});

export const offerSans = Jost({
  subsets: ["latin"],
  variable: "--font-o2-sans",
  display: "swap",
  preload: false,
});

/** Offer Page 2's script accent — only that page uses it */
export const offerScript = Allura({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-o2-script",
  display: "swap",
  preload: false,
});

/** The two variables the card itself needs */
export const OFFER_CARD_FONTS = `${offerSerif.variable} ${offerSans.variable}`;
