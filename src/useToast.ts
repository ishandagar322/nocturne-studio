import { useCallback, useRef, useState } from "react";
export function useToast() {
  const [toast, setToast] = useState(""),
    timer = useRef(0);
  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(""), 4000);
  }, []);
  return { toast, notify };
}
