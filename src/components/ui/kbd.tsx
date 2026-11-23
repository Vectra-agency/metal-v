import { cn } from "cn"

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-[5px] bg-muted px-1 font-sans text-[0.6875rem] font-medium text-muted-foreground shadow-[inset_0_-1px_0_0_color-mix(in_oklch,var(--foreground)_10%,transparent)] ring-1 ring-foreground/8 ring-inset select-none in-data-[slot=button]:in-data-[variant=default]:bg-primary-foreground/15 in-data-[slot=button]:in-data-[variant=default]:text-primary-foreground in-data-[slot=button]:in-data-[variant=default]:ring-primary-foreground/20 in-data-[slot=button]:in-data-[variant=default]:shadow-none in-data-[slot=tooltip-content]:bg-background/20 in-data-[slot=tooltip-content]:text-background dark:in-data-[slot=tooltip-content]:bg-background/10 [&_svg:not([class*='size-'])]:size-3",
        className
      )}
      {...props}
    />
  )
}

function KbdGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    />
  )
}

export { Kbd, KbdGroup }
