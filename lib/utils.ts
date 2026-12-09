import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Code technique interne (jamais saisi ni affiché) dérivé d'un libellé :
 * minuscules ASCII + underscores. Retombe sur `fallback` si le libellé ne
 * contient aucun caractère latin (ex. libellé en chinois).
 */
export function codeFromLabel(label: string, fallback: string): string {
  const slug = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return slug.length >= 2 ? slug : fallback;
}

/** Suffixe `base` (`_2`, `_3`…) jusqu'à obtenir un code absent de `taken`. */
export function uniqueCode(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  let code = base;
  for (let i = 2; set.has(code); i++) code = `${base}_${i}`;
  return code;
}
