"use client";

import { IconMoon, IconSun } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const KEY = "atlas-theme";

/** Inline script that applies the stored theme before first paint (no flash). Dark is the default. */
export function ThemeScript() {
  const code = `try{var t=localStorage.getItem("${KEY}");document.documentElement.classList.toggle("dark",t?t==="dark":true)}catch(e){document.documentElement.classList.add("dark")}`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}

export function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(KEY, next ? "dark" : "light");
    } catch {
      /* storage unavailable: theme still applies for this page view */
    }
    setDark(next);
  }
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={dark === false ? "Switch to dark mode" : "Switch to light mode"}
    >
      {dark === false ? <IconMoon aria-hidden /> : <IconSun aria-hidden />}
    </Button>
  );
}
