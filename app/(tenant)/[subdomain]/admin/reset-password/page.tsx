import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/lib/supabase/server";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { BrandedAuthShell } from "../_branded-auth-shell";
import { ResetPasswordForm } from "./_form";

type Props = {
  params: Promise<{ subdomain: string }>;
  /**
   * `mode=create` : première connexion par numéro d'un compte sans mot de
   * passe (cf. `verifyAdminPasswordCreationOtpAction`).
   */
  searchParams: Promise<{ mode?: string }>;
};

export async function generateMetadata({
  params,
  searchParams,
}: Props): Promise<Metadata> {
  const { subdomain } = await params;
  const { mode } = await searchParams;
  const tenant = await getTenantBySubdomain(subdomain);
  const name = tenant?.name ?? "Admin";
  const label = mode === "create" ? "Créer un mot de passe" : "Nouveau mot de passe";
  return { title: `${name} — ${label}` };
}

export default async function TenantResetPasswordPage({
  params,
  searchParams,
}: Props) {
  const { subdomain } = await params;
  const mode = (await searchParams).mode === "create" ? "create" : "reset";

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status === "deleted") redirect("/");
  if (tenant.status === "suspended") redirect("/suspended");

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");

  return (
    <BrandedAuthShell tenant={tenant}>
      <div className="mb-6 text-center">
        {tenant.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={tenant.logo_url}
            alt={tenant.name}
            className="mx-auto h-12 w-auto mb-3 object-contain"
          />
        ) : null}
        <h1 className="text-2xl font-semibold">
          {mode === "create" ? "Créez votre mot de passe" : "Nouveau mot de passe"}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {mode === "create"
            ? `Vous pourrez ensuite vous connecter à ${tenant.name} avec votre numéro et ce mot de passe.`
            : `Définissez un nouveau mot de passe pour votre espace ${tenant.name}.`}
        </p>
      </div>
      <ResetPasswordForm subdomain={subdomain} mode={mode} />
    </BrandedAuthShell>
  );
}
