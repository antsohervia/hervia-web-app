"use client";

import { useEffect, useRef } from "react";

/**
 * Trame de points derrière le hero, comme les repères d'une carte.
 * Autour du curseur, les points grossissent et passent au bleu signal, et une
 * courte ligne pointillée suit son chemin, comme une route de fret.
 * Sans souris (tactile) ou en mouvement réduit, la trame reste statique.
 * Écoute la souris sur l'élément parent (la section du hero).
 */

const GAP = 24; // espacement des points, en px CSS
const BASE_RADIUS = 1;
const LIT_RADIUS = 3.2; // rayon max d'un point éclairé
const REACH = 230; // rayon de la zone éclairée autour du curseur
const TRAIL = 34; // nombre de positions gardées pour la route
const EASE = 0.14; // retard du halo sur le curseur
const BASE = [184, 195, 214]; // #B8C3D6
const SIGNAL = [43, 91, 254]; // #2B5BFE

export function HeroField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !ctx) return;

    const interactive =
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let frame = 0;
    const target = { x: 0, y: 0, active: false };
    const cur = { x: 0, y: 0, glow: 0 };
    const trail: { x: number; y: number }[] = [];

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = host!.clientWidth;
      height = host!.clientHeight;
      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function draw() {
      ctx!.clearRect(0, 0, width, height);
      const offX = (width % GAP) / 2 + GAP / 2;
      const offY = (height % GAP) / 2 + GAP / 2;

      for (let y = offY; y < height; y += GAP) {
        for (let x = offX; x < width; x += GAP) {
          let k = 0;
          if (cur.glow > 0.01) {
            const d = Math.hypot(x - cur.x, y - cur.y);
            if (d < REACH) k = cur.glow * (1 - d / REACH) ** 2;
          }
          const r = BASE_RADIUS + k * (LIT_RADIUS - BASE_RADIUS);
          const c = BASE.map((v, i) => Math.round(v + (SIGNAL[i] - v) * k));
          ctx!.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.7 + 0.3 * k})`;
          ctx!.beginPath();
          ctx!.arc(x, y, r, 0, Math.PI * 2);
          ctx!.fill();
        }
      }

      if (trail.length > 1 && cur.glow > 0.01) {
        ctx!.save();
        ctx!.setLineDash([2, 7]);
        ctx!.lineCap = "round";
        ctx!.lineWidth = 2;
        for (let i = 1; i < trail.length; i++) {
          const a = (i / trail.length) * 0.7 * cur.glow;
          ctx!.strokeStyle = `rgba(43,91,254,${a})`;
          ctx!.beginPath();
          ctx!.moveTo(trail[i - 1].x, trail[i - 1].y);
          ctx!.lineTo(trail[i].x, trail[i].y);
          ctx!.stroke();
        }
        ctx!.restore();
      }
    }

    function tick() {
      frame = 0;
      cur.x += (target.x - cur.x) * EASE;
      cur.y += (target.y - cur.y) * EASE;
      cur.glow += ((target.active ? 1 : 0) - cur.glow) * 0.08;

      trail.push({ x: cur.x, y: cur.y });
      if (trail.length > TRAIL) trail.shift();

      draw();

      const settled =
        !target.active &&
        cur.glow < 0.01 &&
        Math.abs(target.x - cur.x) < 0.5 &&
        Math.abs(target.y - cur.y) < 0.5;
      if (settled) {
        cur.glow = 0;
        trail.length = 0;
        draw();
      } else {
        frame = window.requestAnimationFrame(tick);
      }
    }

    function start() {
      if (!frame) frame = window.requestAnimationFrame(tick);
    }

    function onMove(e: PointerEvent) {
      const r = host!.getBoundingClientRect();
      target.x = e.clientX - r.left;
      target.y = e.clientY - r.top;
      if (!target.active) {
        // Le halo part du point d'entrée au lieu de traverser la section.
        if (cur.glow < 0.01) {
          cur.x = target.x;
          cur.y = target.y;
          trail.length = 0;
        }
        target.active = true;
      }
      start();
    }
    function onLeave() {
      target.active = false;
      start();
    }

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    if (interactive) {
      host.addEventListener("pointermove", onMove);
      host.addEventListener("pointerleave", onLeave);
    }
    return () => {
      ro.disconnect();
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_70%,transparent)]"
    />
  );
}
