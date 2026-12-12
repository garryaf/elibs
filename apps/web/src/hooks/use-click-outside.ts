import { useEffect, useRef, type RefObject } from "react";

/**
 * Custom hook to detect clicks outside a referenced element and handle Escape key presses.
 *
 * @param handler - Callback function invoked on outside click or Escape key press.
 * @param active  - Whether the listeners should be attached (typically when dropdown/modal is open).
 * @param extraRef - Optional element rendered outside `ref` (e.g. a portaled popup) that also counts as inside.
 */
export function useClickOutside<T extends HTMLElement = HTMLDivElement>(
  handler: () => void,
  active: boolean = true,
  extraRef?: RefObject<HTMLElement | null>
) {
  const ref = useRef<T>(null);

  useEffect(() => {
    if (!active) return;

    const handleClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (ref.current && !ref.current.contains(target) && !extraRef?.current?.contains(target)) {
        handler();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handler();
      }
    };

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("touchstart", handleClick);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("touchstart", handleClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [handler, active, extraRef]);

  return ref;
}
