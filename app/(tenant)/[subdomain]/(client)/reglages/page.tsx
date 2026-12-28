import { TriangleAlert } from "lucide-react";
import { requireClientSession } from "@/lib/auth/client-dal";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PasswordForm } from "./_components/password-form";
import { GoogleLink } from "./_components/google-link";
import { PhoneVerificationCard } from "@/components/auth/phone-verification-card";
import {
  requestPhoneVerificationAction,
  confirmPhoneVerificationAction,
} from "./_actions";

export default async function ClientSettingsPage({
  params,
}: {
  params: Promise<{ subdomain: string }>;
}) {
  const { subdomain } = await params;
  const session = await requireClientSession(subdomain);

  const admin = createSupabaseAdmin();
  const { data } = await admin.auth.admin.getUserById(session.userId);
  const identities = data?.user?.identities ?? [];
  const hasGoogle = identities.some((i) => i.provider === "google");
  const hasPassword = identities.some((i) => i.provider === "email");
  // Numéro vérifié (auth.users.phone) : c'est lui qui autorise la connexion
  // par code, contrairement à `clients.phone` qui sert aux notifications.
  const rawPhone = data?.user?.phone;
  const verifiedPhone = rawPhone ? `+${rawPhone.replace(/^\+/, "")}` : null;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-2xl mx-auto space-y-8">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold">Réglages</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Gérez votre adresse email, votre mot de passe et vos comptes liés.
        </p>
      </div>

      {session.email ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Adresse email</h2>
          <p className="text-sm break-all">{session.email}</p>
          {!session.emailVerified ? (
            <Alert variant="warning">
              <TriangleAlert aria-hidden />
              <AlertDescription>
                Cette adresse email n&apos;a pas été vérifiée. Assurez-vous
                qu&apos;elle est correcte : c&apos;est à elle que sont envoyées
                les notifications de suivi et les liens de réinitialisation du
                mot de passe.
              </AlertDescription>
            </Alert>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-6">
        <div>
          <h2 className="text-lg font-semibold">Sécurité</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Vérifiez votre numéro, changez votre mot de passe ou liez un
            compte social.
          </p>
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-medium">
            Connexion par code (WhatsApp ou SMS)
          </h3>
          <PhoneVerificationCard
            subdomain={subdomain}
            currentPhone={verifiedPhone}
            requestAction={requestPhoneVerificationAction}
            confirmAction={confirmPhoneVerificationAction}
          />
        </div>

        <div className="space-y-3 border-t pt-6">
          <h3 className="text-sm font-medium">Mot de passe</h3>
          {hasPassword ? (
            <PasswordForm subdomain={subdomain} />
          ) : (
            <Alert>
              <AlertDescription>
                Vous vous connectez via un compte social. Aucun mot de passe
                n&apos;est défini.
              </AlertDescription>
            </Alert>
          )}
        </div>

        <div className="space-y-3 border-t pt-6">
          <h3 className="text-sm font-medium">Compte Google</h3>
          <GoogleLink linked={hasGoogle} />
        </div>
      </section>
    </div>
  );
}
