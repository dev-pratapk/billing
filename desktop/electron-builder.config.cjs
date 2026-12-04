// Windows installer settings (ADR 0024).
// VGR_UPDATE_URL: a public folder (for example an R2 bucket with a public address) that holds the
// installer and latest.yml. When it is set, the installed app looks there for updates.
const updateUrl = process.env.VGR_UPDATE_URL?.trim();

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
  publish: updateUrl ? [{ provider: "generic", url: updateUrl }] : null,
};
