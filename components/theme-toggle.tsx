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
            <span className="inline-flex items-center gap-2">
              <Sun className="size-4" />
              <span className="hidden lg:inline">Light</span>
            </span>
          ),
        },
        {
          value: "dark",
          label: (
            <span className="inline-flex items-center gap-2">
              <Moon className="size-4" />
              <span className="hidden lg:inline">Dark</span>
            </span>
          ),
        },
      ]}
      className="h-9 p-[3px] shadow-sm"
      buttonClassName="h-full px-3 py-0 text-sm"
    />
  );
}
