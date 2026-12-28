"use client";

import Link from "next/link";
import {
  useActionState,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PhoneOtpForm } from "@/components/auth/phone-otp-form";
import { formatPhoneDisplay } from "@/lib/sms/phone";
import { parseLoginIdentifier } from "@/lib/validations/login-identifier";
import {
  identifyAdminPhoneAction,
  loginAction,
  requestAdminOtpAction,
  verifyAdminOtpAction,
  verifyAdminPasswordCreationOtpAction,
  type LoginState,
  type PhoneIdentifyState,
} from "./_actions";
import { createSupabaseBrowser } from "@/lib/supabase/client";

const ERROR_MESSAGES: Record<string, string> = {
  forbidden: "Vous n'avez pas accès à cet espace.",
  not_found: "Espace introuvable.",
  callback: "Échec de la connexion. Réessayez.",
  disabled: "Compte désactivé.",
  no_link:
    "Aucun compte administrateur n'est lié à ce compte Google. Demandez une invitation à votre administrateur.",
};

/**
 * - `identify` : saisie de l'email ou du numéro ;
 * - `code` : numéro saisi, le code est envoyé d'office ;
 * - `password` : email, ou numéro dont la connexion par code a échoué ;
 * - `create` : numéro d'un compte sans mot de passe, le code envoyé mène à
 *   sa création.
 */
type Step =
  | { kind: "identify" }
  | {
      kind: "password";
      identifier: string;
      phone: string | null;
      notice?: string;
    }
  | { kind: "code"; phone: string }
  | { kind: "create"; phone: string };

export function LoginForm({
  subdomain,
  initialError,
}: {
  subdomain: string;
  initialError?: string;
}) {
  const [step, setStep] = useState<Step>({ kind: "identify" });
  // Saisie conservée pour préremplir le champ après « Modifier ».
  const [identifierDraft, setIdentifierDraft] = useState("");
  const [identifyError, setIdentifyError] = useState<string | null>(
    initialError ? (ERROR_MESSAGES[initialError] ?? "Accès refusé") : null,
  );

  const [loginState, submitLogin, loginPending] = useActionState(
    loginAction,
    {} as LoginState,
  );
  const [phoneState, submitPhone, phonePending] = useActionState(
    identifyAdminPhoneAction,
    {} as PhoneIdentifyState,
  );

  const [oauthPending, setOauthPending] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);

  // Résultats serveur → étape suivante. Ajusté pendant le rendu (pattern
  // « ajuster l'état quand une valeur change ») plutôt que dans un effet.
  const [seenPhoneState, setSeenPhoneState] = useState(phoneState);
  if (phoneState !== seenPhoneState) {
    setSeenPhoneState(phoneState);
    if (phoneState.phone) {
      if (phoneState.step === "code") {
        setStep({ kind: "code", phone: phoneState.phone });
      } else if (phoneState.step === "create") {
        setStep({ kind: "create", phone: phoneState.phone });
      } else if (phoneState.step === "password") {
        setStep(passwordStepForPhone(phoneState.phone, phoneState.notice));
      }
    }
  }

  useEffect(() => {
    if (loginState?.redirectTo) {
      window.location.href = loginState.redirectTo;
    }
  }, [loginState?.redirectTo]);

  async function handleOAuthLogin(provider: "google") {
    setOauthError(null);
    setOauthPending(true);
    const supabase = createSupabaseBrowser();
    const origin = window.location.origin;
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${origin}/auth/callback?next=/admin`,
      },
    });
    if (error) {
      setOauthError(error.message);
      setOauthPending(false);
    }
  }

  // Un email passe directement au mot de passe ; un numéro part au serveur,
  // qui envoie aussitôt le code.
  function handleIdentify(e: FormEvent<HTMLFormElement>) {
    const raw = String(new FormData(e.currentTarget).get("identifier") ?? "");
    setIdentifierDraft(raw);
    const identifier = parseLoginIdentifier(raw);
    if (!identifier) {
      e.preventDefault();
      setIdentifyError("Email ou numéro de téléphone invalide");
      return;
    }
    setIdentifyError(null);
    if (identifier.kind === "email") {
      e.preventDefault();
      setStep({ kind: "password", identifier: identifier.email, phone: null });
    }
  }

  if (step.kind === "create") {
    return (
      <Card>
        <p className="text-sm text-muted-foreground">
          Première connexion avec ce numéro : saisissez le code reçu pour créer
          votre mot de passe.
        </p>
        <PhoneOtpForm
          subdomain={subdomain}
          initialRequestState={{ sent: true, phone: step.phone }}
          requestAction={requestAdminOtpAction}
          verifyAction={verifyAdminPasswordCreationOtpAction}
          showRemember={false}
          submitLabel="Continuer"
        />
      </Card>
    );
  }

  if (step.kind === "code") {
    const phone = step.phone;
    return (
      <Card>
        <PhoneOtpForm
          subdomain={subdomain}
          initialRequestState={{ sent: true, phone }}
          requestAction={requestAdminOtpAction}
          verifyAction={verifyAdminOtpAction}
          fallback={
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full"
              onClick={() => setStep(passwordStepForPhone(phone))}
            >
              Se connecter avec un mot de passe
            </Button>
          }
        />
      </Card>
    );
  }

  if (step.kind === "password") {
    return (
      <Card>
        <form action={submitLogin} className="space-y-4">
          <input type="hidden" name="subdomain" value={subdomain} />
          {step.notice && !loginState?.error ? (
            <Alert>
              <AlertDescription>{step.notice}</AlertDescription>
            </Alert>
          ) : null}
          {loginState?.error ? (
            <Alert variant="destructive">
              <AlertDescription>{loginState.error}</AlertDescription>
            </Alert>
          ) : null}

          {/* Champ en lecture seule plutôt que caché : les gestionnaires de
              mots de passe associent ainsi l'identifiant au mot de passe. */}
          <div className="space-y-2">
            <Label htmlFor="identifier">
              {step.phone ? "Téléphone" : "Email"}
            </Label>
            <div className="flex gap-2">
              <Input
                id="identifier"
                name="identifier"
                type="text"
                autoComplete="username"
                value={step.identifier}
                readOnly
                className="h-11 min-w-0 flex-1 bg-muted/50"
              />
              <Button
                type="button"
                variant="ghost"
                className="h-11 shrink-0"
                onClick={() => setStep({ kind: "identify" })}
              >
                Modifier
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Mot de passe</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              className="h-11"
              autoFocus
              required
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-h-11 items-center gap-2">
              <Checkbox id="remember" name="remember" />
              <Label htmlFor="remember" className="text-sm font-normal">
                Se souvenir de moi
              </Label>
            </div>
            <Link
              href="/admin/forgot-password"
              className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
            >
              Mot de passe oublié ?
            </Link>
          </div>

          <Button type="submit" disabled={loginPending} className="h-11 w-full">
            {loginPending ? "Connexion…" : "Se connecter"}
          </Button>
        </form>
      </Card>
    );
  }

  const error = identifyError ?? phoneState?.error ?? null;

  return (
    <Card>
      {oauthError ? (
        <Alert variant="destructive">
          <AlertDescription>{oauthError}</AlertDescription>
        </Alert>
      ) : null}

      <Button
        type="button"
        className="h-11 w-full"
        disabled={oauthPending || phonePending}
        onClick={() => handleOAuthLogin("google")}
      >
        Continuer avec Google
      </Button>

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-card px-2 text-muted-foreground">ou</span>
        </div>
      </div>

      <form action={submitPhone} onSubmit={handleIdentify} className="space-y-4">
        <input type="hidden" name="subdomain" value={subdomain} />
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="identifier">Email ou numéro de téléphone</Label>
          <Input
            id="identifier"
            name="identifier"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="vous@exemple.mg ou 034 00 000 00"
            defaultValue={identifierDraft}
            className="h-11"
            required
          />
          <p className="text-xs text-muted-foreground">
            Par téléphone, utilisez le numéro associé à votre compte : un code
            vous est envoyé directement par WhatsApp ou SMS.
          </p>
        </div>

        <Button
          type="submit"
          disabled={phonePending || oauthPending}
          className="h-11 w-full"
        >
          {phonePending ? "Envoi du code…" : "Continuer"}
        </Button>
      </form>
    </Card>
  );
}

function passwordStepForPhone(phone: string, notice?: string): Step {
  return {
    kind: "password",
    identifier: formatPhoneDisplay(phone),
    phone,
    notice,
  };
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm space-y-4">
      {children}
    </div>
  );
}
