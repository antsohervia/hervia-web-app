import type { CSSProperties } from "react";
import { getTranslations } from "next-intl/server";
import { Bell, Check } from "lucide-react";
import {
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  CONTAINER,
  STATUS_COLORS,
  demoHref,
} from "./ui";
import { HeroField } from "./hero-field";
import { HeroPointer } from "./hero-pointer";
import { PlayWhenVisible } from "./play-when-visible";

type Step = { label: string; detail: string };
type Card = {
  alt: string;
  logo: string;
  address: string;
  trackingLabel: string;
  summary: string[];
  timeline: Step[];
  toastTitle: string;
  toastBody: string;
};

const TRACKING_NUMBER = "YT2412845710231";
/** Étape en cours dans l'exemple : « Disponible au retrait ». */
const CURRENT = 4;

export async function Hero() {
  const t = await getTranslations("marketing");
  const card = t.raw("hero.card") as Card;

  return (
    <HeroPointer className="relative isolate overflow-hidden border-b border-mk-rule">
      <HeroField />
      <div
        className={`${CONTAINER} grid gap-14 pt-10 pb-16 sm:pt-16 lg:grid-cols-12 lg:gap-8 lg:pt-20 lg:pb-24`}
      >
        <div className="flex flex-col justify-center lg:col-span-7 lg:pr-8">
          <h1 className="mk-display text-balance text-[2.25rem] text-mk-ink sm:text-[3.25rem] lg:text-[3.6rem] xl:text-[4rem]">
            {t("hero.title")}
          </h1>
          <p className="mt-6 max-w-[36rem] text-lg leading-relaxed text-mk-muted sm:text-xl">
            {t("hero.subtitle")}
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a href={demoHref(t("demoSubject"))} className={BUTTON_PRIMARY}>
              {t("hero.ctaPrimary")}
            </a>
            <a href="#journey" className={BUTTON_SECONDARY}>
              {t("hero.ctaSecondary")}
            </a>
          </div>
        </div>

        <div className="lg:col-span-5">
          <PlayWhenVisible>
            <TrackingCard card={card} />
          </PlayWhenVisible>
          {/* Sans JavaScript, l'animation ne doit pas rester en pause. */}
          <noscript>
            <style>{`[data-mk-play] * { animation-play-state: running !important; }`}</style>
          </noscript>
        </div>
      </div>
    </HeroPointer>
  );
}

function TrackingCard({ card }: { card: Card }) {
  const last = card.timeline.length - 1;

  return (
    <figure
      role="img"
      aria-label={card.alt}
      className="mx-auto w-full max-w-[26rem] lg:mr-0"
    >
      <div className="mk-tilt mk-tilt-shadow overflow-hidden rounded-2xl border border-mk-rule bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-mk-rule px-5 py-3.5">
          <span className="rounded-md border border-dashed border-mk-ink/30 px-2.5 py-1 text-xs font-semibold text-mk-muted">
            {card.logo}
          </span>
          <span className="truncate text-xs text-mk-muted">{card.address}</span>
        </div>

        <div className="px-5 pt-5 pb-6">
          <p className="text-xs text-mk-muted">{card.trackingLabel}</p>
          <p className="mt-1 font-mk-mono text-[1.0625rem] font-medium tracking-tight text-mk-ink">
            {TRACKING_NUMBER}
          </p>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mk-muted">
            {card.summary.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </p>

          <ol className="mt-6" data-mk-play-target>
            {card.timeline.map((step, i) => {
              const reached = i <= CURRENT;
              const isCurrent = i === CURRENT;
              const color = STATUS_COLORS[i % STATUS_COLORS.length];
              const vars = { "--i": i, "--mk-step": color } as CSSProperties;
              return (
                <li
                  key={step.label}
                  className="relative grid grid-cols-[1.25rem_1fr] gap-x-3 pb-4 last:pb-0"
                >
                  {i < last && (
                    <span
                      aria-hidden="true"
                      className="absolute top-5 bottom-0 left-[0.5625rem] w-0.5 bg-mk-rule"
                    >
                      {i < CURRENT && (
                        <span
                          className="mk-step-line block h-full w-full bg-mk-ink/70"
                          style={vars}
                        />
                      )}
                    </span>
                  )}

                  {reached ? (
                    <span
                      aria-hidden="true"
                      className={`relative mt-px grid size-5 place-items-center rounded-full text-white ${
                        isCurrent ? "mk-step-current" : "mk-step-dot"
                      }`}
                      style={{ ...vars, backgroundColor: color }}
                    >
                      {isCurrent ? (
                        <span className="size-1.5 rounded-full bg-white" />
                      ) : (
                        <Check className="size-3" strokeWidth={3} />
                      )}
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="relative mt-px size-5 rounded-full border-2 border-mk-rule bg-white"
                    />
                  )}

                  <div
                    className={reached ? "mk-step-label" : undefined}
                    style={reached ? vars : undefined}
                  >
                    <p
                      className={`text-sm leading-5 ${
                        reached ? "font-semibold text-mk-ink" : "text-mk-muted"
                      }`}
                    >
                      {step.label}
                    </p>
                    {step.detail && (
                      <p className="text-xs leading-5 text-mk-muted">
                        {step.detail}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <div className="mk-float mt-4 max-w-[21rem] lg:-ml-12">
        <div
          className="mk-toast flex gap-3 rounded-xl bg-mk-ink p-4 text-white shadow-[0_18px_36px_-18px_rgb(10_31_68/0.6)]"
          style={{ "--n": CURRENT } as CSSProperties}
        >
          <Bell
            className="mt-0.5 size-5 shrink-0 text-[#5EEAD4]"
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-semibold">{card.toastTitle}</p>
            <p className="mt-0.5 text-sm text-mk-night-muted">
              {card.toastBody}
            </p>
          </div>
        </div>
      </div>
    </figure>
  );
}
