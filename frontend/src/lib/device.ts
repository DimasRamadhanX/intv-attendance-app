const DEVICE_FINGERPRINT_KEY = 'intv_device_fp';

function randomToken(): string {
  const cryptoApi = globalThis.crypto as
    | { randomUUID?: () => string }
    | undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Fingerprint perangkat sederhana yang persisten di localStorage.
 * Dipakai untuk audit berbagi perangkat antar akun (non-blocking).
 */
export function getDeviceFingerprint(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_FINGERPRINT_KEY);
    if (existing) {
      return existing;
    }
    const created = `web-${randomToken()}`;
    window.localStorage.setItem(DEVICE_FINGERPRINT_KEY, created);
    return created;
  } catch {
    return `web-ephemeral-${randomToken()}`;
  }
}

/** Platform yang dilaporkan browser (`navigator.platform`) untuk audit UA. */
export function getReportedPlatform(): string {
  const platform =
    typeof navigator !== 'undefined' && typeof navigator.platform === 'string'
      ? navigator.platform
      : '';
  if (platform) {
    return platform;
  }
  const userAgent =
    typeof navigator !== 'undefined' ? navigator.userAgent ?? '' : '';
  if (/windows/i.test(userAgent)) {
    return 'Win32';
  }
  if (/android/i.test(userAgent)) {
    return 'Android';
  }
  if (/iphone|ipad/i.test(userAgent)) {
    return 'iPhone';
  }
  if (/mac os/i.test(userAgent)) {
    return 'MacIntel';
  }
  if (/linux/i.test(userAgent)) {
    return 'Linux x86_64';
  }
  return 'unknown';
}

/**
 * Heuristik apakah `navigator.geolocation.getCurrentPosition` masih fungsi
 * native browser (bukan dibungkus ekstensi/script). `false` memicu flag audit
 * `MODIFIED_GEOLOCATION_API` (tidak memblokir presensi).
 */
export function isNativeGeolocationApi(): boolean {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return false;
  }
  try {
    const source = Function.prototype.toString.call(
      navigator.geolocation.getCurrentPosition,
    );
    return source.includes('[native code]');
  } catch {
    return false;
  }
}
