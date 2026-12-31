/**
 * Content-Security-Policy for the static export.
 *
 * GitHub Pages cannot set response headers, so the policy is delivered in a
 * <meta http-equiv> tag. Next's static export inlines small bootstrap scripts
 * into every page, and their hashes are only known after the build. So the
 * layout renders the policy, with SCRIPT_HASHES_TOKEN in it, as an inert
 * <meta name="csp-template">, and scripts/apply-csp.mjs inserts the enforced
 * tag next to it with the sha256 of each inline script in that page. No
 * 'unsafe-inline' for scripts.
 *
 * The template has to stay as rendered. One of the inline scripts is React's
 * serialised page, which contains the layout's props and so a second copy of
 * the template; filling the token in there would change the script after it
 * was hashed, and the browser would then refuse to run it.
 *
 * Hosts that serve the export with response headers (Netlify, Cloudflare
 * Pages) also get a generated `_headers` file with the same policy plus
 * `frame-ancestors 'none'`, which a meta tag cannot enforce.
 */
export const SCRIPT_HASHES_TOKEN = "__INLINE_SCRIPT_HASHES__";

/** `name` of the inert meta tag that carries the policy template. */
export const CSP_TEMPLATE_META = "csp-template";

export interface CspInput {
  /** Every URL the app is configured to call: RPC, Horizon, indexer, mainnet Horizon. */
  endpoints: string[];
  /**
   * How the policy reaches the browser. Meta tags cannot enforce
   * frame-ancestors; a response header can.
   */
  delivery?: "meta" | "header";
}

/** The origin of a URL, or null when it is empty or not a URL ("none", ""). */
export function originOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

export function buildCsp({ endpoints, delivery = "meta" }: CspInput): string {
  const origins = [...new Set(endpoints.map(originOf).filter((o): o is string => o !== null))];
  const directives: [string, string[]][] = [
    ["default-src", ["'none'"]],
    ["script-src", ["'self'", SCRIPT_HASHES_TOKEN]],
    ["script-src-attr", ["'none'"]],
    ["style-src", ["'self'"]],
    // React style={{}} props become style attributes. These cannot run script;
    // inline <style> elements stay blocked by style-src.
    ["style-src-attr", ["'unsafe-inline'"]],
    ["img-src", ["'self'", "data:"]],
    ["font-src", ["'self'"]],
    ["manifest-src", ["'self'"]],
    ["media-src", ["'self'"]],
    ["frame-src", ["'none'"]],
    ["worker-src", ["'self'"]],
    // The configured services, plus https: because the app fetches issuer
    // stellar.toml files and reserve documents from arbitrary hosts.
    ["connect-src", ["'self'", ...origins, "https:"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
  ];
  if (delivery === "header") {
    directives.push(["frame-ancestors", ["'none'"]]);
  }
  return directives.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}
