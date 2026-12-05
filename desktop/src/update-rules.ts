/**
 * When a downloaded update is installed (ADR 0025). The app lives in the tray and rarely quits, so
 * "install on quit" alone would never happen. Rule: never while the window is open (a bill may be half
 * made); once it has been hidden in the tray for a few minutes, restart into the new version.
 */
export const QUIET_MS = 3 * 60 * 1000;

export function shouldInstallNow(s: { updateReady: boolean; windowVisible: boolean; hiddenSince: number | null; now: number }): boolean {
  if (!s.updateReady || s.windowVisible || s.hiddenSince === null) return false;
  return s.now - s.hiddenSince >= QUIET_MS;
}
