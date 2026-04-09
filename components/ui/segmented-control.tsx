"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

type SegmentedOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  disabled?: boolean;
};

type SegmentedControlProps<T extends string> = {
  value: T;
  onValueChange: (value: T) => void;
  options: Array<SegmentedOption<T>>;
  className?: string;
  buttonClassName?: string;
};

function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  className,
  buttonClassName,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      className={cn(
        "inline-flex items-center rounded-full border border-border bg-muted p-1 shadow-sm",
        className
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={option.disabled}
            aria-pressed={active}
            onClick={() => onValueChange(option.value)}
            className={cn(
              "micro inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition disabled:pointer-events-none disabled:opacity-50",
              active
                ? "border border-white/12 bg-white/[0.08] text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_24px_-18px_rgba(255,255,255,0.3)]"
                : "text-muted-foreground hover:bg-muted/80 hover:text-foreground",
              buttonClassName
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export { SegmentedControl };
