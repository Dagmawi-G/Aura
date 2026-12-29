import React, { useContext } from "react";
import "./Cart.css";
import { StoreContext, getImageUrl, PHOTO_SIZE } from "../../context/StoreContext";
import { useNavigate, Link } from "react-router-dom";
import { componentsOf, describeComponents, componentPhotos, chosenMugImage } from "../../utils/itemTypes";

const Cart = () => {
  const {
    url,
    cartItems,
    cartDeliveryInfo,
    removeFromCart,
    updateCartQuantity,
    stockProblem,
    isFreeDelivery,
    splitCart,
    getCartSubtotal,
    getCartDeliveryFee,
    getTotalCartAmount,
    getTotalItemCount,
    settings,
    clearBuyNow
  } = useContext(StoreContext);

  const navigate = useNavigate();
  const subtotal = getCartSubtotal();
  const deliveryFee = getCartDeliveryFee();
  const total = getTotalCartAmount();

  // Free delivery packages are ordered apart from the other items
  const { free: freeItems, other: otherItems, isMixed } = splitCart(cartItems);
  const allFree = freeItems.length > 0 && !isMixed;
  const sumOf = (items) => items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const goToCheckout = (part = "") => {
    clearBuyNow();
    navigate(part ? `/order?items=${part}` : "/order");
  };

  if (cartItems.length === 0) {
    return (
      <div className="empty-cart-view aura-glass fade-in">
        <div className="empty-cart-icon">🛍️</div>
        <h2 className="empty-cart-title">Your Cart is Empty</h2>
        <p className="empty-cart-subtitle">
          Explore our collection of custom hoodies, tees, mugs, and accessories.
        </p>
        <Link to="/" className="btn-browse-collection">
          Browse Collection
        </Link>
      </div>
    );
  }

  return (
    <div className="cart-page fade-in">
      <div className="cart-page-header">
        <h1 className="page-heading">Your Custom Order Cart</h1>
        <p className="page-subheading">
          Review your items and personalisation.{" "}
          {allFree
            ? "Delivery is free: mark your spot on the map at checkout."
            : isMixed
            ? "Free delivery items are ordered apart from your other items."
            : "Pickup or delivery is chosen at checkout."}
        </p>
      </div>

      {/* Single Delivery Destination Card for Entire Cart (map delivery; delivery is chosen at Order & Pay now,
          so cartDeliveryInfo is no longer set and this banner stays hidden) */}
      {cartDeliveryInfo && (
        <div className="cart-destination-banner aura-glass">
          <div className="dest-banner-top">
            <span className="dest-icon-badge">
              {cartDeliveryInfo.deliveryType === "Pickup" ? "🏬" : "🚚"}
            </span>
            <div className="dest-header-info">
              <h3 className="dest-title">
                {cartDeliveryInfo.deliveryType === "Pickup"
                  ? "Store Pickup Order"
                  : "Single Delivery Destination for this Order"}
              </h3>
              <p className="dest-sub">
                All {getTotalItemCount()} item(s) in this cart will be{" "}
                {cartDeliveryInfo.deliveryType === "Pickup"
                  ? "prepared for store pickup."
                  : "delivered together to this location."}
              </p>
            </div>
          </div>

          <div className="dest-meta-grid">
            <div className="dest-meta-item">
              <span className="dest-label">Fulfillment:</span>
              <strong>
                {cartDeliveryInfo.deliveryType === "Pickup"
                  ? "🏬 Store Pickup (Free)"
                  : "🚚 Door Delivery"}
              </strong>
            </div>

            {cartDeliveryInfo.deliveryType === "Delivery" && (
              <>
                <div className="dest-meta-item">
                  <span className="dest-label">Delivery Destination:</span>
                  <strong className="text-truncate">
                    {cartDeliveryInfo.customerLocation || "Pinned on map"}
                  </strong>
                </div>

                <div className="dest-meta-item">
                  <span className="dest-label">Route Distance:</span>
                  <strong>{cartDeliveryInfo.distanceKm} km</strong>
                </div>

                <div className="dest-meta-item">
                  <span className="dest-label">Order Delivery Fee:</span>
                  <strong className="highlight">
                    {cartDeliveryInfo.deliveryFee} {settings.currency} (Applied once)
                  </strong>
                </div>
              </>
            )}
          </div>

          <div className="dest-policy-note">
            <span>ℹ️</span>
            <div>
              <p><strong>Addis Ababa Delivery Only:</strong> We only provide delivery within Addis Ababa. Delivery outside Addis Ababa is not available.</p>
              <p style={{ marginTop: "4px" }}><strong>Individual Destination Policy:</strong> Each order delivers to one destination.</p>
            </div>
          </div>
        </div>
      )}

      <div className="cart-content-layout">
        {/* Left Column: List of Customized Items */}
        <div className="cart-items-column">
          {cartItems.map((item) => (
            <div
              key={item.cartItemId}
              className="cart-item-card aura-glass clickable-card"
              onClick={() => navigate(`/cart/item/${item.cartItemId}`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  navigate(`/cart/item/${item.cartItemId}`);
                }
              }}
              title="Click to review and edit order details"
            >
              <div className="cart-item-media">
                <img
                  src={getImageUrl(item.image, url, PHOTO_SIZE.medium)}
                  alt={item.name}
                  className="cart-item-img"
                />
              </div>

              <div className="cart-item-details">
                <div className="item-details-top">
                  <h3 className="cart-item-title">{item.name}</h3>
                  <button
                    type="button"
                    className="btn-remove-item"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFromCart(item.cartItemId);
                    }}
                    title="Remove item"
                  >
                    ✕
                  </button>
                </div>

                {isFreeDelivery(item) && <span className="free-delivery-tag">🚚 Free Delivery</span>}

                {/* Gift personalisation, one line per gift in the package */}
                {describeComponents(item).map((line, li) => (
                  <div key={li} className="cart-custom-print">
                    <span className="print-text">{line}</span>
                  </div>
                ))}
                {componentPhotos(item).length > 0 && (
                  <div className="cart-custom-print">
                    <span className="print-label">📷 Photos:</span>
                    {componentPhotos(item).map((c) => (
                      <img key={c.type} src={getImageUrl(c.uploadedImage, url, PHOTO_SIZE.small)} alt={`Photo for ${c.type}`} className="cart-photo-thumb" />
                    ))}
                  </div>
                )}

                {/* The mug they picked, shown by its photo */}
                {chosenMugImage(item) && (
                  <div className="cart-custom-print">
                    <span className="print-label">☕ Your mug:</span>
                    <img src={getImageUrl(chosenMugImage(item), url, PHOTO_SIZE.small)} alt="The mug you chose" className="cart-photo-thumb" />
                  </div>
                )}

                {/* Written Name Tag (mugs) */}
                {componentsOf(item).some((c) => c.type === "mug") && (item.customText ? (
                  <div className="cart-custom-print">
                    <span className="print-label">✍️ Written Name:</span>
                    <span className="print-text">"{item.customText}"</span>
                  </div>
                ) : (
                  <span className="print-plain-note">No written name</span>
                ))}

                {/* Selected Stickers (Text-only pills without images) */}
                {item.selectedStickers && item.selectedStickers.length > 0 && (
                  <div className="cart-stickers-row">
                    <span className="stickers-tag-title">Stickers:</span>
                    <div className="cart-stickers-chips">
                      {item.selectedStickers.map((st, sidx) => (
                        <span key={sidx} className="cart-sticker-pill">
                          <span>{st.name}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quantity and Price Row */}
                <div className="item-price-quantity-row">
                  <div className="cart-qty-adjuster">
                    <button
                      type="button"
                      className="btn-qty"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateCartQuantity(item.cartItemId, -1);
                      }}
                    >
                      −
                    </button>
                    <span className="qty-num">{item.quantity}</span>
                    <button
                      type="button"
                      className="btn-qty"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateCartQuantity(item.cartItemId, 1);
                      }}
                    >
                      +
                    </button>
                  </div>

                  <div className="item-total-price">
                    <span className="unit-price">
                      {item.price} {settings.currency} each
                    </span>
                    <strong className="item-subtotal-val">
                      {item.price * item.quantity} {settings.currency}
                    </strong>
                  </div>
                </div>

                <div className="cart-item-click-hint">
                  <span>Review & Edit Details</span>
                  <span className="hint-arrow">→</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Right Column: Cart Totals & Proceed to Checkout */}
        <div className="cart-summary-column">
          <div className="cart-summary-card aura-glass">
            <h2 className="summary-title">Order Summary</h2>

            {/* A package is sold out, or fewer are left than in the cart */}
            {stockProblem(cartItems) && (
              <div className="cart-stock-warning" role="alert">⚠️ {stockProblem(cartItems)}</div>
            )}

            <div className="summary-breakdown-list">
              <div className="summary-row">
                <span className="summary-label">Items Subtotal:</span>
                <span className="summary-value">{subtotal} {settings.currency}</span>
              </div>

              <div className="summary-row">
                <span className="summary-label">Delivery:</span>
                <span className="summary-value">
                  {/* {deliveryFee > 0 ? `${deliveryFee} ${settings.currency}` : "Free (or Pickup)"} */}
                  {allFree ? (
                    <span className="free-delivery-tag">Free</span>
                  ) : isMixed ? (
                    "Set for each order"
                  ) : (
                    "Pickup (free) or delivery — choose at checkout"
                  )}
                </span>
              </div>

              <div className="summary-divider"></div>

              <div className="summary-row total-row">
                <span className="summary-label">{allFree ? "Total:" : "Total (before delivery):"}</span>
                <span className="summary-value total-val">
                  {total} {settings.currency}
                </span>
              </div>
            </div>

            {isMixed ? (
              <div className="cart-two-orders">
                <p>
                  🚚 Items with <strong>free delivery</strong> are ordered on their own. Please place two orders, each with its own payment.
                </p>
                <button type="button" className="btn-proceed-payment" onClick={() => goToCheckout("free")}>
                  <span>Free delivery items ({freeItems.length}) • {sumOf(freeItems)} {settings.currency}</span>
                  <span className="arrow-icon">→</span>
                </button>
                <button type="button" className="btn-proceed-payment" onClick={() => goToCheckout("other")}>
                  <span>Other items ({otherItems.length}) • {sumOf(otherItems)} {settings.currency}</span>
                  <span className="arrow-icon">→</span>
                </button>
              </div>
            ) : (
              <button type="button" className="btn-proceed-payment" onClick={() => goToCheckout()}>
                <span>Proceed to Payment</span>
                <span className="arrow-icon">→</span>
              </button>
            )}

            <div className="guest-security-note">
              <span className="shield-icon">🛡️</span>
              <span>100% Guest Checkout • Instant Account Details & Transaction ID Check</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Cart;
