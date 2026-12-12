"use client";

import { Check, ChevronDown } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { moveActive, placeMenu, typeahead, type MenuPlacement } from "@/lib/select-nav";

export type SelectOption = {
  value: string;
  /** Plain text: shown in the trigger, used for typeahead and as the accessible name of the option. */
  label: string;
  /** Optional second line under the label in the menu. */
  hint?: string;
  icon?: ReactNode;
  disabled?: boolean;
};

type Props = {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  id?: string;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  size?: "sm" | "md";
  /** Classes for the trigger (width, margins). */
  className?: string;
  /** Minimum width of the menu in px when the trigger is narrower. */
  menuMinWidth?: number;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
};

const ROW = 34;

/**
 * Dropdown that replaces the browser's native <select> (ADR-0023). Same job and same keyboard behaviour (ARIA 1.2
 * select-only combobox: Arrow keys, Home/End, PageUp/PageDown, Enter or Space to choose, Escape to close,
 * typeahead), but it follows the theme, shows a hint line and a check mark, flips above the trigger near the bottom
 * of the screen, and renders in a portal so a table or card with `overflow: hidden` never clips it.
 * Focus stays on the trigger; the active option is announced through aria-activedescendant.
 */
export function Select({
  value,
  onValueChange,
  options,
  id,
  name,
  placeholder = "Select…",
  disabled,
  invalid,
  size = "md",
  className,
  menuMinWidth = 200,
  ...aria
}: Props) {
  const autoId = useId();
  const triggerId = id ?? `${autoId}-trigger`;
  const listId = `${autoId}-list`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<MenuPlacement | null>(null);

  const selectedIndex = useMemo(() => options.findIndex((o) => o.value === value), [options, value]);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const items = useMemo(() => options.map((o) => ({ label: o.label, disabled: o.disabled })), [options]);
  const hasHints = options.some((o) => o.hint);

  const measure = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const content = options.length * (hasHints ? ROW + 14 : ROW) + 10;
    setPlace(
      placeMenu(
        { top: r.top, bottom: r.bottom, left: r.left, width: r.width },
        { width: window.innerWidth, height: window.innerHeight },
        content,
        { minWidth: menuMinWidth },
      ),
    );
  }, [options.length, hasHints, menuMinWidth]);

  const openMenu = useCallback(
    (index?: number) => {
      if (disabled) return;
      setActive(index ?? (selectedIndex >= 0 ? selectedIndex : moveActive(items, -1, "ArrowDown")!));
      measure();
      setOpen(true);
    },
    [disabled, items, measure, selectedIndex],
  );
  const close = useCallback(() => setOpen(false), []);
  const commit = useCallback(
    (index: number) => {
      const o = options[index];
      if (!o || o.disabled) return;
      if (o.value !== value) onValueChange(o.value);
      setOpen(false);
      triggerRef.current?.focus();
    },
    [onValueChange, options, value],
  );

  // Keep the menu attached to the trigger while the page scrolls or resizes; close when the trigger leaves the screen.
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const r = triggerRef.current?.getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > window.innerHeight) return setOpen(false);
      measure();
    };
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !menuRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);

  useEffect(() => {
    if (open && active >= 0) {
      document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [open, active, listId]);

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const nav = moveActive(items, open ? active : selectedIndex, e.key);
    if (nav !== null) {
      e.preventDefault();
      if (!open) openMenu(nav >= 0 ? nav : undefined);
      else if (nav >= 0) setActive(nav);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      // A space while typing a multi-word prefix belongs to the typeahead.
      if (e.key === " " && typed.current.text && Date.now() - typed.current.at < 700) {
        /* fall through to typeahead below */
      } else {
        e.preventDefault();
        if (open) commit(active);
        else openMenu();
        return;
      }
    }
    if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === "Tab") return close();
    if (e.key.length === 1) {
      const now = Date.now();
      typed.current = {
        text: now - typed.current.at > 700 ? e.key : typed.current.text + e.key,
        at: now,
      };
      const hit = typeahead(items, open ? active : selectedIndex, typed.current.text);
      if (hit >= 0) {
        e.preventDefault();
        if (open) setActive(hit);
        else if (options[hit]!.value !== value) onValueChange(options[hit]!.value);
      }
    }
  }

  const menu =
    open && place
      ? createPortal(
          <div
            ref={menuRef}
            // Keep focus on the trigger while the pointer works the menu.
            onMouseDown={(e) => e.preventDefault()}
            style={{
              position: "fixed",
              top: place.top,
              left: place.left,
              width: place.width,
              maxHeight: place.maxHeight,
              transformOrigin: place.placement === "below" ? "top" : "bottom",
            }}
            className="border-line-strong bg-elevated shadow-overlay z-[70] animate-[atlas-pop_120ms_var(--atlas-ease)] overflow-y-auto overscroll-contain rounded-xl border p-1"
          >
            <div
              id={listId}
              role="listbox"
              aria-label={aria["aria-label"]}
              aria-labelledby={aria["aria-labelledby"]}
            >
              {options.map((o, i) => {
                const isSelected = i === selectedIndex;
                return (
                  <div
                    key={o.value}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={o.disabled || undefined}
                    onPointerMove={() => !o.disabled && active !== i && setActive(i)}
                    onClick={() => commit(i)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors",
                      i === active && "bg-hover",
                      o.disabled
                        ? "text-fg-disabled cursor-not-allowed"
                        : isSelected
                          ? "text-fg"
                          : "text-fg-2",
                      i === active && !o.disabled && "text-fg",
                    )}
                  >
                    {o.icon ? <span className="text-fg-muted shrink-0 [&_svg]:size-4">{o.icon}</span> : null}
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate", isSelected && "font-medium")}>{o.label}</span>
                      {o.hint ? <span className="text-fg-muted block truncate text-xs">{o.hint}</span> : null}
                    </span>
                    {isSelected ? <Check size={15} className="text-accent shrink-0" aria-hidden /> : null}
                  </div>
                );
              })}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={aria["aria-label"]}
        aria-labelledby={aria["aria-labelledby"]}
        aria-describedby={aria["aria-describedby"]}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onKeyDown}
        className={cn(
          "border-control bg-surface text-fg hover:border-fg-muted flex w-full items-center justify-between gap-2 rounded-[10px] border px-3 text-left text-[13px] transition-colors",
          "disabled:text-fg-disabled disabled:hover:border-control shadow-[inset_0_1px_0_var(--atlas-highlight)] disabled:cursor-not-allowed",
          "aria-expanded:border-focus aria-expanded:bg-elevated aria-invalid:border-danger",
          size === "sm" ? "h-8" : "h-9",
          className,
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected?.icon ? (
            <span className="text-fg-muted shrink-0 [&_svg]:size-4">{selected.icon}</span>
          ) : null}
          <span className={cn("truncate", !selected && "text-fg-muted")}>
            {selected?.label ?? placeholder}
          </span>
        </span>
        <ChevronDown
          size={15}
          aria-hidden
          className={cn("text-fg-muted shrink-0 transition-transform duration-150", open && "rotate-180")}
        />
      </button>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      {menu}
    </>
  );
}
