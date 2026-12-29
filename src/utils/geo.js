const toRadians = (deg) => (deg * Math.PI) / 180;

/**
 * Calculates great-circle distance in meters between two lat/lng points.
 */
export const haversineMeters = (lat1, lng1, lat2, lng2) => {
  const R = 6371000;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const toFiniteCoord = (v) => {
  if (typeof v === "number") {
    return Number.isFinite(v) ? v : null;
  }
  if (typeof v === "string" && v.trim() !== "") {
    const num = Number(v);
    return Number.isFinite(num) ? num : null;
  }
  return null;
};

/**
 * Validates that latitude and longitude are finite numbers within valid Earth bounds.
 */
export const hasValidCoords = (lat, lng) => {
  const numLat = toFiniteCoord(lat);
  const numLng = toFiniteCoord(lng);
  if (numLat === null || numLng === null) return false;
  return numLat >= -90 && numLat <= 90 && numLng >= -180 && numLng <= 180;
};
