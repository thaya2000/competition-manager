"use client";

import * as React from "react";
import * as T from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

/**
 * USAGE:
 *   <Tabs defaultValue="a" items={[{ value: "a", label: "A", count: 3 }, ...]}>
 *     <TabsContent value="a">...</TabsContent>
 *   </Tabs>
 * Controlled via value/onValueChange. The list scrolls horizontally on phones; tabs are 44px tall.
 */
export function Tabs({
  items, children, className, listClassName, actions, ...root
}: Omit<React.ComponentProps<typeof T.Root>, "children"> & {
  items: { value: string; label: React.ReactNode; count?: number; disabled?: boolean }[];
  children?: React.ReactNode;
  listClassName?: string;
  /** shown at the right end of the tab row */
  actions?: React.ReactNode;
}) {
  return (
    <T.Root className={cn("w-full", className)} {...root}>
      <div className={cn("flex items-center gap-3", actions && "border-b border-border")}>
      <T.List className={cn("-mx-4 flex min-w-0 flex-1 overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0 [scrollbar-width:none]", actions && "border-b-0", listClassName)}>
        {items.map((i) => (
          <T.Trigger
            key={i.value}
            value={i.value}
            disabled={i.disabled}
            className="press relative inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-t-[12px] px-4 text-sm font-medium text-muted transition-colors focus-visible:!outline-none focus-visible:bg-primary-soft data-[state=active]:text-primary disabled:opacity-50 [@media(hover:hover)]:hover:text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:opacity-0 after:transition-opacity data-[state=active]:after:opacity-100"
          >
            {i.label}
            {typeof i.count === "number" && (
              <span className="nums rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary">{i.count}</span>
            )}
          </T.Trigger>
        ))}
      </T.List>
      {actions && <div className="shrink-0 pb-1">{actions}</div>}
      </div>
      {children}
    </T.Root>
  );
}

export function TabsContent({ className, ...p }: React.ComponentProps<typeof T.Content>) {
  return <T.Content className={cn("animate-in pt-4 focus-visible:outline-offset-4", className)} {...p} />;
}
