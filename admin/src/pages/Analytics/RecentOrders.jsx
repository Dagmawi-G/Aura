import React from "react";
import "./RecentOrders.css";
import { useNavigate, useSearchParams } from "react-router-dom";
import { orderMoney } from "../../utils/orderMoney";

const FIRST_ORDERS = 10;

// "2026-12-25" for the day an order was placed, in the admin's own time
const orderedDay = (order) => {
  const d = new Date(order.createdAt || order.date || NaN);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
// "2026-12-28" for the day the order is due
const dueDay = (order) => String(order.deliveryDate || "").split("T")[0];

// "2026-12-25" as "Dec 25, 2026"
const showDay = (day) => {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const orderedTime = (order) =>
  new Date(order.createdAt || order.date).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

// The same number can be written 0911..., 251911... or +251 911...
const phoneDigits = (text) => String(text || "").replace(/\D/g, "").replace(/^(251|0)/, "");

const matchesText = (order, text) => {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const name = String(order.customerName || "").toLowerCase();
  if (words.every((word) => name.includes(word))) return true;
  if (String(order.orderNumber || "").toLowerCase().includes(words.join(" "))) return true;
  const digits = phoneDigits(text);
  return (
    /^[\d\s+()-]+$/.test(text) &&
    digits.length >= 3 &&
    [order.customerPhone, order.secondaryPhone].some((phone) => phoneDigits(phone).includes(digits))
  );
};

// Recent orders on the Analytics page: the first 10, all of them on request, with a search by name.
// periodOrders are the ones in the period chosen at the top of the page, newest first.
const RecentOrders = ({ /* orders, */ periodOrders, periodLabel, currency, paidRemaining }) => {
  const navigate = useNavigate();
  // Kept in the address, so going back from an order's details returns to the same search
  const [params, setParams] = useSearchParams();
  const text = params.get("q") || "";
  // Date filter (removed from the page)
  // const by = params.get("by") === "due" ? "due" : "ordered";
  // const from = params.get("from") || "";
  // const to = params.get("to") || "";
  const showAll = params.get("all") === "1";

  const change = (values) => {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setParams(next, { replace: true });
  };

  // Dates chosen here replace the period at the top, so the two cannot contradict each other
  // const hasDates = Boolean(from || to);
  // const [start, end] = from && to && from > to ? [to, from] : [from, to];
  // const found = (hasDates ? orders : periodOrders).filter((order) => {
  //   if (!matchesText(order, text.trim())) return false;
  //   if (!hasDates) return true;
  //   const day = by === "due" ? dueDay(order) : orderedDay(order);
  //   return Boolean(day) && (!start || day >= start) && (!end || day <= end);
  // });
  const found = periodOrders.filter((order) => matchesText(order, text.trim()));
  const shown = showAll ? found : found.slice(0, FIRST_ORDERS);
  // const isFiltering = Boolean(text.trim()) || hasDates;

  // const describeDates = () => {
  //   const what = by === "due" ? "due" : "ordered";
  //   if (start && end) return start === end ? `${what} on ${showDay(start)}` : `${what} ${showDay(start)} – ${showDay(end)}`;
  //   return start ? `${what} from ${showDay(start)}` : `${what} up to ${showDay(end)}`;
  // };
  // const scope = hasDates ? describeDates() : periodLabel;

  return (
    <div className="analytics-card aura-card recent-orders-card">
      <div className="card-section-header">
        <div>
          <h3 className="section-title">📑 Recent Orders</h3>
          <p className="section-sub">Latest customer orders submitted from the client web app</p>
        </div>
        <button type="button" className="btn-view-all-orders" onClick={() => navigate("/orders")}>
          Go to Live Orders →
        </button>
      </div>

      <div className="recent-filters">
        <label className="recent-filter search">
          <span>Search</span>
          <input
            type="search"
            value={text}
            onChange={(e) => change({ q: e.target.value })}
            placeholder="Name, phone or order number"
          />
        </label>
        {/* Date filter (removed from the page)
        <label className="recent-filter">
          <span>Filter by</span>
          <select value={by} onChange={(e) => change({ by: e.target.value === "due" ? "due" : "" })}>
            <option value="ordered">Ordered date</option>
            <option value="due">Due date</option>
          </select>
        </label>
        <label className="recent-filter">
          <span>From</span>
          <input type="date" value={from} onChange={(e) => change({ from: e.target.value })} />
        </label>
        <label className="recent-filter">
          <span>To</span>
          <input type="date" value={to} onChange={(e) => change({ to: e.target.value })} />
        </label>
        {isFiltering && (
          <button type="button" className="btn-clear-filters" onClick={() => change({ q: "", by: "", from: "", to: "" })}>
            ✕ Clear
          </button>
        )}
        */}
      </div>

      <p className="recent-count" role="status">
        {found.length === 0
          ? "No orders found"
          : `Showing ${shown.length} of ${found.length} ${found.length === 1 ? "order" : "orders"}`}
        {periodLabel && ` · ${periodLabel}`}
      </p>

      {found.length > 0 && (
        <div className="recent-orders-table-wrapper">
          <table className="recent-orders-table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Buyer</th>
                <th>Ordered Date</th>
                <th>Due Date</th>
                <th>Fulfillment</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((order) => {
                const totalQty = (order.items || []).reduce((s, i) => s + (i.quantity || 1), 0);
                const placedOn = orderedDay(order);
                const dueOn = dueDay(order);
                return (
                  <tr key={order._id} className={order.isUrgent ? "urgent-row" : ""}>
                    <td>
                      <div className="order-num-cell">
                        <strong>{order.orderNumber}</strong>
                        {order.isUrgent && <span className="urgent-badge-mini">⚡ URGENT</span>}
                      </div>
                    </td>
                    <td>
                      <span className="buyer-name">{order.customerName}</span>
                      <span className="buyer-phone">{order.customerPhone}</span>
                    </td>
                    <td className="date-cell">
                      {placedOn ? (
                        <>
                          {showDay(placedOn)}
                          <span className="date-cell-time">{orderedTime(order)}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="date-cell">{dueOn ? showDay(dueOn) : "—"}</td>
                    <td>
                      <span className={`fulfill-tag ${order.deliveryType === "Pickup" ? "pickup" : "delivery"}`}>
                        {order.deliveryType === "Pickup" ? "🏬 Pickup" : "🚚 Delivery"}
                      </span>
                    </td>
                    <td>{totalQty} {totalQty === 1 ? "mug" : "mugs"}</td>
                    <td>
                      <strong>{order.totalAmount || order.amount} {currency}</strong>
                      <div className="money-split-line">
                        {order.status === "Cancelled" ? "Not counted" : paidRemaining(orderMoney(order).paid, orderMoney(order).remaining)}
                      </div>
                    </td>
                    <td>
                      <span className={`status-pill-mini ${String(order.status || "").toLowerCase().replace(/[^a-z]/g, "")}`}>
                        {order.status}
                      </span>
                    </td>
                    <td>
                      <button type="button" className="btn-table-action" onClick={() => navigate(`/orders/${order._id}`)}>
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {found.length > FIRST_ORDERS && (
        <button type="button" className="btn-see-all" onClick={() => change({ all: showAll ? "" : "1" })}>
          {showAll ? `Show only the first ${FIRST_ORDERS}` : `See all ${found.length} orders`}
        </button>
      )}
    </div>
  );
};

export default RecentOrders;
