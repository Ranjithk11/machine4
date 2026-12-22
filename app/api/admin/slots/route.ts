import { NextRequest, NextResponse } from "next/server";
import {
  catalogDiscountPercent,
  catalogRetailPrice,
  findCatalogProduct,
  loadCatalogProductMap,
} from "@/lib/catalog-discounts";
import {
  sendAllSlotsUpdate,
  maybeDailyFullSync,
  maybeMorningInventorySync,
} from "@/lib/slot-webhook";
import { isDrReddysProduct } from "@/lib/product-slot-utils";

export const dynamic = "force-dynamic";

// Check if we're running on Vercel (serverless) or locally
const IS_VERCEL = process.env.VERCEL === "1";

// GET all vending slots
export async function GET() {
  try {
    if (IS_VERCEL) {
      // Return empty slots object when on Vercel (SQLite not available)
      return NextResponse.json({});
    }

    const { adminDb } = await import("@/lib/admin-db");
    const slots = adminDb.getAllSlots();
    const overrides = adminDb.getAllProductOverrides();

    for (const slot of Object.values(slots)) {
      if (!slot.product_id) continue;
      const cleanId = String(slot.product_id).replace(/^products\//, "");
      const override = overrides[cleanId] || overrides[String(slot.product_id)];
      const overridePrice = Number(override?.retail_price);
      if (
        override?.retail_price !== undefined &&
        override?.retail_price !== null &&
        Number.isFinite(overridePrice) &&
        overridePrice >= 50
      ) {
        slot.retail_price = overridePrice;
      }
    }

    // Push the full slot map to the webhook once per calendar day. The machine
    // polls this endpoint regularly, so this guarantees a daily sync even when
    // nothing was changed. Fire-and-forget so it never delays the response.
    maybeDailyFullSync();
    // 9 AM + 6 PM IST: all 60 slots → inventory Make webhook.
    maybeMorningInventorySync();

    return NextResponse.json(slots, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (error) {
    console.error("Error fetching slots:", error);
    return NextResponse.json(
      { success: false, message: "Failed to load slots", error: String((error as Error)?.message || error) },
      { status: 500 }
    );
  }
}

async function fetchCatalogPricing(
  productId: string,
  productName: string
): Promise<{ discount: number | null; retailPrice: number | null }> {
  const empty = { discount: null, retailPrice: null };
  try {
    const map = await loadCatalogProductMap();
    if (map.size === 0) {
      console.warn("[fetchCatalogPricing] Catalog fetch returned no products");
      return empty;
    }

    const product = findCatalogProduct(map, productId, productName);
    if (!product) {
      console.warn(`[fetchCatalogPricing] Product not found: ${productId} / ${productName}`);
      return empty;
    }

    const drReddys =
      isDrReddysProduct(product) || isDrReddysProduct({ name: productName });
    const percent = drReddys ? 0 : catalogDiscountPercent(product);
    const retailPrice = catalogRetailPrice(product);
    return {
      discount: percent > 0 ? percent : 0,
      retailPrice: retailPrice > 0 ? retailPrice : null,
    };
  } catch (error) {
    console.error("[fetchCatalogPricing] Error:", error);
    return empty;
  }
}

// POST to assign product to slot
export async function POST(request: NextRequest) {
  try {
    if (IS_VERCEL) {
      return NextResponse.json(
        { success: false, message: "Database not available in this environment" },
        { status: 503 }
      );
    }

    const { adminDb } = await import("@/lib/admin-db");
    const body = await request.json();
    const { slot_id, product_id, quantity = 0, product_name, category, retail_price, image_url, discount_value } = body;

    console.log(`[POST /api/admin/slots] Request body:`, body);

    if (!slot_id) {
      return NextResponse.json(
        { success: false, message: "Slot ID is required" },
        { status: 400 }
      );
    }

    if (quantity > 10) {
      return NextResponse.json(
        { success: false, message: "Maximum quantity per slot is 10" },
        { status: 400 }
      );
    }

    const parsedSlotId = parseInt(slot_id);
    const existingSlot = adminDb.getSlot(parsedSlotId);
    const previousProductId = existingSlot?.product_id ?? null;
    const previousProductName = existingSlot?.product_name ?? undefined;

    let parsedRetailPrice =
      retail_price !== undefined && retail_price !== null && retail_price !== ""
        ? parseFloat(String(retail_price))
        : undefined;

    // Auto-fetch discount from API if not provided and product_id is given
    let finalDiscountValue = discount_value !== undefined && discount_value !== null && discount_value !== "" ? parseFloat(discount_value) : undefined;

    console.log(`[POST /api/admin/slots] Initial discount_value: ${discount_value}, finalDiscountValue: ${finalDiscountValue}`);

    if (product_id && product_name) {
      console.log(`[POST /api/admin/slots] Fetching catalog price/discount for ${product_name} (${product_id})`);
      const catalog = await fetchCatalogPricing(String(product_id), String(product_name));
      if (isDrReddysProduct({ name: product_name })) {
        finalDiscountValue = 0;
        console.log(`[POST /api/admin/slots] Ignoring discount for Dr. Reddy's product: ${product_name}`);
      } else if (catalog.discount !== null) {
        finalDiscountValue = catalog.discount;
        console.log(`[POST /api/admin/slots] Catalog discount ${catalog.discount}% for ${product_name}`);
      } else if (finalDiscountValue === undefined) {
        console.log(`[POST /api/admin/slots] No discount found for ${product_name}`);
      }
      if (
        (parsedRetailPrice === undefined || Number.isNaN(parsedRetailPrice)) &&
        catalog.retailPrice
      ) {
        parsedRetailPrice = catalog.retailPrice;
      }
    } else if (isDrReddysProduct({ name: product_name })) {
      finalDiscountValue = 0;
    } else {
      console.log(`[POST /api/admin/slots] Skipping discount fetch, missing product info`);
    }

    // Pass product info for external API products
    const productInfo = {
      name: product_name,
      category: category,
      retail_price: parsedRetailPrice,
      image_url: image_url,
      discount_value: finalDiscountValue,
    };

    const slot = adminDb.assignProductToSlot(
      parsedSlotId,
      product_id ?? null,
      parseInt(quantity),
      productInfo
    );

    if (!slot) {
      return NextResponse.json(
        { success: false, message: "Slot not found" },
        { status: 404 }
      );
    }

    const cleanProductId = product_id ? String(product_id).replace(/^products\//, '') : null;

    if (cleanProductId) {
      if (parsedRetailPrice !== undefined && !Number.isNaN(parsedRetailPrice)) {
        // Persist the admin/slot price so slots GET and catalog sync keep it.
        adminDb.setProductOverride(cleanProductId, {
          name: product_name,
          category: category,
          retail_price: parsedRetailPrice,
        });
        adminDb.updateSlotsRetailPriceForProduct(cleanProductId, parsedRetailPrice, product_name);
      }
      adminDb.syncProductInventoryFromSlots(cleanProductId, product_name);
    } else if (previousProductId) {
      adminDb.syncProductInventoryFromSlots(String(previousProductId), previousProductName);
    }

    // Send webhook with all slot information after the change. A null product
    // means the slot was cleared/removed; otherwise it's an assignment/edit.
    sendAllSlotsUpdate(
      [parsedSlotId],
      product_id ? "slot_assignment" : "slot_removed"
    );

    return NextResponse.json({
      success: true,
      message: `Slot ${slot_id} updated successfully`,
      slot,
    });
  } catch (error) {
    console.error("Error assigning product to slot:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Failed to assign product",
        error: String((error as Error)?.message || error),
      },
      { status: 500 }
    );
  }
}

// Sync all slots to webhook (for first-time deployment or manual sync)
export async function PATCH(request: NextRequest) {
  try {
    if (IS_VERCEL) {
      return NextResponse.json(
        { success: false, message: "Database not available in this environment" },
        { status: 503 }
      );
    }

    const { adminDb } = await import("@/lib/admin-db");
    const body = await request.json();
    const { action } = body;

    if (action === "sync_webhook") {
      // Manually push all slots to the webhook.
      const count = Object.keys(adminDb.getAllSlots()).length;
      await sendAllSlotsUpdate([], "manual_sync");

      return NextResponse.json({
        success: true,
        message: "All slots synced to webhook",
        count,
      });
    }

    return NextResponse.json(
      { success: false, message: "Invalid action" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Error syncing slots to webhook:", error);
    return NextResponse.json(
      { success: false, message: "Failed to sync slots" },
      { status: 500 }
    );
  }
}
