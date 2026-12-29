import React, { useContext } from "react";
import "./FoodItem.css";
import { StoreContext, PHOTO_SIZE } from "../../context/StoreContext";
import { componentsOf, componentInfo, isSoldOut } from "../../utils/itemTypes";

const FoodItem = ({ product, currency = "ETB", onCustomize }) => {
  const { url, getImageUrl } = useContext(StoreContext);

  const contents = componentsOf(product);
  const imageSrc = getImageUrl(product.image, url, PHOTO_SIZE.card);

  // A sold-out item is shown with a tag but cannot be opened or ordered
  const soldOut = isSoldOut(product); // marked by the admin, or a gift in the package ran out
  const open = soldOut ? undefined : onCustomize;

  return (
    <div className={`client-product-card aura-glass ${soldOut ? "is-sold-out" : ""}`}>
      <div className="product-media-wrap" onClick={open}>
        {soldOut && <span className="sold-out-tag">Sold Out</span>}
        {/* A package (several gifts together), not a single item */}
        {contents.length > 1 && <span className="package-tag">🎁 Package</span>}
        {/* No store pickup: delivery is free */}
        {product.noPickup && <span className="free-delivery-tag on-photo">🚚 Free Delivery</span>}
        <img
          loading="lazy"
          src={imageSrc}
          alt={product.name}
          className="client-product-img"
          onError={(e) => {
            // First try the original photo, then a stand-in
            const img = e.target;
            const tries = Number(img.dataset.tries || 0);
            const original = getImageUrl(product.image, url);
            img.dataset.tries = tries + 1;
            if (tries === 0 && original !== imageSrc) img.src = original;
            else if (tries < 2) img.src = "https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=500&auto=format&fit=crop&q=60";
          }}
        />
        <div className="customize-overlay">
          <span className="overlay-text">✨ Customize Item</span>
        </div>
      </div>

      <div className="product-info-wrap">
        <div className="title-price-row">
          <h3 className="client-product-title" onClick={open}>{product.name}</h3>
          <span className="client-product-price">
            {product.price} <span className="curr">{currency}</span>
          </span>
        </div>

        {/* What's inside the gift package */}
        {contents.length > 1 && (
          <div className="package-contents-row">
            <span className="package-contents-label">🎁 Includes:</span>
            {contents.map((c) => (
              <span key={c.type} className="package-contents-chip">
                {componentInfo(c).icon} {componentInfo(c).label}
              </span>
            ))}
          </div>
        )}

        {/* Description only when the admin wrote one; otherwise nothing is shown.
        {product.description ? (
          <p className="client-product-desc">{product.description}</p>
        ) : (
          <p className="client-product-desc muted">Custom lettering and sticker options available</p>
        )}
        */}
        {product.description?.trim() && <p className="client-product-desc">{product.description}</p>}

        {/* "N Stickers Available" badge: removed from the card (kept for reference)
        {product.stickers && product.stickers.length > 0 && (
          <div className="stickers-indicator">
            <span className="stickers-icon">✨</span>
            <span>{product.stickers.length} Stickers Available</span>
          </div>
        )}
        */}

        <button
          type="button"
          className="btn-customize-trigger"
          onClick={open}
          disabled={soldOut}
        >
          {soldOut ? (
            <span>Sold Out</span>
          ) : (
            <>
              <span>Customize & Order</span>
              <span className="btn-arrow">→</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default FoodItem;
