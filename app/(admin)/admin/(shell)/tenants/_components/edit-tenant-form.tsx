"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UpdateTenantState } from "@/lib/validations/tenant";
import { formatPhoneDisplay } from "@/lib/sms/phone";
import { updateTenantAction } from "../_actions";

export type EditTenantInitial = {
  id: string;
  subdomain: string;
  name: string;
  adminEmail: string;
  /** Numéro vérifié du compte administrateur, s'il en a un. */
  adminPhone: string | null;
  status: "active" | "suspended" | "deleted";
};

export function EditTenantForm({ tenant }: { tenant: EditTenantInitial }) {
  const [state, action, pending] = useActionState<UpdateTenantState, FormData>(
    updateTenantAction,
    {},
  );

  useEffect(() => {
    if (state?.ok) toast.success("Tenant mis à jour");
    if (state?.errors?._form?.[0]) toast.error(state.errors._form[0]);
  }, [state]);

  return (
    <form action={action} className="space-y-5 max-w-xl">
      <input type="hidden" name="tenantId" value={tenant.id} />

      {tenant.status === "suspended" ? (
        <Alert>
          <AlertDescription>
            Ce tenant est actuellement suspendu. Les modifications restent
            possibles mais ne le réactivent pas.
          </AlertDescription>
        </Alert>
      ) : null}

      {state?.errors?._form?.[0] ? (
        <Alert variant="destructive">
          <AlertDescription>{state.errors._form[0]}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-2">
        <Label>Sous-domaine</Label>
        <Input value={tenant.subdomain} readOnly disabled />
        <p className="text-xs text-muted-foreground">
          Le sous-domaine est définitif et ne peut pas être modifié depuis cette
          interface.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="name">
          Nom de l&apos;entreprise <span className="text-destructive">*</span>
        </Label>
        <Input id="name" name="name" defaultValue={tenant.name} required />
        {state?.errors?.name?.[0] ? (
          <p className="text-xs text-destructive">{state.errors.name[0]}</p>
        ) : null}
      </div>

      {/* Administrateur créé par téléphone (sans email) : numéro affiché, pas
          de champ email à remplir. */}
      {!tenant.adminEmail && tenant.adminPhone ? (
        <div className="space-y-2">
          <Label>Téléphone de l&apos;administrateur entreprise</Label>
          <Input
            value={formatPhoneDisplay(tenant.adminPhone)}
            readOnly
            disabled
          />
          <p className="text-xs text-muted-foreground">
            Compte créé par téléphone : l&apos;administrateur se connecte avec
            ce numéro.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="adminEmail">
            Email de l&apos;administrateur entreprise{" "}
            <span className="text-destructive">*</span>
          </Label>
          <Input
            id="adminEmail"
            name="adminEmail"
            type="email"
            defaultValue={tenant.adminEmail}
            required
          />
          <p className="text-xs text-muted-foreground">
            Modifier cette adresse transfère le rôle d&apos;administrateur
            principal au nouveau compte (l&apos;ancien est conservé).
          </p>
          {state?.errors?.adminEmail?.[0] ? (
            <p className="text-xs text-destructive">
              {state.errors.adminEmail[0]}
            </p>
          ) : null}
        </div>
      )}

      <div className="flex items-center gap-3 pt-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement..." : "Enregistrer"}
        </Button>
        <Button asChild variant="ghost">
          <Link href={`/admin/tenants/${tenant.id}`}>Annuler</Link>
        </Button>
      </div>
    </form>
  );
}
