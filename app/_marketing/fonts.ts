import { Archivo, JetBrains_Mono } from "next/font/google";

/**
 * Polices de la landing et des pages légales. Archivo est chargé avec son axe
 * de chasse (`wdth`) : les titres sont composés en version élargie
 * (`.mk-display`, `.mk-headline` dans globals.css).
 */
export const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin", "latin-ext"],
  axes: ["wdth"],
  display: "swap",
});

/** Réservée aux numéros de suivi, qui sont de vrais codes. */
export const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["500"],
  display: "swap",
});

export const marketingFontClasses = `${archivo.variable} ${jetbrainsMono.variable}`;
