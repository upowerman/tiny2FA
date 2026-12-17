import fs from "node:fs";
import path from "node:path";

const targetDir = process.argv[2] || ".output/edge-mv3";
const manifestPath = path.join(targetDir, "manifest.json");

if (!fs.existsSync(manifestPath)) {
  console.error(`Manifest not found: ${manifestPath}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

if (manifest.manifest_version !== 3) {
  throw new Error(`Expected MV3, got ${manifest.manifest_version}`);
}

const forbiddenManifestKeys = [
  "key",
  "update_url",
  "oauth2",
  "host_permissions",
  "optional_host_permissions",
  "sandbox",
];
for (const key of forbiddenManifestKeys) {
  if (key in manifest) {
    throw new Error(`Forbidden manifest key present: ${key}`);
  }
}

if ((manifest.permissions || []).includes("identity")) {
  throw new Error("identity permission must not be present");
}

const csp = manifest.content_security_policy?.extension_pages || "";
if (csp.includes("unsafe-eval") || csp.includes("wasm-unsafe-eval")) {
  throw new Error(`Unsafe CSP directive detected: ${csp}`);
}

const requiredAssets = [
  "_locales/en/messages.json",
  "_locales/zh_CN/messages.json",
  "images/icon16.png",
  "images/icon32.png",
  "images/icon48.png",
  "images/icon128.png",
  "background.js",
  "content-capture.js",
  "popup.html",
  "import.html",
  "options.html",
  "permissions.html",
];
for (const relPath of requiredAssets) {
  const full = path.join(targetDir, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Required extension asset missing: ${relPath}`);
  }
}

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

const allFiles = walkFiles(targetDir);

const mapFiles = allFiles.filter((f) => f.endsWith(".map"));
if (mapFiles.length > 0) {
  throw new Error(`Unexpected source maps in bundle: ${mapFiles.join(", ")}`);
}

const bgPath = path.join(targetDir, "background.js");
if (fs.existsSync(bgPath)) {
  const bgContent = fs.readFileSync(bgPath, "utf8");
  if (bgContent.includes("XMLHttpRequest")) {
    throw new Error("Found XMLHttpRequest in MV3 Service Worker background.js");
  }
}

const forbiddenPatterns =
  /dropboxapi|googleapis|microsoftonline|graph\.microsoft|authenticator\.cc|otp\.ee|launchWebAuthFlow|getAuthToken/;
for (const file of allFiles) {
  if (!file.endsWith(".js") && !file.endsWith(".html")) {
    continue;
  }
  const content = fs.readFileSync(file, "utf8");
  const match = content.match(forbiddenPatterns);
  if (match) {
    throw new Error(
      `Forbidden external/OAuth reference "${match[0]}" in ${file}`,
    );
  }
}

console.log(
  `MV3 bundle audit passed: ${manifest.name} v${manifest.version} (${targetDir})`,
);
