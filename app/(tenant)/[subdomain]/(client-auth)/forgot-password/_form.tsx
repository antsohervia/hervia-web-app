"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PhoneOtpForm } from "@/components/auth/phone-otp-form";
import type { ClientForgotPasswordState } from "@/lib/validations/client-auth";
import {
  clientForgotPasswordAction,
  clientPhoneResetRequestAction,
  clientPhoneResetVerifyAction,
} from "./_actions";

export function ClientForgotPasswordForm({ subdomain }: { subdomain: string }) {
  const [state, action, pending] = useActionState<
    ClientForgotPasswordState,
    FormData
  >(clientForgotPasswordAction, {});

  if (state?.ok) {
    return (
      <div className="rounded-lg border bg-card p-6 shadow-sm space-y-4">
        <Alert>
          <AlertDescription>
            Si un compte existe pour cet email, vous recevrez un lien de
            réinitialisation dans quelques instants.
          </AlertDescription>
        </Alert>
        <Link
          href="/login"
          className="text-sm underline-offset-4 hover:underline"
        >
          Retour à la connexion
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm">
      <Tabs defaultValue="phone">
        <TabsList className="w-full group-data-[orientation=horizontal]/tabs:h-11">
          <TabsTrigger value="phone">Téléphone</TabsTrigger>
          <TabsTrigger value="email">Email</TabsTrigger>
        </TabsList>

        <TabsContent value="phone" className="pt-4">
          <p className="mb-4 text-sm text-muted-foreground">
            Recevez un code pour choisir un nouveau mot de passe.
          </p>
          <PhoneOtpForm
            subdomain={subdomain}
            requestAction={clientPhoneResetRequestAction}
            verifyAction={clientPhoneResetVerifyAction}
            showRemember={false}
            submitLabel="Continuer"
          />
        </TabsContent>

        <TabsContent value="email" className="pt-4">
          <form action={action} className="space-y-4">
            <input type="hidden" name="subdomain" value={subdomain} />
            {state?.errors?._form?.[0] ? (
              <Alert variant="destructive">
                <AlertDescription>{state.errors._form[0]}</AlertDescription>
              </Alert>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
              />
              {state?.errors?.email?.[0] ? (
                <p className="text-xs text-destructive">
                  {state.errors.email[0]}
                </p>
              ) : null}
            </div>
            <Button type="submit" disabled={pending} className="h-11 w-full">
              {pending ? "Envoi…" : "Envoyer le lien"}
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      <div className="pt-4 text-center">
        <Link
          href="/login"
          className="text-sm text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
        >
          Retour à la connexion
        </Link>
      </div>
    </div>
  );
}
