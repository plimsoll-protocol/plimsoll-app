import { describe, expect, it } from "vitest";
import {
  confirmationSecondsRemaining,
  formatConfirmationCountdown,
  REPORTER_CONFIRMATION_WINDOW_SECONDS,
} from "../lib/reporter-activation";

describe("reporter activation countdown", () => {
  it("uses a 15 minute confirmation window", () => {
    expect(REPORTER_CONFIRMATION_WINDOW_SECONDS).toBe(900);
  });

  it("counts remaining time down without becoming negative", () => {
    expect(confirmationSecondsRemaining(10_000, 9_000)).toBe(1);
    expect(confirmationSecondsRemaining(10_000, 11_000)).toBe(0);
  });

  it("formats a deadline as MM:SS", () => {
    expect(formatConfirmationCountdown(900)).toBe("15:00");
    expect(formatConfirmationCountdown(61)).toBe("1:01");
    expect(formatConfirmationCountdown(0)).toBe("0:00");
  });
});
