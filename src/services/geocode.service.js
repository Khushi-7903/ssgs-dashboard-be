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

const geocodeCache = new Map();
const GEOCODE_CACHE_TTL_MS = 10 * 60 * 1000;

const getCacheKey = (lat, lng) => `${Number(lat).toFixed(4)},${Number(lng).toFixed(4)}`;

const buildGoogleStyleAddress = (
  addr = {},
  displayName = "",
  photonFeatures = []
) => {
  const nearest = photonFeatures?.[0]?.properties || {};
  const landmarkName = nearest.name || "";
  const landmark = landmarkName ? `Near ${landmarkName}` : "";

  const houseNumber = addr.house_number || "";
  const building = addr.building || addr.house_name || "";
  const nomRoad =
    addr.road || addr.pedestrian || addr.footway || addr.path || "";
  const photonRoad = nearest.street || "";
  const road = nomRoad || photonRoad;
  const streetLine = [houseNumber, building, road]
    .filter(Boolean)
    .join(", ")
    .trim();

  const area =
    addr.suburb ||
    addr.neighbourhood ||
    addr.hamlet ||
    addr.village ||
    addr.residential ||
    addr.quarter ||
    addr.locality ||
    nearest.district ||
    "";

  const taluka = addr.county || nearest.county || "";
  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.state_district ||
    "";

  const district = addr.state_district || addr.city_district || "";
  const state = addr.state || nearest.state || "";
  const postalCode = addr.postcode || nearest.postcode || "";
  const country = addr.country || nearest.country || "";

  const stateWithPin = [state, postalCode].filter(Boolean).join(" - ").trim();

  const orderedParts = [
    landmark,
    streetLine,
    area,
    taluka && taluka !== city && taluka !== area ? taluka : "",
    city,
    district && district !== city ? district : "",
    stateWithPin,
    country,
  ];

  const uniqueParts = [];
  for (const part of orderedParts) {
    const clean = String(part || "").trim();
    if (clean && !uniqueParts.includes(clean)) {
      uniqueParts.push(clean);
    }
  }

  const formattedAddress = uniqueParts.join(", ") || displayName || "";
  const shortParts = [];
  for (const part of [streetLine || landmarkName, area, city || district, state]) {
    const clean = String(part || "").trim();
    if (clean && !shortParts.includes(clean)) {
      shortParts.push(clean);
    }
  }

  const nearbyPlaces = [];
  const seenNearby = new Set();
  for (const feat of photonFeatures || []) {
    const p = feat?.properties;
    if (!p?.name) continue;
    const label = p.street ? `${p.name} (${p.street})` : p.name;
    const norm = p.name.toLowerCase();
    if (!seenNearby.has(norm)) {
      seenNearby.add(norm);
      nearbyPlaces.push(label);
    }
    if (nearbyPlaces.length >= 5) break;
  }

  return {
    formattedAddress,
    shortAddress: shortParts.join(", ") || formattedAddress,
    nearbyPlaces,
    addressDetails: {
      landmark: landmarkName,
      road: streetLine,
      area,
      taluka,
      city,
      district,
      state,
      postalCode,
      country,
    },
  };
};

const fetchJsonWithTimeout = async (url, headers = {}, timeoutMs = 4500) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Reverse geocodes coordinates into a full person-style address with nearby
 * landmarks, road/society, area, taluka, city, district, state, PIN code, and country.
 * Uses Google Maps Geocoding API when GOOGLE_MAPS_API_KEY is configured, with
 * Nominatim + Photon nearby-landmark enrichment fallback and in-memory cache.
 */
export const reverseGeocodeDetailed = async (lat, lng) => {
  const emptyResult = {
    formattedAddress: "",
    shortAddress: "",
    nearbyPlaces: [],
    addressDetails: {
      landmark: "",
      road: "",
      area: "",
      taluka: "",
      city: "",
      district: "",
      state: "",
      postalCode: "",
      country: "",
    },
  };

  if (lat == null || lng == null) return emptyResult;

  const key = getCacheKey(lat, lng);
  const cached = geocodeCache.get(key);
  if (cached && Date.now() - cached.ts < GEOCODE_CACHE_TTL_MS) {
    return cached.value;
  }

  const googleApiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (googleApiKey) {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
      lat
    )},${encodeURIComponent(lng)}&key=${encodeURIComponent(googleApiKey)}`;
    const data = await fetchJsonWithTimeout(url);
    const first = data?.results?.[0];
    if (first?.formatted_address) {
      const components = first.address_components || [];
      const pick = (type) =>
        components.find((c) => c.types?.includes(type))?.long_name || "";

      const landmark = pick("point_of_interest") || pick("premise") || "";
      const road = [pick("street_number"), pick("premise"), pick("route")]
        .filter(Boolean)
        .join(", ")
        .trim();
      const area =
        pick("sublocality_level_2") ||
        pick("sublocality_level_1") ||
        pick("sublocality") ||
        pick("neighborhood") ||
        "";
      const taluka = pick("administrative_area_level_3") || "";
      const city = pick("locality") || taluka || "";
      const district = pick("administrative_area_level_2") || "";
      const state = pick("administrative_area_level_1") || "";
      const postalCode = pick("postal_code") || "";
      const country = pick("country") || "";

      const shortParts = [area || road, city || district, state, postalCode].filter(Boolean);
      const result = {
        formattedAddress: first.formatted_address,
        shortAddress: [...new Set(shortParts)].join(", ") || first.formatted_address,
        nearbyPlaces: landmark ? [landmark] : [],
        addressDetails: {
          landmark,
          road,
          area,
          taluka,
          city,
          district,
          state,
          postalCode,
          country,
        },
      };
      geocodeCache.set(key, { ts: Date.now(), value: result });
      return result;
    }
  }

  const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${encodeURIComponent(
    lat
  )}&lon=${encodeURIComponent(lng)}`;
  const photonUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
    lat
  )}&lon=${encodeURIComponent(lng)}&limit=5`;

  const [nomData, photonData] = await Promise.all([
    fetchJsonWithTimeout(nomUrl, {
      "User-Agent": "SSGS-Attendance-Dashboard/1.0",
      "Accept-Language": "en",
    }),
    fetchJsonWithTimeout(photonUrl),
  ]);

  if (!nomData && !photonData) return emptyResult;

  const result = buildGoogleStyleAddress(
    nomData?.address || {},
    nomData?.display_name || "",
    photonData?.features || []
  );

  if (result.formattedAddress) {
    geocodeCache.set(key, { ts: Date.now(), value: result });
  }
  return result;
};
