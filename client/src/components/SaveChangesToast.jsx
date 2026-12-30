import React, { useCallback, useEffect, useRef, useState } from "react";

const DEFAULT_DURATION = 2400;

export function SaveChangesToast({
  message = "Changes saved in this browser.",
}) {
  return (
    <div
      className="skip-save-toast"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span className="skip-save-toast-icon" aria-hidden="true">
        ✓
      </span>
      <span className="skip-save-toast-copy">
        <strong>Save Changes</strong>
        <span>{message}</span>
      </span>
    </div>
  );
}

export function useSaveChangesToast(duration = DEFAULT_DURATION) {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef(null);

  const showSaveChanges = useCallback(() => {
    setVisible(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setVisible(false);
    }, duration);
  }, [duration]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    []
  );

  return {
    showSaveChanges,
    saveChangesToast: visible ? <SaveChangesToast /> : null,
  };
}

export default SaveChangesToast;
