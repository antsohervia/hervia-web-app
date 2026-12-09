"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  PARCEL_STATUS_TYPES,
  PARCEL_STATUS_TYPE_LABELS,
  type StatusFormState,
} from "@/lib/validations/parcel-status";
import type { ParcelStatus } from "@/lib/parcels/repo";
import { createStatusAction, updateStatusAction } from "./_actions";

type Props =
  | {
      subdomain: string;
      mode: "create";
      onDone: () => void;
      status?: undefined;
    }
  | {
      subdomain: string;
      mode: "edit";
      status: ParcelStatus;
      onDone: () => void;
    };

export function StatusForm(props: Props) {
  const { subdomain, mode, onDone } = props;
  const t = useTranslations("statuses");
  const tCommon = useTranslations("common");
  const action = mode === "create" ? createStatusAction : updateStatusAction;
  const [state, formAction, pending] = useActionState<
    StatusFormState,
    FormData
  >(action, {});

  const initial = mode === "edit" ? props.status : null;
  const [color, setColor] = useState(initial?.color ?? "#6B7280");
  const isSystem = (initial?.system_code ?? null) != null;

  useEffect(() => {
    if (state?.ok) {
      toast.success(mode === "create" ? t("created") : t("updated"));
      onDone();
    }
    if (state?.errors?._form?.[0]) toast.error(state.errors._form[0]);
  }, [state, onDone, mode, t]);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="subdomain" value={subdomain} />
      {initial ? <input type="hidden" name="id" value={initial.id} /> : null}

      {state?.errors?._form?.[0] ? (
        <Alert variant="destructive">
          <AlertDescription>{state.errors._form[0]}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="label">
          {t("form.label")} <span className="text-destructive">{tCommon("required")}</span>
        </Label>
        <Input
          id="label"
          name="label"
          defaultValue={initial?.label ?? ""}
          maxLength={60}
          required
        />
        {state?.errors?.label?.[0] ? (
          <p className="text-xs text-destructive">{state.errors.label[0]}</p>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="type">
            {t("form.type")} <span className="text-destructive">{tCommon("required")}</span>
          </Label>
          <select
            id="type"
            name="type"
            defaultValue={initial?.type ?? "intermediate"}
            required
            disabled={isSystem}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm disabled:opacity-60"
          >
            {PARCEL_STATUS_TYPES.map((type) => (
              <option key={type} value={type}>
                {PARCEL_STATUS_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
          {isSystem ? (
            // Un <select disabled> n'est pas soumis : on renvoie la valeur.
            <input type="hidden" name="type" value={initial?.type} />
          ) : null}
          {isSystem ? (
            <p className="text-xs text-muted-foreground">
              {t("form.systemStatus")}
            </p>
          ) : null}
          {state?.errors?.type?.[0] ? (
            <p className="text-xs text-destructive">{state.errors.type[0]}</p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="color">
            {t("form.color")} <span className="text-destructive">{tCommon("required")}</span>
          </Label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value.toUpperCase())}
              className="h-9 w-12 rounded-md border cursor-pointer"
              aria-label={t("form.colorPicker")}
            />
            <Input
              id="color"
              name="color"
              value={color}
              onChange={(e) => setColor(e.target.value.toUpperCase())}
              className="font-mono"
              required
            />
          </div>
          {state?.errors?.color?.[0] ? (
            <p className="text-xs text-destructive">{state.errors.color[0]}</p>
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">{t("form.description")}</Label>
        <Textarea
          id="description"
          name="description"
          defaultValue={initial?.description ?? ""}
          maxLength={200}
          rows={2}
        />
        <p className="text-xs text-muted-foreground">
          {t("form.descriptionNote")}
        </p>
      </div>

      <div className="rounded-md border p-3 bg-muted/30">
        <p className="text-xs text-muted-foreground mb-2">{t("form.preview")}</p>
        <span
          className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium"
          style={{ background: color, color: "#fff" }}
        >
          {initial?.label ?? t("newStatus")}
        </span>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? tCommon("saving") : tCommon("save")}
        </Button>
      </div>
    </form>
  );
}
