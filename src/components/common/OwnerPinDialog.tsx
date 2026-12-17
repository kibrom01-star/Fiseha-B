import React, { useEffect, useState } from "react";
import { Button } from "./Button";

interface OwnerPinDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmPhrase?: string;
  ownerPin?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function OwnerPinDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  confirmPhrase = "CONFIRM",
  ownerPin,
  danger = false,
  onConfirm,
  onCancel,
}: OwnerPinDialogProps) {
  const [inputVal, setInputVal] = useState("");
  const [error, setError] = useState<string | null>(null);

  const hasPin = Boolean(ownerPin && ownerPin.trim().length > 0);
  const expectedPhrase = confirmPhrase.trim().toUpperCase() || "CONFIRM";

  useEffect(() => {
    if (open) {
      setInputVal("");
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasPin) {
      if (inputVal.trim() !== ownerPin!.trim()) {
        setError("Incorrect Owner Security PIN.");
        return;
      }
    } else {
      if (inputVal.trim().toUpperCase() !== expectedPhrase) {
        setError(`Please type "${expectedPhrase}" to continue.`);
        return;
      }
    }
    setError(null);
    onConfirm();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 print:hidden">
      <div
        className="glass-popup w-full max-w-md bg-white rounded border border-slate-400 p-5 space-y-4 text-foreground"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-200">
          <div>
            <h3 className={`text-sm font-black uppercase tracking-tight ${danger ? "text-rose-700" : "text-foreground"}`}>
              {title}
            </h3>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{description}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="px-2 py-0.5 rounded border border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="fiseha-label">
              {hasPin
                ? "Enter Owner Security PIN to continue *"
                : `Type ${expectedPhrase} to confirm *`}
            </label>
            <input
              type={hasPin ? "password" : "text"}
              autoFocus
              autoComplete="off"
              value={inputVal}
              onChange={(e) => {
                setInputVal(e.target.value);
                if (error) setError(null);
              }}
              placeholder={hasPin ? "Enter Security PIN..." : expectedPhrase}
              className="fiseha-input font-mono font-bold text-sm"
            />
            {error && <p className="text-[11px] font-bold text-rose-700 mt-1">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <Button type="button" variant="outline" onClick={onCancel} className="text-xs">
              Cancel
            </Button>
            <Button
              type="submit"
              variant={danger ? "destructive" : "default"}
              className="text-xs font-bold"
            >
              {confirmLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
