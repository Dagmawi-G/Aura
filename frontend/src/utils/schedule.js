// Pickup / delivery calendar. Must match backend/utils/schedule.js: the server checks the same rules.
const STORE_TIMEZONE = "Africa/Addis_Ababa";
const DEFAULT_DELIVERY_DAYS = [2, 5]; // Tuesday and Friday, until the admin chooses (0 = Sunday ... 6 = Saturday)
const PICKUP_DAYS_SHOWN = 14;
const DELIVERY_DAYS_SHOWN = 14; // every delivery date in the next two weeks...
const MIN_DELIVERY_DATES = 6; // ...and at least this many

// Today's date in Addis Ababa as YYYY-MM-DD, whatever timezone the customer's phone is set to
export const storeToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

const toUtcDate = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const addDays = (dateStr, days) => {
  const d = toUtcDate(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// The weekdays the admin chose in Settings, Monday first. Empty while the settings are still loading.
export const getDeliveryDays = (settings) => {
  if (!settings?._id) return [];
  const days = settings.deliveryDays?.length > 0 ? settings.deliveryDays : DEFAULT_DELIVERY_DAYS;
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
};

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// "Saturdays & Sundays", or "Mon, Wed, Fri" when there are more
export const shortDeliveryDays = (days) => {
  if (days.length === 7) return "Every day";
  return days.length > 2 ? days.map((day) => DAY_NAMES[day].slice(0, 3)).join(", ") : days.map((day) => `${DAY_NAMES[day]}s`).join(" & ");
};

export const deliveryDayNames = (days) => days.map((day) => `${DAY_NAMES[day]}s`);

// Dates a customer can choose: pickup from tomorrow on, delivery on the coming delivery days
export const getAvailableDates = (deliveryType, deliveryDays, now = new Date()) => {
  const today = storeToday(now);
  const dates = [];
  if (deliveryType === "Pickup") {
    for (let i = 1; i <= PICKUP_DAYS_SHOWN; i++) dates.push(addDays(today, i));
  } else if (deliveryType === "Delivery") {
    for (let i = 1; (i <= DELIVERY_DAYS_SHOWN || dates.length < MIN_DELIVERY_DATES) && i <= 60; i++) {
      const date = addDays(today, i);
      if (deliveryDays.includes(toUtcDate(date).getUTCDay())) dates.push(date);
    }
  }
  return dates;
};

// "2026-12-08" -> { weekday: "Tue", day: "8", month: "Dec" }
export const describeDate = (dateStr) => {
  const d = toUtcDate(dateStr);
  const part = (opts) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...opts }).format(d);
  return { weekday: part({ weekday: "short" }), day: part({ day: "numeric" }), month: part({ month: "short" }) };
};

export const formatDateLong = (dateStr) => {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || "";
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(toUtcDate(dateStr));
};
