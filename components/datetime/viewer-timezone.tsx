"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  detectBrowserTimeZone,
  writeTimeZoneCookie,
} from "@/lib/datetime/config";
import { makeDateFormatter, type DateFormatter } from "@/lib/datetime/format";

type Ctx = { locale: string; timeZone: string | null };

const ViewerTimeZoneContext = createContext<Ctx>({
  locale: "fr",
  timeZone: null,
});

// Un seul refresh par chargement de page, même si le cookie ne peut pas être
// écrit (cookies bloqués) : évite toute boucle.
let refreshed = false;

/**
 * Fournit aux composants clients le fuseau du lecteur tel que le serveur l'a
 * lu dans le cookie `tz`. Si le navigateur est dans un autre fuseau (cookie
 * absent, effacé, utilisateur en voyage) : réécrit le cookie et rafraîchit
 * une fois pour que le serveur re-rende les dates dans le bon fuseau.
 */
export function ViewerTimeZoneProvider({
  locale,
  timeZone,
  children,
}: Ctx & { children: React.ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    const detected = detectBrowserTimeZone();
    if (!detected || detected === timeZone || refreshed) return;
    writeTimeZoneCookie(detected);
    refreshed = true;
    router.refresh();
  }, [timeZone, router]);

  const value = useMemo(() => ({ locale, timeZone }), [locale, timeZone]);
  return (
    <ViewerTimeZoneContext.Provider value={value}>
      {children}
    </ViewerTimeZoneContext.Provider>
  );
}

/** Fuseau du lecteur (`null` tant qu'inconnu). */
export function useViewerTimeZone(): string | null {
  return useContext(ViewerTimeZoneContext).timeZone;
}

/** Formateur de dates pour les Client Components. */
export function useDateFormatter(): DateFormatter {
  const { locale, timeZone } = useContext(ViewerTimeZoneContext);
  return useMemo(() => makeDateFormatter(locale, timeZone), [locale, timeZone]);
}
