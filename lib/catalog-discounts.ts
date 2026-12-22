import { fetchLeafwater } from "@/lib/leafwater-fetch";
import { leafwaterApiBase } from "@/lib/leafwater-api-base";
import { readDiscountPercent } from "@/lib/product-slot-utils";

type CatalogProduct = {
  _id?: string;
  id?: string;
  name?: string;
  discount?: unknown;
  retailPrice?: number;
  retail_price?: number;
};

function indexProduct(map: Map<string, CatalogProduct>, product: CatalogProduct) {
  const raw = String(product._id || product.id || "");
  const clean = raw.replace(/^products\//, "");
  if (raw) map.set(raw, product);
  if (clean) {
    map.set(clean, product);
    map.set(`products/${clean}`, product);
  }
  const name = String(product.name || "").toUpperCase().trim();
  if (name) map.set(name, product);
}

/** Every catalog product, keyed by id, products/id, and uppercase name. Always hits the API. */
export async function loadCatalogProductMap(): Promise<Map<string, CatalogProduct>> {
  const API_BASE = leafwaterApiBase();
  const map = new Map<string, CatalogProduct>();
  if (!API_BASE) return map;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = String(process.env.NEXT_PUBLIC_DB_TOKEN || "").trim();
  if (token) headers["x-db-token"] = token;

  let page = 1;
  const limit = 100;
  while (page <= 20) {
    const response = await fetchLeafwater(
      `${API_BASE}/product/fetch-by-filter?page=${page}&limit=${limit}`,
      { headers, cache: "no-store" }
    );
    if (!response.ok) break;
    const result = await response.json().catch(() => null);
    const products = result?.data?.[0]?.products || result?.data || [];
    if (!Array.isArray(products) || products.length === 0) break;
    products.forEach((product) => indexProduct(map, product));
    if (products.length < limit) break;
    page += 1;
  }

  return map;
}

export function findCatalogProduct(
  map: Map<string, CatalogProduct>,
  productId: string,
  productName?: string
): CatalogProduct | undefined {
  const raw = String(productId || "");
  const clean = raw.replace(/^products\//, "");
  return (
    map.get(raw) ||
    map.get(clean) ||
    (clean ? map.get(`products/${clean}`) : undefined) ||
    (productName ? map.get(productName.toUpperCase().trim()) : undefined)
  );
}

export function catalogDiscountPercent(product: CatalogProduct | undefined): number {
  return readDiscountPercent(product?.discount);
}

export function catalogRetailPrice(product: CatalogProduct | undefined): number {
  const raw = Number(product?.retailPrice ?? product?.retail_price ?? 0);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}
