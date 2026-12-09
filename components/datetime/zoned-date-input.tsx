"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  toZonedDateInput,
  toZonedDateTimeInput,
  zonedWallTimeToUtc,
} from "@/lib/datetime/zoned";
import { useViewerTimeZone } from "./viewer-timezone";

type Props = Omit<
  React.ComponentProps<typeof Input>,
  "type" | "name" | "value" | "defaultValue" | "onChange"
> & {
  /** Nom du champ envoyé au serveur : contient l'instant en ISO UTC. */
  name: string;
  type: "date" | "datetime-local";
  /** Instant initial (ISO UTC). */
  defaultValue?: string | null;
  /** Pré-remplit avec maintenant si `defaultValue` est vide. */
  defaultNow?: boolean;
};

/**
 * Champ date / date-heure saisi dans le fuseau du navigateur de l'utilisateur.
 * Le serveur reçoit, sous `name`, l'instant correspondant en ISO UTC — il n'a
 * donc jamais à interpréter une heure « locale » sans fuseau.
 */
export function ZonedDateInput({
  name,
  type,
  defaultValue,
  defaultNow,
  ...inputProps
}: Props) {
  const timeZone = useViewerTimeZone();
  const toLocal = type === "date" ? toZonedDateInput : toZonedDateTimeInput;

  const [local, setLocal] = useState(() => {
    if (!timeZone) return "";
    const initial = defaultValue
      ? new Date(defaultValue)
      : defaultNow
        ? new Date()
        : null;
    return initial && !Number.isNaN(initial.getTime())
      ? toLocal(initial, timeZone)
      : "";
  });

  const iso = useMemo(() => {
    if (!local || !timeZone) return "";
    return zonedWallTimeToUtc(local, timeZone)?.toISOString() ?? "";
  }, [local, timeZone]);

  return (
    <>
      <Input
        {...inputProps}
        type={type}
        value={local}
        onChange={(e) => setLocal(e.target.value)}
      />
      <input type="hidden" name={name} value={iso} />
    </>
  );
}
