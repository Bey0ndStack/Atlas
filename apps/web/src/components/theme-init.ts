/** localStorage key for the user's explicit choice ("light" | "dark"). Absent = follow the system. */
export const THEME_KEY = "atlas-theme";

/**
 * Runs in <head> before first paint so the page never flashes the wrong theme. It resolves
 * stored choice, then the OS preference, then dark, and sets the `dark` class, `data-theme` and
 * `color-scheme` (so native controls and scrollbars match too). It is a constant string, never built from
 * user input.
 *
 * CSP: a strict policy must allow this exact script by hash (`'sha256-…'`, asserted in theme-init.test.ts)
 * or by nonce; no `unsafe-inline` is needed for it. See docs/FRONTEND.md.
 */
export const THEME_SCRIPT = `(function(){var d=document.documentElement,t=null;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}d.classList.toggle("dark",t==="dark");d.dataset.theme=t;d.style.colorScheme=t})()`;
