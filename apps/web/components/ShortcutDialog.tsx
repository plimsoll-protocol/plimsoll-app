"use client";

import { useSyncExternalStore, type RefObject } from "react";

// The platform cannot be known during the static export, so the server and the
// first client render both show the non-Apple label.
const noSubscribe = () => () => undefined;
const isApplePlatform = () => /mac|iphone|ipad/i.test(navigator.userAgent);

/** One row of the help overlay: the keys to press and what they do. */
export interface ShortcutHelp {
  keys: readonly string[];
  description: string;
}

/**
 * Every shortcut the app handles. Keep this list in step with
 * lib/keyboard-shortcuts.ts and the CMD/CTRL+K handler in SearchPalette.
 */
export function shortcutHelp(searchShortcut: string): ShortcutHelp[] {
  return [
    {
      keys: [searchShortcut],
      description: "Open search. Works inside a text field too.",
    },
    { keys: ["/"], description: "Focus the asset search field" },
    { keys: ["d"], description: "Switch between light and dark mode" },
    { keys: ["r"], description: "Refresh the page data" },
    { keys: ["?"], description: "Show this keyboard shortcut help" },
    { keys: ["Esc"], description: "Close this help or the search overlay" },
  ];
}

export function ShortcutDialog({
  dialogRef,
  onRequestClose,
  onClosed,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  onRequestClose: () => void;
  onClosed: () => void;
}) {
  const apple = useSyncExternalStore(noSubscribe, isApplePlatform, () => false);
  const shortcuts = shortcutHelp(apple ? "⌘K" : "Ctrl K");

  return (
    <dialog
      ref={dialogRef}
      className="shortcut-dialog"
      aria-modal="true"
      aria-labelledby="shortcut-dialog-title"
      aria-describedby="shortcut-dialog-description"
      onCancel={(event) => {
        event.preventDefault();
        onRequestClose();
      }}
      onClose={onClosed}
    >
      <div className="spread shortcut-dialog-heading">
        <div>
          <h2 id="shortcut-dialog-title">Keyboard shortcuts</h2>
          <p id="shortcut-dialog-description" className="sub">
            These shortcuts work anywhere on the page, except while you are typing in a text
            field. The search shortcut works everywhere.
          </p>
        </div>
        <button type="button" className="secondary" autoFocus onClick={onRequestClose}>
          Close
        </button>
      </div>
      <dl className="shortcut-list">
        {shortcuts.map((shortcut) => (
          <div key={shortcut.description}>
            <dt>
              {shortcut.keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </dt>
            <dd>{shortcut.description}</dd>
          </div>
        ))}
      </dl>
    </dialog>
  );
}
