export type ToastStackPosition = "top-center" | "top-right";

const STACK_CLASSES: Record<ToastStackPosition, string> = {
  "top-center":
    "fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-md flex flex-col gap-2 pointer-events-none",
  "top-right":
    "fixed top-4 right-4 z-[100] w-[calc(100vw-2rem)] max-w-sm flex flex-col gap-2 items-end pointer-events-none",
};

const STACK_IDS: Record<ToastStackPosition, string> = {
  "top-center": "app-toast-stack-top-center",
  "top-right": "app-toast-stack-top-right",
};

export function getToastStackContainer(position: ToastStackPosition): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const id = STACK_IDS[position];
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    el.className = STACK_CLASSES[position];
    document.body.appendChild(el);
  }
  return el;
}
