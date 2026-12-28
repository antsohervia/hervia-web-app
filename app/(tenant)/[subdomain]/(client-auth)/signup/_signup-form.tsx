"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { formatPhoneDisplay } from "@/lib/sms/phone";
import { parseLoginIdentifier } from "@/lib/validations/login-identifier";
import {
  clientSignupAction,
  clientSignupVerifyPhoneAction,
  clientSignupResendAction,
} from "./_actions";
import type {
  ClientSignupState,
  ClientSignupVerifyPhoneState,
  ClientSignupResendState,
} from "@/lib/validations/client-auth";

/** Délai avant de pouvoir redemander un code ou un lien (quota Supabase). */
const RESEND_COOLDOWN_SECONDS = 60;

type Draft = { fullName: string; identifier: string; company: string };

/**
 * Inscription du client final : nom, « téléphone ou email », mot de passe,
 * société facultative.
 *
 * Selon l'identifiant saisi, le formulaire enchaîne sur :
 * - la saisie du code reçu par WhatsApp ou SMS (numéro) ;
 * - un écran « vérifiez votre boîte mail » (email), le compte s'activant au
 *   clic sur le lien de confirmation.
 */
export function ClientSignupForm({
  subdomain,
  tenantName,
}: {
  subdomain: string;
  tenantName: string;
}) {
  // Saisie conservée entre deux soumissions : React réinitialise le formulaire
  // après l'action, les champs reprennent ces valeurs par défaut. Le mot de
  // passe est gardé à part pour l'étape du code, jamais réaffiché.
  const [draft, setDraft] = useState<Draft>({
    fullName: "",
    identifier: "",
    company: "",
  });
  const [password, setPassword] = useState("");
  const [identifierInput, setIdentifierInput] = useState("");

  const [state, action, pending] = useActionState<ClientSignupState, FormData>(
    async (prev, formData) => {
      setDraft({
        fullName: String(formData.get("fullName") ?? ""),
        identifier: String(formData.get("identifier") ?? ""),
        company: String(formData.get("company") ?? ""),
      });
      setPassword(String(formData.get("password") ?? ""));
      return clientSignupAction(prev, formData);
    },
    {},
  );

  useEffect(() => {
    if (state?.redirectTo) window.location.href = state.redirectTo;
  }, [state?.redirectTo]);

  if (state?.codeSent && state.profile) {
    return (
      <PhoneCodeStep
        subdomain={subdomain}
        phone={state.codeSent.phone}
        existing={state.codeSent.existing}
        password={password}
        profile={state.profile}
      />
    );
  }

  if (state?.linkSent) {
    return <EmailSentStep subdomain={subdomain} email={state.linkSent.email} />;
  }

  const kind = parseLoginIdentifier(identifierInput || draft.identifier)?.kind;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="subdomain" value={subdomain} />

      {state?.errors?._form?.[0] ? (
        <Alert variant="destructive">
          <AlertDescription>{state.errors._form[0]}</AlertDescription>
        </Alert>
      ) : null}

      <Field
        id="fullName"
        label="Nom complet"
        required
        error={state?.errors?.fullName?.[0]}
      >
        <Input
          id="fullName"
          name="fullName"
          type="text"
          autoComplete="name"
          defaultValue={draft.fullName}
          className="h-11"
          required
        />
      </Field>

      <Field
        id="identifier"
        label="Téléphone ou email"
        required
        error={state?.errors?.identifier?.[0]}
        hint={
          kind === "email"
            ? "Un lien de confirmation vous sera envoyé par email."
            : kind === "phone"
              ? "Un code de confirmation vous sera envoyé par WhatsApp ou SMS."
              : "Numéro : code par WhatsApp ou SMS. Email : lien de confirmation."
        }
      >
        <Input
          id="identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="034 00 000 00 ou vous@exemple.com"
          defaultValue={draft.identifier}
          onChange={(e) => setIdentifierInput(e.target.value)}
          className="h-11"
          required
        />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          id="password"
          label="Mot de passe"
          required
          error={state?.errors?.password?.[0]}
          hint="8 caractères min. dont 1 chiffre et 1 lettre."
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            className="h-11"
            required
          />
        </Field>
        <Field
          id="confirm"
          label="Confirmation"
          required
          error={state?.errors?.confirm?.[0]}
        >
          <Input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            minLength={8}
            className="h-11"
            required
          />
        </Field>
      </div>

      <Field
        id="company"
        label="Société (facultatif)"
        error={state?.errors?.company?.[0]}
      >
        <Input
          id="company"
          name="company"
          type="text"
          autoComplete="organization"
          defaultValue={draft.company}
          className="h-11"
        />
      </Field>

      <div className="flex items-start gap-2">
        <Checkbox id="cgu" name="cgu" required className="mt-0.5" />
        <Label htmlFor="cgu" className="text-sm font-normal leading-snug">
          J&apos;accepte les conditions générales d&apos;utilisation de{" "}
          {tenantName}.
        </Label>
      </div>
      {state?.errors?.cgu?.[0] ? (
        <p className="text-xs text-destructive">{state.errors.cgu[0]}</p>
      ) : null}

      <Button
        type="submit"
        disabled={pending || Boolean(state?.redirectTo)}
        className="h-11 w-full"
      >
        {pending
          ? "Création…"
          : kind === "phone"
            ? "Recevoir le code"
            : "Créer mon compte"}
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

function Field({
  id,
  label,
  required,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/** Compte à rebours de renvoi, relancé à chaque nouvel envoi (`sentKey`). */
function useResendCooldown(sentKey: number | string) {
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const [lastKey, setLastKey] = useState(sentKey);
  if (sentKey !== lastKey) {
    setLastKey(sentKey);
    setCooldown(RESEND_COOLDOWN_SECONDS);
  }
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  return cooldown;
}

function ResendButton({
  subdomain,
  field,
  value,
  label,
}: {
  subdomain: string;
  field: "phone" | "email";
  value: string;
  label: string;
}) {
  const [state, action, pending] = useActionState<
    ClientSignupResendState,
    FormData
  >(clientSignupResendAction, {});
  const cooldown = useResendCooldown(state?.sentAt ?? 0);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="subdomain" value={subdomain} />
      <input type="hidden" name={field} value={value} />
      {state?.error ? (
        <p className="text-xs text-destructive">{state.error}</p>
      ) : null}
      <Button
        type="submit"
        variant="ghost"
        className="h-11 w-full px-0 text-sm sm:w-auto"
        disabled={pending || cooldown > 0}
      >
        {cooldown > 0 ? `${label} (${cooldown}s)` : label}
      </Button>
    </form>
  );
}

/** Numéro : saisie du code reçu par WhatsApp ou SMS. */
function PhoneCodeStep({
  subdomain,
  phone,
  existing,
  password,
  profile,
}: {
  subdomain: string;
  phone: string;
  existing: boolean;
  password: string;
  profile: { fullName: string; company: string | null };
}) {
  const [state, action, pending] = useActionState<
    ClientSignupVerifyPhoneState,
    FormData
  >(clientSignupVerifyPhoneAction, {});
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    codeRef.current?.focus();
  }, []);

  useEffect(() => {
    if (state?.redirectTo) window.location.href = state.redirectTo;
  }, [state?.redirectTo]);

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <input type="hidden" name="subdomain" value={subdomain} />
        <input type="hidden" name="phone" value={phone} />
        <input type="hidden" name="password" value={password} />
        <input type="hidden" name="fullName" value={profile.fullName} />
        <input type="hidden" name="company" value={profile.company ?? ""} />

        <Alert>
          <AlertDescription>
            Un code à 6 chiffres a été envoyé par WhatsApp ou SMS au{" "}
            {formatPhoneDisplay(phone)}.
            {existing
              ? " Ce numéro a déjà un compte sur la plateforme : une fois le code validé, le mot de passe choisi deviendra celui de ce compte."
              : null}
          </AlertDescription>
        </Alert>

        {state?.errors?._form?.[0] ? (
          <Alert variant="destructive">
            <AlertDescription>{state.errors._form[0]}</AlertDescription>
          </Alert>
        ) : null}

        <Field
          id="signup-code"
          label="Code de confirmation"
          error={state?.errors?.code?.[0]}
        >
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
            className="h-11 text-center text-lg tracking-[0.4em]"
            required
          />
        </Field>

        <Button
          type="submit"
          disabled={pending || Boolean(state?.redirectTo)}
          className="h-11 w-full"
        >
          {pending ? "Vérification…" : "Activer mon compte"}
        </Button>
      </form>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <ResendButton
          subdomain={subdomain}
          field="phone"
          value={phone}
          label="Renvoyer le code"
        />
        <Button
          type="button"
          variant="ghost"
          className="h-11 w-full px-0 text-sm text-muted-foreground sm:w-auto"
          onClick={() => window.location.reload()}
        >
          Modifier mes informations
        </Button>
      </div>
    </div>
  );
}

/** Email : lien de confirmation envoyé, le compte s'active au clic. */
function EmailSentStep({
  subdomain,
  email,
}: {
  subdomain: string;
  email: string;
}) {
  return (
    <div className="space-y-4 text-center">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <MailCheck className="size-6" aria-hidden />
      </div>
      <div className="space-y-2">
        <p className="font-medium">Vérifiez votre boîte mail</p>
        <p className="text-sm text-muted-foreground">
          Un lien de confirmation a été envoyé à{" "}
          <span className="font-medium text-foreground">{email}</span>. Cliquez
          dessus pour activer votre compte. Pensez à regarder dans les
          courriers indésirables.
        </p>
      </div>

      <div className="flex flex-col items-center gap-2">
        <ResendButton
          subdomain={subdomain}
          field="email"
          value={email}
          label="Renvoyer l'email"
        />
        <Link
          href="/login"
          className="inline-flex h-11 items-center text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Retour à la connexion
        </Link>
      </div>
    </div>
  );
}
