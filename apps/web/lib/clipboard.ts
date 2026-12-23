/**
 * Copies text via a hidden offscreen textarea when the async Clipboard API is
 * unavailable or blocked.
 */
export function fallbackCopyText(
  value: string,
  doc: Document | undefined = typeof document === "undefined" ? undefined : document,
): boolean {
  if (!doc || !doc.body || typeof doc.createElement !== "function") return false;
  const textarea = doc.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.setAttribute("aria-hidden", "true");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";
  const previousFocus =
    typeof HTMLElement !== "undefined" && doc.activeElement instanceof HTMLElement
      ? doc.activeElement
      : null;
  doc.body.appendChild(textarea);
  try {
    if (typeof textarea.focus === "function") {
      textarea.focus({ preventScroll: true });
    }
    textarea.select();
    if (typeof textarea.setSelectionRange === "function") {
      textarea.setSelectionRange(0, value.length);
    }
    return typeof doc.execCommand === "function" ? doc.execCommand("copy") : false;
  } catch {
    return false;
  } finally {
    textarea.remove();
    if (previousFocus && doc.body.contains(previousFocus)) {
      previousFocus.focus({ preventScroll: true });
    }
  }
}

export async function copyToClipboard(
  value: string,
  clipboard?: Pick<Clipboard, "writeText">,
  doc?: Document,
): Promise<boolean> {
  const target = clipboard ?? (typeof navigator === "undefined" ? undefined : navigator.clipboard);
  if (target) {
    try {
      await target.writeText(value);
      return true;
    } catch {
      // Fall back to a temporary textarea when the Clipboard API is denied.
    }
  }
  return fallbackCopyText(value, doc);
}

export function copyAnnouncement(copied: boolean): string {
  return copied ? "Copied" : "Could not copy";
}
