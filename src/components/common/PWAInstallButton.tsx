import React, { useState } from "react";
import { usePWAInstall, useOnlineStatus } from "../../hooks/usePWAInstall";

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-pointer border border-slate-900 whitespace-nowrap"
      >
        Install Offline App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="px-2.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-foreground cursor-pointer whitespace-nowrap"
        >
          Install Offline
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="glass-popup w-full max-w-sm rounded border border-slate-400 bg-white p-5 space-y-3">
              <h3 className="text-sm font-black uppercase text-foreground">Install on iPhone / iPad</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari toolbar.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-1.5 rounded border border-slate-300 bg-slate-100 text-xs font-bold text-foreground hover:bg-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      title="Offline Mode"
      aria-label="Offline Mode"
      className="fixed bottom-3 left-3 z-50 rounded border border-slate-400 bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white print:hidden no-print"
    >
      O.M
    </div>
  );
};
