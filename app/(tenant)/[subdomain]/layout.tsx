import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration";
import { getImpersonation } from "@/lib/auth/impersonation";
import { getClientBrand } from "@/lib/branding/client-theme";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { env } from "@/lib/env";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ subdomain: string }>;
}): Promise<Metadata> {
  const { subdomain } = await params;
  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status === "deleted") {
    return {};
  }
  const icon = tenant.logo_url ?? "/hervia-logo.png";
  const brand = getClientBrand(tenant);
  return {
    manifest: "/manifest.webmanifest",
    applicationName: tenant.name,
    appleWebApp: {
      capable: true,
      title: tenant.name,
      statusBarStyle: brand.isDark ? "black-translucent" : "default",
    },
    icons: {
      icon,
      shortcut: icon,
      apple: icon,
    },
  };
}

export async function generateViewport({
  params,
}: {
  params: Promise<{ subdomain: string }>;
}): Promise<Viewport> {
  const { subdomain } = await params;
  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status === "deleted") return {};
  const brand = getClientBrand(tenant);
  return {
    themeColor: brand.primary,
  };
}

export default async function TenantLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ subdomain: string }>;
}) {
  const { subdomain } = await params;
  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant) notFound();
  if (tenant.status === "deleted") notFound();
  if (tenant.status === "suspended") {
    const message =
      tenant.suspension_message ??
      `L'espace ${tenant.name} est temporairement suspendu.`;
    return (
      <main className="min-h-screen flex items-center justify-center p-6 bg-muted/30">
        <Card className="max-w-lg">
          <CardHeader>
            <CardTitle>Espace temporairement suspendu</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm whitespace-pre-wrap">{message}</p>
            <p className="text-xs text-muted-foreground">
              Contact support :{" "}
              <a
                className="underline hover:text-foreground"
                href={`mailto:${env.supportEmail}`}
              >
                {env.supportEmail}
              </a>
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }

  const impersonating = await getImpersonation();
  const isImpersonating = impersonating === tenant.id;

  return (
    <>
      <ServiceWorkerRegistration />
      {isImpersonating ? (
        <ImpersonationBanner tenantName={tenant.name} />
      ) : null}
      <div data-readonly={isImpersonating || undefined}>{children}</div>
    </>
  );
}
