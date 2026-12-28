"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Sous lg, les animations du hero (étapes du colis, notification) restent en
 * pause (`data-mk-play="wait"`, voir globals.css) jusqu'à ce que l'élément
 * marqué `data-mk-play-target` soit visible : sur mobile, la carte est sous
 * la ligne de flottaison. En desktop, la règle CSS ne s'applique pas et
 * l'animation part au chargement.
 */
export function PlayWhenVisible({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = el.querySelector("[data-mk-play-target]") ?? el;
    const play = () => el.setAttribute("data-mk-play", "run");

    if (!("IntersectionObserver" in window)) {
      play();
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          play();
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(target);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} data-mk-play="wait" className={className}>
      {children}
    </div>
  );
}
