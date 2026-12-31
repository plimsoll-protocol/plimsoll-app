// Post-build step: give every exported page an enforced CSP meta tag carrying
// the sha256 of that page's inline scripts, and write an out/_headers file with
// the union of those hashes plus static security headers for hosts that read
// Netlify-style _headers files (Netlify, Cloudflare Pages).
// Run by `npm run build` after `next build`.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TOKEN = "__INLINE_SCRIPT_HASHES__";

export const SECURITY_HEADERS = [
  ["X-Content-Type-Options", "nosniff"],
  ["X-Frame-Options", "DENY"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()"],
  ["Strict-Transport-Security", "max-age=63072000; includeSubDomains"],
];

/** CSP hash sources for every inline (no src) <script> in an HTML document. */
export function inlineScriptHashes(html) {
  const hashes = new Set();
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    if (/\ssrc\s*=/i.test(m[1] ?? "")) continue;
    if (m[2] === "") continue;
    hashes.add(`'sha256-${createHash("sha256").update(m[2], "utf8").digest("base64")}'`);
  }
  return [...hashes];
}

const TEMPLATE_TAG = /<meta name="csp-template" content="([^"]*)"\s*\/?>/i;

/**
 * The page with an enforced CSP meta tag inserted before its template tag.
 * Nothing else changes: React's serialised page repeats the template inside an
 * inline script, and editing that script would invalidate its own hash.
 */
export function applyHashes(html) {
  return html.replace(TEMPLATE_TAG, (tag, content) => {
    const policy = content.split(TOKEN).join(inlineScriptHashes(html).join(" "));
    return `<meta http-equiv="Content-Security-Policy" content="${policy}"/>${tag}`;
  });
}

/** The page's policy template as plain text, or null when it carries none. */
export function cspTemplate(html) {
  const content = TEMPLATE_TAG.exec(html)?.[1];
  if (!content?.includes(TOKEN)) return null;
  return content
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

/** A response-header policy from the meta template and a union of script hashes. */
export function headerCsp(template, hashes) {
  const policy = template.split(TOKEN).join(hashes.join(" "));
  return `${policy}; frame-ancestors 'none'`;
}

/** Contents of the exported `_headers` file. */
export function buildHeadersFile(policy) {
  const lines = ["/*", `  Content-Security-Policy: ${policy}`];
  for (const [name, value] of SECURITY_HEADERS) {
    lines.push(`  ${name}: ${value}`);
  }
  return `${lines.join("\n")}\n`;
}

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* htmlFiles(p);
    else if (name.endsWith(".html")) yield p;
  }
}

function main() {
  const out = resolve(process.argv[2] ?? "out");
  const files = [...htmlFiles(out)];
  const hashes = new Set();
  let template = null;
  let pages = 0;
  for (const file of files) {
    const html = readFileSync(file, "utf8");
    const pageTemplate = cspTemplate(html);
    if (!pageTemplate) continue;
    template ??= pageTemplate;
    for (const hash of inlineScriptHashes(html)) hashes.add(hash);
    writeFileSync(file, applyHashes(html));
    pages += 1;
  }
  if (pages === 0 || template === null) {
    throw new Error(`apply-csp: no page in ${out} carries the CSP template tag`);
  }
  const policy = headerCsp(template, [...hashes]);
  writeFileSync(join(out, "_headers"), buildHeadersFile(policy));
  console.log(`apply-csp: wrote script hashes into ${pages} pages and wrote ${out}/_headers`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
