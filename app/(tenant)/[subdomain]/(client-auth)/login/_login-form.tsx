"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PhoneOtpForm } from "@/components/auth/phone-otp-form";
import {
  clientLoginAction,
  clientOtpRequestAction,
  clientOtpVerifyAction,
} from "./_actions";
import type { ClientLoginState } from "@/lib/validations/client-auth";
import { createSupabaseBrowser } from "@/lib/supabase/client";

const ERROR_MESSAGES: Record<string, string> = {
  disabled:
    "Votre compte est temporairement désactivé. Contactez votre transitaire.",
  pending_activation:
    "Votre compte n'est pas encore activé. Vérifiez votre boîte mail.",
  callback: "Lien expiré ou invalide. Veuillez réessayer.",
  oauth:
    "La connexion via le réseau social a échoué. Veuillez réessayer.",
};

export function ClientLoginForm({
  subdomain,
  initialError,
}: {
  subdomain: string;
  initialError?: string;
}) {
  const initial: ClientLoginState = initialError
    ? { error: ERROR_MESSAGES[initialError] ?? "" }
    : {};
  const [state, action, pending] = useActionState(clientLoginAction, initial);
  const [oauthPending, setOauthPending] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);

  useEffect(() => {
    if (state?.redirectTo) {
      window.location.href = state.redirectTo;
    }
  }, [state?.redirectTo]);

  async function handleOAuthLogin(provider: "google") {
    setOauthError(null);
    setOauthPending(true);
    const supabase = createSupabaseBrowser();
    const origin = window.location.origin;
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${origin}/auth/callback?next=/`,
      },
    });
    if (error) {
      setOauthError(error.message);
      setOauthPending(false);
    }
  }

  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm space-y-4">
      {oauthError ? (
        <Alert variant="destructive">
          <AlertDescription>{oauthError}</AlertDescription>
        </Alert>
      ) : null}

      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={oauthPending || pending}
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

      {/* Une erreur de retour (OAuth, lien expiré) s'affiche dans l'onglet
          mot de passe : on l'ouvre d'office pour qu'elle soit visible. */}
      <Tabs defaultValue={initialError ? "password" : "code"}>
        <TabsList className="w-full group-data-[orientation=horizontal]/tabs:h-11">
          <TabsTrigger value="code">Recevoir un code</TabsTrigger>
          <TabsTrigger value="password">Mot de passe</TabsTrigger>
        </TabsList>

        <TabsContent value="code" className="space-y-3 pt-4">
          <PhoneOtpForm
            subdomain={subdomain}
            requestAction={clientOtpRequestAction}
            verifyAction={clientOtpVerifyAction}
          />
          <p className="text-xs text-muted-foreground">
            La connexion par code fonctionne avec le numéro confirmé à
            l&apos;inscription ou depuis vos réglages.
          </p>
        </TabsContent>

        <TabsContent value="password" className="pt-4">
          <form action={action} className="space-y-4">
            <input type="hidden" name="subdomain" value={subdomain} />
            {state?.error ? (
              <Alert variant="destructive">
                <AlertDescription>{state.error}</AlertDescription>
              </Alert>
            ) : null}

            {/* `autoComplete="username"` et non `email` : le champ accepte les
                deux formes, et c'est la valeur attendue par les gestionnaires de
                mots de passe pour un identifiant mixte. */}
            <div className="space-y-2">
              <Label htmlFor="identifier">Email ou téléphone</Label>
              <Input
                id="identifier"
                name="identifier"
                type="text"
                autoComplete="username"
                placeholder="vous@exemple.mg ou 034 00 000 00"
                className="h-11"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                className="h-11"
                required
              />
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Checkbox id="remember" name="remember" />
                <Label htmlFor="remember" className="text-sm font-normal">
                  Se souvenir de moi
                </Label>
              </div>
              <Link
                href="/forgot-password"
                className="text-sm text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
              >
                Mot de passe oublié ?
              </Link>
            </div>

            <Button
              type="submit"
              disabled={pending || oauthPending}
              className="h-11 w-full"
            >
              {pending ? "Connexion…" : "Se connecter"}
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      <p className="text-center text-sm text-muted-foreground">
        Pas encore de compte ?{" "}
        <Link
          href="/signup"
          className="text-foreground underline-offset-4 hover:underline"
        >
          Créer un compte
        </Link>
      </p>
    </div>
  );
}
