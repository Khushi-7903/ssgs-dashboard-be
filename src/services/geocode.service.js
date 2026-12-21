/**
 * Reverse geocodes coordinates into "Area/Village, City/Taluka, State" format
 * with support for Indian villages (hamlet/village) and talukas (county).
 * Never throws so attendance punch-in/out never fails if offline/rate-limited.
 */
export const reverseGeocode = async (lat, lng) => {
  if (lat == null || lng == null) return "";

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}`;

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "SSGS-Attendance-Dashboard/1.0",
        "Accept-Language": "en",
      },
    });
    clearTimeout(timer);

    if (!res.ok) return "";
    const data = await res.json();
    const addr = data?.address || {};

    const areaOrVillage =
      addr.hamlet ||
      addr.village ||
      addr.suburb ||
      addr.neighbourhood ||
      addr.residential ||
      addr.quarter ||
      addr.locality ||
      addr.road ||
      "";
    const cityOrTaluka =
      addr.town ||
      addr.city ||
      addr.county ||
      addr.state_district ||
      addr.city_district ||
      "";
    const state = addr.state || "";

    const uniqueParts = [];
    for (const part of [areaOrVillage, cityOrTaluka, state]) {
      const clean = String(part || "").trim();
      if (clean && !uniqueParts.includes(clean)) {
        uniqueParts.push(clean);
      }
    }

    return uniqueParts.join(", ");
  } catch {
    return "";
  }
};
