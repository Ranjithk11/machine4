import { NextResponse } from "next/server";
import { generateAmazonPayQr, getAmazonPayConfig, newMerchantOrderId } from "@/lib/amazonPay";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { amount?: number } | null;
    const amount = body?.amount;
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ success: false, error: { message: "Invalid amount" } }, { status: 400 });
    }

    const cfg = getAmazonPayConfig();
    if (!cfg) {
      return NextResponse.json(
        {
          success: false,
          error: {
            message: "Missing Amazon Pay credentials. Set AMAZONPAY_MERCHANT_ID, AMAZONPAY_ACCESS_KEY, AMAZONPAY_SECRET_KEY, and AMAZONPAY_STORE_ID.",
          },
        },
        { status: 500 }
      );
    }

    const orderId = newMerchantOrderId();
    const result = await generateAmazonPayQr(cfg, Math.round(amount), orderId);
    if (!result.ok) {
      const message = typeof result.data.message === "string" ? result.data.message : "Failed to create Amazon Pay QR";
      console.error("[amazonpay create-qr]", result.status, result.data);
      return NextResponse.json({ success: false, error: { message } }, { status: result.status || 502 });
    }

    const payload = (result.data.qrPayload ?? {}) as { qrString?: string; qrImage?: string };
    const tokenId = typeof result.data.tokenId === "string" ? result.data.tokenId : orderId;
    const qrString = typeof payload.qrString === "string" ? payload.qrString : "";
    const qrImage = typeof payload.qrImage === "string" ? payload.qrImage : "";

    return NextResponse.json({
      success: true,
      data: {
        orderId,
        qrCodeId: tokenId,
        tokenId,
        imageContent: qrString,
        imageUrl: qrImage ? `data:image/jpeg;base64,${qrImage}` : "",
        expiresAt: result.expiresAt,
        expiresInSeconds: result.expiresInSeconds,
        amount: Math.round(amount),
        currency: "INR",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create Amazon Pay QR";
    console.error("[amazonpay create-qr]", err);
    return NextResponse.json({ success: false, error: { message } }, { status: 500 });
  }
}
