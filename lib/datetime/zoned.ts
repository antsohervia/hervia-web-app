/**
 * Conversions heure murale ⇄ instant UTC pour un fuseau IANA donné, sans
 * dépendance externe (Intl uniquement). Isomorphe : utilisable côté serveur
 * et côté client.
 */

type Parts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsFormatters.set(timeZone, f);
  }
  return f;
}

/** Composantes date/heure de `date` vues dans `timeZone`. */
export function zonedParts(date: Date, timeZone: string): Parts {
  const out: Record<string, number> = {};
  for (const p of partsFormatter(timeZone).formatToParts(date)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour === 24 ? 0 : out.hour,
    minute: out.minute,
    second: out.second,
  };
}

/** Décalage (ms) de `timeZone` par rapport à UTC à l'instant `date`. */
function offsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Instant UTC correspondant à l'heure murale donnée dans `timeZone`.
 * `local` : "YYYY-MM-DD" ou "YYYY-MM-DDTHH:mm[:ss]".
 */
export function zonedWallTimeToUtc(local: string, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(
    local.trim(),
  );
  if (!m) return null;
  const guess = Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4] ?? 0),
    Number(m[5] ?? 0),
    Number(m[6] ?? 0),
  );
  if (Number.isNaN(guess)) return null;
  // Deux passes pour tomber juste autour des changements d'heure (DST).
  let ts = guess - offsetMs(new Date(guess), timeZone);
  ts = guess - offsetMs(new Date(ts), timeZone);
  return new Date(ts);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Valeur pour un <input type="date"> ("YYYY-MM-DD") dans `timeZone`. */
export function toZonedDateInput(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Valeur pour un <input type="datetime-local"> dans `timeZone`. */
export function toZonedDateTimeInput(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Début du jour `ymd` (00:00) dans `timeZone`, en ISO UTC. */
export function zonedDayStartUtc(ymd: string, timeZone: string): string | undefined {
  return zonedWallTimeToUtc(ymd, timeZone)?.toISOString();
}

/** Fin du jour `ymd` (23:59:59.999) dans `timeZone`, en ISO UTC. */
export function zonedDayEndUtc(ymd: string, timeZone: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return undefined;
  const next = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
  const start = zonedWallTimeToUtc(next.toISOString().slice(0, 10), timeZone);
  return start ? new Date(start.getTime() - 1).toISOString() : undefined;
}
