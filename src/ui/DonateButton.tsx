import { useEffect, useState } from "react";
import { Heart, X } from "@phosphor-icons/react";
import { DoubleBezel } from "./DoubleBezel";

/**
 * Tasteful header Donate trigger with a ready-to-fill modal shell.
 * Replace the placeholder body inside the dialog when donate links / QR are ready.
 */
export function DonateButton({ disabled = false }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        title="Support RecZoom"
        className="group fluid inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-hairline bg-panel-raised/75 px-2.5 text-[11px] font-medium tracking-[-0.01em] text-text-secondary shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-amber-400/35 hover:bg-amber-400/[0.08] hover:text-text-primary active:scale-[0.97] disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <Heart
          size={13}
          weight="duotone"
          className="shrink-0 text-amber-400/85 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110 group-hover:text-amber-300"
        />
        <span className="hidden min-[460px]:inline">Donate</span>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/75 p-4 backdrop-blur-md"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <DoubleBezel className="animate-modal-enter w-full max-w-[400px]">
            <div className="divide-y divide-hairline">
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-400/10 text-amber-300">
                    <Heart size={14} weight="duotone" />
                  </span>
                  <div className="text-[13px] font-semibold tracking-[-0.01em] text-text-primary">
                    Support RecZoom
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title="Close"
                  className="fluid flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-text-muted hover:bg-white/[0.06] hover:text-text-primary"
                >
                  <X size={14} weight="bold" />
                </button>
              </div>

              {/* TODO: Add custom donate content (QR code, Ko-fi, Buy Me a Coffee, bank info) */}
              <div className="px-4 py-6 text-center text-[12px] leading-relaxed text-text-muted">
                Donate content placeholder
              </div>
            </div>
          </DoubleBezel>
        </div>
      ) : null}
    </>
  );
}
