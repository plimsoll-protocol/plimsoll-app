import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8");

describe("font loading", () => {
  it("self-hosts a font file and uses font-display: swap", () => {
    const fontPath = fileURLToPath(
      new URL("../app/fonts/inter-latin-variable.woff2", import.meta.url),
    );
    expect(existsSync(fontPath)).toBe(true);
    const fonts = read("app/fonts.ts");
    expect(fonts).toContain("next/font/local");
    expect(fonts).toContain('display: "swap"');
    expect(fonts).toContain("preload: true");
    expect(fonts).toContain("--font-inter");
  });

  it("wires the font variable into the root layout and stylesheet", () => {
    expect(read("app/layout.tsx")).toContain("className={inter.variable}");
    expect(read("app/globals.css")).toContain("var(--font-inter)");
  });
});
