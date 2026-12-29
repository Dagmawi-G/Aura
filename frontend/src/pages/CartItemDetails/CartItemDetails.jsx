import React, { useContext, useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { StoreContext, getImageUrl, PHOTO_SIZE } from "../../context/StoreContext";
import { toast } from "react-toastify";
import "./CartItemDetails.css";
import { componentsOf, describeComponents, componentPhotos, chosenMugImage, cartItemUnitPrice, MUG_NAME_FEE } from "../../utils/itemTypes";
import StickerScroll from "../../components/StickerScroll/StickerScroll";

// A sticker is told apart by its own id, not its name: a Mix and a Fixed sticker can share a name
const stickerKey = (s) => String(s?._id || s?.id || s?.name || "");
const sameSticker = (a, b) => stickerKey(a) === stickerKey(b);

// Most Mix stickers on one mug (a Fixed sticker goes on its own)
const MAX_MIX_STICKERS = 3;

const CartItemDetails = () => {
  const { cartItemId } = useParams();
  const navigate = useNavigate();

  const {
    cartItems,
    updateCartItem,
    removeFromCart,
    stickers_list,
    food_list,
    settings,
    url,
    clearBuyNow,
    isFreeDelivery,
    splitCart
  } = useContext(StoreContext);

  // Find targeted cart item
  const item = cartItems.find((ci) => ci.cartItemId === cartItemId);

  // Find corresponding product for sticker filtering if available
  const product = food_list.find((f) => f._id === item?.foodId || f.name === item?.name);

  // Editable form state
  const [customText, setCustomText] = useState("");
  const [selectedStickers, setSelectedStickers] = useState([]);
  const [quantity, setQuantity] = useState(1);
  const [stickerTab, setStickerTab] = useState("Mix");

  // Sync state when item loads
  useEffect(() => {
    if (item) {
      setCustomText(item.customText || "");
      setSelectedStickers(item.selectedStickers || []);
      setQuantity(item.quantity || 1);
      // Auto-detect initial tab based on selected stickers
      if (item.selectedStickers && item.selectedStickers.length > 0) {
        const hasFixed = item.selectedStickers.some((s) => s.stickerType === "Fixed");
        if (hasFixed) setStickerTab("Fixed");
      }
    }
  }, [item]);

  // If item not found (e.g. refreshed after cart was cleared)
  if (!item) {
    return (
      <div className="cart-details-page empty-fallback fade-in">
        <div className="fallback-card aura-glass">
          <div className="fallback-icon">🔍</div>
          <h2>Item Not Found</h2>
          <p>This customized item is no longer in your cart.</p>
          <div className="fallback-actions">
            <button
              type="button"
              className="btn-primary-pill"
              onClick={() => navigate("/cart")}
            >
              ← Back to Cart
            </button>
            <button
              type="button"
              className="btn-outline-pill"
              onClick={() => navigate("/")}
            >
              Browse Collection
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Filter available stickers for this product
  const availableStickers = stickers_list.filter((sticker) => {
    if (!product?.stickers || product.stickers.length === 0) return true;
    return product.stickers.includes(sticker.name) || product.stickers.includes(sticker._id);
  });

  const mixStickers = availableStickers.filter((s) => (s.stickerType || "Mix") === "Mix");
  const fixedStickers = availableStickers.filter((s) => (s.stickerType || "Mix") === "Fixed");

  // Toggle sticker selection
  const toggleSticker = (sticker) => {
    const isOut = typeof sticker.stockQuantity === "number" && sticker.stockQuantity <= 0;
    if (isOut) {
      toast.warning(`"${sticker.name}" is sold out!`);
      return;
    }

    // Matched by id: a Mix and a Fixed sticker can share a name
    const isFixed = sticker.stickerType
      ? sticker.stickerType === "Fixed"
      : fixedStickers.some((f) => sameSticker(f, sticker)) || stickerTab === "Fixed";

    const isAlreadySelected = selectedStickers.some((s) => sameSticker(s, sticker));

    if (isFixed) {
      if (isAlreadySelected) {
        setSelectedStickers([]);
      } else {
        // Fixed stickers allow only a single selection and clear any mixed stickers
        setSelectedStickers([
          { name: sticker.name, image: sticker.image, id: stickerKey(sticker), stickerType: "Fixed" },
        ]);
      }
    } else {
      // Mixed stickers: multiple stickers allowed, but automatically deselect any Fixed sticker
      if (isAlreadySelected) {
        setSelectedStickers((prev) => prev.filter((s) => !sameSticker(s, sticker)));
      } else {
        // Up to 3 Mix stickers
        if (selectedStickers.filter((s) => s.stickerType !== "Fixed").length >= MAX_MIX_STICKERS) {
          // Stays longer than other messages so there is time to read it; the id stops repeated taps stacking copies
          toast.warning(`You can choose up to ${MAX_MIX_STICKERS} Mix stickers. Remove one to pick another.`, {
            toastId: "mix-sticker-limit",
            autoClose: 7000
          });
          return;
        }
        setSelectedStickers((prev) => [
          ...prev.filter((s) => s.stickerType !== "Fixed"),
          { name: sticker.name, image: sticker.image, id: stickerKey(sticker), stickerType: "Mix" },
        ]);
      }
    }
  };

  // Written name change handler (max 7 characters, English words & numbers only)
  const handleCustomTextChange = (e) => {
    const val = e.target.value.toUpperCase();
    if (val.length <= 7 && /^[A-Z0-9 ]*$/.test(val)) {
      setCustomText(val);
    }
  };

  // Save changes and return to cart
  const handleSaveAndReturn = () => {
    updateCartItem(cartItemId, {
      price: cartItemUnitPrice(item, customText),
      customText: customText.trim(),
      selectedStickers,
      quantity,
      components: (item.components || []).map((c) => (c.type === "mug" ? { ...c, customText: customText.trim() } : c)),
    });
    navigate("/cart");
  };

  // Save changes and proceed directly to payment
  const handleSaveAndCheckout = () => {
    updateCartItem(cartItemId, {
      price: cartItemUnitPrice(item, customText),
      customText: customText.trim(),
      selectedStickers,
      quantity,
      components: (item.components || []).map((c) => (c.type === "mug" ? { ...c, customText: customText.trim() } : c)),
    });
    clearBuyNow();
    // In a mixed cart, check out the part this item belongs to
    navigate(splitCart(cartItems).isMixed ? `/order?items=${isFreeDelivery(item) ? "free" : "other"}` : "/order");
  };

  const handleRemove = () => {
    if (window.confirm(`Are you sure you want to remove "${item.name}" from your cart?`)) {
      removeFromCart(cartItemId);
      navigate("/cart");
    }
  };

  // Price follows the name as it is edited (a written name on the mug costs extra)
  const unitPrice = cartItemUnitPrice(item, customText);
  const itemSubtotal = unitPrice * quantity;
  const isMug = componentsOf(item).some((c) => c.type === "mug");
  const personalisationLines = describeComponents(item);
  const hasPersonalisation = personalisationLines.length > 0 || componentPhotos(item).length > 0;

  return (
    <div className="cart-item-details-page fade-in">
      {/* Top Breadcrumb Navigation */}
      <div className="details-nav-bar">
        <button
          type="button"
          className="btn-back-link"
          onClick={() => navigate("/cart")}
        >
          ← Back to Cart
        </button>
        <span className="details-nav-sep">/</span>
        <span className="details-nav-current">Review & Edit Item</span>
      </div>

      <div className="details-header-section">
        <h1 className="details-page-title">Review & Edit Order Details</h1>
        <p className="details-page-subtitle">
          Fine-tune your custom written name, sticker selections, and quantity before placing your order.
        </p>
      </div>

      <div className="details-content-grid">
        {/* Left Column: Live Item Preview Card */}
        <div className="details-preview-column">
          <div className="preview-sticky-card aura-glass">
            <div className="preview-media-box">
              <img
                src={getImageUrl(item.image, url, PHOTO_SIZE.card)}
                alt={item.name}
                className="preview-product-img"
              />
              {isMug && customText && (
                <div className="preview-custom-overlay">
                  <span className="preview-overlay-text">{customText}</span>
                </div>
              )}
            </div>

            <div className="preview-info-box">
              <h2 className="preview-item-title">{item.name}</h2>
              <div className="preview-pricing-line">
                <span className="preview-unit-rate">
                  {unitPrice} {settings.currency} each
                </span>
                <span className="preview-total-rate">
                  Total: <strong>{itemSubtotal} {settings.currency}</strong>
                </span>
              </div>

              {/* Delivery Meta Summary — pickup / delivery is chosen at Order & Pay now
              <div className="preview-fulfillment-tag">
                <span className="tag-icon">
                  {item.deliveryType === "Pickup" ? "🏬" : "🚚"}
                </span>
                <span className="tag-text">
                  {item.deliveryType === "Pickup" ? "Store Pickup" : `Delivery (${item.distanceKm || 0} km)`}
                </span>
              </div>
              */}
              <div className="preview-fulfillment-tag">
                <span className="tag-icon">🚚</span>
                <span className="tag-text">
                  {isFreeDelivery(item) ? "Free delivery — mark your spot on the map at Order & Pay" : "Pickup or delivery is chosen at Order & Pay"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Editable Controls */}
        <div className="details-editor-column">
          {/* Personalisation chosen in the customiser (read-only here) */}
          {hasPersonalisation && (
            <div className="editor-card aura-glass">
              <div className="editor-card-header">
                <h3 className="editor-section-title">🎁 Your Personalisation</h3>
              </div>
              <div className="personalisation-summary">
                {personalisationLines.map((line, li) => (
                  <div key={li} className="personalisation-row">
                    <strong>{line}</strong>
                  </div>
                ))}
                {chosenMugImage(item) && (
                  <div className="personalisation-row">
                    <span className="personalisation-label">☕ Your mug</span>
                    <img src={getImageUrl(chosenMugImage(item), url, PHOTO_SIZE.small)} alt="The mug you chose" className="personalisation-photo" />
                  </div>
                )}
                {componentPhotos(item).map((c) => (
                  <div key={c.type} className="personalisation-row">
                    <span className="personalisation-label">📷 Photo ({c.type})</span>
                    <img src={getImageUrl(c.uploadedImage, url, PHOTO_SIZE.small)} alt="Your photo" className="personalisation-photo" />
                  </div>
                ))}
              </div>
              <p className="editor-section-desc">
                To change these, remove this item and customise it again.
              </p>
            </div>
          )}

          {isMug && (
          <>
          {/* 1. Written Name Editor */}
          <div className="editor-card aura-glass">
            <div className="editor-card-header">
              <h3 className="editor-section-title">
                ✍️ Written Name <span className="optional-tag">{(item.components || []).length > 1 ? "(Optional)" : `(Optional, +${MUG_NAME_FEE} ${settings.currency})`}</span>
              </h3>
              <span className={`char-counter ${customText.length >= 7 ? "limit-reached" : ""}`}>
                {customText.length} / 7
              </span>
            </div>
            <p className="editor-section-desc">
              English letters, numbers & spaces only (max 7 characters).
            </p>
            <div className="editor-input-wrap">
              <input
                type="text"
                className="editor-text-input"
                placeholder="e.g. ABEBE"
                value={customText}
                onChange={handleCustomTextChange}
                maxLength={7}
              />
              {customText && (
                <button
                  type="button"
                  className="btn-clear-input"
                  onClick={() => setCustomText("")}
                  title="Clear written name"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* 2. Stickers Selection Editor (2 per row, tabs, sold-out handling) */}
          <div className="editor-card aura-glass">
            <div className="editor-card-header">
              <h3 className="editor-section-title">
                ✨ Customize Stickers
              </h3>
              <span className="selected-count-badge">
                {/* {selectedStickers.length} Selected */}
                {/* {selectedStickers.length}/{selectedStickers.some((s) => s.stickerType === "Fixed") ? 1 : MAX_MIX_STICKERS} */}
{stickerTab === "Fixed"
  ? `${selectedStickers.filter((s) => s.stickerType === "Fixed").length}/1`
  : `${selectedStickers.filter((s) => s.stickerType !== "Fixed").length}/${MAX_MIX_STICKERS}`}
              </span>
            </div>

            {/* How many can be chosen: removed, the 0/3 badge and the message on a fourth sticker already say it
            <p className="sticker-limit-note">
              {stickerTab === "Fixed" ? (
                <>📌 Only <strong>1 Fixed sticker</strong> can be selected.</>
              ) : (
                <>🎨 You can select up to <strong>{MAX_MIX_STICKERS} Mix stickers</strong>.</>
              )}
            </p>
            */}
            {/* Sticker Tabs */}
            <div className="details-sticker-tabs">
              <button
                type="button"
                className={`details-tab-btn ${stickerTab === "Mix" ? "active" : ""}`}
                onClick={() => setStickerTab("Mix")}
              >
                🎨 Mix ({mixStickers.length})
              </button>
              <button
                type="button"
                className={`details-tab-btn ${stickerTab === "Fixed" ? "active" : ""}`}
                onClick={() => setStickerTab("Fixed")}
              >
                📌 Fixed ({fixedStickers.length})
              </button>
            </div>

            {/* Scrollable Sticker Selection Grid (2 per row) */}
            <StickerScroll className="details-stickers-scroll-wrap">
              <div className="details-stickers-grid">
                {(stickerTab === "Mix" ? mixStickers : fixedStickers).length === 0 ? (
                  <p className="no-stickers-text">
                    No {stickerTab.toLowerCase()} stickers available for this product.
                  </p>
                ) : (
                  (stickerTab === "Mix" ? mixStickers : fixedStickers).map((st) => {
                    const isSelected = selectedStickers.some((s) => sameSticker(s, st));
                    const isOut = typeof st.stockQuantity === "number" && st.stockQuantity <= 0;
                    return (
                      <div
                        key={st._id}
                        className={`details-sticker-card ${isSelected ? "selected" : ""} ${isOut ? "is-out-of-stock disabled" : ""}`}
                        onClick={() => {
                          if (isOut) {
                            toast.warning(`"${st.name}" is sold out!`);
                            return;
                          }
                          toggleSticker(st);
                        }}
                        title={
                          isOut
                            ? `"${st.name}" is sold out`
                            : isSelected
                            ? `Selected: ${st.name}`
                            : `Select ${st.name}`
                        }
                        aria-disabled={isOut}
                      >
                        <div className="details-sticker-media">
                          <img
                            src={getImageUrl(st.image, url, PHOTO_SIZE.small)}
                            alt={st.name}
                            className="details-sticker-img"
                          />
                          {isOut && <span className="details-sold-out-badge">Sold Out</span>}
                          {isSelected && !isOut && (
                            <span className="details-check-icon">✓</span>
                          )}
                        </div>
                        {/* Name on the picked card: removed because it made the card grow. "Selected Stickers" below shows it.
                        {isSelected && (
                          <div className="details-sticker-name-tag">
                            <span>{st.name}</span>
                          </div>
                        )}
                        */}
                      </div>
                    );
                  })
                )}
              </div>
            </StickerScroll>

            {/* Instruction Note below stickers */}
            {/* Mix note: removed, the 0/3 badge already says it
              <div className="details-tab-note-box mix-note">
                <span className="note-icon">💡</span>
                <span className="note-text">
                  <strong>Note:</strong> Up to {MAX_MIX_STICKERS} stickers allowed
                </span>
              </div>
            */}
            {stickerTab === "Fixed" && (
              <div className="details-tab-note-box fixed-note">
                <span className="note-icon">📌</span>
                <span className="note-text">
                  <strong>Note:</strong> Single stickers only
                </span>
              </div>
            )}

            {/* Selected Stickers Summary Box (always visible) */}
            <div className="details-selected-summary">
              <div className="summary-top-bar">
                <span className="summary-title">
                  Selected Stickers ({selectedStickers.length})
                </span>
                {selectedStickers.length > 0 && (
                  <button
                    type="button"
                    className="btn-clear-all-stickers"
                    onClick={() => setSelectedStickers([])}
                  >
                    Clear All
                  </button>
                )}
              </div>

              {selectedStickers.length > 0 ? (
                <div className="summary-chips-wrap">
                  {selectedStickers.map((s, idx) => (
                    <span key={idx} className="summary-sticker-chip">
                      <span className="chip-name">{s.name}</span>
                      <button
                        type="button"
                        className="btn-remove-chip"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSticker(s);
                        }}
                        title={`Remove ${s.name}`}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="summary-empty-hint">
                  No stickers selected yet. Tap any sticker above to select.
                </p>
              )}
            </div>
          </div>

          </>
          )}

          {/* 3. Quantity Adjuster */}
          <div className="editor-card aura-glass">
            <div className="editor-card-header">
              <h3 className="editor-section-title">📦 Quantity</h3>
              <div className="qty-control-cluster">
                <button
                  type="button"
                  className="btn-circle-qty"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  title="Decrease quantity"
                >
                  −
                </button>
                <span className="qty-value-label">{quantity}</span>
                <button
                  type="button"
                  className="btn-circle-qty"
                  onClick={() => setQuantity((q) => q + 1)}
                  title="Increase quantity"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="details-actions-bar aura-glass">
            <div className="actions-total-group">
              <span className="actions-total-label">Subtotal</span>
              <strong className="actions-total-price">
                {itemSubtotal} {settings.currency}
              </strong>
            </div>

            <div className="actions-buttons-group">
              <button
                type="button"
                className="btn-save-cart"
                onClick={handleSaveAndReturn}
              >
                ✓ Save & Return to Cart
              </button>
              <button
                type="button"
                className="btn-proceed-checkout"
                onClick={handleSaveAndCheckout}
              >
                Proceed to Checkout →
              </button>
              <button
                type="button"
                className="btn-remove-item-danger"
                onClick={handleRemove}
                title="Remove this item from your cart"
              >
                Remove Item
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CartItemDetails;

