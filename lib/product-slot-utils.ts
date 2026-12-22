export type SlotInventoryEntry = {
  slotNumbers: number[];
  quantity: number;
};

export type SlotsMap = Record<string, SlotInventoryEntry>;

export function normalizeProductId(id: unknown): string {
  const raw = String(id ?? "").trim();
  if (!raw) return "";
  const numericMatch = raw.match(/(\d{5,})\/?$/);
  if (numericMatch?.[1]) return numericMatch[1];
  return raw.replace(/^products\//, "");
}

export function productIdKeys(id: unknown): string[] {
  const rawId = String(id ?? "").trim();
  const cleanId = normalizeProductId(id);
  return Array.from(
    new Set([rawId, cleanId, cleanId ? `products/${cleanId}` : ""].filter(Boolean))
  );
}

/** True when two product ids refer to the same catalog product. */
export function productIdsMatch(a: unknown, b: unknown): boolean {
  const aKeys = new Set(productIdKeys(a));
  return productIdKeys(b).some((key) => aKeys.has(key));
}

/** Build a lookup map keyed by every id variant (raw, normalized, products/ prefix). */
export function indexProductsById(products: any[]): Record<string, any> {
  const map: Record<string, any> = {};
  products.forEach((product) => {
    const rawId = product?.id ?? product?._id;
    if (rawId == null) return;
    productIdKeys(rawId).forEach((key) => {
      map[key] = product;
    });
  });
  return map;
}

/** Resolve a catalog product strictly by product id — never by name. */
export function findProductInMap(
  productsMap: Record<string, any>,
  productId: unknown
): any | undefined {
  for (const key of productIdKeys(productId)) {
    if (productsMap[key]) return productsMap[key];
  }
  return undefined;
}

export function mergeProductsIntoMap(
  map: Record<string, any>,
  products: any[]
): Record<string, any> {
  const next = { ...map };
  Object.entries(indexProductsById(products)).forEach(([key, product]) => {
    next[key] = product;
  });
  return next;
}

export function mergeSlotEntry(
  map: SlotsMap,
  key: string,
  slotId: number,
  quantity: number
): void {
  if (!key || !Number.isFinite(slotId)) return;
  const existing = map[key];
  if (!existing) {
    map[key] = { slotNumbers: [slotId], quantity };
    return;
  }
  if (!existing.slotNumbers.includes(slotId)) {
    existing.slotNumbers = [...existing.slotNumbers, slotId].sort((a, b) => a - b);
  }
  existing.quantity = Number(existing.quantity || 0) + quantity;
}

export function buildSlotsMap(slotsData: unknown): SlotsMap {
  const map: SlotsMap = {};
  const slotsArray = Array.isArray(slotsData)
    ? slotsData
    : Object.values((slotsData as Record<string, unknown>) || {});

  slotsArray.forEach((slot: any) => {
    if (!slot?.product_id) return;
    const rawId = String(slot.product_id);
    const cleanId = normalizeProductId(rawId);
    const quantity = Number(slot.quantity || 0);
    const slotId = Number(slot.slot_id);
    if (!Number.isFinite(slotId) || quantity <= 0) return;

    mergeSlotEntry(map, rawId, slotId, quantity);
    if (cleanId && cleanId !== rawId) mergeSlotEntry(map, cleanId, slotId, quantity);
    if (cleanId) mergeSlotEntry(map, `products/${cleanId}`, slotId, quantity);
  });

  return map;
}

/** Slots map is the source of truth for machine inventory. */
export function getSlotInfoForProduct(
  product: any,
  slotsMap: SlotsMap
): SlotInventoryEntry | undefined {
  for (const key of productIdKeys(product?.id ?? product?._id ?? product?._key)) {
    const entry = slotsMap[key];
    if (entry && entry.quantity > 0) {
      return entry;
    }
  }

  const apiSlotIds = (Array.isArray(product?.slot_ids) ? product.slot_ids : [])
    .map((id: unknown) => Number(id))
    .filter((id: number) => Number.isFinite(id))
    .sort((a: number, b: number) => a - b);

  const apiQuantity = Number(product?.quantity ?? 0);
  if (apiSlotIds.length > 0 && apiQuantity > 0) {
    return { slotNumbers: apiSlotIds, quantity: apiQuantity };
  }

  return undefined;
}

/**
 * Sum machine slot quantities for a product (same as admin dashboard inventory).
 * Includes zero-qty slots in the scan so missing assignments correctly return 0.
 */
export function getProductQuantityFromSlots(
  productId: unknown,
  slotsData: unknown
): number {
  const cleanId = normalizeProductId(productId);
  if (!cleanId) return 0;

  const slotsArray = Array.isArray(slotsData)
    ? slotsData
    : Object.values((slotsData as Record<string, unknown>) || {});

  let total = 0;
  slotsArray.forEach((slot: any) => {
    if (!slot?.product_id) return;
    if (normalizeProductId(slot.product_id) !== cleanId) return;
    const qty = Number(slot.quantity || 0);
    if (Number.isFinite(qty) && qty > 0) total += qty;
  });
  return total;
}

/** Slot numbers on this machine for a product (qty > 0 only). */
export function getProductSlotNumbersFromSlots(
  productId: unknown,
  slotsData: unknown
): number[] {
  const cleanId = normalizeProductId(productId);
  if (!cleanId) return [];

  const slotsArray = Array.isArray(slotsData)
    ? slotsData
    : Object.values((slotsData as Record<string, unknown>) || {});

  const slotNumbers: number[] = [];
  slotsArray.forEach((slot: any) => {
    if (!slot?.product_id) return;
    if (normalizeProductId(slot.product_id) !== cleanId) return;
    const qty = Number(slot.quantity || 0);
    const slotId = Number(slot.slot_id);
    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(slotId)) {
      slotNumbers.push(slotId);
    }
  });
  return slotNumbers.sort((a, b) => a - b);
}

export function isProductInMachine(product: any, slotsMap: SlotsMap): boolean {
  return (getSlotInfoForProduct(product, slotsMap)?.quantity ?? 0) > 0;
}

/** Placeholder slot prices such as 1 or 20 are not a real MRP when the catalog has one. */
function isPlaceholderSlotPrice(slotPrice: number, catalogPrice: number): boolean {
  return slotPrice > 0 && slotPrice < 50 && catalogPrice >= 50;
}

/** Admin/slot MRP when present (includes local admin override); otherwise catalog. */
export function resolveProductRetailPrice(product: any, slotsData?: unknown): number {
  const catalogPrice = Number(product?.retailPrice ?? product?.retail_price ?? 0);
  const slotPrice = getSlotRetailPriceForProduct(product?._id || product?.id, slotsData);
  if (
    typeof slotPrice === "number" &&
    Number.isFinite(slotPrice) &&
    slotPrice > 0 &&
    !isPlaceholderSlotPrice(slotPrice, catalogPrice)
  ) {
    return slotPrice;
  }
  if (Number.isFinite(catalogPrice) && catalogPrice > 0) return catalogPrice;
  if (typeof slotPrice === "number" && Number.isFinite(slotPrice) && slotPrice > 0) {
    return slotPrice;
  }
  return 0;
}

/** Machine slot price (includes override enrichment from slots GET). */
export function getSlotRetailPriceForProduct(
  productId: unknown,
  slotsData: unknown
): number | undefined {
  const cleanId = normalizeProductId(productId);
  if (!cleanId) return undefined;

  const slotsArray = Array.isArray(slotsData)
    ? slotsData
    : Object.values((slotsData as Record<string, unknown>) || {});

  for (const slot of slotsArray as any[]) {
    if (!slot?.product_id) continue;
    if (normalizeProductId(slot.product_id) !== cleanId) continue;
    const price = Number(slot.retail_price);
    if (Number.isFinite(price)) return price;
  }

  return undefined;
}

export function getSlotDiscountMap(slotsData: unknown): Record<string, number> {
  const map: Record<string, number> = {};
  const slotsArray = Array.isArray(slotsData)
    ? slotsData
    : Object.values((slotsData as Record<string, unknown>) || {});

  slotsArray.forEach((slot: any) => {
    if (!slot?.product_id) return;
    const key = normalizeProductId(slot.product_id);
    const discountValue = Number(slot.discount_value);
    if (key && Number.isFinite(discountValue) && discountValue > 0) {
      map[key] = discountValue;
    }
  });

  return map;
}

const DR_REDDYS_BRAND_ID = "78001084";

/** Dr. Reddy's products are sold at retail price; slot and catalog discounts do not apply. */
export function isDrReddysProduct(product: unknown): boolean {
  if (!product || typeof product !== "object") return false;
  const brandId = getProductBrandId(product);
  if (
    brandId === `brands/${DR_REDDYS_BRAND_ID}` ||
    brandId.endsWith(DR_REDDYS_BRAND_ID)
  ) {
    return true;
  }

  const compact = (value: unknown) =>
    String(value ?? "")
      .toLowerCase()
      .replace(/'/g, "")
      .replace(/[^a-z0-9]+/g, "");

  const brandName = compact(getProductBrandName(product));
  if (brandName.includes("drreddy")) return true;

  const record = product as Record<string, unknown>;
  const name = compact(record.name || record.product_name);
  if (name.includes("drreddy")) return true;
  const category = compact(record.category);
  return category.includes("drreddy");
}

/** Percent off from a catalog discount (number, string, or { discountType, value }). */
export function readDiscountPercent(discount: unknown): number {
  if (discount == null || discount === "") return 0;
  if (typeof discount === "number") {
    return Number.isFinite(discount) && discount > 0 ? discount : 0;
  }
  if (typeof discount === "string") {
    const parsed = parseFloat(discount);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  if (typeof discount === "object") {
    const record = discount as Record<string, unknown>;
    const raw =
      record.value ??
      record.percentage ??
      record.percent ??
      record.discountPercentage ??
      record.discountValue ??
      record.discount_value;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    const type = String(record.discountType ?? record.type ?? "PERCENTAGE").toUpperCase();
    if (type === "FLAT" || type === "FIXED" || type === "AMOUNT") return 0;
    return parsed;
  }
  return 0;
}

export function normalizeProductDiscount(
  product: any,
  slotDiscountMap?: Record<string, number>
): { value: number } | null {
  if (isDrReddysProduct(product)) return null;

  // A catalog payload includes `discount` on every fetch. Use that value and
  // do not fall back to the discount last saved on the slot.
  if (product && Object.prototype.hasOwnProperty.call(product, "discount")) {
    const catalogPercent = readDiscountPercent(product.discount);
    return catalogPercent > 0 ? { value: catalogPercent } : null;
  }

  const key = normalizeProductId(product?.id ?? product?._id);
  const slotDiscount = key ? slotDiscountMap?.[key] : undefined;
  if (slotDiscount && slotDiscount > 0) return { value: slotDiscount };

  const slotFieldDiscount = Number(product?.discount_value);
  if (Number.isFinite(slotFieldDiscount) && slotFieldDiscount > 0) {
    return { value: slotFieldDiscount };
  }

  return null;
}

export function normalizeBrandToken(value: string): string {
  let token = String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  // Handle catalog typos like "Cetaphill" vs product "Cetaphil".
  token = token.replace(/([a-z])\1+$/g, "$1");
  return token;
}

export function getProductBrandId(product: unknown): string {
  const p = product as Record<string, unknown>;
  const brand = p?.brand as Record<string, unknown> | string | undefined;
  const productBrand = p?.productBrand as Record<string, unknown> | string | undefined;
  return String(
    p?.brandId ||
      p?.brand_id ||
      (typeof brand === "object" && brand
        ? brand._id || brand.id || ""
        : "") ||
      (typeof productBrand === "object" && productBrand
        ? productBrand._id || productBrand.id || ""
        : "") ||
      (typeof brand === "string" ? brand : "") ||
      (typeof productBrand === "string" ? productBrand : "") ||
      ""
  ).trim();
}

export function getProductBrandName(product: unknown): string {
  const p = product as Record<string, unknown>;
  const brand = p?.brand as Record<string, unknown> | string | undefined;
  const productBrand = p?.productBrand as Record<string, unknown> | string | undefined;
  return String(
    (typeof brand === "object" && brand ? brand.name : "") ||
      (typeof productBrand === "object" && productBrand ? productBrand.name : "") ||
      (typeof brand === "string" ? brand : "") ||
      (typeof productBrand === "string" ? productBrand : "") ||
      p?.brandName ||
      p?.brand_name ||
      ""
  ).trim();
}

export function productMatchesBrandFilter(
  product: unknown,
  selectedBrandId: string,
  selectedBrandName?: string
): boolean {
  if (!selectedBrandId || selectedBrandId === "all") return true;

  const productName = String((product as any)?.name ?? "");
  const productNameToken = normalizeBrandToken(productName);
  const firstWord = normalizeBrandToken(productName.split(/\s+/)[0] ?? "");
  const brandToken = selectedBrandName
    ? normalizeBrandToken(selectedBrandName)
    : normalizeBrandToken(selectedBrandId);
  const productBrandNameToken = normalizeBrandToken(getProductBrandName(product));

  // 1) Exact brand-id match
  const productBrandId = getProductBrandId(product);
  if (
    productBrandId &&
    String(productBrandId).trim() === String(selectedBrandId).trim()
  ) {
    return true;
  }

  // 2) Product.brand.name matches selected brand label
  if (brandToken && productBrandNameToken) {
    if (
      productBrandNameToken === brandToken ||
      (brandToken.length >= 4 &&
        (productBrandNameToken.startsWith(brandToken) ||
          brandToken.startsWith(productBrandNameToken) ||
          productBrandNameToken.includes(brandToken) ||
          brandToken.includes(productBrandNameToken)))
    ) {
      return true;
    }
  }

  // 3) Product title matches brand (incl. multi-word brands)
  if (brandToken && productNameToken) {
    if (brandToken.length >= 3 && productNameToken.startsWith(brandToken)) {
      return true;
    }
    if (firstWord === brandToken) return true;
    if (brandToken.length >= 4 && productNameToken.includes(brandToken)) {
      return true;
    }

    const words = productName.split(/\s+/).filter(Boolean);
    let acc = "";
    for (const word of words.slice(0, 4)) {
      acc += word;
      const prefixToken = normalizeBrandToken(acc);
      if (!prefixToken) continue;
      if (prefixToken === brandToken) return true;
      if (
        brandToken.length >= 4 &&
        prefixToken.length >= 4 &&
        prefixToken.startsWith(brandToken)
      ) {
        return true;
      }
      if (prefixToken.length >= brandToken.length) break;
    }

    if (firstWord.length >= 4 && brandToken.length >= 4) {
      if (firstWord.startsWith(brandToken) || brandToken.startsWith(firstWord)) {
        return true;
      }
    }
  }

  return false;
}

export function productMatchesCategoryFilter(
  product: unknown,
  selectedCategoryId: string,
  selectedCategoryTitle?: string
): boolean {
  if (!selectedCategoryId || selectedCategoryId === "all") return true;

  const p = product as Record<string, unknown>;
  const productCategory = p?.productCategory as Record<string, unknown> | undefined;
  const categoryId = String(
    productCategory?._id ||
      productCategory?.id ||
      p?.categoryId ||
      p?.catId ||
      ""
  ).trim();
  if (categoryId && categoryId === String(selectedCategoryId).trim()) return true;

  const normalizeTitle = (value: unknown) =>
    String(value ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");

  const selectedToken = normalizeTitle(
    selectedCategoryTitle || selectedCategoryId
  );
  const productTitles = [
    productCategory?.title,
    productCategory?.name,
    p?.category,
    p?.categoryTitle,
    p?.category_name,
  ]
    .map(normalizeTitle)
    .filter(Boolean);

  if (selectedToken && productTitles.some((title) => title === selectedToken)) {
    return true;
  }

  // Soft match: "Face Wash" ↔ "Facewash" / "face-wash" / partial
  if (
    selectedToken &&
    selectedToken.length >= 4 &&
    productTitles.some(
      (title) =>
        title.startsWith(selectedToken) ||
        selectedToken.startsWith(title) ||
        title.includes(selectedToken) ||
        selectedToken.includes(title)
    )
  ) {
    return true;
  }

  // Last resort: category words appear in the product name
  // (helps slot-only rows that lack productCategory metadata)
  if (selectedToken && selectedToken.length >= 4) {
    const nameToken = normalizeTitle(p?.name);
    if (nameToken && nameToken.includes(selectedToken)) return true;
  }

  return false;
}

export type CatalogFilterOptions = {
  brandId?: string;
  brandName?: string;
  categoryId?: string;
  categoryTitle?: string;
};

function slotOnlyProductMatchesFilters(
  slotProduct: Record<string, unknown>,
  filters?: CatalogFilterOptions
): boolean {
  const hasBrand = Boolean(filters?.brandId && filters.brandId !== "all");
  const hasCategory = Boolean(filters?.categoryId && filters.categoryId !== "all");
  if (!hasBrand && !hasCategory) return true;

  if (
    hasBrand &&
    !productMatchesBrandFilter(
      slotProduct,
      filters!.brandId!,
      filters?.brandName
    )
  ) {
    return false;
  }

  if (
    hasCategory &&
    !productMatchesCategoryFilter(
      slotProduct,
      filters!.categoryId!,
      filters?.categoryTitle
    )
  ) {
    return false;
  }

  return true;
}

export type MergeCatalogOptions = {
  /** @deprecated Use catalogFilters — kept for backwards compatibility */
  includeUnlistedSlotProducts?: boolean;
  /** When set, slot-only products are included if they match these filters. */
  catalogFilters?: CatalogFilterOptions;
};

/** Include catalog products plus slot-assigned products missing from the API response. */
export function mergeCatalogWithSlotProducts(
  catalogProducts: any[],
  slotsData: unknown,
  options: MergeCatalogOptions = {}
): any[] {
  const { catalogFilters } = options;
  const slotDiscountMap = getSlotDiscountMap(slotsData);
  const hasActiveCatalogFilter = Boolean(
    (catalogFilters?.brandId && catalogFilters.brandId !== "all") ||
      (catalogFilters?.categoryId && catalogFilters.categoryId !== "all")
  );

  const byId = new Map<string, any>();
  const setProduct = (product: any) => {
    const rawId = product?.id ?? product?._id;
    const keys = productIdKeys(rawId);
    if (!keys.length) return;
    // Ensure image_url + images[] stay in sync (same as /products cards).
    const imageUrl =
      product?.images?.[0]?.url ||
      product?.image_url ||
      product?.imageUrl ||
      (typeof product?.images?.[0] === "string" ? product.images[0] : "") ||
      "";
    const normalized = {
      ...product,
      image_url: imageUrl || product?.image_url || "",
      images:
        Array.isArray(product?.images) && product.images.length > 0
          ? product.images
          : imageUrl
            ? [{ url: imageUrl, tag: "" }]
            : [],
      discount: isDrReddysProduct(product)
        ? null
        : normalizeProductDiscount(product, slotDiscountMap) ??
          product?.discount ??
          null,
    };
    keys.forEach((key) => byId.set(key, normalized));
  };

  catalogProducts.forEach((product) => {
    const key = normalizeProductId(product?.id ?? product?._id);
    if (!key) return;
    if (!slotOnlyProductMatchesFilters(product, catalogFilters)) return;
    setProduct(product);
  });

  const slotsArray = Array.isArray(slotsData)
    ? slotsData
    : Object.values((slotsData as Record<string, unknown>) || {});

  slotsArray.forEach((slot: any) => {
    if (!slot?.product_id || Number(slot.quantity || 0) <= 0) return;
    const key = normalizeProductId(slot.product_id);
    if (!key) return;

    const existing =
      byId.get(key) ||
      productIdKeys(slot.product_id).map((k) => byId.get(k)).find(Boolean);

    if (existing) {
      const slotImage = String(slot.image_url || "").trim();
      const existingImage =
        existing?.images?.[0]?.url ||
        existing?.image_url ||
        existing?.imageUrl ||
        "";
      let next = existing;
      // Prefer catalog image; if missing, backfill from slot.
      if (!existingImage && slotImage) {
        next = {
          ...existing,
          image_url: slotImage,
          images: Array.isArray(existing.images) && existing.images.length
            ? existing.images
            : [{ url: slotImage, tag: "" }],
        };
      }
      productIdKeys(slot.product_id).forEach((k) => byId.set(k, next));
      byId.set(key, next);
      return;
    }

    // Filtered browse views are API-authoritative (catId/brandId).
    // Do not inject unrelated in-stock slot products into those results.
    if (hasActiveCatalogFilter) return;

    const slotImage = String(slot.image_url || "").trim();
    const slotProduct = {
      id: slot.product_id,
      _id: slot.product_id,
      name: slot.product_name || "Product",
      retail_price: slot.retail_price ?? 0,
      retailPrice: slot.retail_price ?? 0,
      category: slot.category || "",
      image_url: slotImage,
      images: slotImage ? [{ url: slotImage, tag: "" }] : [],
      quantity: Number(slot.quantity || 0),
      discount_value: slot.discount_value,
      discount: normalizeProductDiscount(
        {
          id: slot.product_id,
          name: slot.product_name,
          discount_value: slot.discount_value,
        },
        slotDiscountMap
      ),
      in_stock: true,
    };

    if (!slotOnlyProductMatchesFilters(slotProduct, catalogFilters)) return;

    setProduct(slotProduct);
  });

  // Dedupe by normalized id for return value.
  const unique = new Map<string, any>();
  byId.forEach((product, mapKey) => {
    const id = normalizeProductId(product?.id ?? product?._id ?? mapKey);
    if (!id || unique.has(id)) return;
    unique.set(id, product);
  });
  return Array.from(unique.values());
}
