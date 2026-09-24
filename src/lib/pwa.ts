/**
 * PWA installation and device detection utilities.
 */

let downloadedOnPhoneOverride: boolean | null = null;

/**
 * Allows overriding the PWA phone download state for testing or local simulation.
 * Pass `null` to reset back to runtime detection.
 */
export function setDownloadedOnPhoneOverride(override: boolean | null): void {
  downloadedOnPhoneOverride = override;
}

/**
 * Checks if the application is running in standalone display mode (installed PWA / home screen).
 */
export function isStandalone(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const isStandaloneDisplay = window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
  const isIosStandalone = (window.navigator as unknown as { standalone?: boolean })?.standalone === true;

  return Boolean(isStandaloneDisplay || isIosStandalone);
}

/**
 * Checks if the current client is a mobile phone device.
 */
export function isPhoneDevice(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const userAgent = window.navigator?.userAgent || "";
  const isMobileUserAgent = /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);

  const isTouchCoarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const isMobileWidth = window.innerWidth <= 844;

  return isMobileUserAgent || (isTouchCoarse && isMobileWidth);
}

/**
 * Checks if the app is locally downloaded / installed on a phone.
 * Returns true ONLY when running in standalone display mode on a mobile phone device.
 */
export function isDownloadedOnPhone(): boolean {
  if (downloadedOnPhoneOverride !== null) {
    return downloadedOnPhoneOverride;
  }

  return isStandalone() && isPhoneDevice();
}
