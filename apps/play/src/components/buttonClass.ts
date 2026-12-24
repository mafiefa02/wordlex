const BASE =
  "press hit inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap disabled:pointer-events-none disabled:opacity-50";

const VARIANT = {
  primary: "bg-primary text-primary-foreground hover:bg-primary-hover",
  neutral:
    "bg-secondary text-secondary-foreground inset-ring inset-ring-border hover:bg-accent aria-expanded:bg-accent",
  ghost: "hover:bg-accent",
  /** The box of a neutral button, filled. Its label takes the space and does not show. */
  skeleton: "bg-secondary text-transparent",
};

const SIZE = {
  default: "h-control-lg px-3 text-control pointer-coarse:h-10",
  lg: "h-10 px-4 text-[15px] pointer-coarse:h-11",
  icon: "size-control-lg pointer-coarse:size-10",
};

/** The look of a button, for whatever element is one. */
export const buttonClass = (variant: keyof typeof VARIANT, size: keyof typeof SIZE = "default") =>
  `${BASE} ${VARIANT[variant]} ${SIZE[size]}`;
