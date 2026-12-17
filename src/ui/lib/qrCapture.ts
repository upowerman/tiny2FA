import { t } from "../../platform/i18n";
import { startTabQrCapture } from "../../platform/tabs";
import type { ToastAction, ToastKind } from "../store/useVaultStore";

type ShowToastFn = (
  message: string,
  kind?: ToastKind,
  action?: ToastAction,
) => void;

export function openImportTab(tab: "qr" | "text" | "file"): void {
  chrome.tabs.create({
    url: chrome.runtime.getURL(`/import.html?tab=${tab}`),
  });
}

export async function triggerTabQrCapture(
  showToast: ShowToastFn,
): Promise<void> {
  await startTabQrCapture({
    onAlert: (msg) =>
      showToast(msg, "warning", {
        label: t("import_qr_action", "Import QR Image"),
        icon: "import-qr",
        onClick: () => openImportTab("qr"),
      }),
    unsupportedMessage: t(
      "capture_unsupported_page",
      "QR scan isn't available on this page. Switch to a regular webpage or import a QR image.",
    ),
    localFileMessage: t(
      "capture_local_file_failed",
      "QR scan isn't available on local file pages. Import a QR image instead.",
    ),
    captureFailedMessage: t(
      "capture_failed",
      "Capture failed. Reload the page and try again, or import a QR image.",
    ),
  });
}
