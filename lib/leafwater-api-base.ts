/** Leafwater base URL with surrounding whitespace and a trailing slash removed. */
export function leafwaterApiBase(): string {
  return String(process.env.NEXT_PUBLIC_API_URL || "")
    .trim()
    .replace(/\/+$/, "");
}
