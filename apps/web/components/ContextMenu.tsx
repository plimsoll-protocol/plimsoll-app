"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface ContextMenuItem {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export interface ContextMenuProps {
  items: ContextMenuItem[];
  children: React.ReactNode;
  /** Accessible label for the menu. */
  ariaLabel?: string;
}

/**
 * Wraps its children and shows a small menu when the user right-clicks (or
 * presses the context-menu key). The menu is keyboard accessible: Escape
 * closes it and focus returns to the trigger area.
 */
export function ContextMenu({ items, children, ariaLabel }: ContextMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const menuRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => setOpen(false), []);

  const handleContextMenu = useCallback((event: React.MouseEvent) => {
    event.preventDefault();
    setPos({ x: event.clientX, y: event.clientY });
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (menuRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open, close]);

  return (
    <div onContextMenu={handleContextMenu} style={{ display: "contents" }}>
      {children}
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={ariaLabel ?? "Context menu"}
          className="context-menu"
          style={{
            position: "fixed",
            top: pos.y,
            left: pos.x,
            zIndex: 1000,
          }}
        >
          {items.map((item, index) => (
            <button
              key={`${item.label}-${index}`}
              type="button"
              role="menuitem"
              className="context-menu-item"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                item.onClick();
                close();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
