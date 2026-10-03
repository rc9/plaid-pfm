"use client";

import { useEffect } from "react";

/**
 * Manages dynamic scrollbar visibility.
 * Listens for scroll events across the document and any scrollable container,
 * adding `is-scrolling` class during active scrolling and removing it after a brief delay
 * so scrollbars are only visible when actively scrolling.
 */
export function ScrollbarManager() {
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let activeElement: HTMLElement | null = null;

    const handleScroll = (event: Event) => {
      document.documentElement.classList.add("is-scrolling");

      const target = event.target as HTMLElement | null;
      if (target && target.classList && target !== activeElement && target !== document.documentElement && target !== document.body) {
        if (activeElement) {
          activeElement.classList.remove("is-scrolling");
        }
        target.classList.add("is-scrolling");
        activeElement = target;
      }

      if (timeoutId) {
        clearTimeout(timeoutId);
      }

      timeoutId = setTimeout(() => {
        document.documentElement.classList.remove("is-scrolling");
        if (activeElement) {
          activeElement.classList.remove("is-scrolling");
          activeElement = null;
        }
      }, 1000);
    };

    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll, { capture: true });
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  return null;
}
