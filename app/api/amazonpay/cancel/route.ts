import { NextResponse } from "next/server";
import { cancelAmazonPayQr, getAmazonPayConfig, getAmazonPayStatus, isAmazonPaySuccess } from "@/lib/amazonPay";

export const runtime = "nodejs";

type CancelReason = "SESSION_EXPIRED" | "USER_CANCELLATION" | "DEVICE_GENERATED_CANCELLATION";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { orderId?: string; reason?: CancelReason } | null;
    const orderId = body?.orderId?.trim() || "";
    const reason: CancelReason =
      body?.reason === "SESSION_EXPIRED" || body?.reason === "DEVICE_GENERATED_CANCELLATION"
        ? body.reason
        : "USER_CANCELLATION";
    if (!orderId) {
      return NextResponse.json({ success: false, error: { message: "Missing orderId" } }, { status: 400 });
    }

    const cfg = getAmazonPayConfig();
    if (!cfg) {
      return NextResponse.json({ success: false, error: { message: "Missing Amazon Pay credentials" } }, { status: 500 });
    }

    const statusResult = await getAmazonPayStatus(cfg, orderId);
    const status = typeof statusResult.data.status === "string" ? statusResult.data.status : "";
    if (statusResult.ok && isAmazonPaySuccess(status)) {
      const amazonId = typeof statusResult.data.amazonChargeId === "string" ? statusResult.data.amazonChargeId : orderId;
      return NextResponse.json({ success: true, paid: true, status, orderId, paymentId: amazonId });
    }

    const cancel = await cancelAmazonPayQr(cfg, orderId, reason);
    if (!cancel.ok) {
      const message = typeof cancel.data.message === "string" ? cancel.data.message : "Failed to cancel Amazon Pay QR";
      console.error("[amazonpay cancel]", cancel.status, cancel.data);
      return NextResponse.json({ success: false, error: { message }, status }, { status: cancel.status || 502 });
    }

    return NextResponse.json({ success: true, paid: false, status: cancel.data.status || status, orderId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to cancel Amazon Pay QR";
    console.error("[amazonpay cancel]", err);
    return NextResponse.json({ success: false, error: { message } }, { status: 500 });
  }
}
