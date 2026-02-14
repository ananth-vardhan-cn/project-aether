"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";

type ThemeMode = "light" | "dark";

const resolveTheme = (): ThemeMode => {
  if (typeof document === "undefined") {
    return "light";
  }
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
};

export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setTheme(resolveTheme());
  }, []);

  useEffect(() => {
    if (!mounted) {
      return;
    }
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem("theme", theme);
  }, [mounted, theme]);

  return (
    <SegmentedControl
      value={theme}
      onValueChange={setTheme}
      options={[
        {
          value: "light",
          label: (
            <>
              <Sun className="size-2.5" aria-hidden="true" />
              <span className="sr-only">Light</span>
            </>
          ),
        },
        {
          value: "dark",
          label: (
            <>
              <Moon className="size-2.5" aria-hidden="true" />
              <span className="sr-only">Dark</span>
            </>
          ),
        },
      ]}
      className="h-6 p-[1.5px] shadow-sm"
      buttonClassName="h-full w-6 px-0 py-0"
    />
  );
}
