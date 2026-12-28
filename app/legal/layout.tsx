import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";

import { marketingFontClasses } from "../_marketing/fonts";
import { Nav } from "../_marketing/nav";
import { Footer } from "../_marketing/footer";

export default async function LegalLayout({ children }: { children: ReactNode }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div
        className={`${marketingFontClasses} flex flex-1 flex-col bg-white font-mk text-mk-ink`}
      >
        <Nav />
        <main id="main" className="flex-1">
          <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-16">
            {children}
          </div>
        </main>
        <Footer />
      </div>
    </NextIntlClientProvider>
  );
}
