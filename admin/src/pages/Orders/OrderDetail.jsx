import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom";
import "./OrderDetail.css";
import axios from "axios";
import { toast } from "react-toastify";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import DeliveryRouteModal from "../../components/DeliveryRouteModal/DeliveryRouteModal";
import { componentInfo } from "../../assets/itemTypes";
import { resolveOrderCoordinates } from "../../utils/geocoding";
import { getYangoUrl, openYangoApp } from "../../utils/yango";
import { getImageUrl, PHOTO_SIZE } from "../../assets/assets";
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

const getAvailableStatuses = () => {
  return [
    "Ordered",
    "Payment Verified",
    "Completed",
    "Delivered",
    "Cancelled",
  ];
};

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

const OrderDetail = ({ url }) => {
  const { orderId } = useParams();
  const navigate = useNavigate();
  // Back to the list as it was left (same tab, e.g. Completed Orders)
  const location = useLocation();
  const ordersPage = `/orders${location.state?.backTo ? `?${location.state.backTo}` : ""}`;

  const [order, setOrder] = useState(null);
  const [currency, setCurrency] = useState("ETB");
  const [loading, setLoading] = useState(true);
  const [selectedProofImg, setSelectedProofImg] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [resolvedCoords, setResolvedCoords] = useState(null);
  const [storeCoords, setStoreCoords] = useState({ lat: 8.9956, lng: 38.7891 });

  useEffect(() => {
    if (order) {
      resolveOrderCoordinates(order).then((coords) => {
        setResolvedCoords(coords);
      });
    }
  }, [order]);

  // The page shows a light copy of the payment screenshot; quietly load the original too, so it opens large at once
  useEffect(() => {
    if (!order?.paymentProof || navigator.connection?.saveData) return;
    const timer = setTimeout(() => {
      const photo = new Image();
      photo.fetchPriority = "low"; // after the photos already on the page
      photo.src = getImageUrl(order.paymentProof, url);
    }, 500);
    return () => clearTimeout(timer);
  }, [order?.paymentProof, url]);

  const fetchOrder = async () => {
    try {
      setLoading(true);
      const [orderRes, settingRes] = await Promise.all([
        axios.get(`${url}/api/order/list`),
        axios.get(`${url}/api/setting`),
      ]);
      if (orderRes.data.success) {
        const found = orderRes.data.data.find((o) => o._id === orderId);
        if (!found) {
          toast.error("Order not found");
          navigate(ordersPage);
          return;
        }
        setOrder(found);
      }
      if (settingRes.data.success && settingRes.data.data) {
        if (settingRes.data.data.currency) {
          setCurrency(settingRes.data.data.currency);
        }
        if (settingRes.data.data.storeCoordinates?.lat && settingRes.data.data.storeCoordinates?.lng) {
          setStoreCoords({
            lat: Number(settingRes.data.data.storeCoordinates.lat),
            lng: Number(settingRes.data.data.storeCoordinates.lng),
          });
        }
      }
    } catch (e) {
      toast.error("Failed to load order details");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();
  }, [orderId]);

  const handleStatusChange = async (newStatus) => {
    setUpdatingStatus(true);
    try {
      const res = await axios.post(`${url}/api/order/status`, {
        orderId,
        status: newStatus,
      });
      if (res.data.success) {
        toast.success(`Status updated to: ${newStatus}`);
        setOrder((prev) => ({ ...prev, status: newStatus }));
      } else {
        toast.error(res.data.message || "Failed to update status");
      }
    } catch (e) {
      toast.error(e.response?.data?.message || "Error updating order status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-state">
        <div className="spinner"></div>
        <p>Loading order details...</p>
      </div>
    );
  }

  if (!order) return null;

  const targetCoords = (order?.customerCoordinates?.lat && order?.customerCoordinates?.lng)
    ? order.customerCoordinates
    : resolvedCoords;

  const yangoDirectUrl = getYangoUrl({
    startCoords: storeCoords,
    endCoords: targetCoords,
    address: order?.deliveryAddress,
  });

  const handleOpenYangoPin = (e) => {
    if (e) e.preventDefault();
    openYangoApp({
      startCoords: storeCoords,
      endCoords: targetCoords,
      address: order?.deliveryAddress,
    });
  };

  const totalMugs = (order.items || []).reduce((s, i) => s + (i.quantity || 0), 0);
  // Orders placed before delivery locations were pinned on a map and can show a route
  const hasMapRoute = Boolean(order?.customerCoordinates?.lat && order?.customerCoordinates?.lng);
  const optionLabel = { mug: "☕ Mug", mirror: "🪞 Mirror", color: "🎨 Colour", candle: "🕯️ Candle", chocolate: "🍫 Chocolate", wine: "🍷 Wine", photo: "🖼️ Choice" };
  const downloadName = (item, i, type) => `${order.orderNumber}-item${i + 1}-${type || "photo"}-${(item.name || "photo").replace(/\W+/g, "-")}`;
  // Cloudinary only sends a file as a download when asked to with fl_attachment
  const downloadUrl = (src) => (src.includes("res.cloudinary.com") ? src.replace("/upload/", "/upload/fl_attachment/") : src);

  const placed = getPlacedTime(order);

  return (
    <div className="order-detail-page fade-in">
      {/* Back button + Header */}
      <div className="detail-top-bar">
        <button className="btn-back" onClick={() => navigate(ordersPage)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          Back to Orders
        </button>
        <div className="detail-order-id-wrap">
          <span className="detail-order-num">{order.orderNumber}</span>
          {order.isUrgent && <span className="urgent-badge-compact">⚡ URGENT</span>}
          <span className={`status-pill ${getStatusClass(order.status)}`}>{normalizeStatus(order.status)}</span>
        </div>
        <div className="detail-date-wrap">
          {placed && (
            <span className="detail-date">
              🕒 Placed: <strong>{placed.full}</strong> · {placed.ago}
            </span>
          )}
          {order.deliveryDate && (() => {
            const countdown = getDeliveryCountdown(order.deliveryDate, order.isUrgent);
            return (
              <span className={`target-due-pill ${countdown.status} ${order.isUrgent ? "urgent-due" : ""}`}>
                {countdown.badgeText} ({order.deliveryDate})
              </span>
            );
          })()}
        </div>
      </div>

      {/* Urgent Order Priority Alert Banner */}
      {order.isUrgent && (
        <div className="urgent-order-banner">
          <div className="urgent-banner-icon">⚡</div>
          <div className="urgent-banner-info">
            <div className="urgent-banner-title">PRIORITY: URGENT SAME-DAY ORDER</div>
            <div className="urgent-banner-desc">
              Customer selected express same-day completion & delivery. An extra surcharge of <strong>+{order.urgentFee || 100} {currency}</strong> is included.
            </div>
          </div>
          <a href={`tel:${order.customerPhone}`} className="btn-urgent-call-customer">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
            </svg>
            Call Customer
          </a>
        </div>
      )}

      <div className="detail-content-grid">
        {/* ───────── LEFT COLUMN ───────── */}
        <div className="detail-left">

          {/* Customer Card */}
          <div className="detail-card aura-card">
            <div className="detail-card-title">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
              Customer & Fulfillment
            </div>

            <div className="customer-info-block">
              <div style={{ marginBottom: "6px" }}>
                <span style={{ fontSize: "0.75rem", textTransform: "uppercase", color: "#64748b", fontWeight: "600", display: "block" }}>Order Buyer's Name</span>
                <p className="cust-name" style={{ margin: 0 }}>{order.customerName}</p>
              </div>
              <p className="cust-phone">
                <a href={`tel:${order.customerPhone}`}>📞 Primary: {order.customerPhone}</a>
              </p>
              {order.secondaryPhone && (
                <p className="cust-phone" style={{ marginTop: "4px" }}>
                  <a href={`tel:${order.secondaryPhone}`}>📞 Alt / Backup: {order.secondaryPhone}</a>
                </p>
              )}
              {order.customerEmail && (
                <p className="cust-email">✉️ {order.customerEmail}</p>
              )}
            </div>

            {/* Target Delivery / Pickup Date Banner */}
            {order.deliveryDate ? (() => {
              const countdown = getDeliveryCountdown(order.deliveryDate, order.isUrgent);
              return (
                <div className={`order-target-date-callout ${countdown.status} ${order.isUrgent ? "is-urgent" : ""}`}>
                  <div className="target-date-header">
                    <span className="target-date-icon">
                      {countdown.status === "overdue" ? "⚠️" : countdown.status === "today" ? "⚡" : "📅"}
                    </span>
                    <span className="target-date-title">Requested {order.deliveryType === "Pickup" ? "Pickup" : "Delivery"} Date</span>
                    <span className={`target-countdown-chip ${countdown.status}`}>
                      {countdown.text}
                    </span>
                  </div>
                  <div className="target-date-display">
                    {new Date(order.deliveryDate + "T00:00:00").toLocaleDateString("en-US", {
                      weekday: "long",
                      year: "numeric",
                      month: "short",
                      day: "numeric"
                    })}
                  </div>
                </div>
              );
            })() : (
              <div className="order-target-date-callout no-date">
                <span className="target-date-title">📅 Date: Standard ASAP</span>
              </div>
            )}

            <div className="fulfillment-badge-wrap">
              <span className={`fulfillment-badge ${order.deliveryType === "Pickup" ? "pickup" : "delivery"}`}>
                {order.deliveryType === "Pickup" ? "🏬 Store Pickup" : "🚚 Door Delivery"}
              </span>
            </div>

            {order.deliveryType === "Delivery" ? (
              <div className="delivery-metrics-block">
                {order.deliveryLocation?.name && (
                  <div className="metric-row">
                    <span className="metric-label">Location</span>
                    <span className="metric-val">📍 {order.deliveryLocation.name}</span>
                  </div>
                )}
                {order.distanceKm > 0 && (
                  <div className="metric-row">
                    <span className="metric-label">Distance</span>
                    <span className="metric-val">{order.distanceKm} km</span>
                  </div>
                )}
                <div className="metric-row">
                  <span className="metric-label">Delivery Fee</span>
                  <span className="metric-val highlight-fee">{order.freeDelivery ? "Free delivery" : `${order.deliveryFee} ${currency}`}</span>
                </div>
                {order.deliveryAddress && !hasMapRoute && (
                  <div className="metric-row address-row">
                    <span className="metric-label">Address / Landmark</span>
                    <span className="metric-val">{order.deliveryAddress}</span>
                  </div>
                )}
                {order.deliveryAddress && hasMapRoute && (
                  <div
                    className="metric-row address-row address-clickable-box"
                    onClick={() => setShowRouteModal(true)}
                    title="Click to view interactive delivery route map & GPS navigation"
                  >
                    <span className="metric-label">Delivery Address</span>
                    <div className="address-display-col">
                      <span className="metric-val address-interactive-text">
                        📍 {order.deliveryAddress}
                      </span>
                      <button
                        type="button"
                        className="btn-address-map-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowRouteModal(true);
                        }}
                      >
                        🗺️ View Delivery Route Map
                      </button>
                    </div>
                  </div>
                )}
                {/* Delivery Map Actions (only for orders pinned on the map) */}
                {hasMapRoute && (
                <div className="route-actions-group">
                  <button
                    type="button"
                    className="btn-map-link btn-route-primary"
                    onClick={() => setShowRouteModal(true)}
                  >
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2">
                      <polygon points="3 11 22 2 13 21 11 13 3 11" />
                    </svg>
                    <span>Pop up Delivery Route Map</span>
                  </button>
                  <a
                    href={yangoDirectUrl}
                    onClick={handleOpenYangoPin}
                    className="btn-map-link btn-route-secondary btn-yango-pin"
                    title="Launch drop-off destination directly in Yango app"
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                      <polygon points="3 11 22 2 13 21 11 13 3 11" />
                    </svg>
                    <span>Open in Yango App</span>
                  </a>
                </div>
                )}
              </div>
            ) : (
              <p className="pickup-hint">Customer will pick up at store location.</p>
            )}

            {order.notes && (
              <div className="order-notes-box">
                <span className="notes-label">📝 Order Notes:</span>
                <p className="notes-text">{order.notes}</p>
              </div>
            )}
          </div>

          {/* Payment Proof Card */}
          <div className="detail-card aura-card">
            <div className="detail-card-title">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" /></svg>
              Payment & Prepayment Verification
            </div>

            {/* Prominent Verification Callout Box */}
            <div className="proof-verification-box">
              <div className="proof-verify-badge-row">
                <span className="verify-badge-title">Expected Prepayment (ቀብድ):</span>
                <span className="verify-badge-amount">{order.prepaymentAmount || 0} {currency}</span>
              </div>
              <div className="proof-verify-details-grid">
                {/* Name on the account that paid: what to look for in the bank app */}
                <div className="verify-grid-item payer-name-item">
                  <span className="v-label">👤 Payer's Name:</span>
                  <strong className="v-val">{order.payerName || `${order.customerName} (not given)`}</strong>
                </div>
                <div className="verify-grid-item">
                  <span className="v-label">Transfer Channel:</span>
                  <strong className="v-val">{order.paymentMethod || "Bank Transfer"}</strong>
                </div>
                {order.paymentAccount && (
                  <div className="verify-grid-item">
                    <span className="v-label">Aura Account:</span>
                    <strong className="v-val code-font">{order.paymentAccount}</strong>
                  </div>
                )}
                <div className="verify-grid-item">
                  <span className="v-label">Total Order Value:</span>
                  <strong className="v-val">{order.totalAmount || order.amount} {currency}</strong>
                </div>
                <div className="verify-grid-item">
                  <span className="v-label">Remaining on {order.deliveryType}:</span>
                  <strong className="v-val highlight-balance">
                    {Math.max(0, (order.totalAmount || order.amount || 0) - (order.prepaymentAmount || 0))} {currency}
                  </strong>
                </div>
              </div>
              {order.paymentVerification?.status !== "verified" && (
                <div className="proof-verify-instruction">
                  🔎 <strong>Check this payment yourself:</strong> open your <strong>{order.paymentMethod || "bank"}</strong> app or SMS and find an incoming payment of at least{" "}
                  <strong>{order.prepaymentAmount || 0} {currency}</strong>
                  , made shortly before{" "}
                  <strong>{new Date(order.createdAt || order.date).toLocaleString()}</strong>
                  {order.payerName ? <>, from <strong>{order.payerName}</strong></> : <>, likely from <strong>{order.customerName}</strong></>}
                  {order.paymentReference && <> (reference <strong className="code-font">{order.paymentReference}</strong>)</>}.
                  {" "}Then press <strong>Confirm payment</strong> or <strong>Reject payment</strong> below.
                </div>
              )}
            </div>

            {order.paymentReference ? (
              <div className={`payment-check-box check-${order.paymentVerification?.status || "pending"}`}>
                <div className="payment-check-head">
                  <span className="v-label">Transaction number:</span>
                  <strong className="v-val code-font payment-check-ref">{order.paymentReference}</strong>
                </div>
                {order.paymentVerification?.status === "verified" ? (
                  <p className="payment-check-status">
                    ✅ <strong>Payment confirmed</strong> automatically with the official {order.paymentMethod} receipt
                    {order.paymentVerification.receipt?.amount != null && (
                      <> — {order.paymentVerification.receipt.amount} {currency} received</>
                    )}
                    {order.paymentVerification.receipt?.payerName && (
                      <> from {order.paymentVerification.receipt.payerName}</>
                    )}
                    {order.paymentVerification.receipt?.paidAt && (
                      <> on {new Date(order.paymentVerification.receipt.paidAt).toLocaleString()}</>
                    )}
                    {order.paymentVerification.receipt?.receiverAccount && (
                      <>, into your account {order.paymentVerification.receipt.receiverAccount}</>
                    )}
                    .
                  </p>
                ) : (
                  <p className="payment-check-status">
                    ⚠️ <strong>Check this payment yourself</strong>
                    {order.paymentVerification?.reasons?.length > 0 && (
                      <>: {order.paymentVerification.reasons.map((r) => r.message).join("; ")}</>
                    )}
                    .
                  </p>
                )}
              </div>
            ) : null}

            {/* Payer's name now sits at the top of this card
            {order.payerName && (
              <div className="payment-check-head" style={{ marginTop: "0.6rem" }}>
                <span className="v-label">👤 Paid from someone else's account:</span>
                <strong className="v-val">{order.payerName}</strong>
              </div>
            )}
            */}

            {order.paymentProof ? (
              <div className="proof-thumbnail-wrap">
                <span className="v-label">📸 Customer's Payment Screenshot:</span>
                <img
                  src={getImageUrl(order.paymentProof, url, PHOTO_SIZE.medium)}
                  alt="Transfer Proof Screenshot"
                  className="proof-thumbnail"
                  onClick={() => setSelectedProofImg(getImageUrl(order.paymentProof, url))}
                />
                <button
                  type="button"
                  className="btn-view-proof"
                  onClick={() => setSelectedProofImg(getImageUrl(order.paymentProof, url))}
                >
                  🔍 View Full Screenshot & Compare ({order.prepaymentAmount || 0} {currency})
                </button>
              </div>
            ) : order.paymentReference ? null : (
              <div className="no-proof-box">
                <p>⚠️ No payment reference or screenshot attached</p>
              </div>
            )}

            {/* Direct Payment Verification Action */}
            <div className="proof-verify-action-bar" style={{ marginTop: "0.9rem", display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              {normalizeStatus(order.status) === "Ordered" && (
                <button
                  type="button"
                  className="btn-reject-payment"
                  onClick={() => {
                    if (window.confirm("Reject this payment? The order will be cancelled.")) handleStatusChange("Cancelled");
                  }}
                  disabled={updatingStatus}
                >
                  ❌ Reject payment
                </button>
              )}
              {normalizeStatus(order.status) === "Ordered" ? (
                <button
                  type="button"
                  className="btn-verify-success"
                  onClick={() => handleStatusChange("Payment Verified")}
                  disabled={updatingStatus}
                >
                  ✅ Confirm payment
                </button>
              ) : ["Payment Verified", "Completed", "Delivered"].includes(normalizeStatus(order.status)) ? (
                <div
                  style={{
                    padding: "0.55rem 0.85rem",
                    borderRadius: "8px",
                    background: "#ecfdf5",
                    border: "1px solid #a7f3d0",
                    color: "#065f46",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    textAlign: "center",
                  }}
                >
                  💳 Payment Verified
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* ───────── RIGHT COLUMN ───────── */}
        <div className="detail-right">

          {/* Status Updater Card */}
          <div className="detail-card aura-card status-card">
            <div className="detail-card-title">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" /></svg>
              Update Order Status
            </div>
            <div className="status-buttons-grid">
              {getAvailableStatuses(order.deliveryType).map((s) => (
                <button
                  key={s}
                  className={`status-btn ${normalizeStatus(order.status) === s ? "active" : ""} ${getStatusClass(s)}`}
                  onClick={() => normalizeStatus(order.status) !== s && handleStatusChange(s)}
                  disabled={updatingStatus}
                >
                  {s}
                </button>
              ))}
            </div>
            {normalizeStatus(order.status) === "Ordered" && (
              <button
                type="button"
                className="btn-verify-success"
                onClick={() => handleStatusChange("Payment Verified")}
                disabled={updatingStatus}
              >
                ✅ Payment Verified
              </button>
            )}
          </div>

          {/* Items & Customizations Card */}
          <div className="detail-card aura-card">
            <div className="detail-card-title">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" /><line x1="3" y1="6" x2="21" y2="6" /><path d="M16 10a4 4 0 0 1-8 0" /></svg>
              Ordered Items & Customizations
              <span className="item-count-badge">{totalMugs} item{totalMugs !== 1 ? "s" : ""}</span>
            </div>

            <div className="ordered-items-list">
              {order.items && order.items.map((item, i) => (
                <div key={i} className="ordered-item-box">
                  <div className="item-row-top">
                    <span className="item-qty-badge">{item.quantity}x</span>
                    <strong className="item-name">{item.name}</strong>
                    <span className="item-price">{item.price * item.quantity} {currency}</span>
                  </div>

                  {/* What the customer chose for each gift in the package */}
                  {(item.components || []).map((comp, ci) => {
                    const info = componentInfo(comp);
                    const multi = (item.components || []).length > 1;
                    return (
                      <div key={ci} className={multi ? "component-print-group" : ""}>
                        {multi && <div className="component-print-title">{info.icon} {info.label}</div>}

                        {comp.uploadedImage && (
                          <div className="customer-photo-box">
                            <span className="custom-print-label">🖼️ Customer Photo:</span>
                            <a href={getImageUrl(comp.uploadedImage, url)} target="_blank" rel="noopener noreferrer">
                              <img src={getImageUrl(comp.uploadedImage, url, PHOTO_SIZE.small)} alt="Customer upload" className="customer-photo-thumb" />
                            </a>
                            <div className="customer-photo-actions">
                              <a href={getImageUrl(comp.uploadedImage, url)} target="_blank" rel="noopener noreferrer">Open full size</a>
                              <a href={downloadUrl(getImageUrl(comp.uploadedImage, url))} download={downloadName(item, i, comp.type)}>Download</a>
                            </div>
                          </div>
                        )}

                        {comp.initials && (
                          <div className="custom-print-box">
                            <span className="custom-print-label">🔤 {comp.type === "wineglass" ? "Initials" : "Initial"}:</span>
                            <span className="custom-print-val">
                              {comp.type === "wineglass" && comp.initials.length === 2
                                ? `${comp.initials[0]} & ${comp.initials[1]}`
                                : comp.initials}
                            </span>
                          </div>
                        )}

                        {comp.memorableDate && (
                          <div className="custom-print-box">
                            <span className="custom-print-label">💞 Memorable Date:</span>
                            <span className="custom-print-val">{comp.memorableDate}</span>
                          </div>
                        )}

                        {comp.selectedOption?.name && (
                          <div className="custom-print-box option-print-box">
                            <span className="custom-print-label">{optionLabel[comp.selectedOption.kind] || "Option"}:</span>
                            {comp.selectedOption.image && (
                              <img src={getImageUrl(comp.selectedOption.image, url, PHOTO_SIZE.small)} alt={comp.selectedOption.name} className="option-print-thumb" />
                            )}
                            <span className="custom-print-val">
                              {comp.selectedOption.name}
                              {comp.selectedOption.extraPrice > 0 ? ` (+${comp.selectedOption.extraPrice} ${currency})` : ""}
                            </span>
                          </div>
                        )}

                        {/* Name or text for an item (the mug's written name is below) */}
                        {comp.type !== "mug" && comp.customText && (
                          <div className="custom-print-box">
                            <span className="custom-print-label">✍️ Text:</span>
                            <span className="custom-print-val">"{comp.customText}"</span>
                          </div>
                        )}

                        {/* Optional extras added to it */}
                        {(comp.selectedExtras || []).map((extra) => (
                          <div key={extra.id} className="custom-print-box option-print-box">
                            <span className="custom-print-label">➕ Extra:</span>
                            {extra.image && <img src={getImageUrl(extra.image, url, PHOTO_SIZE.small)} alt={extra.name} className="option-print-thumb" />}
                            <span className="custom-print-val">
                              {extra.name}
                              {extra.extraPrice > 0 ? ` (+${extra.extraPrice} ${currency})` : ""}
                            </span>
                          </div>
                        ))}

                        {comp.type === "mirror" && !comp.initials && (
                          <div className="custom-print-box plain">
                            <span className="custom-print-label">No letter on the mirror</span>
                          </div>
                        )}

                        {comp.type === "wineglass" && !comp.selectedOption?.name && (
                          <div className="custom-print-box plain">
                            <span className="custom-print-label">No wine added</span>
                          </div>
                        )}

                        {comp.type === "mug" && (comp.customText ? (
                          <div className="custom-print-box">
                            <span className="custom-print-label">✍️ Written Name:</span>
                            <span className="custom-print-val">"{comp.customText}"</span>
                          </div>
                        ) : (
                          <div className="custom-print-box plain">
                            <span className="custom-print-label">No written name</span>
                          </div>
                        ))}
                      </div>
                    );
                  })}

                  {/* Orders placed before packages: the written name is on the item itself */}
                  {!(item.components || []).length && (item.customText ? (
                    <div className="custom-print-box">
                      <span className="custom-print-label">✍️ Written Name:</span>
                      <span className="custom-print-val">"{item.customText}"</span>
                    </div>
                  ) : (
                    <div className="custom-print-box plain">
                      <span className="custom-print-label">No written name</span>
                    </div>
                  ))}

                  {item.selectedStickers && item.selectedStickers.length > 0 && (
                    <div className="item-stickers-box">
                      <span className="stickers-title">Stickers:</span>
                      <div className="sticker-chips-row">
                        {item.selectedStickers.map((st, sidx) => (
                          <span key={sidx} className="sticker-preview-chip">
                            {st.image && (
                              <img
                                src={getImageUrl(st.image, url, PHOTO_SIZE.small)}
                                alt={st.name}
                                className="chip-sticker-icon"
                              />
                            )}
                            <span>{st.name || st}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Totals */}
            <div className="order-total-summary">
              <div className="summary-line">
                <span>Subtotal:</span>
                <span>{order.subtotal || order.amount} {currency}</span>
              </div>
              {order.deliveryType === "Delivery" && (
                <div className="summary-line">
                  <span>Delivery Charge:</span>
                  <span>{order.freeDelivery ? "Free" : `${order.deliveryFee} ${currency}`}</span>
                </div>
              )}
              {order.isUrgent && (
                <div className="summary-line urgent-surcharge-line">
                  <span>⚡ Urgent Express Surcharge:</span>
                  <span className="urgent-surcharge-val">+{order.urgentFee || 100} {currency}</span>
                </div>
              )}
              <div className="summary-line total-line">
                <span>Total Amount:</span>
                <span>{order.totalAmount || order.amount} {currency}</span>
              </div>
              {order.prepaymentAmount > 0 && (
                <>
                  <div className="summary-line prepay-admin-row">
                    <span>✅ ቀብድ (Prepayment Received):</span>
                    <span className="prepay-admin-val">{order.prepaymentAmount} {currency}</span>
                  </div>
                  <div className="summary-line remaining-admin-row">
                    <span>💰 Remaining Balance (Collect on {order.deliveryType}):</span>
                    <span className="remaining-admin-val">
                      {Math.max(0, (order.totalAmount || 0) - order.prepaymentAmount)} {currency}
                    </span>
                  </div>
                </>
              )}
            </div>

          </div>
        </div>
      </div>

      {/* Lightbox for payment screenshot */}
      {selectedProofImg && ReactDOM.createPortal(
        <div className="modal-backdrop" onClick={() => setSelectedProofImg(null)}>
          <div className="proof-modal-card fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="proof-modal-header">
              <div className="proof-modal-title-wrap">
                <h3 className="modal-title">Payment Transfer Verification</h3>
                <span className="modal-verify-amount-tag">
                  Expected Prepayment: <strong>{order.prepaymentAmount || 0} {currency}</strong>
                </span>
              </div>
              <div className="proof-modal-actions">
                <a href={selectedProofImg} target="_blank" rel="noreferrer" className="btn-link-tab">
                  Open in New Tab ↗
                </a>
                <button className="modal-close-btn" onClick={() => setSelectedProofImg(null)}>✕</button>
              </div>
            </div>

            {/* Quick comparison bar above image */}
            <div className="proof-modal-verification-bar">
              <div className="modal-bar-stat">
                <span className="mb-label">ቀብድ to Verify:</span>
                <strong className="mb-val green">{order.prepaymentAmount || 0} {currency}</strong>
              </div>
              <div className="modal-bar-sep">|</div>
              <div className="modal-bar-stat">
                <span className="mb-label">Payment Channel:</span>
                <strong className="mb-val">{order.paymentMethod || "Bank Transfer"}</strong>
              </div>
              {order.paymentAccount && (
                <>
                  <div className="modal-bar-sep">|</div>
                  <div className="modal-bar-stat">
                    <span className="mb-label">Account:</span>
                    <strong className="mb-val code-font">{order.paymentAccount}</strong>
                  </div>
                </>
              )}
              <div className="modal-bar-sep">|</div>
              <div className="modal-bar-stat">
                <span className="mb-label">Order Total:</span>
                <strong className="mb-val">{order.totalAmount || order.amount} {currency}</strong>
              </div>
            </div>

            <div className="proof-modal-body">
              <img src={selectedProofImg} alt="Receipt Full Proof" className="proof-full-img" />
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delivery Road Route Map Modal */}
      {showRouteModal && (
        <DeliveryRouteModal
          order={order}
          isOpen={showRouteModal}
          onClose={() => setShowRouteModal(false)}
          url={url}
        />
      )}
    </div>
  );
};

export default OrderDetail;
