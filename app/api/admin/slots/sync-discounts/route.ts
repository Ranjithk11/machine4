import { NextResponse } from "next/server";
import {
  catalogDiscountPercent,
  catalogRetailPrice,
  findCatalogProduct,
  loadCatalogProductMap,
} from "@/lib/catalog-discounts";
import { isDrReddysProduct } from "@/lib/product-slot-utils";

export const dynamic = "force-dynamic";

// POST - Sync slot prices and discounts from the live catalog.
export async function POST() {
  try {
    const productMap = await loadCatalogProductMap();

    if (productMap.size === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Could not fetch products from API",
          skipped: true,
        },
        { status: 200 }
      );
    }

    const { sqliteDb } = await import("@/lib/sqlite-db");
    const slots = Object.values(sqliteDb.getAllSlots());
    let updated = 0;
    let unchanged = 0;
    let missing = 0;
    const missingProducts: { slot_id: number; product_name?: string }[] = [];

    for (const slot of slots) {
      if (!slot.product_id || !slot.product_name) continue;

      const product = findCatalogProduct(productMap, String(slot.product_id), slot.product_name);
      if (!product) {
        missing++;
        missingProducts.push({ slot_id: slot.slot_id, product_name: slot.product_name });
        continue;
      }

      const drReddys =
        isDrReddysProduct(product) || isDrReddysProduct({ name: slot.product_name });
      const percent = drReddys ? 0 : catalogDiscountPercent(product);
      const catalogPrice = catalogRetailPrice(product);
      const currentDiscount = Number(slot.discount_value);
      const currentPrice = Number(slot.retail_price);
      const cleanId = String(slot.product_id).replace(/^products\//, "");
      const override = sqliteDb.getProductOverride(cleanId) || sqliteDb.getProductOverride(String(slot.product_id));
      const localPrice = Number(override?.retail_price);
      const hasLocalPrice =
        override?.retail_price !== undefined &&
        override?.retail_price !== null &&
        Number.isFinite(localPrice) &&
        localPrice > 0 &&
        !(localPrice < 50 && catalogPrice >= 50);
      const nextPrice = hasLocalPrice
        ? localPrice
        : catalogPrice > 0
          ? catalogPrice
          : slot.retail_price;
      const discountSame = Number.isFinite(currentDiscount) && currentDiscount === percent;
      const priceSame = Number.isFinite(Number(nextPrice)) && Number(currentPrice) === Number(nextPrice);
      if (discountSame && priceSame) {
        unchanged++;
        continue;
      }

      sqliteDb.assignProductToSlot(slot.slot_id, slot.product_id, slot.quantity || 0, {
        name: slot.product_name,
        category: slot.category,
        retail_price: nextPrice,
        image_url: slot.image_url,
        discount_value: percent,
      });
      updated++;
    }

    return NextResponse.json({
      success: true,
      updated,
      unchanged,
      missing,
      missingProducts,
      noDiscount: missing,
      skipped: unchanged,
      totalSlots: slots.length,
    });
  } catch (error: any) {
    console.error("[sync-discounts] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to sync discounts",
        skipped: true,
      },
      { status: 200 }
    );
  }
}

export async function GET() {
  return POST();
}
