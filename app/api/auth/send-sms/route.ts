import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { getAuthSmsHookSecret } from "@/lib/env";
import { verifyStandardWebhook } from "@/lib/email/verify-hook";
import { getTenantBySubdomain } from "@/lib/tenants/repo";
import { sendSms, SMS_MAX_LENGTH } from "@/lib/sms/orange";
import { maskPhone } from "@/lib/sms/phone";

// fetch vers Orange + crypto Node : runtime Node.js requis.
export const runtime = "nodejs";

/**
 * Send SMS Hook Supabase — jumeau de `/api/auth/send-email`.
 *
 * Supabase génère, expire et vérifie l'OTP ; cette route ne fait que
 * l'acheminer vers l'API Orange. On ne stocke jamais le code.
 */

type HookPayload = {
  metadata?: { name?: string };
  user?: {
    phone?: string;
    user_metadata?: Record<string, unknown> | null;
  };
  sms?: {
    otp?: string;
  };
};

/** Réponse d'erreur au format attendu par les Auth Hooks Supabase. */
function hookError(httpCode: number, message: string) {
  return NextResponse.json(
    { error: { http_code: httpCode, message } },
    { status: httpCode },
  );
}

/**
 * Le swagger Orange plafonne le message à 160 caractères : on construit un
 * texte court, et on retombe sur une version sans nom de tenant si le nom est
 * trop long pour tenir.
 */
function buildMessage(tenantName: string, otp: string): string {
  const full = `${tenantName} : votre code de connexion est ${otp}. Valable 5 minutes. Ne le partagez pas.`;
  if (full.length <= SMS_MAX_LENGTH) return full;
  return `Votre code de connexion est ${otp}. Valable 5 minutes. Ne le partagez pas.`;
}

export async function POST(req: NextRequest) {
  const raw = await req.text();

  const ok = verifyStandardWebhook({
    secret: getAuthSmsHookSecret(),
    id: req.headers.get("webhook-id"),
    timestamp: req.headers.get("webhook-timestamp"),
    signatureHeader: req.headers.get("webhook-signature"),
    body: raw,
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  if (!ok) {
    return hookError(401, "Invalid signature");
  }

  let payload: HookPayload;
  try {
    payload = JSON.parse(raw) as HookPayload;
  } catch {
    return hookError(400, "Invalid JSON");
  }

  // Un autre hook branché sur la même URL → laisser passer sans rien envoyer.
  const hookName = payload.metadata?.name;
  if (hookName && hookName !== "send-sms") {
    return NextResponse.json({ decision: "continue" }, { status: 200 });
  }

  const phone = payload.user?.phone;
  const otp = payload.sms?.otp;

  if (!phone || !otp) {
    console.error("[send-sms-hook] Missing fields", {
      phone: !!phone,
      otp: !!otp,
      hookName,
    });
    return hookError(400, "Missing required sms fields");
  }

  // Supabase stocke le numéro sans `+` ; l'API Orange l'exige.
  const to = phone.startsWith("+") ? phone : `+${phone}`;

  // Branding : le subdomain est posé dans user_metadata au moment du
  // signInWithOtp (les actions de login le renseignent), comme pour le hook
  // email. La route /api/* n'est pas réécrite par le proxy, donc le host ne
  // porte pas l'information du tenant.
  const meta = (payload.user?.user_metadata ?? {}) as Record<string, unknown>;
  const subdomain =
    typeof meta.tenant_subdomain === "string" ? meta.tenant_subdomain : "";
  const tenant = subdomain ? await getTenantBySubdomain(subdomain) : null;
  const message = buildMessage(tenant?.name ?? "MyTransitaire", otp);

  // Répondre 200 tout de suite : le hook Supabase a un timeout de 5 s.
  after(async () => {
    const result = await sendSms({ to, message });
    if (!result.ok) {
      console.error("[send-sms-hook] SMS delivery failed", {
        to: maskPhone(to),
        error: result.error,
        retryable: result.retryable,
      });
    }
  });

  return NextResponse.json({}, { status: 200 });
}
