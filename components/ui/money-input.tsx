"use client";

import * as React from "react";
import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";

type Props = Omit<
  React.ComponentProps<"input">,
  "type" | "value" | "defaultValue" | "onChange" | "name"
> & {
  /** Nom du champ envoyé au serveur (valeur brute, ex. "12500.5"). */
  name: string;
  /** Code devise affiché en suffixe (ex. "EUR"). */
  currency: string;
  defaultValue?: number | null;
  /** Nombre maximum de décimales autorisées. */
  decimals?: number;
};

// Espace insécable fine : sépare les milliers sans risquer de passer à la ligne.
const GROUP_SEP = " ";

function decimalSeparator(locale: string): string {
  return (
    new Intl.NumberFormat(locale)
      .formatToParts(1.1)
      .find((p) => p.type === "decimal")?.value ?? ","
  );
}

/**
 * Nettoie la saisie : garde les chiffres et le premier séparateur décimal
 * ("," ou "."), limite les décimales. Renvoie la partie entière et la
 * partie décimale (null si aucun séparateur saisi).
 */
function parse(
  input: string,
  decimals: number,
): { int: string; dec: string | null } {
  let int = "";
  let dec: string | null = null;
  for (const ch of input) {
    if (ch >= "0" && ch <= "9") {
      if (dec === null) int += ch;
      else if (dec.length < decimals) dec += ch;
    } else if ((ch === "," || ch === ".") && dec === null && decimals > 0) {
      dec = "";
    }
  }
  // Pas de zéros superflus en tête ("007" → "7"), mais "0,5" reste valide.
  int = int.replace(/^0+(?=\d)/, "");
  if (dec !== null && int === "") int = "0";
  return { int, dec };
}

function format(
  { int, dec }: { int: string; dec: string | null },
  decSep: string,
): string {
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP_SEP);
  return dec === null ? grouped : `${grouped}${decSep}${dec}`;
}

function toRaw({ int, dec }: { int: string; dec: string | null }): string {
  if (int === "") return "";
  return dec ? `${int}.${dec}` : int;
}

/** Nombre de caractères significatifs (chiffres, séparateur décimal). */
function significantCount(s: string): number {
  let n = 0;
  for (const ch of s) if (/[\d.,]/.test(ch)) n++;
  return n;
}

export function MoneyInput({
  name,
  currency,
  defaultValue,
  decimals = 2,
  className,
  ...props
}: Props) {
  const locale = useLocale();
  const decSep = React.useMemo(() => decimalSeparator(locale), [locale]);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const caretRef = React.useRef<number | null>(null);

  const [parts, setParts] = React.useState(() =>
    parse(defaultValue != null ? String(defaultValue) : "", decimals),
  );
  const display = format(parts, decSep);

  // Replace le curseur après reformatage (l'ajout d'espaces le décale).
  React.useLayoutEffect(() => {
    const el = inputRef.current;
    const target = caretRef.current;
    if (!el || target == null || document.activeElement !== el) return;
    caretRef.current = null;
    let pos = 0;
    let seen = 0;
    while (pos < display.length && seen < target) {
      if (/[\d.,]/.test(display[pos])) seen++;
      pos++;
    }
    el.setSelectionRange(pos, pos);
  }, [display]);

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        data-slot="input"
        value={display}
        onChange={(e) => {
          const el = e.currentTarget;
          const caret = el.selectionStart ?? el.value.length;
          caretRef.current = significantCount(el.value.slice(0, caret));
          setParts(parse(el.value, decimals));
        }}
        className={cn(
          "h-11 sm:h-9 w-full min-w-0 rounded-md border border-input bg-transparent pl-3 pr-14 py-1 text-base text-right tabular-nums shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30",
          "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
          className,
        )}
        {...props}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
      >
        {currency}
      </span>
      <input type="hidden" name={name} value={toRaw(parts)} />
    </div>
  );
}
