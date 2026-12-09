import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import { getLocale } from "next-intl/server";
import { Toaster } from "@/components/ui/sonner";
import { ViewerTimeZoneProvider } from "@/components/datetime/viewer-timezone";
import { TIMEZONE_COOKIE_SCRIPT } from "@/lib/datetime/config";
import { getViewerTimeZone } from "@/lib/datetime/server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://hervia.co"),
  title: {
    default: "HERVIA — Le SaaS des transitaires modernes",
    template: "%s · HERVIA",
  },
  description:
    "HERVIA centralise vos expéditions, automatise le suivi et offre à vos clients une expérience digne d'un transporteur premium.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [locale, timeZone] = await Promise.all([
    getLocale(),
    getViewerTimeZone(),
  ]);
  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} h-full antialiased`}
    >
      <head>
        {/* Pose le cookie `tz` (fuseau du navigateur) avant toute navigation. */}
        <script dangerouslySetInnerHTML={{ __html: TIMEZONE_COOKIE_SCRIPT }} />
        <noscript>
          <style>{`.reveal{opacity:1!important;transform:none!important;}`}</style>
        </noscript>
      </head>
      <body className="min-h-full flex flex-col">
        <ViewerTimeZoneProvider locale={locale} timeZone={timeZone}>
          {children}
        </ViewerTimeZoneProvider>
        <Toaster richColors />
      </body>
    </html>
  );
}
