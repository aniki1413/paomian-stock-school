/**
 * Prefix a root-relative public asset with Vite's `base`.
 * Native / default web builds keep `base` at `/`, so paths stay unchanged.
 */
export function publicUrl(path: string): string {
  if (!path) return path;
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(path) || path.startsWith("data:") || path.startsWith("blob:")) {
    return path;
  }

  const rawBase =
    (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.BASE_URL) || "/";
  const base = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;

  if (path === base || path.startsWith(base)) return path;

  const stripped = path.startsWith("/") ? path.slice(1) : path;
  return `${base}${stripped}`;
}

/** TanStack Router `basepath` derived from Vite `BASE_URL`. */
export function routerBasepath(baseUrl = typeof import.meta !== "undefined" ? import.meta.env?.BASE_URL : "/"): string {
  const raw = (baseUrl || "/").trim() || "/";
  if (raw === "/") return "/";
  const withLeading = raw.startsWith("/") ? raw : `/${raw}`;
  return withLeading.replace(/\/+$/, "") || "/";
}
