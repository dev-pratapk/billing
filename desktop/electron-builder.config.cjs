// Windows installer settings (ADR 0024, 0025).
// Where installed apps look for new versions (the release pipeline publishes there):
//   DESKTOP_RELEASES_REPO  "owner/name" of a PUBLIC GitHub repository that only holds the installers
//                          (the code repository is private, and laptops must not need a token)
//   VGR_UPDATE_URL         or a public folder (e.g. an R2 bucket) with the installer and latest.yml
// Neither set: the app does not update itself (update-desktop.cmd still works).
const releasesRepo = process.env.DESKTOP_RELEASES_REPO?.trim();
const updateUrl = process.env.VGR_UPDATE_URL?.trim();
const [owner, repo] = (releasesRepo ?? "").split("/");
const publish = owner && repo
  ? [{ provider: "github", owner, repo, releaseType: "release" }]
  : updateUrl
    ? [{ provider: "generic", url: updateUrl }]
    : null;

/** @type {import("electron-builder").Configuration} */
module.exports = {
  appId: "in.vgrboutique.billing",
  productName: "VGR Boutique",
  directories: { output: "release", buildResources: "build" },
  files: [
    "dist/**",
    "static/**",
    "package.json",
    // Image library Baileys can use for photo previews; the sender only sends text (about 45 MB)
    "!node_modules/sharp/**",
    "!node_modules/@img/**",
  ],
  // SumatraPDF (silent printing) cannot run from inside app.asar
  asarUnpack: ["node_modules/pdf-to-printer/dist/*.exe"],
  win: { target: ["nsis"], artifactName: "VGR-Boutique-Setup-${version}.${ext}" },
  nsis: {
    oneClick: true,
    perMachine: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: "VGR Boutique",
  },
  publish,
};
