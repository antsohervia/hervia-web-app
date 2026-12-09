"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import type { UpdateParcelMeasuresState } from "@/lib/validations/parcel";
import { updateParcelMeasuresAction } from "./_actions";

type Props = {
  subdomain: string;
  parcelId: string;
  currency: string;
  initial: {
    weight_kg: number | null;
    volume_m3: number | null;
    estimated_price: number | null;
  };
};

/**
 * Saisie directe du poids, du volume et de l'estimation de prix depuis la
 * fiche colis (toujours visible, sans passer par « Modifier »).
 */
export function ParcelMeasuresCard({
  subdomain,
  parcelId,
  currency,
  initial,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<UpdateParcelMeasuresState["errors"]>();

  function handleSubmit(formData: FormData) {
    formData.append("subdomain", subdomain);
    formData.append("parcelId", parcelId);
    setErrors(undefined);
    startTransition(async () => {
      const res = await updateParcelMeasuresAction(undefined, formData);
      if (res?.ok) {
        toast.success("Mesures enregistrées");
      } else {
        setErrors(res?.errors);
        toast.error(res?.errors?._form?.[0] ?? "Échec de l'enregistrement");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Poids, volume et estimation</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={handleSubmit} className="space-y-4">
          {errors?._form?.[0] ? (
            <Alert variant="destructive">
              <AlertDescription>{errors._form[0]}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="measures-weightKg">Poids (kg)</Label>
              <Input
                id="measures-weightKg"
                name="weightKg"
                type="number"
                inputMode="decimal"
                step="0.001"
                min="0"
                placeholder="0"
                defaultValue={initial.weight_kg ?? ""}
                aria-invalid={errors?.weightKg ? true : undefined}
                className="h-11 sm:h-9"
              />
              {errors?.weightKg?.[0] ? (
                <p className="text-xs text-destructive">{errors.weightKg[0]}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="measures-volumeM3">Volume (m³)</Label>
              <Input
                id="measures-volumeM3"
                name="volumeM3"
                type="number"
                inputMode="decimal"
                step="0.001"
                min="0"
                placeholder="0"
                defaultValue={initial.volume_m3 ?? ""}
                aria-invalid={errors?.volumeM3 ? true : undefined}
                className="h-11 sm:h-9"
              />
              {errors?.volumeM3?.[0] ? (
                <p className="text-xs text-destructive">{errors.volumeM3[0]}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="measures-estimatedPrice">Estimation de prix</Label>
              <MoneyInput
                id="measures-estimatedPrice"
                name="estimatedPrice"
                currency={currency}
                placeholder="0"
                defaultValue={initial.estimated_price}
                aria-invalid={errors?.estimatedPrice ? true : undefined}
              />
              {errors?.estimatedPrice?.[0] ? (
                <p className="text-xs text-destructive">
                  {errors.estimatedPrice[0]}
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Indicatif, non contractuel.
              </p>
            </div>
          </div>

          <div className="flex sm:justify-end">
            <Button
              type="submit"
              disabled={pending}
              className="w-full sm:w-auto h-11 sm:h-9"
            >
              {pending ? "Enregistrement..." : "Enregistrer"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
