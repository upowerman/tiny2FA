import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../ui/styles/app.css";
import { App } from "./App";

const isPopout =
  new URLSearchParams(window.location.search).get("popup") === "true";
if (isPopout) {
  document.body.classList.remove("w-[340px]", "h-[520px]");
  document.body.classList.add("w-screen", "h-screen");

  // On macOS, opening a popup window from a fullscreen browser Space can
  // inherit fullscreen state. Immediately restore it to a compact floating window.
  const ensureNormalPopoutWindow = async () => {
    try {
      const win = await chrome.windows.getCurrent();
      if (
        typeof win.id === "number" &&
        (win.state === "fullscreen" || win.state === "maximized")
      ) {
        await chrome.windows.update(win.id, { state: "normal" });
        await chrome.windows.update(win.id, {
          width: 360,
          height: 580,
          focused: true,
        });
      }
    } catch {
      // Ignore if window API is unavailable
    }
  };
  void ensureNormalPopoutWindow();
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
