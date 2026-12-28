// Pickup and delivery dates follow the store's calendar in Addis Ababa, whatever timezone the server runs in.
const STORE_TIMEZONE = "Africa/Addis_Ababa";

// The admin chooses the delivery days in Settings (0 = Sunday ... 6 = Saturday). Until then: Tuesday and Friday.
export const DEFAULT_DELIVERY_DAYS = [2, 5];
const DAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const mondayFirst = (a, b) => ((a + 6) % 7) - ((b + 6) % 7);

// Keeps only real weekdays, each once
export const parseDeliveryDays = (list) =>
  [...new Set(Array.isArray(list) ? list : [])].filter((day) => Number.isInteger(day) && DAY_NAMES[day]).sort(mondayFirst);

// "Saturdays and Sundays"
const deliveryDaysText = (days) => {
  if (days.length === 7) return "every day";
  const names = days.map((day) => DAY_NAMES[day]);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
};

export const MAX_DAYS_AHEAD = 60;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

// Today's date in the store's timezone as YYYY-MM-DD
export const storeToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

const toUtcDate = (dateStr) => {
  const m = DATE_RE.exec(dateStr || "");
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // Rejects dates like 2026-02-31
  return d.toISOString().slice(0, 10) === dateStr ? d : null;
};

export const addDays = (dateStr, days) => {
  const d = toUtcDate(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const isValidDateString = (dateStr) => Boolean(toUtcDate(dateStr));

// Returns an error message, or "" when the date is allowed for this kind of order
export const checkFulfillmentDate = (deliveryType, dateStr, chosenDays, now = new Date()) => {
  const allowed = parseDeliveryDays(chosenDays);
  const deliveryDays = allowed.length > 0 ? allowed : DEFAULT_DELIVERY_DAYS;
  const date = toUtcDate(dateStr);
  if (!date) return "Please choose a pickup or delivery date.";
  const today = storeToday(now);
  if (dateStr <= today) {
    return deliveryType === "Pickup"
      ? "Pickup is available from tomorrow onwards. Please choose another date."
      : "Delivery is available from tomorrow onwards. Please choose another date.";
  }
  if (dateStr > addDays(today, MAX_DAYS_AHEAD)) {
    return `Please choose a date within the next ${MAX_DAYS_AHEAD} days.`;
  }
  if (deliveryType === "Delivery" && !deliveryDays.includes(date.getUTCDay())) {
    return `Delivery is only available on ${deliveryDaysText(deliveryDays)}. Please choose another date.`;
  }
  return "";
};
