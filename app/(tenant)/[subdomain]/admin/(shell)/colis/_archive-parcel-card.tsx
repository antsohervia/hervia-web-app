"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Archive, Lock } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ArchiveParcelState } from "@/lib/validations/parcel";
import { archiveParcelAction } from "./_actions";
import { useDateFormatter } from "@/components/datetime/viewer-timezone";
import { DATE_SHORT } from "@/lib/datetime/format";

type Props = {
  subdomain: string;
  parcelId: string;
  parcelReference: string;
  isFinal: boolean;
  archivedAt: string | null;
  canManage: boolean;
};

const FORM_ID = "archive-parcel-form";

export function ArchiveParcelCard({
  subdomain,
  parcelId,
  parcelReference,
  isFinal,
  archivedAt,
  canManage,
}: Props) {
  const [state, action, pending] = useActionState<
    ArchiveParcelState,
    FormData
  >(archiveParcelAction, {});
  const dates = useDateFormatter();

  useEffect(() => {
    if (state?.ok) toast.success("Colis archivé");
    if (state?.errors?._form?.[0]) toast.error(state.errors._form[0]);
  }, [state]);

  if (archivedAt) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="size-4" aria-hidden />
            Colis archivé
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Archivé le {dates.instant(archivedAt, DATE_SHORT)}. Ce colis n&apos;est
            plus traitable : il est consultable en lecture seule, historique
            compris.
          </p>
        </CardHeader>
      </Card>
    );
  }

  const hint = !canManage
    ? "Seul un administrateur peut archiver un colis."
    : isFinal
      ? "L'archivage est définitif : le colis ne sera plus modifiable, mais il reste consultable avec son historique."
      : "Seuls les colis en statut final (ex. Livré, Annulé) peuvent être archivés.";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Archiver le colis</CardTitle>
        <p className="text-xs text-muted-foreground mt-1">{hint}</p>
      </CardHeader>
      <CardContent>
        <form id={FORM_ID} action={action}>
          <input type="hidden" name="subdomain" value={subdomain} />
          <input type="hidden" name="parcelId" value={parcelId} />
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto min-h-11 sm:min-h-9"
                disabled={!canManage || !isFinal || pending}
              >
                <Archive className="size-4 mr-1" />
                Archiver
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Archiver ce colis ?</AlertDialogTitle>
                <AlertDialogDescription>
                  Le colis{" "}
                  <span className="font-mono font-medium">
                    {parcelReference}
                  </span>{" "}
                  ne sera plus traitable : ni modification, ni changement de
                  statut. Il reste consultable avec son historique. Cette
                  action est définitive.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annuler</AlertDialogCancel>
                <AlertDialogAction
                  type="submit"
                  form={FORM_ID}
                  disabled={pending}
                >
                  {pending ? "..." : "Archiver définitivement"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </form>
      </CardContent>
    </Card>
  );
}
