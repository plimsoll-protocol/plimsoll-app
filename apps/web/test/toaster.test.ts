import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Toaster } from "../components/Toaster";

describe("Toaster", () => {
  it("renders both live regions before any toast arrives", () => {
    const html = renderToStaticMarkup(createElement(Toaster));

    expect(html).toContain('class="toaster"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-label="Notifications"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain('aria-label="Transaction errors"');
  });
});
