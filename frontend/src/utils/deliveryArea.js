// Free delivery to a spot on the map is offered inside Addis Ababa only.
// Must match backend/utils/deliveryArea.js: the server checks the same area.
const AREA = { south: 8.8, north: 9.15, west: 38.62, east: 38.95 };

// Where the map opens before a spot is chosen
export const ADDIS_CENTER = [9.005, 38.77];

export const isInsideDeliveryArea = ({ lat, lng }) =>
  lat >= AREA.south && lat <= AREA.north && lng >= AREA.west && lng <= AREA.east;
