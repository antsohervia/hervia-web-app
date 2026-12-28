import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { marketingFontClasses } from "./_marketing/fonts";
import { Nav } from "./_marketing/nav";
import { Hero } from "./_marketing/hero";
import { Journey } from "./_marketing/journey";
import { Features } from "./_marketing/features";
import { More } from "./_marketing/more";
import { Faq } from "./_marketing/faq";
import { Closing } from "./_marketing/closing";
import { Footer } from "./_marketing/footer";

const OG_LOCALE: Record<string, string> = {
  fr: "fr_FR",
  en: "en_US",
  zh: "zh_CN",
};

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = await getTranslations({ locale, namespace: "marketing.meta" });
  const title = t("title");
  const description = t("description");
  const ogAlt = t("ogAlt");

  return {
    title,
    description,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      url: "https://hervia.co/",
      title,
      description,
      siteName: "HERVIA",
      locale: OG_LOCALE[locale] ?? "fr_FR",
      images: [{ url: "/og.png", width: 1200, height: 630, alt: ogAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/og.png"],
    },
    robots: { index: true, follow: true },
  };
}

export default async function Home() {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div
        className={`${marketingFontClasses} flex flex-1 flex-col bg-white font-mk text-mk-ink`}
      >
        <Nav />
        <main id="main" className="flex-1">
          <Hero />
          <Journey />
          <Features />
          <More />
          <Faq />
          <Closing />
        </main>
        <Footer />
      </div>
    </NextIntlClientProvider>
  );
}
