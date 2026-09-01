"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { formatPhoneDisplay } from "@/lib/sms/phone";

/** Délai avant de pouvoir redemander un code (aligné sur le quota Supabase). */
const RESEND_COOLDOWN_SECONDS = 60;

type RequestState = { error?: string; sent?: boolean; phone?: string };
type VerifyState = { error?: string; redirectTo?: string };

type RequestAction = (
  prev: RequestState | undefined,
  formData: FormData,
) => Promise<RequestState>;

type VerifyAction = (
  prev: VerifyState | undefined,
  formData: FormData,
) => Promise<VerifyState>;

/**
 * Vérification par OTP SMS en deux étapes, partagée entre le login admin
 * tenant et la réinitialisation de mot de passe côté client. Le login client
 * ne l'utilise plus : il se fait par mot de passe, que l'identifiant soit un
 * email ou un numéro.
 *
 * Le comportement de redirection reprend celui des formulaires mot de passe :
 * `window.location` pour forcer une hard-navigation (une navigation RSC
 * ignorerait le rewrite de subdomain du proxy).
 */
export function PhoneOtpForm({
  subdomain,
  requestAction,
  verifyAction,
  showRemember = true,
}: {
  subdomain: string;
  requestAction: RequestAction;
  verifyAction: VerifyAction;
  showRemember?: boolean;
}) {
  const [requestState, submitRequest, requestPending] = useActionState(
    requestAction,
    {} as RequestState,
  );
  const [verifyState, submitVerify, verifyPending] = useActionState(
    verifyAction,
    {} as VerifyState,
  );

  const codeInputRef = useRef<HTMLInputElement>(null);

  const sent = Boolean(requestState?.sent && requestState.phone);
  const phone = requestState?.phone ?? "";

  // Compte à rebours anti-renvoi. On réinitialise le compteur pendant le rendu
  // (pattern « ajuster l'état quand une prop change ») plutôt que dans un
  // effet, et le décrément se fait ensuite par tics d'une seconde.
  const [cooldown, setCooldown] = useState(0);
  const [lastSend, setLastSend] = useState<string | null>(null);
  const sendKey = sent ? `${requestState?.phone}:${requestState?.sent}` : null;
  if (sendKey && sendKey !== lastSend) {
    setLastSend(sendKey);
    setCooldown(RESEND_COOLDOWN_SECONDS);
  }

  useEffect(() => {
    if (verifyState?.redirectTo) {
      window.location.href = verifyState.redirectTo;
    }
  }, [verifyState?.redirectTo]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // Focus du champ code dès qu'il apparaît (synchronisation DOM, pas d'état).
  useEffect(() => {
    if (sent) codeInputRef.current?.focus();
  }, [sent]);

  // Étape 1 — saisie du numéro
  if (!sent) {
    return (
      <form action={submitRequest} className="space-y-4">
        <input type="hidden" name="subdomain" value={subdomain} />
        {requestState?.error ? (
          <Alert variant="destructive">
            <AlertDescription>{requestState.error}</AlertDescription>
          </Alert>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="phone">Numéro de téléphone</Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="034 00 000 00"
            className="h-11"
            required
          />
          <p className="text-xs text-muted-foreground">
            Nous vous enverrons un code à 6 chiffres par SMS.
          </p>
        </div>
        <Button
          type="submit"
          disabled={requestPending}
          className="h-11 w-full"
        >
          {requestPending ? "Envoi…" : "Recevoir un code"}
        </Button>
      </form>
    );
  }

  // Étape 2 — saisie du code
  return (
    <div className="space-y-4">
      <form action={submitVerify} className="space-y-4">
        <input type="hidden" name="subdomain" value={subdomain} />
        <input type="hidden" name="phone" value={phone} />

        <Alert>
          <AlertDescription>
            Si un compte existe pour le {formatPhoneDisplay(phone)}, un code
            vient d&apos;être envoyé par SMS.
          </AlertDescription>
        </Alert>

        {verifyState?.error ? (
          <Alert variant="destructive">
            <AlertDescription>{verifyState.error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="code">Code de vérification</Label>
          <Input
            ref={codeInputRef}
            id="code"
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
        </div>

        {showRemember ? (
          <div className="flex items-center gap-2">
            <Checkbox id="remember-otp" name="remember" />
            <Label htmlFor="remember-otp" className="text-sm font-normal">
              Se souvenir de moi
            </Label>
          </div>
        ) : null}

        <Button type="submit" disabled={verifyPending} className="h-11 w-full">
          {verifyPending ? "Vérification…" : "Se connecter"}
        </Button>
      </form>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <form action={submitRequest}>
          <input type="hidden" name="subdomain" value={subdomain} />
          <input type="hidden" name="phone" value={phone} />
          <Button
            type="submit"
            variant="ghost"
            className="h-11 w-full px-0 text-sm sm:w-auto"
            disabled={requestPending || cooldown > 0}
          >
            {cooldown > 0
              ? `Renvoyer le code (${cooldown}s)`
              : "Renvoyer le code"}
          </Button>
        </form>

        <Button
          type="button"
          variant="ghost"
          className="h-11 w-full px-0 text-sm text-muted-foreground sm:w-auto"
          onClick={() => window.location.reload()}
        >
          Modifier le numéro
        </Button>
      </div>
    </div>
  );
}
