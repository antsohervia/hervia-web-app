"use client";

import { useState, useRef, useEffect } from "react";
import { useLocale } from "next-intl";
import { Globe, Check } from "lucide-react";
import { locales, type Locale } from "@/lib/i18n/config";

const LABEL: Record<Locale, string> = {
  fr: "Français",
  en: "English",
  zh: "中文",
};

export function MarketingLanguageSwitcher() {
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    if (open) {
      document.addEventListener("mousedown", onDocClick);
      document.addEventListener("keydown", onKey);
    }
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function switchLocale(next: Locale) {
    if (next === locale || pending) return;
    setPending(true);
    await fetch("/api/locale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: next }),
    });
    window.location.reload();
  }

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={LABEL[locale]}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-mk-muted transition-colors hover:text-mk-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mk-signal"
        disabled={pending}
      >
        <Globe className="size-4" aria-hidden="true" />
        <span className="uppercase">{locale}</span>
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute left-0 top-full z-50 mt-2 min-w-[180px] rounded-lg border border-mk-rule bg-white p-1.5 shadow-lg md:left-auto md:right-0"
        >
          {locales.map((l) => {
            const isActive = l === locale;
            return (
              <li key={l}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  disabled={pending}
                  onClick={() => switchLocale(l)}
                  className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 text-left text-sm text-mk-ink transition-colors ${
                    isActive ? "bg-mk-paper font-semibold" : "hover:bg-mk-paper"
                  }`}
                >
                  <span lang={l}>{LABEL[l]}</span>
                  {isActive && <Check className="size-4 text-mk-signal" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
