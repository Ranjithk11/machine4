import { NextResponse } from "next/server";
import { fetchLeafwater } from "@/lib/leafwater-fetch";
import { leafwaterApiBase } from "@/lib/leafwater-api-base";

export const dynamic = "force-dynamic";

const API_BASE = leafwaterApiBase();
const DB_TOKEN = process.env.NEXT_PUBLIC_DB_TOKEN;

async function fetchFromApi(path: string) {
  if (!API_BASE) return null;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (DB_TOKEN) headers["x-db-token"] = DB_TOKEN;

  try {
    const res = await fetchLeafwater(`${API_BASE}${path}`, {
      cache: "no-store",
      headers,
    });
    if (!res.ok) return null;
    return res.json();
  } catch (err) {
    console.warn("[catalog/categories] Upstream fetch failed:", err);
    return null;
  }
}

/** Derive categories from a product list when the categories API is down. */
function categoriesFromProducts(products: any[]) {
  const seen = new Map<string, { _id: string; title: string }>();
  products.forEach((p) => {
    const cat = p?.productCategory;
    const title = String(cat?.title ?? cat?.name ?? p?.category ?? "").trim();
    if (!title) return;
    const id = String(
      cat?._id ?? cat?.id ?? p?.categoryId ?? p?.catId ?? ""
    ).trim() || `cat-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    if (seen.has(id)) return;
    seen.set(id, { _id: id, title });
  });
  return Array.from(seen.values()).sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
  );
}

export async function GET() {
  try {
    const result = await fetchFromApi("/product/get-product-categories");
    let categories: any[] = [];

    if (Array.isArray(result?.data)) {
      categories = result.data;
    }

    if (categories.length === 0) {
      const productsResult = await fetchFromApi(
        "/product/fetch-by-filter?limit=1000&page=1&hasBrand=true&isShopifyAvailable=true"
      );
      const products =
        productsResult?.data?.[0]?.products || productsResult?.data || [];
      categories = categoriesFromProducts(Array.isArray(products) ? products : []);
    }

    return NextResponse.json({
      success: true,
      data: [
        { _id: "all", title: "All" },
        ...categories
          .map((c: any) => ({
            _id: String(c?._id ?? c?.id ?? "").trim(),
            title: String(c?.title ?? c?.name ?? "").trim(),
          }))
          .filter((c) => c._id && c.title && c._id !== "all"),
      ],
    });
  } catch (error) {
    console.error("[catalog/categories] Error:", error);
    return NextResponse.json({
      success: true,
      data: [{ _id: "all", title: "All" }],
    });
  }
}
