"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { PauseIcon, PlayIcon } from "@/components/ui/icons";
import { cn } from "@/components/ui/utils";

export interface CardSwapItem {
  id: string;
  label: string;
  render: (isFront: boolean) => ReactNode;
}

export interface CardSwapProps {
  items: readonly CardSwapItem[];
  width?: number;
  cardDistance?: number;
  verticalDistance?: number;
  delay?: number;
  pauseOnHover?: boolean;
  skewAmount?: number;
  easing?: "elastic" | "smooth";
  onCardClick?: (index: number, item: CardSwapItem) => void;
  className?: string;
}

/** Pure order helpers exported for unit testing. */
export function createInitialOrder(count: number): number[] {
  return Array.from({ length: count }, (_, i) => i);
}

export function advanceOrder(order: readonly number[]): number[] {
  if (order.length <= 1) return [...order];
  return [...order.slice(1), order[0]];
}

export function promoteCardOrder(order: readonly number[], cardIndex: number): number[] {
  const pos = order.indexOf(cardIndex);
  if (pos <= 0) return [...order];
  return [...order.slice(pos), ...order.slice(0, pos)];
}

export function computeSlotTransform(
  slot: number,
  total: number,
  cardDistance: number,
  verticalDistance: number,
  skewAmount: number,
  dropping: boolean,
): { transform: string; opacity: number; zIndex: number } {
  if (dropping && slot === 0) {
    return {
      transform: `translate3d(0px, 140px, 40px) rotateX(-8deg) skewY(${skewAmount}deg) scale(0.94)`,
      opacity: 0,
      zIndex: total + 2,
    };
  }
  const x = slot * cardDistance;
  const y = -slot * verticalDistance;
  const z = -slot * cardDistance * 1.45;
  const scale = Math.max(0.84, 1 - slot * 0.032);
  const opacity = Math.max(0.35, 1 - slot * 0.14);
  return {
    transform: `translate3d(${x}px, ${y}px, ${z}px) skewY(${skewAmount}deg) scale(${scale})`,
    opacity,
    zIndex: total - slot,
  };
}

export function CardSwap({
  items,
  width = 390,
  cardDistance = 28,
  verticalDistance = 26,
  delay = 4200,
  pauseOnHover = true,
  skewAmount = -4,
  easing = "elastic",
  onCardClick,
  className,
}: CardSwapProps) {
  const [order, setOrder] = useState<number[]>(() => createInitialOrder(items.length));
  const [dropping, setDropping] = useState(false);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabHidden, setTabHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [narrow, setNarrow] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const dropTimerRef = useRef<number | null>(null);
  const promoteHintId = useId();

  // Detect reduced motion and narrow viewport
  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const narrowQuery = window.matchMedia("(max-width: 640px)");

    const updateMotion = () => setReducedMotion(motionQuery.matches);
    const updateNarrow = () => setNarrow(narrowQuery.matches);

    updateMotion();
    updateNarrow();
    motionQuery.addEventListener("change", updateMotion);
    narrowQuery.addEventListener("change", updateNarrow);
    return () => {
      motionQuery.removeEventListener("change", updateMotion);
      narrowQuery.removeEventListener("change", updateNarrow);
    };
  }, []);

  // Pause when tab is hidden
  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Pause when off-screen
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(entries.some((entry) => entry.isIntersecting));
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const triggerNext = useCallback(() => {
    if (reducedMotion || items.length <= 1) {
      setOrder((prev) => advanceOrder(prev));
      return;
    }
    setDropping(true);
    if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
    dropTimerRef.current = window.setTimeout(() => {
      setOrder((prev) => advanceOrder(prev));
      setDropping(false);
      dropTimerRef.current = null;
    }, 460);
  }, [items.length, reducedMotion]);

  useEffect(() => {
    return () => {
      if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
    };
  }, []);

  const activeAutoplay = !reducedMotion && !pausedByUser && !(pauseOnHover && hovered) && inView && !tabHidden;

  useEffect(() => {
    if (!activeAutoplay || items.length <= 1) return;
    const id = window.setInterval(triggerNext, delay);
    return () => window.clearInterval(id);
  }, [activeAutoplay, delay, items.length, triggerNext]);

  const bringToFront = (cardIndex: number) => {
    if (dropTimerRef.current !== null) {
      window.clearTimeout(dropTimerRef.current);
      dropTimerRef.current = null;
      setDropping(false);
    }
    setOrder((prev) => promoteCardOrder(prev, cardIndex));
    onCardClick?.(cardIndex, items[cardIndex]);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, cardIndex: number) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      bringToFront(cardIndex);
    }
  };

  const effDistance = narrow ? 10 : cardDistance;
  const effVertical = narrow ? 12 : verticalDistance;
  const effSkew = reducedMotion ? 0 : narrow ? -2 : skewAmount;
  const visibleLimit = narrow ? 3 : items.length;
  const frontIndex = order[0] ?? 0;

  const timingFn =
    easing === "elastic"
      ? "cubic-bezier(0.34, 1.32, 0.64, 1)"
      : "cubic-bezier(0.22, 1, 0.36, 1)";

  const stageStyle: CSSProperties = {
    perspective: "1100px",
    maxWidth: "100%",
    width: narrow ? "100%" : `${width + effDistance * (visibleLimit - 1)}px`,
  };

  return (
    <div
      ref={containerRef}
      className={cn("relative mx-auto flex flex-col items-center", className)}
      onMouseEnter={() => pauseOnHover && setHovered(true)}
      onMouseLeave={() => pauseOnHover && setHovered(false)}
    >
      <span id={promoteHintId} className="sr-only">
        Activate with Enter or Space to bring this card to the front of the stack.
      </span>
      {/* Stack viewport */}
      <div
        aria-live="off"
        aria-label="Illustrative transaction card stack"
        style={stageStyle}
        className="relative min-h-[345px] sm:min-h-[395px] w-full flex items-end justify-start pt-14 sm:pt-20 pb-2"
      >
        <div
          className="relative w-full"
          style={{
            maxWidth: narrow ? "100%" : `${width}px`,
            minHeight: narrow ? "280px" : "305px",
            transformStyle: "preserve-3d",
          }}
        >
          {items.map((item, cardIndex) => {
            const slot = order.indexOf(cardIndex);
            const hiddenOnMobile = slot >= visibleLimit;
            const slotStyle = computeSlotTransform(
              slot,
              items.length,
              effDistance,
              effVertical,
              effSkew,
              dropping,
            );
            const isFront = slot === 0;
            return (
              <div
                key={item.id}
                role={isFront ? "group" : "button"}
                tabIndex={hiddenOnMobile ? -1 : 0}
                aria-label={isFront ? `Active scenario ${cardIndex + 1} of ${items.length}: ${item.label}` : undefined}
                aria-describedby={!isFront ? promoteHintId : undefined}
                aria-hidden={hiddenOnMobile || undefined}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("button, a")) return;
                  bringToFront(cardIndex);
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  handleKeyDown(event, cardIndex);
                }}
                style={{
                  transform: slotStyle.transform,
                  opacity: hiddenOnMobile ? 0 : slotStyle.opacity,
                  zIndex: slotStyle.zIndex,
                  pointerEvents: hiddenOnMobile ? "none" : "auto",
                  transitionProperty: reducedMotion ? "none" : "transform, opacity",
                  transitionDuration: reducedMotion ? "0ms" : dropping && isFront ? "440ms" : "920ms",
                  transitionTimingFunction: timingFn,
                  transitionDelay: reducedMotion || dropping ? "0ms" : `${Math.min(slot * 35, 140)}ms`,
                  willChange: activeAutoplay ? "transform, opacity" : "auto",
                }}
                className={cn(
                  "absolute inset-x-0 bottom-0 origin-bottom-left rounded-[var(--nc-radius-card)] outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  !isFront && "cursor-pointer",
                )}
              >
                {item.render(isFront)}
              </div>
            );
          })}
        </div>
      </div>

      {/* Controls: Pause/Play + scenario selector pills */}
      <div className="mt-4 flex w-full max-w-[460px] flex-wrap items-center justify-between gap-2 border border-white/15 bg-[#0b0c0e]/92 px-3 py-2 rounded-none">
        <button
          type="button"
          onClick={() => setPausedByUser((prev) => !prev)}
          aria-pressed={pausedByUser}
          aria-label={pausedByUser || reducedMotion ? "Play card rotation" : "Pause card rotation"}
          disabled={reducedMotion}
          className="inline-flex items-center gap-1.5 rounded-none border border-white/18 bg-white/5 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[#ffffff] hover:border-white/40 hover:bg-white/10 disabled:opacity-50"
        >
          {pausedByUser || reducedMotion ? (
            <>
              <PlayIcon className="h-3 w-3 text-[#8ca8ff]" />
              <span>{reducedMotion ? "Static stack" : "Play"}</span>
            </>
          ) : (
            <>
              <PauseIcon className="h-3 w-3 text-[#8ca8ff]" />
              <span>Pause</span>
            </>
          )}
        </button>

        <div className="flex items-center gap-1.5" role="group" aria-label="Select scenario card">
          {items.map((item, idx) => {
            const active = idx === frontIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => bringToFront(idx)}
                aria-label={`0${idx + 1} · ${item.label}`}
                aria-pressed={active}
                className={cn(
                  "h-6 min-w-6 rounded-none border px-1.5 font-mono text-[10px] transition-colors",
                  active
                    ? "border-[#ffffff] bg-[#ffffff] text-[#05060a] font-semibold"
                    : "border-white/18 bg-transparent text-white/75 hover:border-white/45 hover:text-white",
                )}
              >
                0{idx + 1}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
