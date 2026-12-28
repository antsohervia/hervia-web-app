import "server-only";
import {
  getMessageStatus,
  sendOtpMessage,
  type SentChannel,
  type SentMessageStatus,
} from "@/lib/sms/sent";
import { maskPhone } from "@/lib/sms/phone";

/**
 * Acheminement d'un code OTP : WhatsApp d'abord, SMS sinon.
 *
 * L'utilisateur ne choisit pas le canal. Sent ne dit pas à l'avance si un
 * numéro a WhatsApp : l'absence de compte remonte de façon asynchrone
 * (`FAILED`, reason_code `DELIVERY_007`). On envoie donc sur WhatsApp, on
 * surveille le statut, et on bascule en SMS avec le MÊME code si WhatsApp
 * échoue ou n'est pas délivré à temps.
 *
 * Le code ne vit qu'en mémoire, le temps de cet appel (lancé dans `after()`
 * par le hook Supabase) : il n'est jamais stocké.
 */

/** Intervalle entre deux lectures de statut. */
const POLL_INTERVAL_MS = 3_000;

/**
 * Au-delà, un WhatsApp non délivré (téléphone hors ligne, message bloqué en
 * `SENT`) cède la place au SMS. Si le WhatsApp arrive malgré tout, le client
 * reçoit deux fois le même code : sans conséquence.
 */
const WHATSAPP_DEADLINE_MS = 30_000;

const DELIVERED: ReadonlySet<SentMessageStatus> = new Set(["DELIVERED", "READ"]);
const FAILED: ReadonlySet<SentMessageStatus> = new Set([
  "FAILED",
  "BLOCKED",
  "FILTERED",
  "CANCELLED",
]);

type WhatsappOutcome =
  | { kind: "delivered" }
  | { kind: "failed"; reason: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function watchWhatsapp(
  messageId: string,
): Promise<WhatsappOutcome> {
  const deadline = Date.now() + WHATSAPP_DEADLINE_MS;
  let last: string = "unknown";

  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    const current = await getMessageStatus(messageId);
    if (!current) continue;
    last = current.status;
    if (DELIVERED.has(current.status)) return { kind: "delivered" };
    if (FAILED.has(current.status)) {
      return {
        kind: "failed",
        reason: `${current.status}${current.reasonCode ? ` ${current.reasonCode}` : ""}`,
      };
    }
  }

  return { kind: "failed", reason: `timeout (dernier statut : ${last})` };
}

async function send(
  channel: SentChannel,
  phone: string,
  otp: string,
  key: string,
) {
  return sendOtpMessage({
    to: phone,
    channel,
    code: otp,
    // Un rejeu du hook par Supabase (même webhook-id) ne refacture pas.
    idempotencyKey: `${key}:${channel}`,
  });
}

/**
 * Envoie `otp` au numéro E.164 `phone`. `key` identifie la demande d'OTP
 * (le `webhook-id` du hook) et sert de clé d'idempotence côté Sent.
 */
export async function deliverOtp(args: {
  phone: string;
  otp: string;
  key: string;
}): Promise<void> {
  const { phone, otp, key } = args;
  const masked = maskPhone(phone);

  const wa = await send("whatsapp", phone, otp, key);

  if (wa.ok && wa.providerMessageId) {
    const outcome = await watchWhatsapp(wa.providerMessageId);
    if (outcome.kind === "delivered") {
      console.info("[otp-delivery] delivered", {
        to: masked,
        channel: "whatsapp",
      });
      return;
    }
    console.warn("[otp-delivery] whatsapp not delivered, falling back to sms", {
      to: masked,
      reason: outcome.reason,
    });
  } else {
    console.warn("[otp-delivery] whatsapp send rejected, falling back to sms", {
      to: masked,
      error: wa.ok ? "missing message id" : wa.error,
    });
    // Sans identifiant on ne peut pas suivre le WhatsApp accepté : on double
    // en SMS plutôt que de laisser le client sans code.
  }

  const sms = await send("sms", phone, otp, key);
  if (sms.ok) {
    console.info("[otp-delivery] sent", { to: masked, channel: "sms" });
  } else {
    console.error("[otp-delivery] sms send failed", {
      to: masked,
      error: sms.error,
    });
  }
}
