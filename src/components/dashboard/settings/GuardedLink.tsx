import type { MouseEvent } from "react";
import { Link, useNavigate, type LinkProps } from "react-router-dom";
import { useConfirmLeave } from "./UnsavedChangesContext";

/**
 * A link inside a Settings form that leaves the form: it asks the same question as switching section
 * (Keep editing / Discard / Save) before going. A modified click (new tab or window) goes at once: the form
 * stays where it is.
 */
export const GuardedLink = ({ to, onClick, ...rest }: LinkProps) => {
  const confirmLeave = useConfirmLeave();
  const navigate = useNavigate();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void confirmLeave().then((leave) => {
      if (leave) navigate(to);
    });
  };

  return <Link to={to} onClick={handleClick} {...rest} />;
};
