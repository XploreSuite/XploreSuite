// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "@/components/icons";
import { cn } from "@/lib/cn";
import { useFieldControl } from "@/components/ui/field";

// Radix select: role combobox + listbox, arrow keys, typeahead, Home/End, Escape; the value
// is announced; mirrored in RTL. For a long list with a search box use ./searchable-select
// (or ./combobox). Drawn by styles/inputs.css: the trigger is a field (.xs-input
// .xs-select-trigger, an underline in Crisp Grid), the list is the mock's menu surface
// (.xs-listbox) with menu rows (.xs-option) and a check on the chosen one.

const Select = SelectPrimitive.Root;
const SelectGroup = SelectPrimitive.Group;
const SelectValue = SelectPrimitive.Value;

export type SelectTriggerVariant = "field" | "pill";

const SelectTrigger = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger> & {
    /** field: a form field (default). pill: a compact button-looking picker for toolbars and list headers. */
    variant?: SelectTriggerVariant;
    size?: "sm" | "md" | "lg";
  }
>(({ className, children, variant = "field", size, ...props }, ref) => {
  // Inside a Field: the field's label, hint and error belong to this button.
  const field = useFieldControl();
  return (
    <SelectPrimitive.Trigger
      ref={ref}
      data-slot="select-trigger"
      data-variant={variant}
      data-size={size}
      className={cn(variant === "field" && "xs-input", "xs-select-trigger", className)}
      {...field}
      {...props}
    >
      <span className="xs-select-value">{children}</span>
      <SelectPrimitive.Icon asChild>
        <ChevronDown className="xs-ic" aria-hidden="true" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
});
SelectTrigger.displayName = "SelectTrigger";

const SelectScrollUpButton = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.ScrollUpButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollUpButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollUpButton ref={ref} className={cn("xs-listbox-scroll", className)} {...props}>
    <ChevronUp className="xs-ic" aria-hidden="true" />
  </SelectPrimitive.ScrollUpButton>
));
SelectScrollUpButton.displayName = "SelectScrollUpButton";

const SelectScrollDownButton = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.ScrollDownButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollDownButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollDownButton ref={ref} className={cn("xs-listbox-scroll", className)} {...props}>
    <ChevronDown className="xs-ic" aria-hidden="true" />
  </SelectPrimitive.ScrollDownButton>
));
SelectScrollDownButton.displayName = "SelectScrollDownButton";

const SelectContent = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>
>(({ className, children, position = "popper", sideOffset = 4, collisionPadding = 8, style, ...props }, ref) => (
  <SelectPrimitive.Portal>
    <SelectPrimitive.Content
      ref={ref}
      data-slot="select-content"
      position={position}
      sideOffset={position === "popper" ? sideOffset : undefined}
      collisionPadding={collisionPadding}
      className={cn("xs-listbox", className)}
      style={{
        maxHeight: "min(24rem, var(--radix-select-content-available-height))",
        ...(position === "popper" ? { minWidth: "var(--radix-select-trigger-width)" } : null),
        ...style,
      }}
      {...props}
    >
      <SelectScrollUpButton />
      <SelectPrimitive.Viewport className="xs-listbox-viewport">{children}</SelectPrimitive.Viewport>
      <SelectScrollDownButton />
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
));
SelectContent.displayName = "SelectContent";

const SelectLabel = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Label>
>(({ className, ...props }, ref) => <SelectPrimitive.Label ref={ref} className={cn("xs-listbox-label", className)} {...props} />);
SelectLabel.displayName = "SelectLabel";

const SelectItem = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Item ref={ref} data-slot="select-item" className={cn("xs-option", className)} {...props}>
    <span className="xs-option-text">
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </span>
    <span className="xs-option-check">
      <SelectPrimitive.ItemIndicator>
        <Check className="xs-ic" aria-hidden="true" />
      </SelectPrimitive.ItemIndicator>
    </span>
  </SelectPrimitive.Item>
));
SelectItem.displayName = "SelectItem";

const SelectSeparator = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>
>(({ className, ...props }, ref) => <SelectPrimitive.Separator ref={ref} className={cn("xs-listbox-sep", className)} {...props} />);
SelectSeparator.displayName = "SelectSeparator";

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
};
