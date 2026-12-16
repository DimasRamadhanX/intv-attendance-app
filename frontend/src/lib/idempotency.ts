/**
 * Membuat kunci idempotensi unik per percobaan presensi.
 * Format sesuai validasi backend: [A-Za-z0-9._:-]{1,100}.
 */
export function createIdempotencyKey(): string {
  const cryptoApi = globalThis.crypto as
    | { randomUUID?: () => string }
    | undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  const randomPart = () =>
    Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `punch-${Date.now().toString(36)}-${randomPart()}-${randomPart()}`;
}
