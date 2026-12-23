import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  REPORTER_VERIFICATION_DESCRIPTION,
  ReporterVerificationBadge,
} from "../components/ReporterVerificationBadge";
import { isAuditedReporter, isVerifiedReporter } from "../lib/reporters";

describe("reporter verification badge", () => {
  it("marks only auditors as audited reporters", () => {
    expect(isAuditedReporter("auditor")).toBe(true);
    expect(isAuditedReporter("transcriber")).toBe(false);
    expect(isAuditedReporter("supply_poster")).toBe(false);
    expect(isAuditedReporter(null)).toBe(false);
    expect(isAuditedReporter(undefined)).toBe(false);
    expect(isVerifiedReporter("auditor")).toBe(true);
  });

  it("renders a verified auditor badge with an accessible description", () => {
    const html = renderToStaticMarkup(
      createElement(ReporterVerificationBadge, { role: "auditor" }),
    );
    expect(html).toContain("Verified auditor");
    expect(html).toContain(`title="${REPORTER_VERIFICATION_DESCRIPTION}"`);
    expect(html).toContain("<svg");
    expect(html).toContain('aria-hidden="true"');
  });

  it("renders nothing for transcribers, supply posters and unknown roles", () => {
    for (const role of ["transcriber", "supply_poster", null, undefined] as const) {
      expect(
        renderToStaticMarkup(createElement(ReporterVerificationBadge, { role })),
      ).toBe("");
    }
  });
});
