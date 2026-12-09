"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type {
  CountryOption,
  CurrencyOption,
  ReferenceLocale,
} from "@/lib/reference/geo";

type Status = "loading" | "ready" | "error";

function useReferenceList<T>(
  resource: "countries" | "currencies",
  locale: ReferenceLocale,
) {
  const [items, setItems] = useState<T[]>([]);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/reference/${resource}?locale=${locale}`, {
      signal: ctrl.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<{ data: T[] }>;
      })
      .then((json) => {
        setItems(json.data);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name === "AbortError") return;
        setStatus("error");
      });
    return () => ctrl.abort();
  }, [resource, locale]);

  return { items, status };
}

const SELECT_CLASS =
  "flex h-11 sm:h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base sm:text-sm shadow-sm disabled:cursor-not-allowed disabled:opacity-50";

type BaseProps = {
  id?: string;
  name: string;
  defaultValue: string;
  locale?: ReferenceLocale;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  /** Libellé de l'option affichée pendant le chargement / en cas d'erreur. */
  loadingLabel?: string;
};

/**
 * Tant que la liste n'est pas chargée, la valeur courante reste l'unique
 * option : le formulaire reste soumettable et n'écrase rien.
 */
export function CountrySelect({
  id,
  name,
  defaultValue,
  locale = "fr",
  disabled,
  required,
  className,
  loadingLabel,
}: BaseProps) {
  const { items, status } = useReferenceList<CountryOption>(
    "countries",
    locale,
  );

  if (status !== "ready") {
    return (
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        disabled={disabled}
        required={required}
        aria-busy={status === "loading"}
        className={cn(SELECT_CLASS, className)}
      >
        <option value={defaultValue}>
          {defaultValue}
          {loadingLabel ? ` — ${loadingLabel}` : ""}
        </option>
      </select>
    );
  }

  return (
    <select
      key="ready"
      id={id}
      name={name}
      defaultValue={defaultValue}
      disabled={disabled}
      required={required}
      className={cn(SELECT_CLASS, className)}
    >
      {items.some((c) => c.code === defaultValue) ? null : (
        <option value={defaultValue}>{defaultValue}</option>
      )}
      {items.map((c) => (
        <option key={c.code} value={c.code}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

export function CurrencySelect({
  id,
  name,
  defaultValue,
  locale = "fr",
  disabled,
  required,
  className,
  loadingLabel,
}: BaseProps) {
  const { items, status } = useReferenceList<CurrencyOption>(
    "currencies",
    locale,
  );

  if (status !== "ready") {
    return (
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        disabled={disabled}
        required={required}
        aria-busy={status === "loading"}
        className={cn(SELECT_CLASS, className)}
      >
        <option value={defaultValue}>
          {defaultValue}
          {loadingLabel ? ` — ${loadingLabel}` : ""}
        </option>
      </select>
    );
  }

  return (
    <select
      key="ready"
      id={id}
      name={name}
      defaultValue={defaultValue}
      disabled={disabled}
      required={required}
      className={cn(SELECT_CLASS, className)}
    >
      {items.some((c) => c.code === defaultValue) ? null : (
        <option value={defaultValue}>{defaultValue}</option>
      )}
      {items.map((c) => (
        <option key={c.code} value={c.code}>
          {c.code} — {c.name}
          {c.symbol && c.symbol !== c.code ? ` (${c.symbol})` : ""}
        </option>
      ))}
    </select>
  );
}
