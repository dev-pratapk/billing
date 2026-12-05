#!/usr/bin/env node
// One script that makes the Windows installer (VGR-Boutique-Setup-<version>.exe), on Windows, Linux or macOS.
//
//   node make-exe.mjs                                  installer in desktop/release/
//   node make-exe.mjs --url https://shop.example.com   also set the shop address the app opens first
//   node make-exe.mjs --repo owner/name                where installed apps look for updates
//                                                      (default: dev-pratapk/vgr-desktop-releases)
//   node make-exe.mjs --publish                        also publish it for auto-update (needs GH_TOKEN and
//                                                      DESKTOP_RELEASES_REPO, see docs/deploy.md)
//
// It installs the packages if needed, bundles the app, packs it and builds the installer.
// On Linux/macOS electron-builder normally needs Wine to take the uninstaller out of a helper installer.
// We use electron-builder's own Wine-free reader for that instead (the one it uses on macOS Catalina), so
// no Wine is needed. The installer is the same one the release pipeline makes on Windows.
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
process.chdir(here);

const args = process.argv.slice(2);
const urlAt = args.indexOf("--url");
if (urlAt >= 0) {
  const url = args[urlAt + 1];
  if (!url || !/^https?:\/\//.test(url)) fail("--url needs a full address, like https://vgr-boutique.example.workers.dev");
  process.env.VGR_URL = url;
}
const repoAt = args.indexOf("--repo");
if (repoAt >= 0) {
  const repo = args[repoAt + 1];
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) fail("--repo needs owner/name, like dev-pratapk/vgr-desktop-releases");
  process.env.DESKTOP_RELEASES_REPO = repo;
}
// The installed app looks here for new versions. If the repository does not exist yet, the app just
// logs "no updates" until it does (docs/deploy.md, step 1).
process.env.DESKTOP_RELEASES_REPO ||= "dev-pratapk/vgr-desktop-releases";
const publish = args.includes("--publish");
if (publish && !process.env.GH_TOKEN) fail("--publish needs GH_TOKEN (the releases token) in the environment");
if (publish && !process.env.DESKTOP_RELEASES_REPO) fail("--publish needs DESKTOP_RELEASES_REPO=owner/name");

function step(text) {
  console.log(`\n== ${text}`);
}
function fail(text) {
  console.error(`\nERROR: ${text}`);
  process.exit(1);
}
function run(cmd) {
  execSync(cmd, { stdio: "inherit", env: process.env });
}

const [major] = process.versions.node.split(".").map(Number);
if (major < 20) fail(`Node 20 or newer is needed (this is ${process.versions.node}).`);

step("1/4 Packages");
const lock = readFileSync("package-lock.json");
const stamp = join("node_modules", ".lock-stamp");
const lockHash = createHash("sha256").update(lock).digest("hex");
if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== lockHash) {
  run("npm ci --no-audit --no-fund");
  (await import("node:fs")).writeFileSync(stamp, lockHash);
} else {
  console.log("Already installed.");
}

step("2/4 Bundle the app");
run("node build.mjs");

step("3/4 Installer");
rmSync("release", { recursive: true, force: true });
const require = createRequire(import.meta.url);
if (process.platform !== "win32") {
  // Take the uninstaller out of the helper installer without Wine (see the note at the top)
  const macosVersion = require("app-builder-lib/out/util/macosVersion");
  macosVersion.isMacOsCatalina = () => true;
}
const builder = require("electron-builder");
const config = require("./electron-builder.config.cjs");
await builder.build({
  targets: builder.Platform.WINDOWS.createTarget("nsis", builder.Arch.x64),
  config,
  publish: publish ? "always" : "never",
});

step("4/4 Check");
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const exe = join("release", `VGR-Boutique-Setup-${version}.exe`);
if (!existsSync(exe)) fail(`${exe} was not made.`);
const bytes = readFileSync(exe);
if (bytes[0] !== 0x4d || bytes[1] !== 0x5a) fail(`${exe} is not a Windows program.`);
const mb = (statSync(exe).size / 1024 / 1024).toFixed(1);
const sha = createHash("sha256").update(bytes).digest("hex");
const extra = readdirSync("release").filter((f) => f.endsWith(".yml") || f.endsWith(".blockmap"));
console.log(`
Done: desktop/${exe.replace(/\\/g, "/")}  (${mb} MB)
SHA-256: ${sha}
Also made: ${extra.join(", ")}
Updates from: https://github.com/${process.env.DESKTOP_RELEASES_REPO}/releases
Shop address built in: ${process.env.VGR_URL || "none, the app asks for it on first start"}
On the shop laptop: double-click the .exe. Windows may say "Windows protected your PC" (the installer is
not signed): click "More info", then "Run anyway". Updates after that come by themselves.`);
