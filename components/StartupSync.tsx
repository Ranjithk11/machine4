"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Poll every 5 minutes so 9 AM / 6 PM IST inventory webhooks can fire while the kiosk is on. */
const MORNING_INVENTORY_TICK_MS = 5 * 60 * 1000;

export const SLOT_DISCOUNTS_SYNCED_EVENT = "slot-discounts-synced";

let discountSyncInFlight: Promise<boolean> | null = null;

/** Pull catalog discounts onto slots. A page that opens during a sync shares that fetch. */
export function syncSlotDiscounts(): Promise<boolean> {
  if (discountSyncInFlight) return discountSyncInFlight;
  discountSyncInFlight = fetch("/api/admin/slots/sync-discounts", {
    method: "POST",
    cache: "no-store",
  })
    .then(async (res) => {
      const data = await res.json().catch(() => null);
      if (data?.success) {
        console.log(
          `[StartupSync] Catalog prices/discounts synced: ${data.updated} updated, ${data.unchanged ?? data.skipped} unchanged, ${data.missing ?? 0} missing`
        );
        return true;
      }
      return false;
    })
    .catch(() => false)
    .finally(() => {
      discountSyncInFlight = null;
    });
  return discountSyncInFlight;
}

/**
 * Refreshes slot prices and discounts from the catalog on every page.
 * Also periodically ticks the 9 AM + 6 PM IST 60-slot inventory webhook scheduler.
 * No UI rendered.
 */
export default function StartupSync() {
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    syncSlotDiscounts()
      .then((ok) => {
        if (!cancelled && ok) {
          window.dispatchEvent(new Event(SLOT_DISCOUNTS_SYNCED_EVENT));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  useEffect(() => {
    const tickMorningInventory = () => {
      fetch("/api/cron/morning-slot-inventory", { cache: "no-store" }).catch(() => {});
    };

    // Immediate check (covers restart after a schedule window), then every 5 minutes.
    tickMorningInventory();
    const id = window.setInterval(tickMorningInventory, MORNING_INVENTORY_TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  return null;
}
