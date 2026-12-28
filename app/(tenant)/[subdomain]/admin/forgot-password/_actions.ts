"use server";

import { createSupabaseServer } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { buildTenantAuthCallbackUrl } from "@/lib/auth/callback-url";
import { checkTenantMemberAccess } from "@/lib/auth/tenant-login";
import { normalizePhone } from "@/lib/sms/phone";
import {
  requestAdminOtpAction,
  type LoginState,
  type OtpRequestState,
} from "../login/_actions";
import {
  ForgotPasswordSchema,
  type ForgotPasswordState,
} from "@/lib/validations/auth";

export async function forgotPasswordAction(
  _prev: ForgotPasswordState | undefined,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const parsed = ForgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });
  if (!parsed.success) {
    const tree = parsed.error.flatten();
    return { errors: tree.fieldErrors as ForgotPasswordState["errors"] };
  }

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { errors: { _form: ["Espace indisponible."] } };
  }

  const admin = createSupabaseAdmin();

  const { data: userId } = await admin.rpc("get_user_id_by_email", {
    p_email: parsed.data.email,
  });

  if (userId) {
    const { data: member } = await admin
      .from("tenant_members")
      .select("user_id")
      .eq("tenant_id", tenant.id)
      .eq("user_id", userId)
      .maybeSingle();

    if (member) {
      const supabase = await createSupabaseServer();
      // En PKCE, Supabase ne propage pas `type=recovery` dans le redirect final
      // (seul `?code=` arrive). On passe donc explicitement `next` pour que le
      // callback route vers la page de redéfinition.
      const redirectTo = buildTenantAuthCallbackUrl(
        subdomain,
        "/admin/reset-password",
      );
      await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo,
      });
    }
  }

  // Toujours ok=true côté UI : aucune fuite sur l'existence du compte ni
  // sur son appartenance au tenant.
  return { ok: true };
}

/**
 * Réinitialisation par téléphone (étape 1) : envoi du code (WhatsApp, sinon
 * SMS). Même règle que le login par code — seul un membre de CET espace reçoit
 * un code, réponse constante — donc on délègue à l'action du login.
 */
export async function adminPhoneResetRequestAction(
  prev: OtpRequestState | undefined,
  formData: FormData,
): Promise<OtpRequestState> {
  return requestAdminOtpAction(prev, formData);
}

/**
 * Réinitialisation par téléphone (étape 2) : la vérification du code ouvre une
 * session, ce qui permet à `/admin/reset-password` (qui exige simplement un
 * utilisateur authentifié) de définir le nouveau mot de passe.
 */
export async function adminPhoneResetVerifyAction(
  _prev: LoginState | undefined,
  formData: FormData,
): Promise<LoginState> {
  const subdomain = String(formData.get("subdomain") ?? "").trim();
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const token = String(formData.get("code") ?? "").trim();
  if (!subdomain || !phone || !/^\d{6}$/.test(token)) {
    return { error: "Code invalide" };
  }

  const tenant = await getTenantBySubdomain(subdomain);
  if (!tenant || tenant.status !== "active") {
    return { error: "Espace indisponible" };
  }

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.verifyOtp({
    phone,
    token,
    type: "sms",
  });
  if (error || !data.user) return { error: "Code invalide ou expiré" };

  const denied = await checkTenantMemberAccess(data.user.id, tenant.id);
  if (denied) {
    await supabase.auth.signOut();
    return { error: "Code invalide ou expiré" };
  }

  return { redirectTo: "/admin/reset-password" };
}
