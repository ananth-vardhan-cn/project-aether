"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type UiTheme =
  | "theme-default"
  | "theme-blue"
  | "theme-green"
  | "theme-amber"
  | "theme-rose"
  | "theme-purple"
  | "theme-orange"
  | "theme-teal";

const STORAGE_KEY = "uiTheme";

const THEMES: Array<{ id: UiTheme; label: string }> = [
  { id: "theme-default", label: "Default" },
  { id: "theme-blue", label: "Blue" },
  { id: "theme-green", label: "Green" },
  { id: "theme-amber", label: "Amber" },
  { id: "theme-rose", label: "Rose" },
  { id: "theme-purple", label: "Purple" },
  { id: "theme-orange", label: "Orange" },
  { id: "theme-teal", label: "Teal" },
];

function isUiTheme(value: string): value is UiTheme {
  return THEMES.some((t) => t.id === value);
}

function applyTheme(theme: UiTheme) {
  const root = document.documentElement;
  for (const t of THEMES) root.classList.remove(t.id);
  root.classList.add(theme);
}

function readTheme(): UiTheme {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored && isUiTheme(stored)) return stored;
  for (const t of THEMES) {
    if (document.documentElement.classList.contains(t.id)) return t.id;
  }
  return "theme-default";
}

export function ThemePicker() {
  const [mounted, setMounted] = useState(false);
  const [theme, setTheme] = useState<UiTheme>("theme-default");

  const options = useMemo(() => THEMES, []);
  const activeLabel = useMemo(() => {
    return options.find((t) => t.id === theme)?.label ?? "Theme";
  }, [options, theme]);

  useEffect(() => {
    setMounted(true);
    setTheme(readTheme());
  }, []);

  useEffect(() => {
    if (!mounted) return;
    applyTheme(theme);
    localStorage.setItem(STORAGE_KEY, theme);
  }, [mounted, theme]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className="w-full justify-between rounded-full shadow-sm"
        >
          {mounted ? activeLabel : "Theme"}
          <ChevronDownIcon className="size-4 opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        <DropdownMenuRadioGroup
          value={mounted ? theme : "theme-default"}
          onValueChange={(next) => {
            if (!isUiTheme(next)) return;
            setTheme(next);
            // Apply immediately so the selection persists even if the parent menu closes/unmounts.
            try {
              applyTheme(next);
              localStorage.setItem(STORAGE_KEY, next);
            } catch {
              // ignore
            }
          }}
        >
          {options.map((t) => (
            <DropdownMenuRadioItem key={t.id} value={t.id}>
              {t.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
