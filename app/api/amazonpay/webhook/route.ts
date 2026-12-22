import { NextResponse } from "next/server";
import { rememberAmazonPayIpn } from "@/lib/amazonPayIpn";

export const runtime = "nodejs";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

export async function POST(req: Request) {
  const text = await req.text();
  let body: Record<string, unknown> | null = null;
  try {
    body = asRecord(JSON.parse(text));
  } catch {
    body = null;
  }

  const type = typeof body?.Type === "string" ? body.Type : "";
  if (type === "SubscriptionConfirmation") {
    const subscribeUrl = typeof body?.SubscribeURL === "string" ? body.SubscribeURL : "";
    if (subscribeUrl) {
      try {
        await fetch(subscribeUrl);
        console.log("[amazonpay webhook] SNS subscription confirmed");
      } catch (err) {
        console.error("[amazonpay webhook] Could not confirm SNS subscription", err);
      }
    }
    return new NextResponse("ok", { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  const messageText = typeof body?.Message === "string" ? body.Message : "";
  let message = asRecord(body);
  if (messageText) {
    try {
      message = asRecord(JSON.parse(messageText)) ?? message;
    } catch {
      message = message;
    }
  }

  const orderId =
    (typeof message?.merchantOrderId === "string" && message.merchantOrderId) ||
    (typeof message?.orderId === "string" && message.orderId) ||
    (typeof message?.chargeId === "string" && message.chargeId) ||
    "";
  const status = typeof message?.status === "string" ? message.status : "";
  const paymentId =
    (typeof message?.amazonChargeId === "string" && message.amazonChargeId) ||
    (typeof message?.amazonTransactionId === "string" && message.amazonTransactionId) ||
    "";
  if (orderId && status) rememberAmazonPayIpn(orderId, status, paymentId || undefined);

  return new NextResponse("ok", { status: 200, headers: { "Content-Type": "text/plain" } });
}
