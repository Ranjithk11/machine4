import crypto from "crypto";

export type AmazonPayConfig = {
  merchantId: string;
  accessKey: string;
  secretKey: string;
  storeId: string;
  storeIdType: string;
  terminalId?: string;
  host: string;
};

const REGION = "eu-west-1";
const SERVICE = "AmazonPay";
const ALGORITHM = "AWS4-HMAC-SHA384";

export function getAmazonPayConfig(): AmazonPayConfig | null {
  const merchantId = process.env.AMAZONPAY_MERCHANT_ID?.trim() || "";
  const accessKey = process.env.AMAZONPAY_ACCESS_KEY?.trim() || "";
  const secretKey = process.env.AMAZONPAY_SECRET_KEY?.trim() || "";
  const storeId = process.env.AMAZONPAY_STORE_ID?.trim() || "";
  const storeIdType = process.env.AMAZONPAY_STORE_ID_TYPE?.trim() || "MERCHANT_STORE_ID";
  const terminalId = process.env.AMAZONPAY_TERMINAL_ID?.trim() || undefined;
  const host = (process.env.AMAZONPAY_HOST?.trim() || "amazonpay.amazon.in").replace(/^https?:\/\//, "").replace(/\/$/, "");

  if (!merchantId || !accessKey || !secretKey || !storeId) return null;
  return { merchantId, accessKey, secretKey, storeId, storeIdType, terminalId, host };
}

function rfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function formatParamValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => String(item)).join(", ")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const inner = Object.keys(record)
      .sort()
      .map((key) => `${key}=${record[key] == null ? "" : String(record[key])}`)
      .join(", ");
    return `{${inner}}`;
  }
  return value == null ? "" : String(value);
}

function canonicalParams(params: Record<string, unknown>): string {
  return Object.keys(params)
    .filter((key) => params[key] !== undefined)
    .sort()
    .map((key) => `${rfc3986(key)}=${rfc3986(formatParamValue(params[key]))}`)
    .join("&");
}

function hmacSha384(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha384", key).update(data, "utf8").digest();
}

function amzTimestamps(now = new Date()): { amzDate: string; dateStamp: string } {
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return { amzDate, dateStamp: amzDate.slice(0, 8) };
}

export function formatUtcTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

export function newMerchantOrderId(): string {
  const raw = `LW${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return raw.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 35);
}

function authorizationHeader(cfg: AmazonPayConfig, method: "GET" | "POST", path: string, query: Record<string, string>, body: Record<string, unknown> | null, amzDate: string, dateStamp: string): string {
  const signedHeaders: Record<string, string> = {
    "x-amz-algorithm": ALGORITHM,
    "x-amz-client-id": cfg.merchantId,
    "x-amz-date": amzDate,
    "x-amz-expires": "900",
    "x-amz-source": "Server",
    "x-amz-user-agent": "LeafwaterKiosk/1.0",
    "x-amz-user-ip": process.env.AMAZONPAY_USER_IP?.trim() || "127.0.0.1",
  };

  const canonical = [
    method,
    `${cfg.host}${path}`,
    canonicalParams(query),
    canonicalParams(signedHeaders),
    body ? canonicalParams(body) : "",
  ].join("\n");

  const hashed = crypto.createHash("sha384").update(canonical, "utf8").digest("hex");
  const scope = `${dateStamp}/${REGION}/${SERVICE}/aws4_request`;
  const stringToSign = `${ALGORITHM}\n${amzDate}\n${scope}\n${hashed}`;

  const kDate = hmacSha384(`AWS4${cfg.secretKey}`, dateStamp);
  const kRegion = hmacSha384(kDate, REGION);
  const kService = hmacSha384(kRegion, SERVICE);
  const kSigning = hmacSha384(kService, "aws4_request");
  const signature = hmacSha384(kSigning, stringToSign)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");

  return `AMZ+${cfg.accessKey}:${signature}`;
}

export async function amazonPayRequest(
  cfg: AmazonPayConfig,
  method: "GET" | "POST",
  path: string,
  options?: { query?: Record<string, string>; body?: Record<string, unknown> }
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const query = options?.query ?? {};
  const body = options?.body ?? null;
  const { amzDate, dateStamp } = amzTimestamps();
  const authorization = authorizationHeader(cfg, method, path, query, body, amzDate, dateStamp);

  const url = new URL(`https://${cfg.host}${path}`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: authorization,
      "x-amz-client-id": cfg.merchantId,
      "x-amz-source": "Server",
      "x-amz-user-ip": process.env.AMAZONPAY_USER_IP?.trim() || "127.0.0.1",
      "x-amz-user-agent": "LeafwaterKiosk/1.0",
      "x-amz-algorithm": ALGORITHM,
      "x-amz-date": amzDate,
      "x-amz-expires": "900",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { message: text };
    }
  }
  return { ok: response.ok, status: response.status, data };
}

export const AMAZONPAY_QR_EXPIRY_SECONDS = 120;

const PAID_STATUSES = new Set(["SUCCESS"]);
const FAILED_STATUSES = new Set([
  "FAILED",
  "EXPIRED",
  "TXN_CANCELLED_AFTER_INITIATE",
  "TXN_CANCELLED_BEFORE_INITIATE",
]);

export function isAmazonPaySuccess(status: string): boolean {
  return PAID_STATUSES.has(status.toUpperCase());
}

export function isAmazonPayFailure(status: string): boolean {
  return FAILED_STATUSES.has(status.toUpperCase());
}

export async function generateAmazonPayQr(cfg: AmazonPayConfig, amountPaise: number, orderId: string) {
  const expiresAt = new Date(Date.now() + AMAZONPAY_QR_EXPIRY_SECONDS * 1000);
  const body: Record<string, unknown> = {
    merchantId: cfg.merchantId,
    storeIdType: cfg.storeIdType,
    storeId: cfg.storeId,
    currency: "INR",
    clientId: "04",
    distributionType: ["QR_STRING"],
    expiryTimestamp: formatUtcTimestamp(expiresAt),
    amount: (amountPaise / 100).toFixed(2),
    orderId,
    qrMedium: "03",
  };
  if (cfg.terminalId) body.terminalId = cfg.terminalId;

  const result = await amazonPayRequest(cfg, "POST", "/v2/pay/token", { body });
  return { ...result, expiresAt: expiresAt.toISOString(), expiresInSeconds: AMAZONPAY_QR_EXPIRY_SECONDS };
}

export async function getAmazonPayStatus(cfg: AmazonPayConfig, merchantOrderId: string) {
  return amazonPayRequest(cfg, "GET", "/v2/pay/token", {
    query: { merchantId: cfg.merchantId, merchantOrderId },
  });
}

export async function cancelAmazonPayQr(
  cfg: AmazonPayConfig,
  merchantOrderId: string,
  reason: "SESSION_EXPIRED" | "USER_CANCELLATION" | "DEVICE_GENERATED_CANCELLATION"
) {
  return amazonPayRequest(cfg, "POST", "/v2/pay/cancel", {
    body: {
      merchantId: cfg.merchantId,
      chargeIdType: "MerchantTxnId",
      chargeId: merchantOrderId,
      cancelIntent: ["CANCEL_TOKEN"],
      cancellationReason: reason,
      noteToCustomer: reason === "USER_CANCELLATION" ? "Customer cancelled at the kiosk" : "QR session ended",
    },
  });
}
