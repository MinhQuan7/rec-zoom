import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Heart, X } from "@phosphor-icons/react";
import { DoubleBezel } from "./DoubleBezel";

const DONATE_INFO = {
  bank: "TPBank",
  network: "VietQR · Napas 247",
  accountName: "LE MINH QUAN",
  accountNumberDisplay: "1000 2821 756",
  accountNumberRaw: "10002821756",
  qrSrc: "/donate-qr-clean.png",
} as const;

/**
 * Tasteful header Donate trigger with a VietQR bank transfer modal.
 */
export function DonateButton({ disabled = false }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copyAccountNumber = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(DONATE_INFO.accountNumberRaw);
      setCopied(true);
    } catch {
      const el = document.createElement("textarea");
      el.value = DONATE_INFO.accountNumberRaw;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopied(true);
    }
  }, []);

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
          role="dialog"
          aria-modal="true"
          aria-labelledby="donate-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/75 p-4 backdrop-blur-md"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <DoubleBezel
            className="animate-modal-enter w-full max-w-[360px]"
            innerClassName="max-h-[calc(100dvh-2.5rem)] overflow-y-auto app-scroll-y"
          >
            <div className="divide-y divide-hairline">
              {/* Header */}
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-400/10 text-amber-300">
                    <Heart size={14} weight="duotone" />
                  </span>
                  <div className="min-w-0">
                    <div
                      id="donate-dialog-title"
                      className="text-[13px] font-semibold leading-tight tracking-[-0.01em] text-text-primary"
                    >
                      Support RecZoom
                    </div>
                    <div className="mt-0.5 text-[11px] leading-tight text-text-muted">
                      Keep this tool free &amp; actively updated
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title="Close"
                  className="fluid flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted hover:bg-white/[0.06] hover:text-text-primary"
                >
                  <X size={14} weight="bold" />
                </button>
              </div>

              {/* Body */}
              <div className="space-y-4 px-4 py-4">
                {/* QR Code Card */}
                <div className="flex flex-col items-center">
                  <div className="rounded-xl bg-white p-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.45)] ring-1 ring-white/20">
                    <img
                      src={DONATE_INFO.qrSrc}
                      alt={`VietQR code for ${DONATE_INFO.accountName} - ${DONATE_INFO.bank}`}
                      draggable={false}
                      className="block h-[196px] w-[196px] select-none object-contain"
                    />
                  </div>
                  <p className="mt-2.5 text-center text-[11px] text-text-muted">
                    Scan with any banking app ({DONATE_INFO.network})
                  </p>
                </div>

                {/* Bank Transfer Info */}
                <div className="divide-y divide-hairline rounded-xl border border-hairline bg-surface/80 text-[12px]">
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-[11px] text-text-muted">Bank</span>
                    <span className="font-medium text-text-primary">{DONATE_INFO.bank}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-[11px] text-text-muted">Account</span>
                    <span className="font-medium tracking-[0.01em] text-text-primary">
                      {DONATE_INFO.accountName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="text-[11px] text-text-muted">Number</span>
                    <div className="flex items-center gap-1.5">
                      <span className="select-text font-mono text-[12px] font-medium tabular-nums text-text-primary">
                        {DONATE_INFO.accountNumberDisplay}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyAccountNumber()}
                        title="Copy account number"
                        className={`fluid inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border px-2 text-[10px] font-medium ${
                          copied
                            ? "border-accent/40 bg-accent-soft text-accent"
                            : "border-hairline bg-panel-raised/80 text-text-secondary hover:border-hairline-strong hover:text-text-primary"
                        }`}
                      >
                        {copied ? (
                          <>
                            <Check size={11} weight="bold" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={11} weight="regular" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-4 py-2.5 text-center text-[11px] text-text-muted">
                Thank you for supporting independent development.
              </div>
            </div>
          </DoubleBezel>
        </div>
      ) : null}
    </>
  );
}
