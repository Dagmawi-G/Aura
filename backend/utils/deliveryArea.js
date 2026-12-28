// Free delivery to a spot on the map is offered inside Addis Ababa only.
// Must match frontend/src/utils/deliveryArea.js: the server checks the same area.
const AREA = { south: 8.8, north: 9.15, west: 38.62, east: 38.95 };

// The spot a customer marked on the map as { lat, lng }, or null when none was sent
export const parseSpot = (raw) => {
  let spot = raw;
  if (typeof raw === "string") {
    try {
      spot = JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }
  const lat = Number(spot?.lat);
  const lng = Number(spot?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) return null;
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
};

export const isInsideDeliveryArea = ({ lat, lng }) =>
  lat >= AREA.south && lat <= AREA.north && lng >= AREA.west && lng <= AREA.east;
