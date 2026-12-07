// Pickup / delivery calendar. Must match backend/utils/schedule.js: the server checks the same rules.
const STORE_TIMEZONE = "Africa/Addis_Ababa";
export const DELIVERY_WEEKDAYS = [2, 5]; // Tuesday and Friday
const PICKUP_DAYS_SHOWN = 14;
const DELIVERY_DATES_SHOWN = 6;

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

// Dates a customer can choose: pickup from tomorrow on, delivery on the coming Tuesdays and Fridays
export const getAvailableDates = (deliveryType, now = new Date()) => {
  const today = storeToday(now);
  const dates = [];
  if (deliveryType === "Pickup") {
    for (let i = 1; i <= PICKUP_DAYS_SHOWN; i++) dates.push(addDays(today, i));
  } else if (deliveryType === "Delivery") {
    for (let i = 1; dates.length < DELIVERY_DATES_SHOWN && i <= 60; i++) {
      const date = addDays(today, i);
      if (DELIVERY_WEEKDAYS.includes(toUtcDate(date).getUTCDay())) dates.push(date);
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
