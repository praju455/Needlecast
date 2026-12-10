"use client";

import { useEffect, useRef, useState } from "react";

export function useScrollReveal(initialVisible = true) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(initialVisible);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      const id = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(id);
    }

    if (initialVisible) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight * 1.15) return;
      const rafId = window.requestAnimationFrame(() => setVisible(false));
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setVisible(true);
            observer.disconnect();
          }
        },
        { rootMargin: "160px 0px", threshold: 0.02 },
      );
      observer.observe(el);
      return () => {
        window.cancelAnimationFrame(rafId);
        observer.disconnect();
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "220px 0px", threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [initialVisible]);

  return { ref, visible };
}
