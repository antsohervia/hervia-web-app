"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Section du hero qui suit la souris et expose sa position en variables CSS
 * `--px` / `--py` (de -1 à 1, 0 au centre). Les calques `.mk-tilt`,
 * `.mk-float` et `.mk-tilt-shadow` (globals.css) s'en servent.
 * Inactif sur écran tactile et si le mouvement réduit est demandé.
 */
export function HeroPointer({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reducedMotion.matches) return;

    let frame = 0;
    let x = 0;
    let y = 0;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));

    function apply() {
      frame = 0;
      el!.style.setProperty("--px", x.toFixed(3));
      el!.style.setProperty("--py", y.toFixed(3));
    }
    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(apply);
    }
    function onMove(e: PointerEvent) {
      const r = el!.getBoundingClientRect();
      x = clamp(((e.clientX - r.left) / r.width) * 2 - 1);
      y = clamp(((e.clientY - r.top) / r.height) * 2 - 1);
      schedule();
    }
    function onLeave() {
      x = 0;
      y = 0;
      schedule();
    }

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section ref={ref} className={`mk-hero-pointer ${className}`}>
      {children}
    </section>
  );
}
