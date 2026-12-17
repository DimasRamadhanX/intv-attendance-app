export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/**
 * Ekspresi SQL MySQL untuk menyimpan titik GIS pada kolom `POINT SRID 4326`.
 * `POINT(x, y)` selalu menerima (longitude, latitude); saat dibaca,
 * `ST_Latitude(location)` mengembalikan y dan `ST_Longitude(location)` x.
 */
export const POINT_SQL_EXPRESSION = 'ST_SRID(POINT(?, ?), 4326)';

export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

export type MysqlPointRaw = string | { x: number; y: number } | null | undefined;

/**
 * Mengubah nilai POINT MySQL menjadi GeoPoint.
 * - Objek `{ x, y }` dari ST_Longitude/ST_Latitude aman untuk kolom SRID 4326.
 * - String `POINT(x y)` mengikuti urutan planar MySQL (x=longitude, y=latitude);
 *   jangan kirim hasil ST_AsText kolom SRID 4326 ke sini karena MySQL 8
 *   mengembalikannya dalam urutan (latitude longitude).
 */
export function parseMysqlPoint(point: MysqlPointRaw): GeoPoint | null {
  if (point === null || point === undefined) {
    return null;
  }
  if (typeof point === 'object') {
    const x = Number(point.x);
    const y = Number(point.y);
    if (!isValidLongitude(x) || !isValidLatitude(y)) {
      return null;
    }
    return { latitude: y, longitude: x };
  }
  const match = point.match(/POINT\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i);
  if (!match) {
    return null;
  }
  const x = Number(match[1]);
  const y = Number(match[2]);
  if (!isValidLongitude(x) || !isValidLatitude(y)) {
    return null;
  }
  return { latitude: y, longitude: x };
}

/** Jarak dua titik koordinat dalam meter (Haversine, radius bumi 6371 km). */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) *
      Math.cos(toRad(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 6371e3 * (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}
