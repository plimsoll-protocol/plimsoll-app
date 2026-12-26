import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

describe("mobile-first layout guards (#223)", () => {
  it("has a phone breakpoint preventing iOS focus zoom and small targets", () => {
    const mobile = css.slice(css.indexOf("Mobile-first audit"));
    expect(mobile).toContain("@media (max-width: 640px)");
    expect(mobile).toContain("font-size: 16px");
    expect(mobile).toContain("min-height: 44px");
  });

  it("keeps tables and media inside the viewport", () => {
    expect(css).toContain(".table-wrap");
    expect(css).toContain("overflow-x: auto");
    const mobile = css.slice(css.indexOf("Mobile-first audit"));
    expect(mobile).toContain("max-width: 100%");
    expect(mobile).toContain("overflow-wrap: anywhere");
  });

  it("grid tracks never exceed the container", () => {
    expect(css).toContain("minmax(min(300px, 100%), 1fr)");
    expect(css).toContain("minmax(min(140px, 100%), 1fr)");
  });
});
