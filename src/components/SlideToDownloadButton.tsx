import { useRef, useState } from 'react';
import { Check, ChevronRight, Download, Loader2 } from 'lucide-react';

interface SlideToDownloadButtonProps {
  disabled?: boolean;
  busy?: boolean;
  label?: string;
  onTrigger: () => Promise<void> | void;
}

/**
 * Precision sharp-edged Slide-to-Download PDF control.
 * Supports smooth pointer/touch dragging as well as keyboard activation (Enter / Space / ArrowRight).
 */
export function SlideToDownloadButton({
  disabled = false,
  busy = false,
  label = 'Slide to Download Official A4 PDF',
  onTrigger,
}: SlideToDownloadButtonProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0); // 0 to 1
  const [completedFlash, setCompletedFlash] = useState(false);
  const startXRef = useRef(0);
  const maxTravelRef = useRef(1);

  const HANDLE_WIDTH = 52;

  function computeTravel() {
    const track = trackRef.current;
    if (!track) return 1;
    return Math.max(1, track.clientWidth - HANDLE_WIDTH - 4);
  }

  async function fireTrigger() {
    setProgress(1);
    setCompletedFlash(true);
    try {
      await onTrigger();
    } finally {
      setTimeout(() => {
        setCompletedFlash(false);
        setProgress(0);
      }, 900);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (disabled || busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    maxTravelRef.current = computeTravel();
    startXRef.current = e.clientX - progress * maxTravelRef.current;
    setDragging(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!dragging || disabled || busy) return;
    const dx = e.clientX - startXRef.current;
    const next = Math.max(0, Math.min(1, dx / maxTravelRef.current));
    setProgress(next);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    if (progress >= 0.82 && !disabled && !busy) {
      void fireTrigger();
    } else {
      setProgress(0);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled || busy) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault();
      void fireTrigger();
    }
  }

  const travelPx = trackRef.current
    ? Math.round(progress * Math.max(0, trackRef.current.clientWidth - HANDLE_WIDTH - 4))
    : 0;

  return (
    <div
      ref={trackRef}
      className={`relative flex h-12 w-full select-none items-center overflow-hidden border-2 bg-white transition-colors ${
        disabled ? 'border-sd-border opacity-55' : 'border-sd-forest'
      }`}
    >
      {/* Dynamic Forest Green Fill Trail */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 bg-sd-forest"
        style={{
          width: busy || completedFlash ? '100%' : `calc(${Math.round(progress * 100)}% + 24px)`,
          opacity: progress > 0.02 || busy || completedFlash ? 1 : 0,
          transition: dragging ? 'none' : 'width 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease',
        }}
      />

      {/* Centered Prompt Label */}
      <div className="pointer-events-none relative z-10 flex w-full items-center justify-center gap-2 px-14 text-xs font-bold uppercase tracking-[0.12em]">
        {busy ? (
          <span className="flex items-center gap-2 text-sd-ivory">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Generating Official A4 PDF…
          </span>
        ) : completedFlash ? (
          <span className="flex items-center gap-2 text-sd-ivory">
            <Check className="h-4 w-4" aria-hidden="true" />
            PDF Ready &amp; Archived
          </span>
        ) : (
          <span
            className="flex items-center gap-2 transition-colors"
            style={{ color: progress > 0.45 ? '#F4F0E6' : '#173F35' }}
          >
            <span>{label}</span>
            <span className="sd-chevron-flow flex items-center" aria-hidden="true">
              <ChevronRight className="h-3.5 w-3.5 -mr-1.5" />
              <ChevronRight className="h-3.5 w-3.5" />
            </span>
          </span>
        )}
      </div>

      {/* Draggable Sharp Handle */}
      <button
        type="button"
        disabled={disabled || busy}
        aria-label={`${label}. Slide right or press Enter to download PDF.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        style={{
          width: `${HANDLE_WIDTH}px`,
          transform: busy || completedFlash ? 'translateX(0px)' : `translateX(${travelPx}px)`,
          transition: dragging ? 'none' : 'transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`absolute left-0.5 top-0.5 bottom-0.5 z-20 flex touch-none cursor-grab items-center justify-center border border-sd-forest bg-sd-forest text-sd-ivory active:cursor-grabbing ${
          busy || completedFlash ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <Download className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
