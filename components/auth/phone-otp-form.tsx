"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
 * Vérification par code en deux étapes, partagée entre les logins (admin
 * tenant, client) et les réinitialisations de mot de passe par téléphone.
 *
 * Le code part par WhatsApp, ou par SMS si le numéro n'est pas joignable sur
 * WhatsApp : le canal est choisi côté serveur (`lib/auth/otp-delivery.ts`),
 * l'utilisateur n'a qu'un seul bouton.
 *
 * `fallback` (ex. « Se connecter avec un mot de passe ») n'apparaît qu'en cas
 * d'échec : code refusé, envoi en erreur, ou code toujours pas arrivé une fois
 * le délai de renvoi écoulé. Le code reste ainsi la voie par défaut.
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
  submitLabel = "Se connecter",
  initialRequestState,
  fallback,
}: {
  subdomain: string;
  requestAction: RequestAction;
  verifyAction: VerifyAction;
  showRemember?: boolean;
  /** Libellé du bouton de validation du code. */
  submitLabel?: string;
  /**
   * Code déjà envoyé par une étape précédente (`{ sent: true, phone }`) : le
   * formulaire s'ouvre directement sur la saisie du code. Lu au montage.
   */
  initialRequestState?: RequestState;
  /** Alternative proposée seulement quand la connexion par code échoue. */
  fallback?: ReactNode;
}) {
  const [requestState, submitRequest, requestPending] = useActionState(
    requestAction,
    initialRequestState ?? ({} as RequestState),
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

  // Échec de la voie par code : erreur serveur, ou délai de renvoi écoulé sans
  // que l'utilisateur ait pu valider (code non reçu).
  const struggling =
    Boolean(verifyState?.error) ||
    Boolean(requestState?.error) ||
    (sent && cooldown === 0);
  const fallbackBlock =
    fallback && struggling ? (
      <div className="space-y-2 border-t pt-4">
        <p className="text-xs text-muted-foreground">
          Code non reçu ou refusé ?
        </p>
        {fallback}
      </div>
    ) : null;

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
            Nous vous enverrons un code à 6 chiffres par WhatsApp ou SMS.
          </p>
        </div>
        <Button
          type="submit"
          disabled={requestPending}
          className="h-11 w-full"
        >
          {requestPending ? "Envoi…" : "Recevoir un code"}
        </Button>
        {fallbackBlock}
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
            vient de vous être envoyé par WhatsApp ou SMS.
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
          {verifyPending ? "Vérification…" : submitLabel}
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

      {fallbackBlock}
    </div>
  );
}
