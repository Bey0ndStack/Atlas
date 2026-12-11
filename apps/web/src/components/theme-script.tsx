import { THEME_SCRIPT } from "./theme-init";

/** Server component: renders the pre-hydration theme script into <head>. */
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
