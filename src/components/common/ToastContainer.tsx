import { useEffect, useState } from "react";
import { subscribeToasts, removeToast, ToastItem } from "../../lib/notify";

export function ToastContainer() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    return subscribeToasts((list) => setToasts(list));
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-3 right-3 z-50 flex flex-col gap-2 pointer-events-none max-w-sm w-full print:hidden">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex items-start gap-2 rounded p-2.5 border border-slate-400 bg-white text-slate-900"
        >
          {toast.type === "success" && (
            <span className="shrink-0 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-800">
              OK
            </span>
          )}
          {toast.type === "error" && (
            <span className="shrink-0 rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-800">
              ERR
            </span>
          )}
          {toast.type === "info" && (
            <span className="shrink-0 rounded border border-blue-300 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-blue-800">
              INFO
            </span>
          )}
          <div className="flex-1 min-w-0 pt-0.5">
            <p className="text-xs font-semibold text-foreground leading-snug">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => removeToast(toast.id)}
            className="text-xs font-bold text-slate-600 hover:text-slate-900 px-1.5 py-0.5 border border-slate-300 rounded bg-slate-50 cursor-pointer"
          >
            x
          </button>
        </div>
      ))}
    </div>
  );
}

