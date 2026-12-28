import React, { useState, useEffect, useContext } from "react";
import "./TrackOrder.css";
import OrderProgress from "./OrderProgress";
import { StoreContext } from "../../context/StoreContext";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import { describeComponents, componentPhotos } from "../../utils/itemTypes";
import { formatDateLong } from "../../utils/schedule";
import { trackOrderLookup } from "../../utils/analytics";

const getDeliveryCountdown = (deliveryDate, isUrgent) => {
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

const TrackOrder = () => {
  const { url, settings } = useContext(StoreContext);
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(() => {
    return searchParams.get("query") || localStorage.getItem("aura_last_order") || "";
  });
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const lastOrderNumber = localStorage.getItem("aura_last_order");

  const handleTrack = async (searchVal, silent = false) => {
    const q = (searchVal !== undefined ? searchVal : query).trim();
    if (!q) {
      if (!silent) toast.error("Please enter an Order Reference ID or Phone Number");
      return;
    }

    if (!silent) {
      setLoading(true);
      setSearched(true);
    }
    try {
      const res = await axios.get(`${url}/api/order/track/${encodeURIComponent(q)}`);
      if (res.data.success) {
        setOrders(res.data.data);
      } else if (!silent) {
        setOrders([]);
        toast.info(res.data.message || "No orders found");
      }
    } catch (e) {
      if (!silent) {
        setOrders([]);
        if (e.response?.status === 404) {
          toast.info("No matching orders found. Please verify your reference ID or phone number.");
        } else {
          toast.error("Error looking up order status");
        }
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    const targetQuery = searchParams.get("query") || localStorage.getItem("aura_last_order");
    if (targetQuery) {
      setQuery(targetQuery);
      handleTrack(targetQuery);
    }
  }, [searchParams]);

  // Live poll order status every 8 seconds while viewing a tracked order
  useEffect(() => {
    if (!searched || !query.trim()) return;
    const interval = setInterval(() => {
      handleTrack(query, true);
    }, 8000);
    return () => clearInterval(interval);
  }, [searched, query, url]);

  const normalizeStatus = (status) => {
    if (!status || status === "Pending Verification") return "Ordered";
    return status;
  };

  /* Used by the earlier progress tracker
  const getStepActiveIndex = (status) => {
    switch (normalizeStatus(status)) {
      case "Delivered":
        return 3;
      case "Completed":
        return 2;
      case "Payment Verified":
        return 1;
      case "Cancelled":
        return -1;
      case "Ordered":
      default:
        return 0;
    }
  };
  */

  return (
    <div className="track-order-page fade-in">
      <div className="track-header-wrap">
        <span className="track-kicker">Live Order Status</span>
        <h1 className="page-heading">Track Your Aura Order</h1>
        <p className="page-subheading">
          Enter your Order Reference Number (e.g. AUR-269482) or phone number to see live custom printing & delivery updates
        </p>

        {/* Search Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) trackOrderLookup();
            handleTrack();
          }}
          className="track-search-bar"
        >
          <input
            type="text"
            className="track-search-input"
            placeholder="Enter Order ID (AUR-XXXX) or Phone Number..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="submit" className="btn-track-submit" disabled={loading}>
            {loading ? "Searching..." : "Track Status"}
          </button>
        </form>

        {lastOrderNumber && !searched && (
          <div className="track-recent-chip-wrap">
            <span className="recent-chip-label">Recent Order:</span>
            <button
              type="button"
              className="recent-order-chip"
              onClick={() => {
                setQuery(lastOrderNumber);
                trackOrderLookup();
                handleTrack(lastOrderNumber);
              }}
            >
              ⚡ Track {lastOrderNumber}
            </button>
          </div>
        )}
      </div>

      {/* Results */}
      {loading ? (
        <div className="track-loading">
          <div className="spinner"></div>
          <p>Looking up your order details...</p>
        </div>
      ) : searched && orders.length === 0 ? (
        <div className="no-order-found aura-glass">
          <div className="not-found-icon">🔍</div>
          <h3>No Orders Found</h3>
          <p>We couldn't find an order matching "{query}". Please check your order reference number or contact us.</p>
        </div>
      ) : !searched && orders.length === 0 ? (
        <div className="track-empty-guide aura-glass">
          <div className="guide-steps-row">
            <div className="guide-step">
              <span className="guide-icon">🧾</span>
              <h4>1. Find Reference</h4>
              <p>Check the receipt displayed after placing your order or your SMS/notes.</p>
            </div>
            <div className="guide-step">
              <span className="guide-icon">🔍</span>
              <h4>2. Enter & Search</h4>
              <p>Type your <code>AUR-XXXXXX</code> code or customer phone number above.</p>
            </div>
            <div className="guide-step">
              <span className="guide-icon">🚚</span>
              <h4>3. Live Updates</h4>
              <p>See proof verification, printing queue, and driver delivery in real time.</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="tracked-orders-list">
          {orders.map((order) => {
            // const stepIdx = getStepActiveIndex(order.status, order.deliveryType); // earlier progress tracker
            const isPickup = order.deliveryType === "Pickup";
            const totalMugs = order.items?.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0) || 0;
            const countdown = getDeliveryCountdown(order.deliveryDate, order.isUrgent);

            return (
              <div key={order._id} className={`tracked-order-card aura-glass ${order.isUrgent ? "is-urgent-track-card" : ""}`}>
                {/* Order Top Bar */}
                <div className="tracked-top-bar">
                  <div className="order-id-block">
                    <span className="order-ref-label">Order Number:</span>
                    <strong className="order-ref-val">{order.orderNumber}</strong>
                    {order.isUrgent && <span className="track-urgent-pill">⚡ URGENT</span>}
                  </div>

                  <div className="order-status-badge-wrap">
                    {(() => {
                      const displayStatus = normalizeStatus(order.status);
                      const pillClass =
                        displayStatus === "Completed" || displayStatus === "Delivered"
                          ? "completed"
                          : displayStatus === "Cancelled"
                          ? "cancelled"
                          : displayStatus === "Payment Verified"
                          ? "verified"
                          : "ordered";
                      return (
                        <span className={`status-pill ${pillClass}`}>
                          {displayStatus}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* Compact Highlights Banner (Name, Due Date, Amount of Mugs) */}
                <div className="track-summary-strip">
                  <div className="summary-item name-item">
                    <span className="summary-label">Customer</span>
                    <span className="summary-value name-val">👤 {order.customerName}</span>
                  </div>

                  <div className="summary-item due-item">
                    <span className="summary-label">Due Date</span>
                    <span className="summary-value due-val">
                      📅 {order.deliveryDate || "Today"}
                      {/* No countdown once the order is delivered */}
                      {order.status !== "Delivered" && (
                      <span className={`track-countdown-badge ${countdown.status}`}>
                        {countdown.text}
                      </span>
                      )}
                    </span>
                  </div>

                  <div className="summary-item mugs-item">
                    <span className="summary-label">Amount of Mugs</span>
                    <span className="summary-value mugs-val">
                      ☕ {totalMugs} {totalMugs === 1 ? "Mug" : "Mugs"}
                    </span>
                  </div>
                </div>

                {/* Progress line */}
                <OrderProgress order={order} status={normalizeStatus(order.status)} />

                {/* Earlier progress tracker with emoji circles, replaced by the line above
                <div className="stepper-progress-wrap">
                  <div className="stepper-steps five-steps">
                    {[
                      { title: "Ordered", icon: "🛍️" },
                      { title: "Payment Verified", icon: "💳" },
                      { title: "Completed", icon: "🎉" },
                      { title: "Delivered", icon: order.deliveryType === "Pickup" ? "🤝" : "🚚" },
                      { title: "Cancelled", icon: "❌", isCancelStep: true }
                    ].map((step, idx) => {
                      const isOrderCancelled = normalizeStatus(order.status) === "Cancelled";
                      const isCancelledNodeActive = step.isCancelStep && isOrderCancelled;
                      const isDone = !step.isCancelStep && !isOrderCancelled && idx <= stepIdx;
                      const isCurrent = step.isCancelStep
                        ? isOrderCancelled
                        : !isOrderCancelled && idx === stepIdx;
                      return (
                        <div
                          key={idx}
                          className={`step-node ${isDone ? "completed" : ""} ${isCurrent ? "current" : ""} ${isCancelledNodeActive ? "cancelled-active" : ""}`}
                        >
                          <div className="step-circle">{step.icon}</div>
                          <span className="step-title">{step.title}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                */}

                {normalizeStatus(order.status) === "Cancelled" && (
                  <div className="track-cancelled-notice">
                    <span>❌ This order was cancelled. Please contact support for inquiries.</span>
                  </div>
                )}

                {/* Expandable / Collapsible Details on Mobile */}
                <details className="track-details-accordion">
                  <summary className="track-accordion-trigger">
                    <span>View Full Customization & Payment Details</span>
                    <span className="accordion-arrow">▾</span>
                  </summary>

                  <div className="tracked-details-grid">
                    <div className="details-col">
                      <h4 className="details-col-title">👤 Customer & Fulfillment</h4>
                      <p><strong>Buyer's Name:</strong> {order.customerName}</p>
                      <p><strong>Primary Phone:</strong> {order.customerPhone}</p>
                      {order.secondaryPhone && (
                        <p><strong>Additional Phone:</strong> {order.secondaryPhone}</p>
                      )}
                      <p><strong>Fulfillment:</strong> {order.deliveryType}</p>
                      {order.deliveryDate && (
                        <p><strong>Target Date:</strong> 📅 {formatDateLong(order.deliveryDate)}</p>
                      )}
                      {order.deliveryType === "Delivery" && (
                        <>
                          {order.freeDelivery && <p><strong>Location:</strong> 📍 The spot you marked on the map</p>}
                          {order.deliveryLocation?.name && (
                            <p><strong>Location:</strong> 📍 {order.deliveryLocation.name}</p>
                          )}
                          {order.distanceKm > 0 && <p><strong>Distance:</strong> {order.distanceKm} km</p>}
                          {order.deliveryAddress && <p><strong>Address:</strong> {order.deliveryAddress}</p>}
                        </>
                      )}
                    </div>

                    <div className="details-col">
                      <h4 className="details-col-title">✨ Customized Items ({order.items?.length})</h4>
                      <div className="tracked-items-list">
                        {order.items?.map((item, idx) => (
                          <div key={idx} className="tracked-item-box">
                            <div className="tracked-item-top">
                              <span>{item.quantity}x</span>
                              <strong>{item.name}</strong>
                            </div>
                            {describeComponents(item).map((line, li) => (
                              <p key={li} className="custom-print-text">{line}</p>
                            ))}
                            {componentPhotos(item).length > 0 && (
                              <p className="custom-print-text">📷 Your photo{componentPhotos(item).length > 1 ? "s are" : " is"} attached</p>
                            )}
                            {item.customText && (
                              <p className="custom-print-text">
                                ✍️ Written Name: <strong>"{item.customText}"</strong>
                              </p>
                            )}
                            {item.selectedStickers && item.selectedStickers.length > 0 && (
                              <p className="custom-stickers-text">
                                ✨ Stickers: {item.selectedStickers.map((s) => s.name).join(", ")}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="details-col">
                      <h4 className="details-col-title">💳 Payment Summary</h4>
                      <p><strong>Method:</strong> {order.paymentMethod}</p>
                      <p><strong>Items Subtotal:</strong> {order.subtotal} {settings.currency}</p>
                      <p><strong>Delivery Fee:</strong> {order.freeDelivery ? "Free" : `${order.deliveryFee} ${settings.currency}`}</p>
                      <p className="total-highlight">
                        <strong>Total:</strong> {order.totalAmount} {settings.currency}
                      </p>
                    </div>
                  </div>
                </details>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default TrackOrder;
