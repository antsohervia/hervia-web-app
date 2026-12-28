"use client";

import { useActionState, useState, type HTMLAttributes, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { formatPhoneDisplay } from "@/lib/sms/phone";
import { createTenantAction } from "../_actions";
import type {
  CreateTenantState,
  TenantAdminContact,
} from "@/lib/validations/tenant";

export function CreateTenantForm() {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [adminContact, setAdminContact] = useState<TenantAdminContact>("email");
  const [state, action, pending] = useActionState<
    CreateTenantState,
    FormData
  >(createTenantAction, {});

  useEffect(() => {
    if (state?.errors?._form?.[0]) {
      toast.error(state.errors._form[0]);
    }
  }, [state]);

  const successLink = state?.invitationLink ?? state?.loginUrl;
  if (successLink && state?.tenantId) {
    const byPhone = Boolean(state.loginUrl);
    return (
      <InvitationSuccess
        link={successLink}
        message={
          byPhone ? (
            state.existingAccount ? (
              <>
                Tenant créé. Le numéro{" "}
                <strong>{formatPhoneDisplay(state.adminPhone)}</strong> avait
                déjà un compte : il a été rattaché à ce nouvel espace.
                L&apos;administrateur s&apos;y connecte avec ses identifiants
                habituels (mot de passe ou code). Aucun message ne lui a été
                envoyé.
              </>
            ) : (
              <>
                Tenant créé. Transmettez ce lien à l&apos;administrateur : il se
                connecte avec le numéro{" "}
                <strong>{formatPhoneDisplay(state.adminPhone)}</strong> et
                reçoit un code par WhatsApp ou SMS pour créer son mot de passe.
                Aucun message ne lui a été envoyé.
              </>
            )
          ) : state.existingAccount ? (
            <>
              Tenant créé. Cet email avait déjà un compte : il a été rattaché à
              ce nouvel espace et un email d&apos;accès lui a été envoyé. Copiez
              aussi ce lien pour le partager via un autre canal.
            </>
          ) : (
            <>
              Tenant créé. Un email d&apos;invitation a été envoyé. Copiez aussi
              ce lien pour le partager via un autre canal (Messenger, WhatsApp,
              etc.).
            </>
          )
        }
        linkLabel={byPhone ? "Lien de connexion" : "Lien d'invitation"}
        linkHelp={
          byPhone
            ? "Page de connexion de l'espace, réutilisable à chaque connexion."
            : state.existingAccount
              ? "Ce lien est à usage unique et expire rapidement ; ensuite, l'administrateur se connecte normalement depuis la page de connexion de l'espace."
              : "Ce lien est à usage unique et expire dans 72 heures."
        }
        copied={copied}
        onCopy={() => {
          navigator.clipboard.writeText(successLink);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
        onViewTenant={() => router.push(`/admin/tenants/${state.tenantId}`)}
      />
    );
  }

  return (
    <form action={action} className="space-y-5 max-w-xl">
      {state?.errors?._form?.[0] ? (
        <Alert variant="destructive">
          <AlertDescription>{state.errors._form[0]}</AlertDescription>
        </Alert>
      ) : null}

      <Field
        name="name"
        label="Nom de l'entreprise"
        required
        errors={state?.errors?.name}
      />

      <Field
        name="subdomain"
        label="Sous-domaine"
        required
        autoCapitalize="off"
        errors={state?.errors?.subdomain}
        helper="Lettres minuscules, chiffres et tirets uniquement. Définitif après création."
        suggestions={state?.suggestions}
      />

      <div className="space-y-3">
        <Label>Identifiant de l&apos;administrateur entreprise</Label>
        <input type="hidden" name="adminContact" value={adminContact} />
        <Tabs
          value={adminContact}
          onValueChange={(v) => setAdminContact(v as TenantAdminContact)}
        >
          <TabsList className="w-full sm:w-fit">
            <TabsTrigger value="email">Email</TabsTrigger>
            <TabsTrigger value="phone">Téléphone</TabsTrigger>
          </TabsList>

          {/* Seul l'onglet actif est monté : son champ est le seul envoyé. */}
          <TabsContent value="email" className="pt-2">
            <Field
              name="adminEmail"
              type="email"
              label="Email de l'administrateur entreprise"
              required
              errors={state?.errors?.adminEmail}
              helper="Un email d'accès sera envoyé à cette adresse. Si elle a déjà un compte (autre espace), il est rattaché à ce nouvel espace."
            />
          </TabsContent>

          <TabsContent value="phone" className="pt-2">
            <Field
              name="adminPhone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="034 00 000 00"
              label="Téléphone de l'administrateur entreprise"
              required
              errors={state?.errors?.adminPhone}
              helper="Aucun message n'est envoyé à la création : vous lui transmettez le lien de connexion. Si ce numéro a déjà un compte (autre espace), il est rattaché ; sinon, à sa première connexion, il reçoit un code par WhatsApp ou SMS pour créer son mot de passe."
            />
          </TabsContent>
        </Tabs>
      </div>

      <div className="flex items-center gap-3 pt-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Création..." : "Créer le tenant"}
        </Button>
        <Button asChild variant="ghost">
          <Link href="/admin/tenants">Annuler</Link>
        </Button>
      </div>
    </form>
  );
}

function InvitationSuccess({
  link,
  message,
  linkLabel,
  linkHelp,
  copied,
  onCopy,
  onViewTenant,
}: {
  link: string;
  message: ReactNode;
  linkLabel: string;
  linkHelp: string;
  copied: boolean;
  onCopy: () => void;
  onViewTenant: () => void;
}) {
  return (
    <div className="space-y-5 max-w-xl">
      <Alert>
        <AlertDescription>{message}</AlertDescription>
      </Alert>

      <div className="space-y-2">
        <Label>{linkLabel}</Label>
        <div className="flex gap-2">
          <Input
            readOnly
            value={link}
            className="font-mono text-xs"
            onFocus={(e) => e.target.select()}
          />
          <Button type="button" variant="outline" onClick={onCopy} className="shrink-0">
            {copied ? "Copié !" : "Copier"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{linkHelp}</p>
      </div>

      <Button onClick={onViewTenant} className="w-full sm:w-auto">
        Voir le tenant
      </Button>
    </div>
  );
}

function Field({
  name,
  label,
  type = "text",
  required,
  helper,
  errors,
  suggestions,
  autoCapitalize,
  inputMode,
  autoComplete,
  placeholder,
}: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  helper?: string;
  errors?: string[];
  suggestions?: string[];
  autoCapitalize?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: string;
  placeholder?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>
        {label}
        {required ? <span className="text-destructive ml-0.5">*</span> : null}
      </Label>
      <Input
        id={name}
        name={name}
        type={type}
        required={required}
        autoCapitalize={autoCapitalize}
        inputMode={inputMode}
        autoComplete={autoComplete}
        placeholder={placeholder}
      />
      {helper ? (
        <p className="text-xs text-muted-foreground">{helper}</p>
      ) : null}
      {errors?.[0] ? (
        <p className="text-xs text-destructive">{errors[0]}</p>
      ) : null}
      {suggestions && suggestions.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Suggestions :{" "}
          {suggestions.map((s, i) => (
            <span key={s}>
              <code className="rounded bg-muted px-1 py-0.5">{s}</code>
              {i < suggestions.length - 1 ? ", " : null}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}
