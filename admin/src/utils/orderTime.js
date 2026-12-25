// When an order was placed, in the admin's own time.
// { full: "Fri, Dec 25, 2026, 4:31 PM", ago: "2 hours ago" }, or null when the order has no usable date
export const getPlacedTime = (order) => {
  const placed = new Date(order?.createdAt || order?.date || NaN);
  if (Number.isNaN(placed.getTime())) return null;

  const full = placed.toLocaleString("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"
  });

  const now = new Date();
  const minutes = Math.floor((now - placed) / 60000);
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((startOfDay(now) - startOfDay(placed)) / 86400000);
  const count = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;

  let ago;
  if (minutes < 1) ago = "just now";
  else if (minutes < 60) ago = count(minutes, "minute");
  else if (days < 1) ago = count(Math.floor(minutes / 60), "hour");
  else if (days === 1) ago = "yesterday";
  else ago = count(days, "day");

  return { full, ago };
};
