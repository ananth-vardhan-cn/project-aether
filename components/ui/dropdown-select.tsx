"use client";

import * as React from "react";
import { ChevronDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type DropdownSelectOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  disabled?: boolean;
};

type DropdownSelectGroup<T extends string> = {
  label: string;
  options: readonly DropdownSelectOption<T>[];
};

type DropdownSelectProps<T extends string> = {
  value: T;
  onChange: (value: T) => void;
  label?: React.ReactNode;
  options?: readonly DropdownSelectOption<T>[];
  groups?: readonly DropdownSelectGroup<T>[];
  disabled?: boolean;
  align?: "start" | "center" | "end";
  triggerClassName?: string;
  contentClassName?: string;
  menuLabel?: string;
};

export function DropdownSelect<T extends string>({
  value,
  onChange,
  label,
  options,
  groups,
  disabled,
  align = "end",
  triggerClassName,
  contentClassName,
  menuLabel,
}: DropdownSelectProps<T>) {
  const displayLabel =
    label ??
    options?.find((opt) => opt.value === value)?.label ??
    String(value);
  const isPrimitiveLabel =
    typeof displayLabel === "string" || typeof displayLabel === "number";

  const hasGroups = Boolean(groups && groups.length);
  const flatOptions = options ?? (hasGroups ? [] : []);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn(
            "rounded-full shadow-sm justify-between gap-2",
            triggerClassName
          )}
        >
          <span
            className={cn(
              "min-w-0 flex-1 text-left",
              isPrimitiveLabel ? "truncate" : undefined
            )}
          >
            {displayLabel}
          </span>
          <ChevronDownIcon className="size-4 opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        className={cn("min-w-52 z-[320]", contentClassName)}
      >
        {menuLabel ? (
          <>
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              {menuLabel}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => onChange(next as T)}
        >
          {hasGroups
            ? groups!.map((group, idx) => (
                <React.Fragment key={group.label}>
                  {idx > 0 ? <DropdownMenuSeparator /> : null}
                  <DropdownMenuLabel className="text-xs text-muted-foreground">
                    {group.label}
                  </DropdownMenuLabel>
                  {group.options.map((opt) => (
                    <DropdownMenuRadioItem
                      key={`${group.label}:${opt.value}`}
                      value={opt.value}
                      disabled={opt.disabled}
                    >
                      {opt.label}
                    </DropdownMenuRadioItem>
                  ))}
                </React.Fragment>
              ))
            : null}
          {flatOptions.map((opt) => (
            <DropdownMenuRadioItem
              key={opt.value}
              value={opt.value}
              disabled={opt.disabled}
            >
              {opt.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
