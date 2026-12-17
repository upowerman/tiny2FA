import tailwindcss from "@tailwindcss/vite";
import { type WxtViteConfig, defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  publicDir: "../public",
  extensionApi: "chrome",
  modules: ["@wxt-dev/module-react"],
  vite: () => ({
    plugins: [tailwindcss()] as unknown as NonNullable<
      WxtViteConfig["plugins"]
    >,
  }),
  manifest: ({ browser }) => {
    const isFirefox = browser === "firefox";

    return {
      name: "__MSG_extName__",
      short_name: "__MSG_extShortName__",
      description: "__MSG_extDesc__",
      default_locale: "en",
      icons: {
        16: "images/icon16.png",
        32: "images/icon32.png",
        48: "images/icon48.png",
        128: "images/icon128.png",
      },
      action: {
        default_icon: {
          16: "images/icon16.png",
          19: "images/icon19.png",
          32: "images/icon32.png",
          38: "images/icon38.png",
        },
        default_title: "__MSG_extShortName__",
      },
      commands: {
        "scan-qr": {
          description: "Scan a QR code",
        },
        autofill: {
          description: "Autofill the matched code",
        },
      },
      permissions: ["activeTab", "storage", "alarms", "scripting"],
      optional_permissions: isFirefox
        ? ["clipboardWrite"]
        : ["clipboardWrite", "contextMenus"],
      ...(isFirefox
        ? {
            browser_specific_settings: {
              gecko: {
                id: "tiny2fa@upowerman",
                strict_min_version: "126.0",
              },
            },
          }
        : {
            storage: {
              managed_schema: "schema.json",
            },
          }),
      content_security_policy: {
        extension_pages:
          "script-src 'self'; font-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; default-src 'none'",
      },
    };
  },
});
