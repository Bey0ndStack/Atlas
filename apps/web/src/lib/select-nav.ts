/**
 * Pure helpers behind the custom Select (components/ui/select.tsx): which option is active after a key press,
 * typeahead, and where the menu goes. Kept free of React and the DOM so they are unit-tested.
 */
export type NavItem = { label: string; disabled?: boolean };

/** Next enabled index from `from` going `dir`; stays put when nothing further is enabled (no wrap-around). */
export function stepEnabled(items: readonly NavItem[], from: number, dir: 1 | -1): number {
  for (let i = from + dir; i >= 0 && i < items.length; i += dir) if (!items[i]!.disabled) return i;
  return from;
}

export function firstEnabled(items: readonly NavItem[]): number {
  return items.findIndex((i) => !i.disabled);
}

export function lastEnabled(items: readonly NavItem[]): number {
  for (let i = items.length - 1; i >= 0; i--) if (!items[i]!.disabled) return i;
  return -1;
}

const PAGE = 8;

/** Active index after a navigation key, or null when the key is not a navigation key. */
export function moveActive(items: readonly NavItem[], current: number, key: string): number | null {
  switch (key) {
    case "ArrowDown":
      return current < 0 ? firstEnabled(items) : stepEnabled(items, current, 1);
    case "ArrowUp":
      return current < 0 ? lastEnabled(items) : stepEnabled(items, current, -1);
    case "Home":
      return firstEnabled(items);
    case "End":
      return lastEnabled(items);
    case "PageDown": {
      let i = current < 0 ? 0 : current;
      for (let n = 0; n < PAGE; n++) i = stepEnabled(items, i, 1);
      return i;
    }
    case "PageUp": {
      let i = current < 0 ? items.length - 1 : current;
      for (let n = 0; n < PAGE; n++) i = stepEnabled(items, i, -1);
      return i;
    }
    default:
      return null;
  }
}

/**
 * Typeahead: the next enabled item whose label starts with what was typed, searching after `current` and wrapping.
 * Typing the same letter repeatedly cycles through the items that start with it. -1 when nothing matches.
 */
export function typeahead(items: readonly NavItem[], current: number, typed: string): number {
  const needle = typed.toLowerCase();
  if (!needle) return -1;
  const repeated = [...needle].every((c) => c === needle[0]);
  const query = repeated ? needle[0]! : needle;
  // A repeated single letter starts after the current item; a longer prefix may keep the current one.
  const start = repeated ? current + 1 : Math.max(current, 0);
  for (let n = 0; n < items.length; n++) {
    const i = (start + n) % items.length;
    const it = items[i]!;
    if (!it.disabled && it.label.toLowerCase().startsWith(query)) return i;
  }
  return -1;
}

export type MenuPlacement = {
  placement: "below" | "above";
  top: number;
  left: number;
  width: number;
  maxHeight: number;
};

/**
 * Fixed-position menu geometry: below the trigger when it fits (or when there is more room below than above),
 * otherwise above; never wider than the viewport; never taller than the room it has.
 */
export function placeMenu(
  trigger: { top: number; bottom: number; left: number; width: number },
  viewport: { width: number; height: number },
  contentHeight: number,
  opts: { gap?: number; margin?: number; maxHeight?: number; minWidth?: number } = {},
): MenuPlacement {
  const gap = opts.gap ?? 6;
  const margin = opts.margin ?? 8;
  const cap = opts.maxHeight ?? 288;
  const roomBelow = viewport.height - trigger.bottom - gap - margin;
  const roomAbove = trigger.top - gap - margin;
  const want = Math.min(contentHeight, cap);
  const below = want <= roomBelow || roomBelow >= roomAbove;
  const room = Math.max(96, below ? roomBelow : roomAbove);
  const height = Math.min(want, room);
  const width = Math.min(Math.max(trigger.width, opts.minWidth ?? 0), viewport.width - margin * 2);
  const left = Math.min(Math.max(trigger.left, margin), viewport.width - margin - width);
  return {
    placement: below ? "below" : "above",
    top: below ? trigger.bottom + gap : trigger.top - gap - height,
    left,
    width,
    maxHeight: Math.min(cap, room),
  };
}
