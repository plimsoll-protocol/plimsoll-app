import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ShortcutDialog, shortcutHelp } from "../components/ShortcutDialog";

describe("ShortcutDialog", () => {
  it("renders a labelled modal with all shortcuts and a keyboard-operable close button", () => {
    const html = renderToStaticMarkup(
      createElement(ShortcutDialog, {
        dialogRef: createRef<HTMLDialogElement>(),
        onRequestClose: vi.fn(),
        onClosed: vi.fn(),
      }),
    );
    expect(html).toContain("<dialog");
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="shortcut-dialog-title"');
    expect(html).toContain('aria-describedby="shortcut-dialog-description"');
    expect(html).toContain('type="button"');
    expect(html).toContain("Keyboard shortcuts");
    expect(html).toContain("Ctrl K");
    expect(html).toContain("Open search");
    expect(html).toContain("Focus the asset search field");
    expect(html).toContain("Switch between light and dark mode");
    expect(html).toContain("Refresh the page data");
    expect(html).toContain("Close this help or the search overlay");
  });

  it("lists every shortcut the app handles", () => {
    const shortcuts = shortcutHelp("Ctrl K");
    expect(shortcuts.map((shortcut) => shortcut.keys.join(" + "))).toEqual([
      "Ctrl K",
      "/",
      "d",
      "r",
      "?",
      "Esc",
    ]);
  });
});
