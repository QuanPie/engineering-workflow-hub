import { useEffect } from "react";

const DEFAULT_MESSAGE = "尚有未送出的變更，確定要離開嗎？";

/**
 * Warn on tab close/refresh and on browser Back while a form is dirty.
 * Uses replaceable history sentinel so popstate is observable with BrowserRouter.
 */
export function useDirtyExitGuard(dirty: boolean, message = DEFAULT_MESSAGE) {
  useEffect(() => {
    if (!dirty || typeof window === "undefined") return;

    let active = true;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onPopState = () => {
      if (!active) return;
      window.history.pushState({ uxDirtyGuard: true }, "", window.location.href);
      if (window.confirm(message)) {
        active = false;
        window.history.go(-2);
      }
    };

    window.history.pushState({ uxDirtyGuard: true }, "", window.location.href);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState);

    return () => {
      active = false;
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
    };
  }, [dirty, message]);
}
