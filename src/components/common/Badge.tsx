import React from "react";
import { cn } from "../../lib/format";

export type BadgeTone =
  | "normal"
  | "success"
  | "low"
  | "warning"
  | "critical"
  | "out"
  | "danger"
  | "neutral"
  | "primary"
  | "secondary"
  | "outline";

interface BadgeProps {
  children: React.ReactNode;
  tone?: BadgeTone;
  variant?: BadgeTone | string;
  className?: string;
}

const toneMap: Record<string, string> = {
  normal: "bg-black/5 text-black border border-black/10",
  success: "bg-black/5 text-black border border-black/10",
  low: "bg-black/5 text-black border border-black/10",
  warning: "bg-black/5 text-black border border-black/10",
  critical: "bg-black/5 text-black border border-black/10",
  out: "bg-black/5 text-black border border-black/10",
  danger: "bg-black/5 text-black border border-black/10",
  neutral: "bg-black/5 text-black border border-black/10",
  primary: "bg-black/10 text-black border border-black/20",
  secondary: "bg-black/5 text-black border border-black/10",
  outline: "bg-transparent text-black border border-black/20",
};

export function Badge({ children, tone, variant, className }: BadgeProps) {
  const activeTone = (variant as string) || tone || "neutral";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        toneMap[activeTone] || toneMap.neutral,
        className
      )}
    >
      {children}
    </span>
  );
}
