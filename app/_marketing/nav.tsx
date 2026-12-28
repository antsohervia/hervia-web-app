"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Menu, X } from "lucide-react";
import { Logo } from "./logo";
import { MarketingLanguageSwitcher } from "./marketing-language-switcher";
import { BUTTON_PRIMARY, CONTAINER, LINK_FOCUS, demoHref } from "./ui";

// Ancres préfixées par « / » : la nav sert aussi sur les pages légales.
const LINKS = [
  { key: "journey", href: "/#journey" },
  { key: "features", href: "/#features" },
  { key: "faq", href: "/#faq" },
] as const;

export function Nav() {
  const t = useTranslations("marketing.nav");
  const tm = useTranslations("marketing");
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    function onScroll() {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        setScrolled(window.scrollY > 8);
        frame = 0;
      });
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const demo = demoHref(tm("demoSubject"));

  return (
    <header
      className={`sticky top-0 z-50 border-b bg-white/95 backdrop-blur-sm transition-colors ${
        scrolled ? "border-mk-rule" : "border-transparent"
      }`}
    >
      <div className={`${CONTAINER} flex h-16 items-center justify-between gap-6`}>
        <Link
          href="/"
          aria-label={t("home")}
          className={`flex items-center rounded-md ${LINK_FOCUS}`}
        >
          <Logo />
        </Link>

        <nav
          aria-label="Primary"
          className="hidden flex-1 items-center gap-1 md:flex"
        >
          {LINKS.map((link) => (
            <a
              key={link.key}
              href={link.href}
              className={`rounded-md px-3 py-2 text-[0.9375rem] font-medium text-mk-muted transition-colors hover:text-mk-ink ${LINK_FOCUS}`}
            >
              {t(link.key)}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <MarketingLanguageSwitcher />
          <a href={demo} className={`${BUTTON_PRIMARY} min-h-10 px-4 text-sm`}>
            {t("cta")}
          </a>
        </div>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("openMenu")}
          aria-expanded={open}
          className={`-mr-2 inline-flex size-11 items-center justify-center rounded-md text-mk-ink md:hidden ${LINK_FOCUS}`}
        >
          <Menu className="size-6" aria-hidden="true" />
        </button>
      </div>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("openMenu")}
          className="fixed inset-0 z-[60] flex flex-col bg-white md:hidden"
        >
          <div className="flex h-16 items-center justify-between border-b border-mk-rule px-5">
            <Logo />
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("closeMenu")}
              autoFocus
              className={`-mr-2 inline-flex size-11 items-center justify-center rounded-md text-mk-ink ${LINK_FOCUS}`}
            >
              <X className="size-6" aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Mobile" className="flex flex-1 flex-col px-5 py-4">
            {LINKS.map((link) => (
              <a
                key={link.key}
                href={link.href}
                onClick={() => setOpen(false)}
                className={`flex min-h-14 items-center border-b border-mk-rule text-xl font-semibold text-mk-ink ${LINK_FOCUS}`}
              >
                {t(link.key)}
              </a>
            ))}
            <div className="mt-6">
              <MarketingLanguageSwitcher />
            </div>
            <a href={demo} className={`${BUTTON_PRIMARY} mt-auto w-full`}>
              {t("cta")}
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}
