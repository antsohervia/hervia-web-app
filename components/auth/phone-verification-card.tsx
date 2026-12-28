"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPhoneDisplay } from "@/lib/sms/phone";

type State = {
  error?: string;
  sent?: boolean;
  phone?: string;
  ok?: boolean;
};

type Action = (prev: State | undefined, formData: FormData) => Promise<State>;

/**
 * Rattachement d'un numéro vérifié au compte, en deux étapes.
 * Partagé entre les réglages de l'espace admin et ceux de l'espace client.
 *
 * Distinct du champ « téléphone » du profil, qui est purement décoratif : seul
 * le numéro vérifié ici permet ensuite de se connecter par code (WhatsApp ou
 * SMS).
 */
export function PhoneVerificationCard({
  subdomain,
  currentPhone,
  requestAction,
  confirmAction,
}: {
  subdomain: string;
  /** Numéro déjà vérifié (`auth.users.phone`), en E.164, ou null. */
  currentPhone: string | null;
  requestAction: Action;
  confirmAction: Action;
}) {
  const [requestState, submitRequest, requestPending] = useActionState(
    requestAction,
    {} as State,
  );
  const [confirmState, submitConfirm, confirmPending] = useActionState(
    confirmAction,
    {} as State,
  );

  // Permet de rouvrir le formulaire pour changer un numéro déjà vérifié.
  const [editing, setEditing] = useState(false);

  const pendingPhone = requestState?.phone;
  const awaitingCode = Boolean(requestState?.sent && pendingPhone);

  // Une vérification réussie referme le formulaire. On ajuste l'état pendant
  // le rendu (et non dans un effet) pour éviter un rendu en cascade.
  const [confirmedPhone, setConfirmedPhone] = useState<string | null>(null);
  if (confirmState?.ok && confirmState.phone !== confirmedPhone) {
    setConfirmedPhone(confirmState.phone ?? null);
    setEditing(false);
  }

  useEffect(() => {
    if (confirmState?.ok) toast.success("Numéro vérifié");
  }, [confirmState?.ok]);

  const verified = confirmState?.ok ? confirmState.phone : currentPhone;

  // Vue par défaut : un numéro est déjà vérifié et on ne le modifie pas.
  if (verified && !editing && !awaitingCode) {
    return (
      <div className="space-y-3">
        <div className="space-y-1">
          <p className="text-sm font-medium">{formatPhoneDisplay(verified)}</p>
          <p className="text-xs text-muted-foreground">
            Ce numéro vous permet de vous connecter avec un code reçu par
            WhatsApp ou SMS.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => setEditing(true)}
          className="h-11 w-full sm:h-9 sm:w-auto"
        >
          Modifier le numéro
        </Button>
      </div>
    );
  }

  // Étape 2 : saisie du code reçu.
  if (awaitingCode) {
    return (
      <form action={submitConfirm} className="space-y-4">
        <input type="hidden" name="subdomain" value={subdomain} />
        <input type="hidden" name="phone" value={pendingPhone} />

        <Alert>
          <AlertDescription>
            Un code à 6 chiffres a été envoyé au{" "}
            {formatPhoneDisplay(pendingPhone!)}.
          </AlertDescription>
        </Alert>

        {confirmState?.error ? (
          <Alert variant="destructive">
            <AlertDescription>{confirmState.error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="phone-code">Code de vérification</Label>
          <Input
            id="phone-code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="123456"
            required
            className="h-11 text-center text-lg tracking-[0.4em] sm:h-9"
          />
        </div>

        <Button
          type="submit"
          disabled={confirmPending}
          className="h-11 w-full sm:h-9 sm:w-auto"
        >
          {confirmPending ? "Vérification…" : "Vérifier"}
        </Button>
      </form>
    );
  }

  // Étape 1 : saisie du numéro.
  return (
    <form action={submitRequest} className="space-y-4">
      <input type="hidden" name="subdomain" value={subdomain} />

      {requestState?.error ? (
        <Alert variant="destructive">
          <AlertDescription>{requestState.error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="verify-phone">Numéro de téléphone</Label>
        <Input
          id="verify-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="034 00 000 00"
          defaultValue={verified ?? ""}
          required
          className="h-11 text-base sm:h-9 sm:text-sm"
        />
        <p className="text-xs text-muted-foreground">
          Nous enverrons un code par WhatsApp ou SMS pour confirmer ce numéro.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          type="submit"
          disabled={requestPending}
          className="h-11 w-full sm:h-9 sm:w-auto"
        >
          {requestPending ? "Envoi…" : "Envoyer le code"}
        </Button>
        {verified ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setEditing(false)}
            className="h-11 w-full sm:h-9 sm:w-auto"
          >
            Annuler
          </Button>
        ) : null}
      </div>
    </form>
  );
}
