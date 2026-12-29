import React from "react";
import ReactDOM from "react-dom";
import { getImageUrl, PHOTO_SIZE } from "../../context/StoreContext";
import { componentInfo, formatInitials, swatchColor, MUG_NAME_FEE, mugNameFee } from "../../utils/itemTypes";

/**
 * Review screen shown before the customer goes to Order & Pay:
 * every gift in the package with what they chose, and the price.
 * Props:
 *   item        — the cart item about to be added (name, image, basePrice, price, components, ...)
 *   giftPhotos  — { mug: image, mirror: image } photos the admin set for the package
 *   freeDelivery — no store pickup: delivered free to a spot on the map
 *   url, currency
 *   onEdit      — back to customising
 *   onConfirm   — add to cart and go to Order & Pay
 */
const OrderPreview = ({ item, giftPhotos = {}, freeDelivery = false, url, currency, onEdit, onConfirm }) => {
  // Everything that adds to the price: chosen options and optional extras
  const extras = (item.components || [])
    .flatMap((c) => [c.selectedOption, ...(c.selectedExtras || [])].map((o) => ({ ...o, key: `${c.type}-${o?.id}` })))
    .filter((o) => Number(o.extraPrice) > 0);

  // Drawn over the whole screen (not inside the customise window), so it is never squeezed
  return ReactDOM.createPortal(
    <div
      className="order-preview-overlay"
      onClick={(e) => {
        e.stopPropagation();
        onEdit();
      }}
    >
      <div className="order-preview-card fade-in" onClick={(e) => e.stopPropagation()}>
        <div className="order-preview-header">
          <h3>👀 Preview Your Order</h3>
          <p>Please check everything before you pay.</p>
        </div>

        <div className="order-preview-body">
          <div className="order-preview-product">
            <img src={getImageUrl(item.image, url, PHOTO_SIZE.small)} alt={item.name} />
            <div>
              <strong>{item.name}</strong>
              <span>Quantity: {item.quantity}</span>
            </div>
          </div>

          {(item.components || []).map((comp) => {
            const info = componentInfo(comp);
            const opt = comp.selectedOption;
            const photo = opt?.image || giftPhotos[comp.type] || "";
            const stickers = comp.type === "mug" ? item.selectedStickers || [] : [];
            return (
              <div key={comp.type} className="order-preview-gift">
                {photo ? (
                  <img className="order-preview-gift-img" src={getImageUrl(photo, url, PHOTO_SIZE.small)} alt={info.label} />
                ) : (
                  <span className="order-preview-gift-icon">{info.icon}</span>
                )}
                <div className="order-preview-gift-info">
                  <strong>
                    {info.icon} {info.label}
                  </strong>

                  {opt?.kind === "mug" && <span>☕ {opt.name}</span>}
                  {opt?.kind === "photo" && <span>{info.icon} {opt.name}</span>}
                  {comp.type !== "mug" && comp.customText && <span>✍️ "{comp.customText}"</span>}
                  {(comp.selectedExtras || []).map((e) => (
                    <span key={e.id}>➕ {e.name}</span>
                  ))}
                  {opt?.kind === "mirror" && <span>🪞 {opt.name}</span>}
                  {comp.type === "mug" && (
                    <>
                      <span>✍️ Name: {comp.customText ? `"${comp.customText}"` : "None"}</span>
                      {stickers.length > 0 ? (
                        <span className="order-preview-stickers">
                          ✨ Stickers:
                          {stickers.map((s) => (
                            <img key={s.name} src={getImageUrl(s.image, url, PHOTO_SIZE.small)} alt={s.name} title={s.name} />
                          ))}
                        </span>
                      ) : (
                        <span>✨ Stickers: None</span>
                      )}
                    </>
                  )}

                  {comp.initials && <span>🔤 Initials: {formatInitials(comp)}</span>}
                  {comp.memorableDate && <span>💞 Date: {comp.memorableDate}</span>}

                  {opt?.kind === "color" && (
                    <span className="order-preview-color">
                      🎨 Colour:
                      <i style={{ background: swatchColor(opt) }} />
                      {opt.name}
                    </span>
                  )}
                  {opt?.kind === "candle" && <span>🕯️ {opt.name}</span>}
                  {opt?.kind === "chocolate" && <span>🍫 {opt.name}</span>}
                  {comp.type === "wineglass" && <span>🍷 Wine: {opt?.name || "No wine"}</span>}
                </div>
              </div>
            );
          })}

          <div className="order-preview-prices">
            <div>
              <span>Package price</span>
              <span>
                {item.basePrice} {currency}
              </span>
            </div>
            {mugNameFee(item.customText, (item.components || []).length > 1) > 0 && (
              <div>
                <span>+ Written name on the mug</span>
                <span>
                  {MUG_NAME_FEE} {currency}
                </span>
              </div>
            )}
            {extras.map((c) => (
              <div key={c.key}>
                <span>+ {c.name}</span>
                <span>
                  {c.extraPrice} {currency}
                </span>
              </div>
            ))}
            <div className="order-preview-total">
              <span>Item total</span>
              <span>
                {item.price * item.quantity} {currency}
              </span>
            </div>
            <p className="order-preview-note">
              {freeDelivery
                ? "🚚 Delivery is free. Mark your spot on the map and pay the prepayment (ቀብድ) on the next page."
                : "🚚 Pickup or delivery and the prepayment (ቀብድ) are chosen on the next page."}
            </p>
          </div>
        </div>

        <div className="order-preview-actions">
          <button type="button" className="btn-add-cart" onClick={onEdit}>
            ✏️ Edit
          </button>
          <button type="button" className="btn-proceed-checkout" onClick={onConfirm}>
            {/* Looks Good — Order & Pay → */}
            Order & Pay →
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default OrderPreview;
