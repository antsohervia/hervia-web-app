import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { getAuthSmsHookSecret } from "@/lib/env";
import { verifyStandardWebhook } from "@/lib/email/verify-hook";
import { deliverOtp } from "@/lib/auth/otp-delivery";

// crypto Node : runtime Node.js requis.
export const runtime = "nodejs";

// La cascade WhatsApp → SMS tourne dans `after()` : jusqu'à ~30 s de suivi du
// WhatsApp, puis l'envoi SMS. `after` vit dans la durée max de la route.
export const maxDuration = 60;

/**
 * Send SMS Hook Supabase — jumeau de `/api/auth/send-email`.
 *
 * Supabase génère, expire et vérifie l'OTP ; cette route ne fait que
 * l'acheminer via Sent, par WhatsApp d'abord puis SMS (cf.
 * `lib/auth/otp-delivery.ts`). On ne stocke jamais le code.
 */

type HookPayload = {
  metadata?: { name?: string };
  user?: {
    phone?: string;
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

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const webhookId = req.headers.get("webhook-id");

  const ok = verifyStandardWebhook({
    secret: getAuthSmsHookSecret(),
    id: webhookId,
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

  // Supabase stocke le numéro sans `+` ; Sent attend du E.164.
  const to = phone.startsWith("+") ? phone : `+${phone}`;

  // Répondre 200 tout de suite : le hook Supabase a un timeout de 5 s.
  // `webhookId` est non nul ici (vérifié par la signature) et sert de clé
  // d'idempotence côté Sent.
  after(() => deliverOtp({ phone: to, otp, key: webhookId as string }));

  return NextResponse.json({}, { status: 200 });
}
