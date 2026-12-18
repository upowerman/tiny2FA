import {
  AUTOLOCK_ALARM,
  ensureContextMenuListener,
  handleAutolockAlarm,
  handleCommand,
  handleRuntimeMessage,
  updateContextMenu,
} from "../platform/backgroundHandlers";
import type { RuntimeMessage } from "../platform/messages";

export default defineBackground(() => {
  chrome.storage.session
    ?.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" })
    .catch(() => {
      // Ignore if setAccessLevel is unsupported
    });

  ensureContextMenuListener();

  chrome.runtime.onInstalled.addListener(() => {
    void updateContextMenu();
  });

  chrome.runtime.onStartup.addListener(() => {
    void updateContextMenu();
  });

  chrome.runtime.onMessage.addListener(
    (message: RuntimeMessage, sender, sendResponse) => {
      handleRuntimeMessage(message, sender)
        .then((ok) => sendResponse({ ok }))
        .catch((err) => {
          console.error("Background message error:", err);
          sendResponse({ ok: false });
        });
      return true;
    },
  );

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== AUTOLOCK_ALARM) {
      return;
    }
    void handleAutolockAlarm();
  });

  chrome.commands.onCommand.addListener((command) => {
    void handleCommand(command);
  });
});
