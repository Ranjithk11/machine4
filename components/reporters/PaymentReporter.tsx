"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  paymentWebhookDedupeKeys,
  sendPaymentWebhook,
  type PaymentUserInfo,
  type PaymentProductInfo,
  type PaymentTransactionInfo,
} from "@/utils/webhook";
import { resolvePaymentForWebhook } from "@/lib/resolveWebhookPayment";
import type { SpinWheelWebhookPayload } from "@/lib/spin-wheel/webhook";
import type { KioskJourneyWebhook } from "@/lib/kiosk-journey";
import { isPlaceholderCustomerName } from "@/lib/machineContext";

interface PaymentReporterProps {
  active: boolean;
  user?: PaymentUserInfo;
  products?: PaymentProductInfo[];
  transaction?: PaymentTransactionInfo;
  selectedSlots?: (string | number)[];
  machineLocation?: string;
  machineName?: string;
  spinWheel?: SpinWheelWebhookPayload | null;
  journey?: KioskJourneyWebhook | null;
}

export default function PaymentReporter({
  active,
  user,
  products,
  transaction,
  selectedSlots,
  machineLocation,
  machineName,
  spinWheel,
  journey,
}: PaymentReporterProps) {
  const lastFiredKeyRef = useRef<string | null>(null);

  // Stabilize identity so parent re-renders (new products[] each time) don't re-trigger.
  const txIdentity = useMemo(
    () =>
      [
        transaction?.orderId || "",
        transaction?.paymentId || "",
        transaction?.qrCodeId || "",
        transaction?.amount ?? "",
        transaction?.method || "",
      ].join("|"),
    [
      transaction?.orderId,
      transaction?.paymentId,
      transaction?.qrCodeId,
      transaction?.amount,
      transaction?.method,
    ]
  );

  useEffect(() => {
    if (!active) return;
    if (!transaction?.orderId && !transaction?.paymentId && !transaction?.qrCodeId) {
      return;
    }

    let cancelled = false;

    void (async () => {
      const resolvedTx =
        (await resolvePaymentForWebhook(transaction)) || transaction;
      if (cancelled) return;
      if (!resolvedTx.orderId && !resolvedTx.paymentId) return;

      const scanPurchase =
        journey?.path === "scan" && Boolean(String(journey.scan_id || "").trim());
      const customerName = String(user?.name || "").trim();
      const customerPhone = String(user?.phone || "").trim();
      // Questionnaire name and mobile are required for a scanned purchase.
      // Wait until they are available instead of sending the walk-in fallback.
      if (
        scanPurchase &&
        (isPlaceholderCustomerName(customerName) || !customerPhone)
      ) {
        return;
      }

      const keys = paymentWebhookDedupeKeys(resolvedTx);
      const key = keys[0] || "";
      if (!key) return;
      if (lastFiredKeyRef.current === key) return;
      // Also skip if we already fired under a sibling id (order vs payment).
      if (
        lastFiredKeyRef.current &&
        keys.some((k) => k === lastFiredKeyRef.current)
      ) {
        return;
      }
      lastFiredKeyRef.current = key;

      void sendPaymentWebhook({
        user,
        products,
        transaction: resolvedTx,
        selectedSlots,
        machineLocation,
        machineName,
        spinWheel,
        journey,
        dedupeKey: key,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [
    active,
    txIdentity,
    machineLocation,
    machineName,
    user?.name,
    user?.phone,
    user?.email,
    user?.userId,
    journey?.path,
    journey?.scan_id,
    journey?.customer_name,
    journey?.customer_phone,
  ]);

  return null;
}
