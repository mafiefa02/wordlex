/** Each variant names its own border colour: of two on one element, the stylesheet picks one. */
const BASE =
  "inline-flex shrink-0 items-center justify-center border bg-clip-padding font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0";

const OUTLINE =
  "bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50";

const VARIANT = {
  default: "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
  outline: `border-border ${OUTLINE}`,
  /** The sign-in button. On a light page it has no line around it. */
  "outline-on-dark": `border-transparent ${OUTLINE}`,
  secondary:
    "border-transparent bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
  ghost: "border-transparent hover:bg-muted hover:text-foreground dark:hover:bg-muted/50",
  /** The box of an outline button, filled. Its label takes the space and does not show. */
  skeleton: "border-transparent bg-muted text-transparent",
};

const SIZE = {
  default: "h-8 gap-1.5 rounded-lg px-2.5 text-sm",
  sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem]",
  lg: "h-9 gap-1.5 rounded-lg px-2.5 text-sm",
  "icon-sm": "size-7 rounded-[min(var(--radius-md),12px)] text-sm",
};

/** The look of a button, for whatever element is one. */
export const buttonClass = (variant: keyof typeof VARIANT, size: keyof typeof SIZE = "default") =>
  `${BASE} ${VARIANT[variant]} ${SIZE[size]}`;
