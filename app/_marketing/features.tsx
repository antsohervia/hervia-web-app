import { getTranslations } from "next-intl/server";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Plus,
  type LucideIcon,
} from "lucide-react";
import { BrandPreview, type BrandStrings } from "./brand-preview";
import { CONTAINER, STATUS_COLORS } from "./ui";

export async function Features() {
  return (
    <>
      <ScanBand />
      <section className="py-20 lg:py-28">
        <div className={`${CONTAINER} grid gap-20 lg:gap-28`}>
          <BrandBlock />
          <StatusesBlock />
        </div>
      </section>
    </>
  );
}

/* ---------------------------------------------------------------- Scan */

type ScanResult = "ok" | "created" | "already" | "closed";

const SCAN_ROWS: { ref: string; result: ScanResult }[] = [
  { ref: "YT2412845736", result: "ok" },
  { ref: "SF1458822013", result: "closed" },
  { ref: "YT2412845729", result: "ok" },
  { ref: "JT3021778450", result: "already" },
  { ref: "ZT7531024886", result: "created" },
];

const SCAN_TONE: Record<ScanResult, { icon: LucideIcon; className: string }> = {
  ok: { icon: Check, className: "text-[#34D399]" },
  created: { icon: Plus, className: "text-[#93AEFF]" },
  already: { icon: AlertTriangle, className: "text-[#FBBF24]" },
  closed: { icon: Lock, className: "text-[#FB7185]" },
};

async function ScanBand() {
  const t = await getTranslations("marketing.scan");
  const points = t.raw("points") as string[];

  return (
    <section
      id="features"
      className="scroll-mt-16 bg-mk-ink py-20 text-white lg:py-28"
    >
      <div className={`${CONTAINER} grid gap-12 lg:grid-cols-12 lg:gap-8`}>
        <div className="lg:col-span-5 lg:pr-6">
          <h2 className="mk-headline text-balance text-[2rem] sm:text-[2.5rem] lg:text-[2.75rem]">
            {t("title")}
          </h2>
          <p className="mt-6 text-lg leading-relaxed text-mk-night-muted">{t("body")}</p>
          <ul className="mt-8 border-b border-mk-night-rule">
            {points.map((p) => (
              <li key={p} className="border-t border-mk-night-rule py-3.5 text-base">
                {p}
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-7 lg:pl-4">
          <div
            role="img"
            aria-label={t("ui.alt")}
            className="rounded-2xl bg-mk-night-raised p-4 ring-1 ring-mk-night-rule sm:p-6"
          >
            <p className="font-semibold">{t("ui.title")}</p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <ScanField label={t("ui.targetStatus")} value={t("ui.targetValue")} />
              <ScanField label={t("ui.mode")} value={t("ui.modeValue")} />
            </div>

            <div className="mt-3 flex min-h-12 items-center rounded-lg border-2 border-mk-signal bg-mk-ink px-3 font-mk-mono text-[0.9375rem]">
              <span className="mk-caret mr-1 h-5 w-0.5 bg-white" />
              <span className="truncate text-mk-night-muted">{t("ui.placeholder")}</span>
            </div>

            <ul className="mt-4">
              {SCAN_ROWS.map((row) => {
                const tone = SCAN_TONE[row.result];
                const Icon = tone.icon;
                return (
                  <li
                    key={row.ref}
                    className="flex min-h-11 items-center gap-3 border-t border-mk-night-rule py-2"
                  >
                    <Icon className={`size-4 shrink-0 ${tone.className}`} aria-hidden="true" />
                    <span className="font-mk-mono text-sm">{row.ref}</span>
                    <span className={`ml-auto text-right text-sm ${tone.className}`}>
                      {t(`ui.${row.result}`)}
                    </span>
                  </li>
                );
              })}
            </ul>

            <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 border-t border-mk-night-rule pt-4 text-sm text-mk-night-muted">
              <span>{t("ui.scanned")}</span>
              <span className="text-[#34D399]">{t("ui.okCount")}</span>
              <span className="text-[#FB7185]">{t("ui.errorCount")}</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function ScanField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-mk-night-muted">{label}</p>
      <p className="mt-1 flex min-h-11 items-center justify-between rounded-lg border border-mk-night-rule bg-mk-ink px-3 text-[0.9375rem]">
        {value}
        <ChevronDown className="size-4 text-mk-night-muted" aria-hidden="true" />
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- Brand */

async function BrandBlock() {
  const t = await getTranslations("marketing.brand");
  const strings: BrandStrings = {
    colorLabel: t("colorLabel"),
    colorNames: t.raw("colorNames") as string[],
    themeLabel: t("themeLabel"),
    light: t("light"),
    dark: t("dark"),
    ui: t.raw("ui") as BrandStrings["ui"],
  };

  return (
    <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
      <div className="lg:col-span-5 lg:pr-6">
        <h2 className="mk-headline text-balance text-[2rem] text-mk-ink sm:text-[2.5rem] lg:text-[2.75rem]">
          {t("title")}
        </h2>
        <p className="mt-6 text-lg leading-relaxed text-mk-muted">{t("body")}</p>
      </div>
      <div className="lg:col-span-7 lg:pl-4">
        <BrandPreview strings={strings} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Statuses */

type StatusItem = { label: string; translations: string };

async function StatusesBlock() {
  const t = await getTranslations("marketing.statuses");
  const items = t.raw("ui.items") as StatusItem[];
  const modes = t.raw("ui.modes") as string[];

  return (
    <div className="grid gap-10 border-t border-mk-rule pt-20 lg:grid-cols-12 lg:gap-8 lg:pt-28">
      <div className="lg:order-2 lg:col-span-5 lg:col-start-8">
        <h2 className="mk-headline text-balance text-[2rem] text-mk-ink sm:text-[2.5rem] lg:text-[2.75rem]">
          {t("title")}
        </h2>
        <p className="mt-6 text-lg leading-relaxed text-mk-muted">{t("body")}</p>
      </div>

      <div
        role="img"
        aria-label={t("ui.alt")}
        className="rounded-2xl border border-mk-rule bg-white p-4 sm:p-6 lg:order-1 lg:col-span-6"
      >
        <p className="font-semibold text-mk-ink">{t("ui.statusesTitle")}</p>
        <ul className="mt-3">
          {items.map((item, i) => (
            <li
              key={item.label}
              className="flex min-h-14 items-center gap-3 border-t border-mk-rule py-2"
            >
              <span
                className="size-3 shrink-0 rounded-full"
                style={{ backgroundColor: STATUS_COLORS[i % STATUS_COLORS.length] }}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[0.9375rem] font-medium text-mk-ink">
                  {item.label}
                </span>
                <span className="block truncate text-xs text-mk-muted">
                  {item.translations}
                </span>
              </span>
              <span className="flex shrink-0 text-mk-muted">
                <ChevronUp className={`size-5 ${i === 0 ? "opacity-30" : ""}`} />
                <ChevronDown
                  className={`size-5 ${i === items.length - 1 ? "opacity-30" : ""}`}
                />
              </span>
            </li>
          ))}
        </ul>

        <p className="mt-6 font-semibold text-mk-ink">{t("ui.modesTitle")}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {modes.map((m) => (
            <li
              key={m}
              className="rounded-md border border-mk-rule px-3 py-1.5 text-sm text-mk-ink"
            >
              {m}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
