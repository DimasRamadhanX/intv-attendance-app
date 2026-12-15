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
