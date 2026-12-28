import { serializeJsonLd } from "@/lib/jsonld";

/**
 * Renders one JSON-LD data block. The browser does not execute
 * application/ld+json scripts, so the page's script-src CSP does not block
 * them; the contents are escaped by serializeJsonLd.
 */
export function JsonLd({ id, data }: { id: string; data: unknown }) {
  return (
    <script
      id={id}
      type="application/ld+json"
      data-testid={id}
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
