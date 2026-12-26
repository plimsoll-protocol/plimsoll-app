import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Tier } from "@plimsoll/sdk";
import { JsonLd } from "../components/JsonLd";
import type { AssetView } from "../lib/data";
import {
  assetListJsonLd,
  assetPageUrl,
  coverageJsonLd,
  serializeJsonLd,
  siteJsonLd,
} from "../lib/jsonld";

const ISSUER = "GBIE3ANCRVCBWETUZXWYKRMP27LQVJHX757XXAQUT3LYHVTNFPPPXEY4";
const REPORTER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const SAC = "CCHPT4TEJDPZQDSUVW3NP6A35ROGV4WEFZKT45SKWYCFZSUB7R5HIM7S";
const NOW = 1_800_000_000;

function asset(overrides: Partial<AssetView> = {}): AssetView {
  return {
    sac: SAC,
    code: "PUSD",
    issuer: ISSUER,
    supply: {
      amount: 1_000_000_000n,
      ledger: 1200,
      postedAt: NOW - 86_400,
      breakdownHash: "a".repeat(64),
      poster: REPORTER,
      origin: "event",
    },
    reports: {
      [Tier.Transcribed]: {
        tier: Tier.Transcribed,
        amount: 1_000_000_000n,
        asOf: NOW - 86_400,
        postedAt: NOW - 43_200,
        reporter: REPORTER,
        docHash: "c".repeat(64),
        docUri: "https://example.com/reserve.pdf",
        origin: "event",
      },
    },
    coverage: {
      bps: 10_000,
      tier: Tier.Transcribed,
      supply: 1_000_000_000n,
      reserves: 1_000_000_000n,
      supplyPostedAt: NOW - 86_400,
      reportAsOf: NOW - 86_400,
    },
    toml: {
      home_domain: "example.com",
      org_name: "Example Trust",
    },
    source: "indexer",
    ...overrides,
  };
}

describe("serializeJsonLd", () => {
  it("escapes characters that could close or break the script block", () => {
    const out = serializeJsonLd({ name: "</script><script>alert(1)</script>&\u2028\u2029" });
    expect(out).not.toContain("</script>");
    expect(out).not.toContain("<");
    expect(out).toContain("\\u003c/script\\u003e");
    expect(JSON.parse(out)).toEqual({ name: "</script><script>alert(1)</script>&\u2028\u2029" });
  });
});

describe("coverageJsonLd", () => {
  it("describes a covered asset with exact strings and schema.org properties", () => {
    const doc = coverageJsonLd(asset(), { now: NOW });
    expect(doc["@context"]).toBe("https://schema.org");
    expect(doc["@type"]).toBe("FinancialProduct");
    expect(doc.name).toBe("PUSD reserve coverage");
    expect(doc.identifier).toBe(SAC);
    expect(doc.url).toBe(assetPageUrl(SAC));
    expect(doc.url).toContain(`/asset/?sac=${encodeURIComponent(SAC)}`);
    expect(doc.description).toContain("100.00%");
    expect(doc.description).toContain("Transcribed");

    const props = new Map(
      (doc.additionalProperty as { name: string; value: string; unitText?: string }[]).map((p) => [
        p.name,
        p,
      ]),
    );
    expect(props.get("Coverage status")?.value).toBe("Fully backed");
    expect(props.get("Coverage ratio")?.value).toBe("100.00%");
    expect(props.get("Coverage ratio in basis points")?.value).toBe("10000");
    expect(props.get("Circulating supply")?.value).toBe("100");
    expect(props.get("Circulating supply")?.unitText).toBe("PUSD");
    expect(props.get("Report tier")?.value).toBe("1 (Transcribed)");
    expect(props.get("Report as of")?.value).toBe(new Date((NOW - 86_400) * 1000).toISOString());
    expect(doc.dateModified).toBe(new Date((NOW - 43_200) * 1000).toISOString());
    expect(doc.issuer).toMatchObject({ name: "Example Trust", identifier: ISSUER });
  });

  it("marks stale and missing coverage instead of claiming it is backed", () => {
    const stale = coverageJsonLd(asset(), { now: NOW + 8 * 86_400 });
    const staleProps = new Map(
      (stale.additionalProperty as { name: string; value: string }[]).map((p) => [p.name, p.value]),
    );
    expect(staleProps.get("Coverage status")).toBe("Report stale");

    const empty = coverageJsonLd(asset({ coverage: null }), { now: NOW });
    expect(empty.description).toContain("no usable reserve coverage");
    expect(empty.additionalProperty).toHaveLength(3);
  });

  it("uses a custom url when one is given", () => {
    const doc = coverageJsonLd(asset(), { now: NOW, url: "https://example.test/custom" });
    expect(doc.url).toBe("https://example.test/custom");
    expect(doc["@id"]).toBe("https://example.test/custom#coverage");
  });
});

describe("assetListJsonLd", () => {
  it("builds an ItemList with one coverage product per asset", () => {
    const doc = assetListJsonLd([asset()], { now: NOW });
    expect(doc["@type"]).toBe("ItemList");
    expect(doc.numberOfItems).toBe(1);
    const items = doc.itemListElement as {
      position: number;
      url: string;
      name: string;
      description: string;
      item: Record<string, unknown>;
    }[];
    expect(items).toHaveLength(1);
    expect(items[0]?.position).toBe(1);
    expect(items[0]?.name).toBe("PUSD");
    expect(items[0]?.description).toContain("100.00% backed");
    expect(items[0]?.item["@type"]).toBe("FinancialProduct");
  });
});

describe("siteJsonLd", () => {
  it("describes the WebSite and publishing Organization", () => {
    const doc = siteJsonLd();
    expect(doc["@context"]).toBe("https://schema.org");
    const graph = doc["@graph"] as Record<string, unknown>[];
    expect(graph.map((g) => g["@type"])).toEqual(["WebSite", "Organization"]);
    expect(graph[0]?.url).toContain("/");
  });
});

describe("JsonLd component", () => {
  it("renders an application/ld+json script with escaped content", () => {
    const html = renderToStaticMarkup(
      createElement(JsonLd, {
        id: "test-jsonld",
        data: { "@context": "https://schema.org", name: "</script>" },
      }),
    );
    expect(html).toContain('type="application/ld+json"');
    expect(html).toContain('data-testid="test-jsonld"');
    expect(html).not.toContain("</script><");
    expect(html).toContain("\\u003c/script\\u003e");
  });
});
