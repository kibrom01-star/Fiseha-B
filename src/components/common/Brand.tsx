import { cn } from "../../lib/format";
import { useData } from "../../context/DataContext";

interface BrandProps {
  compact?: boolean;
  className?: string;
}

export function Brand({ compact = false, className }: BrandProps) {
  const { company } = useData();
  const displayName = (company?.company_name || "Fiseha Birhane").trim() || "Fiseha Birhane";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-900 text-white border border-slate-700">
        <span className="text-base font-black">{initial}</span>
      </div>

      {!compact && (
        <div className="leading-tight">
          <div className="text-sm font-black tracking-tight text-slate-900">{displayName}</div>
        </div>
      )}
    </div>
  );
}
