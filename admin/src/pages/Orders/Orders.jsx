import React, { useEffect, useRef, useState } from "react";
import "./Orders.css";
import axios from "axios";
import { toast } from "react-toastify";
import { useNavigate, useSearchParams } from "react-router-dom";
import DeliveryRouteModal from "../../components/DeliveryRouteModal/DeliveryRouteModal";
import { getPlacedTime } from "../../utils/orderTime";

export const getDeliveryCountdown = (deliveryDate, isUrgent) => {
  if (!deliveryDate) {
    if (isUrgent) return { text: "Today (Urgent)", badgeText: "⚡ Today", status: "today", days: 0 };
    return { text: "ASAP", badgeText: "📅 ASAP", status: "normal", days: 0 };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const parts = String(deliveryDate).split("T")[0].split("-");
  let target;
  if (parts.length === 3) {
    target = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  } else {
    target = new Date(deliveryDate);
    target.setHours(0, 0, 0, 0);
  }

  const diffTime = target.getTime() - today.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      text: overdueDays === 1 ? "Passed yesterday (1 day overdue)" : `Passed ${overdueDays} days ago (Overdue)`,
      shortText: overdueDays === 1 ? "1d Overdue" : `${overdueDays}d Overdue`,
      badgeText: overdueDays === 1 ? "⚠️ 1d Overdue" : `⚠️ ${overdueDays}d Overdue`,
      status: "overdue",
      days: diffDays,
      overdueDays,
    };
  } else if (diffDays === 0) {
    return {
      text: isUrgent ? "Today (Urgent Same-Day)" : "Today",
      shortText: "Today",
      badgeText: isUrgent ? "⚡ Today (Urgent)" : "⚡ Today",
      status: "today",
      days: 0,
    };
  } else if (diffDays === 1) {
    return {
      text: "Tomorrow (1 day left)",
      shortText: "Tomorrow",
      badgeText: "📅 Tomorrow",
      status: "soon",
      days: 1,
    };
  } else {
    return {
      text: `${diffDays} days left`,
      shortText: `${diffDays} days left`,
      badgeText: `📅 in ${diffDays} days`,
      status: "upcoming",
      days: diffDays,
    };
  }
};

const Orders = ({ url }) => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  // The tab is kept in the address (?filter=Completed), so "Back to Orders" comes back to it
  // const [statusFilter, setStatusFilter] = useState("Live");
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("filter") || "Live";
  const setStatusFilter = (key) => setSearchParams(key === "Live" ? {} : { filter: key }, { replace: true });
  // The tab bar scrolls sideways on phones: keep the chosen tab in view (e.g. after "Back to Orders")
  const filterBarRef = useRef(null);
  useEffect(() => {
    const bar = filterBarRef.current;
    const active = bar?.querySelector(".order-filter-pill.active");
    if (!active) return;
    // Only the bar scrolls, never the page
    bar.scrollLeft = active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2;
  }, [statusFilter]);

  // Completed order waiting for a second tap on "Delivered", and the one being saved
  const [confirmDeliveredId, setConfirmDeliveredId] = useState(null);
  const [deliveringId, setDeliveringId] = useState(null);

  const markDelivered = async (order) => {
    setDeliveringId(order._id);
    try {
      const res = await axios.post(`${url}/api/order/status`, { orderId: order._id, status: "Delivered" });
      if (!res.data.success) throw new Error(res.data.message);
      setOrders((prev) => prev.map((o) => (o._id === order._id ? { ...o, status: "Delivered" } : o)));
      toast.success(`${order.orderNumber} delivered. Its full amount now counts as paid.`);
    } catch (e) {
      toast.error(e.response?.data?.message || e.message || "Could not mark the order delivered");
    } finally {
      setDeliveringId(null);
      setConfirmDeliveredId(null);
    }
  };
  const [activeRouteOrder, setActiveRouteOrder] = useState(null);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${url}/api/order/list`);
      if (res.data.success) {
        setOrders(res.data.data);
      }
    } catch (e) {
      toast.error("Failed to load live orders");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    const interval = setInterval(fetchOrders, 12000);
    return () => clearInterval(interval);
  }, []);

  const normalizeStatus = (status) => {
    if (!status || status === "Pending Verification") return "Ordered";
    return status;
  };

  const getStatusClass = (status) => {
    switch (normalizeStatus(status)) {
      case "Ordered": return "pending";
      case "Payment Verified": return "verified";
      case "Completed": return "completed";
      case "Delivered": return "delivered";
      case "Cancelled": return "cancelled";
      default: return "pending";
    }
  };

  // Filter categories: Live Orders (not completed, delivered or cancelled), Urgent Orders, Normal Orders, Completed Orders, Delivered Orders, Cancelled Orders
  const filterTabs = [
    { key: "Live", label: "Live Orders" },
    { key: "Urgent", label: "⚡ Urgent Orders", isUrgentTab: true },
    { key: "Normal", label: "Normal Orders" },
    { key: "Completed", label: "Completed Orders" },
    { key: "Delivered", label: "Delivered Orders" },
    { key: "Cancelled", label: "Cancelled Orders" }
  ];

  // Priority ranking:
  // 1. Urgent (active)
  // 2. Normal (active)
  // 3. Completed
  // 4. Delivered
  // 5. Cancelled
  const getOrderRank = (order) => {
    if (order.status === "Cancelled") return 5;
    if (order.status === "Delivered") return 4;
    if (order.status === "Completed") return 3;
    if (order.isUrgent) return 1;
    return 2;
  };

  const isLive = (o) => !["Completed", "Delivered", "Cancelled"].includes(o.status);
  const liveOrdersCount = orders.filter(isLive).length;
  const urgentOrdersCount = orders.filter((o) => o.isUrgent && isLive(o)).length;
  const normalOrdersCount = orders.filter((o) => !o.isUrgent && isLive(o)).length;
  const completedOrdersCount = orders.filter((o) => o.status === "Completed").length;
  const deliveredOrdersCount = orders.filter((o) => o.status === "Delivered").length;
  const cancelledOrdersCount = orders.filter((o) => o.status === "Cancelled").length;

  const getTabCount = (key) => {
    switch (key) {
      case "Live": return liveOrdersCount;
      case "Urgent": return urgentOrdersCount;
      case "Normal": return normalOrdersCount;
      case "Completed": return completedOrdersCount;
      case "Delivered": return deliveredOrdersCount;
      case "Cancelled": return cancelledOrdersCount;
      default: return 0;
    }
  };

  const filteredOrders = orders
    .filter((order) => {
      if (statusFilter === "Live") return isLive(order);
      if (statusFilter === "Urgent") return order.isUrgent === true && isLive(order);
      if (statusFilter === "Normal") return !order.isUrgent && isLive(order);
      if (statusFilter === "Completed") return order.status === "Completed";
      if (statusFilter === "Delivered") return order.status === "Delivered";
      if (statusFilter === "Cancelled") return order.status === "Cancelled";
      return true;
    })
    .sort((a, b) => {
      // Order sequence: Urgent, Normal, Completed, Delivered, Cancelled
      const rankA = getOrderRank(a);
      const rankB = getOrderRank(b);
      if (rankA !== rankB) return rankA - rankB;
      // Within each rank, newest order first
      return new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date);
    });

  // What was ordered, for the card. The same item customized in different ways counts as one line
  const getOrderedItems = (items) => {
    const lines = new Map();
    (items || []).forEach((item) => {
      const key = `${item.foodId || ""}|${item.name}`;
      const line = lines.get(key) || { key, name: item.name, quantity: 0 };
      line.quantity += Number(item.quantity) || 1;
      lines.set(key, line);
    });
    return [...lines.values()];
  };

  return (
    <div className="orders-page fade-in">
      <div className="orders-header">
        <div>
          <h1 className="page-heading">Live Customer Orders</h1>
          <p className="page-subheading">
            Click any order card to view full details, verify payment, and update status
          </p>
        </div>
        <button className="btn-refresh" onClick={fetchOrders}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="23 4 23 10 17 10" />
            <polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="orders-filter-bar aura-card" ref={filterBarRef}>
        {filterTabs.map((tab) => {
          const count = getTabCount(tab.key);
          return (
            <button
              key={tab.key}
              className={`order-filter-pill ${statusFilter === tab.key ? "active" : ""} ${tab.isUrgentTab ? "urgent-pill" : ""}`}
              onClick={() => setStatusFilter(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="pill-count">{count}</span>
            </button>
          );
        })}
      </div>

      {loading && orders.length === 0 ? (
        <div className="loading-state">
          <div className="spinner"></div>
          <p>Loading live customer orders...</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="empty-orders-card aura-card">
          <div className="empty-icon">📦</div>
          <h3>No Orders in this view</h3>
          <p>Customer orders submitted from the client portal will appear here in real time.</p>
        </div>
      ) : (
        <div className="orders-list">
          {filteredOrders.map((order) => {
            const countdown = getDeliveryCountdown(order.deliveryDate, order.isUrgent);
            const placed = getPlacedTime(order);
            const orderedItems = getOrderedItems(order.items);
            const totalItems = orderedItems.reduce((sum, item) => sum + item.quantity, 0);
            // Delivered orders look like completed ones (green card, no countdown)
            const isCompleted = order.status === "Completed" || order.status === "Delivered";
            const isCancelled = order.status === "Cancelled";
            const showUrgent = !isCompleted && !isCancelled && order.isUrgent;

            return (
              <div
                key={order._id}
                className={`order-card-compact ${isCompleted ? "is-completed-card" : isCancelled ? "is-cancelled-card" : showUrgent ? "is-urgent-card" : ""}`}
                onClick={() => navigate(`/orders/${order._id}`, { state: { backTo: searchParams.toString() } })}
              >
                {/* Top: Order # + Urgent Flag + Status Pill */}
                <div className="compact-card-top">
                  <div className="compact-id-group">
                    <span className="compact-order-num">{order.orderNumber || "ORDER"}</span>
                    {showUrgent && (
                      <span className="urgent-badge-compact">⚡ URGENT</span>
                    )}
                  </div>
                  <span className={`status-pill ${getStatusClass(order.status)}`}>
                    {normalizeStatus(order.status)}
                  </span>
                </div>

                {placed && (
                  <div className="compact-placed">
                    🕒 Placed: <strong>{placed.full}</strong>
                    <span className="compact-placed-ago">{placed.ago}</span>
                  </div>
                )}

                {/* Core Fields: Name, Due Date, Items Ordered */}
                <div className="compact-card-content">
                  <div className="compact-info-box name-box">
                    <span className="compact-label">Order Buyer</span>
                    <span className="compact-value name-text">👤 {order.customerName}</span>
                    <span className="compact-phone-text" style={{ fontSize: "11px", color: "#64748b", marginTop: "2px", display: "block" }}>
                      📞 {order.customerPhone}
                      {order.secondaryPhone && ` (Alt: ${order.secondaryPhone})`}
                    </span>
                  </div>

                  <div className="compact-info-box due-box">
                    <span className="compact-label">Due Date</span>
                    {isCompleted ? (
                      <span className="compact-value due-text">
                        📅 {order.deliveryDate || order.status}
                        <span className="compact-due-pill completed">
                          ✓ {order.status}
                        </span>
                      </span>
                    ) : isCancelled ? (
                      <span className="compact-value due-text">
                        📅 {order.deliveryDate || "—"}
                        <span className="compact-due-pill cancelled">
                          ✕ Cancelled
                        </span>
                      </span>
                    ) : (
                      <span className="compact-value due-text">
                        📅 {order.deliveryDate || "Today"}
                        <span className={`compact-due-pill ${countdown.status} ${showUrgent ? "urgent-due" : ""}`}>
                          {countdown.badgeText}
                        </span>
                      </span>
                    )}
                  </div>

                  {orderedItems.length > 0 && (
                    <div className="compact-info-box items-box">
                      <span className="compact-label">
                        Items Ordered{orderedItems.length > 1 && ` (${totalItems} in total)`}
                      </span>
                      <ul className="compact-items">
                        {orderedItems.map((item) => (
                          <li key={item.key}>
                            <span className="compact-item-qty">{item.quantity}×</span>
                            <span className="compact-item-name">{item.name}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Completed orders: mark them delivered (asks once more, since it counts the full amount as paid) */}
                {order.status === "Completed" && (
                  <div className="compact-deliver-row" onClick={(e) => e.stopPropagation()}>
                    {confirmDeliveredId === order._id ? (
                      <>
                        <span className="deliver-confirm-text">Handed over and fully paid?</span>
                        <button type="button" className="btn-deliver-no" onClick={() => setConfirmDeliveredId(null)}>
                          No
                        </button>
                        <button
                          type="button"
                          className="btn-deliver"
                          disabled={deliveringId === order._id}
                          onClick={() => markDelivered(order)}
                        >
                          {deliveringId === order._id ? "Saving..." : "Yes, delivered"}
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn-deliver" onClick={() => setConfirmDeliveredId(order._id)}>
                        🚚 Delivered
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pop-up Interactive Delivery Route Map Modal */}
      {activeRouteOrder && (
        <DeliveryRouteModal
          order={activeRouteOrder}
          isOpen={Boolean(activeRouteOrder)}
          onClose={() => setActiveRouteOrder(null)}
          url={url}
        />
      )}
    </div>
  );
};

export default Orders;
