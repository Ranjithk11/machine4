import { NextResponse } from "next/server";
import { getAmazonPayConfig, getAmazonPayStatus, isAmazonPayFailure, isAmazonPaySuccess } from "@/lib/amazonPay";
import { readAmazonPayIpn } from "@/lib/amazonPayIpn";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { orderId?: string; qrCodeId?: string } | null;
    const orderId = body?.orderId?.trim() || "";
    if (!orderId) {
      return NextResponse.json({ success: false, error: { message: "Missing orderId" } }, { status: 400 });
    }

    const ipn = readAmazonPayIpn(orderId);
    if (ipn && isAmazonPaySuccess(ipn.status)) {
      return NextResponse.json({
        success: true,
        paid: true,
        failed: false,
        status: ipn.status,
        orderId,
        paymentId: ipn.paymentId || body?.qrCodeId || orderId,
      });
    }
    if (ipn && isAmazonPayFailure(ipn.status)) {
      return NextResponse.json({
        success: true,
        paid: false,
        failed: true,
        status: ipn.status,
        orderId,
        paymentId: ipn.paymentId || body?.qrCodeId || orderId,
      });
    }

    const cfg = getAmazonPayConfig();
    if (!cfg) {
      return NextResponse.json({ success: false, error: { message: "Missing Amazon Pay credentials" } }, { status: 500 });
    }

    const result = await getAmazonPayStatus(cfg, orderId);
    if (!result.ok) {
      const message = typeof result.data.message === "string" ? result.data.message : "Failed to check Amazon Pay status";
      return NextResponse.json({ success: false, error: { message }, status: result.data.status }, { status: result.status || 502 });
    }

    const status = typeof result.data.status === "string" ? result.data.status : "";
    const amazonId = typeof result.data.amazonChargeId === "string" ? result.data.amazonChargeId : "";
    const paid = isAmazonPaySuccess(status);
    return NextResponse.json({
      success: true,
      paid,
      failed: isAmazonPayFailure(status),
      status,
      orderId,
      paymentId: amazonId || body?.qrCodeId || orderId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to check Amazon Pay status";
    console.error("[amazonpay check-payment]", err);
    return NextResponse.json({ success: false, error: { message } }, { status: 500 });
  }
}
