import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/ApiResponse.js";
import {
  getMyLiveLocation,
  getTeamLiveLocations,
  markMyLocationOffline,
  upsertMyLiveLocation,
} from "../services/location.service.js";

export const updateMyLocation = asyncHandler(async (req, res) => {
  const { lat, lng, accuracy } = req.body || {};
  const location = await upsertMyLiveLocation({
    userId: req.user.id,
    lat,
    lng,
    accuracy,
    eventType: "UPDATE",
  });
  return sendSuccess(res, 200, "Live location updated", { location });
});

export const setMyLocationOffline = asyncHandler(async (req, res) => {
  const location = await markMyLocationOffline(req.user.id);
  return sendSuccess(res, 200, "Live location tracking stopped", { location });
});

export const getMyLocation = asyncHandler(async (req, res) => {
  const result = await getMyLiveLocation(req.user.id, { date: req.query?.date });
  return sendSuccess(res, 200, "My live location", result);
});

export const getTeamLocations = asyncHandler(async (req, res) => {
  const result = await getTeamLiveLocations({ date: req.query?.date });
  return sendSuccess(res, 200, "Team live locations", result);
});
