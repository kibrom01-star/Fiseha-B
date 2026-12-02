import { Button } from "./Button";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "destructive" | "default";
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "destructive",
  onConfirm,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto flex items-center justify-center p-4 bg-black/50">
      <div
        className="glass-popup w-full max-w-md my-auto p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between border-b border-slate-300 pb-2.5">
          <h3 className="text-sm font-bold text-foreground uppercase">{title}</h3>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            Close
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-700">{description}</p>

        <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant === "destructive" ? "destructive" : "default"}
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

