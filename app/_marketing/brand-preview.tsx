"use client";

import { useId, useState } from "react";

export type BrandStrings = {
  colorLabel: string;
  colorNames: string[];
  themeLabel: string;
  light: string;
  dark: string;
  ui: {
    alt: string;
    logo: string;
    address: string;
    welcome: string;
    hint: string;
    identifier: string;
    placeholder: string;
    continue: string;
  };
};

/** Couleurs d'exemple d'un transitaire, volontairement différentes du bleu HERVIA. */
const COLORS = ["#1D4ED8", "#047857", "#C2410C", "#86198F"] as const;

type Theme = "light" | "dark";

const THEME: Record<
  Theme,
  { page: string; card: string; text: string; muted: string; field: string }
> = {
  light: {
    page: "bg-[#F1F3F7]",
    card: "bg-white border-[#E2E7EF]",
    text: "text-[#0F172A]",
    muted: "text-[#5B6474]",
    field: "border-[#D5DBE5] bg-white",
  },
  dark: {
    page: "bg-[#0B1120]",
    card: "bg-[#151C2E] border-[#232C42]",
    text: "text-[#F1F5F9]",
    muted: "text-[#94A3B8]",
    field: "border-[#2C3650] bg-[#0F1626]",
  },
};

const OPTION =
  "relative flex cursor-pointer items-center justify-center rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-mk-signal";

export function BrandPreview({ strings }: { strings: BrandStrings }) {
  const [color, setColor] = useState<string>(COLORS[0]);
  const [theme, setTheme] = useState<Theme>("light");
  const name = useId();
  const th = THEME[theme];
  const ui = strings.ui;

  return (
    <div>
      <div
        role="img"
        aria-label={ui.alt}
        className={`rounded-2xl p-4 transition-colors duration-300 sm:p-8 ${th.page}`}
      >
        <div
          className={`mx-auto max-w-sm rounded-xl border p-6 transition-colors duration-300 sm:p-7 ${th.card}`}
        >
          <div className="flex items-center justify-between gap-3">
            <span
              className="rounded-md px-2.5 py-1.5 text-xs font-bold text-white transition-colors duration-300"
              style={{ backgroundColor: color }}
            >
              {ui.logo}
            </span>
            <span className={`truncate text-xs ${th.muted}`}>{ui.address}</span>
          </div>

          <p className={`mt-8 text-xl font-bold ${th.text}`}>{ui.welcome}</p>
          <p className={`mt-1.5 text-sm leading-relaxed ${th.muted}`}>{ui.hint}</p>

          <p className={`mt-6 text-sm font-medium ${th.text}`}>{ui.identifier}</p>
          <p
            className={`mt-1.5 flex min-h-11 items-center rounded-lg border px-3 text-sm ${th.field} ${th.muted}`}
          >
            {ui.placeholder}
          </p>
          <p
            className="mt-4 flex min-h-11 items-center justify-center rounded-lg text-sm font-semibold text-white transition-colors duration-300"
            style={{ backgroundColor: color }}
          >
            {ui.continue}
          </p>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <fieldset>
          <legend className="text-sm font-medium text-mk-ink">{strings.colorLabel}</legend>
          <div className="mt-2 flex gap-1">
            {COLORS.map((c, i) => (
              <label key={c} className={`${OPTION} size-11`}>
                <input
                  type="radio"
                  name={`${name}-color`}
                  value={c}
                  checked={color === c}
                  onChange={() => setColor(c)}
                  className="peer sr-only"
                />
                <span className="sr-only">{strings.colorNames[i]}</span>
                <span
                  aria-hidden="true"
                  className="size-8 rounded-full ring-offset-2 ring-offset-white peer-checked:ring-2 peer-checked:ring-mk-ink"
                  style={{ backgroundColor: c }}
                />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-mk-ink">{strings.themeLabel}</legend>
          <div className="mt-2 inline-flex rounded-lg border border-mk-rule p-1">
            {(["light", "dark"] as const).map((value) => (
              <label key={value} className={`${OPTION} min-h-10 min-w-20 px-4`}>
                <input
                  type="radio"
                  name={`${name}-theme`}
                  value={value}
                  checked={theme === value}
                  onChange={() => setTheme(value)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md peer-checked:bg-mk-ink"
                />
                <span className="relative text-sm font-medium text-mk-muted peer-checked:text-white">
                  {strings[value]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
