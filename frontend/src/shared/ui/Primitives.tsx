import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes } from "react";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function CompassLogo({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="3" width="58" height="58" rx="17" fill="#cefa69" />
      <circle cx="32" cy="32" r="18" stroke="#17200c" strokeWidth="2" />
      <path d="M39 17 35 35 17 43 26 26Z" fill="#17200c" />
      <circle cx="32" cy="32" r="3" fill="#cefa69" />
    </svg>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "amber";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl font-bold transition duration-200 active:translate-y-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] disabled:opacity-50 disabled:cursor-not-allowed";
  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary: "bg-acid text-[#17200c] hover:bg-[#ddff99] shadow-[0_3px_0_#90ad47]",
    secondary:
      "bg-[var(--raised)] text-[var(--ink)] hover:border-[var(--accent)] border border-[var(--line)]",
    ghost:
      "bg-transparent text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--raised)]",
    danger: "bg-rose-600 text-white hover:bg-rose-500",
    amber: "bg-acid text-[#17200c] hover:bg-[#ddff99] shadow-[0_3px_0_#90ad47]",
  };
  const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2.5 text-sm",
    lg: "px-5 py-3 text-sm",
  };

  return (
    <button className={cn(base, variants[variant], sizes[size], className)} {...props}>
      {children}
    </button>
  );
}

export function Card({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "surface rounded-2xl p-5",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  tone?: "emerald" | "amber" | "rose" | "neutral";
}) {
  const tones = {
    emerald: "bg-emerald-500/10 text-emerald-700 dark:text-acid border-emerald-500/20 dark:border-acid/20 dark:bg-acid/10",
    amber: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
    rose: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    neutral: "bg-[var(--raised)] text-[var(--muted)] border-[var(--line)]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-bold tracking-wide",
        tones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "game-field",
        className,
      )}
      {...props}
    />
  );
}

export function formatDistance(meters: number | null): string {
  if (meters === null) return "No guess";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}
