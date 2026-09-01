"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { formatPhoneDisplay } from "@/lib/sms/phone";
import {
  clientPhoneSignupAction,
  clientPhoneActivateAction,
} from "./_actions";
import type {
  ClientPhoneSignupState,
  ClientPhoneActivateState,
} from "@/lib/validations/client-auth";

/**
 * Inscription par numéro de téléphone, en deux étapes :
 * identité + numéro → code reçu par SMS et choix du mot de passe.
 *
 * Le mot de passe n'est demandé qu'à la seconde étape, une fois la possession
 * du numéro prouvée. Si le numéro appartient déjà à un compte de la
 * plateforme (`existing`), c'est le mot de passe EXISTANT qui est demandé,
 * pour rattacher ce compte à l'espace du transitaire.
 *
 * L'email est facultatif ici : sans lui le client ne reçoit pas les
 * notifications par email et ne peut pas utiliser « mot de passe oublié »,
 * ce que le formulaire indique explicitement.
 */
export function ClientPhoneSignupForm({
  subdomain,
  tenantName,
}: {
  subdomain: string;
  tenantName: string;
}) {
  const [state, action, pending] = useActionState<
    ClientPhoneSignupState,
    FormData
  >(clientPhoneSignupAction, {});

  const [confirmState, confirmAction, confirmPending] = useActionState<
    ClientPhoneActivateState,
    FormData
  >(clientPhoneActivateAction, {});

  const codeRef = useRef<HTMLInputElement>(null);
  const awaitingCode = Boolean(state?.sent && state.phone);

  useEffect(() => {
    if (confirmState?.redirectTo) {
      window.location.href = confirmState.redirectTo;
    }
  }, [confirmState?.redirectTo]);

  useEffect(() => {
    if (awaitingCode) codeRef.current?.focus();
  }, [awaitingCode]);

  // Étape 2 — code reçu et définition du mot de passe
  if (awaitingCode) {
    const existing = Boolean(state.existing);
    return (
      <form action={confirmAction} className="space-y-4">
        <input type="hidden" name="subdomain" value={subdomain} />
        <input type="hidden" name="phone" value={state.phone} />
        <input type="hidden" name="existing" value={existing ? "1" : "0"} />
        {/* Reportés de l'étape 1 : ils alimentent la fiche client si elle
            n'a pas pu être créée à ce moment-là. */}
        <input
          type="hidden"
          name="fullName"
          value={state.profile?.fullName ?? ""}
        />
        <input type="hidden" name="email" value={state.profile?.email ?? ""} />

        <Alert>
          <AlertDescription>
            Un code à 6 chiffres a été envoyé au{" "}
            {formatPhoneDisplay(state.phone!)}.{" "}
            {existing
              ? "Ce numéro est déjà associé à un compte : saisissez le code et le mot de passe de ce compte pour le rattacher à cet espace."
              : "Saisissez-le puis choisissez votre mot de passe."}
          </AlertDescription>
        </Alert>

        {confirmState?.errors?._form?.[0] ? (
          <Alert variant="destructive">
            <AlertDescription>{confirmState.errors._form[0]}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="signup-code">Code de confirmation</Label>
          <Input
            ref={codeRef}
            id="signup-code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="123456"
            required
            className="h-11 text-center text-lg tracking-[0.4em]"
          />
          {confirmState?.errors?.code?.[0] ? (
            <p className="text-xs text-destructive">
              {confirmState.errors.code[0]}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="signup-password">
            {existing
              ? "Mot de passe de votre compte"
              : "Choisissez un mot de passe"}
          </Label>
          <Input
            id="signup-password"
            name="password"
            type="password"
            autoComplete={existing ? "current-password" : "new-password"}
            className="h-11"
            required
          />
          {confirmState?.errors?.password?.[0] ? (
            <p className="text-xs text-destructive">
              {confirmState.errors.password[0]}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="signup-confirm">Confirmer le mot de passe</Label>
          <Input
            id="signup-confirm"
            name="confirm"
            type="password"
            autoComplete={existing ? "current-password" : "new-password"}
            className="h-11"
            required
          />
          {confirmState?.errors?.confirm?.[0] ? (
            <p className="text-xs text-destructive">
              {confirmState.errors.confirm[0]}
            </p>
          ) : null}
        </div>

        <Button type="submit" disabled={confirmPending} className="h-11 w-full">
          {confirmPending ? "Vérification…" : "Créer mon compte"}
        </Button>
      </form>
    );
  }

  // Étape 1 — formulaire d'inscription
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="subdomain" value={subdomain} />

      {state?.errors?._form?.[0] ? (
        <Alert variant="destructive">
          <AlertDescription>{state.errors._form[0]}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="p-fullName">
          Nom complet <span className="text-destructive">*</span>
        </Label>
        <Input
          id="p-fullName"
          name="fullName"
          type="text"
          autoComplete="name"
          className="h-11"
          required
        />
        {state?.errors?.fullName?.[0] ? (
          <p className="text-xs text-destructive">{state.errors.fullName[0]}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="p-phone">
          Numéro de téléphone <span className="text-destructive">*</span>
        </Label>
        <Input
          id="p-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="034 00 000 00"
          className="h-11"
          required
        />
        {state?.errors?.phone?.[0] ? (
          <p className="text-xs text-destructive">{state.errors.phone[0]}</p>
        ) : null}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          Vous êtes <span className="text-destructive">*</span>
        </legend>
        <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="role" value="importer" defaultChecked />
            Importateur
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="role" value="exporter" />
            Exportateur
          </label>
        </div>
        {state?.errors?.role?.[0] ? (
          <p className="text-xs text-destructive">{state.errors.role[0]}</p>
        ) : null}
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="p-email">Email (facultatif)</Label>
        <Input
          id="p-email"
          name="email"
          type="email"
          autoComplete="email"
          className="h-11"
        />
        <p className="text-xs text-muted-foreground">
          Sans email, vous ne recevrez pas les notifications de suivi et vous ne
          pourrez pas réinitialiser votre mot de passe vous-même.
        </p>
        {state?.errors?.email?.[0] ? (
          <p className="text-xs text-destructive">{state.errors.email[0]}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="p-company">Société (facultatif)</Label>
        <Input id="p-company" name="company" type="text" className="h-11" />
      </div>

      <div className="flex items-start gap-2">
        <Checkbox id="p-cgu" name="cgu" required />
        <Label htmlFor="p-cgu" className="text-sm font-normal leading-snug">
          J&apos;accepte les conditions générales d&apos;utilisation de{" "}
          {tenantName}.
        </Label>
      </div>
      {state?.errors?.cgu?.[0] ? (
        <p className="text-xs text-destructive">{state.errors.cgu[0]}</p>
      ) : null}

      <Button type="submit" disabled={pending} className="h-11 w-full">
        {pending ? "Envoi…" : "Recevoir le code"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Déjà un compte ?{" "}
        <Link
          href="/login"
          className="text-foreground underline-offset-4 hover:underline"
        >
          Se connecter
        </Link>
      </p>
    </form>
  );
}
