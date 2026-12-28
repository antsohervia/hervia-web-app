"use client";

import { useActionState, useEffect } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ResetPasswordState } from "@/lib/validations/auth";
import { resetPasswordAction } from "./_actions";

export function ResetPasswordForm({
  subdomain,
  mode = "reset",
}: {
  subdomain: string;
  /**
   * `create` : premier mot de passe d'un membre entré par code. Il peut s'en
   * passer et continuer à se connecter par code.
   */
  mode?: "reset" | "create";
}) {
  const [state, action, pending] = useActionState<
    ResetPasswordState,
    FormData
  >(resetPasswordAction, {});

  useEffect(() => {
    if (state?.redirectTo) {
      window.location.href = state.redirectTo;
    }
  }, [state?.redirectTo]);

  return (
    <form
      action={action}
      className="rounded-lg border bg-card p-6 shadow-sm space-y-4"
    >
      <input type="hidden" name="subdomain" value={subdomain} />

      {state?.errors?._form?.[0] ? (
        <Alert variant="destructive">
          <AlertDescription>{state.errors._form[0]}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="password">
          Nouveau mot de passe <span className="text-destructive">*</span>
        </Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          className="h-11"
          required
          minLength={10}
        />
        <p className="text-xs text-muted-foreground">10 caractères minimum.</p>
        {state?.errors?.password?.[0] ? (
          <p className="text-xs text-destructive">
            {state.errors.password[0]}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirm">
          Confirmer le mot de passe <span className="text-destructive">*</span>
        </Label>
        <Input
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          className="h-11"
          required
          minLength={10}
        />
        {state?.errors?.confirm?.[0] ? (
          <p className="text-xs text-destructive">
            {state.errors.confirm[0]}
          </p>
        ) : null}
      </div>

      <Button type="submit" disabled={pending} className="h-11 w-full">
        {pending
          ? "Enregistrement…"
          : mode === "create"
            ? "Créer mon mot de passe"
            : "Définir le nouveau mot de passe"}
      </Button>

      {mode === "create" ? (
        // La session est déjà ouverte : hard-navigation, comme après la
        // soumission, pour respecter le rewrite de subdomain du proxy.
        <Button
          type="button"
          variant="ghost"
          className="h-11 w-full text-sm text-muted-foreground"
          onClick={() => {
            window.location.href = "/admin";
          }}
        >
          Plus tard — je me connecterai par code
        </Button>
      ) : null}
    </form>
  );
}
