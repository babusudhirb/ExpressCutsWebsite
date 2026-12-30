"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { startEngine } from "@/lib/scroll-engine";

/** Runs the site's scroll engine (lib/scroll-engine), except for reduced motion. A new page starts it afresh */
export function ScrollEngine() {
  const reduce = useMediaQuery("(prefers-reduced-motion: reduce)");
  const pathname = usePathname();
  useEffect(() => (reduce ? undefined : startEngine()), [reduce, pathname]);
  return null;
}
