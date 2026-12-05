import { useEffect } from "react";

/** The class on <html> while the operator shell is mounted; src/index.css paints the root in --page for it. */
export const OPERATOR_CANVAS_CLASS = "operator-canvas";

/**
 * The scrollbar gutter (`scrollbar-gutter: stable` on <html>) and the overscroll area belong to the root, not
 * to the shell's grey `bg-page` box, so they showed the body's white beside the canvas. While the operator
 * shell is mounted the root takes the canvas colour too; public pages keep their own.
 */
export function useOperatorCanvas(): void {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add(OPERATOR_CANVAS_CLASS);
    return () => root.classList.remove(OPERATOR_CANVAS_CLASS);
  }, []);
}
