"use client";

import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ClientSignupForm } from "./_signup-form";
import { ClientPhoneSignupForm } from "./_phone-signup-form";

/**
 * Deux voies d'inscription pour le client final : par numéro de téléphone
 * (code de confirmation par WhatsApp ou SMS) ou par email (compte ouvert
 * immédiatement).
 *
 * La carte est portée ici pour que les deux onglets partagent le même
 * conteneur visuel.
 */
export function ClientSignupTabs({
  subdomain,
  tenantName,
}: {
  subdomain: string;
  tenantName: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm">
      <Tabs defaultValue="phone">
        <TabsList className="w-full group-data-[orientation=horizontal]/tabs:h-11">
          <TabsTrigger value="phone">Téléphone</TabsTrigger>
          <TabsTrigger value="email">Email</TabsTrigger>
        </TabsList>

        <TabsContent value="phone" className="pt-4">
          <ClientPhoneSignupForm
            subdomain={subdomain}
            tenantName={tenantName}
          />
        </TabsContent>

        <TabsContent value="email" className="pt-4">
          <ClientSignupForm subdomain={subdomain} tenantName={tenantName} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
