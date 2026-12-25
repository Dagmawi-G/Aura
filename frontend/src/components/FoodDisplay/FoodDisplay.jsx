import React, { useContext, useState, useRef, useEffect } from "react";
import "./FoodDisplay.css";
import { StoreContext } from "../../context/StoreContext";
import FoodItem from "../FoodItem/FoodItem";
import CustomizeModal from "../CustomizeModal/CustomizeModal";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { isSoldOut } from "../../utils/itemTypes";
import { trackViewItem } from "../../utils/analytics";

const FoodDisplay = () => {
  const { food_list, settings, buyNowItem, clearBuyNow } = useContext(StoreContext);
  const [searchQuery, setSearchQuery] = useState("");
  // The item being customised is in the address (/?item=...), so the phone's Back button closes the window
  // and "Back" at checkout can return to it
  // const [modalProduct, setModalProduct] = useState(null);
  // const [isModalOpen, setIsModalOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const itemId = searchParams.get("item");
  const found = itemId ? food_list.find((f) => f._id === itemId) : null;
  const modalProduct = found && !isSoldOut(found) ? found : null;
  const [activeIndex, setActiveIndex] = useState(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= 768
  );
  const trackRef = useRef(null);

  const handleOpenCustomize = (product) => {
    clearBuyNow(); // start fresh, not with what was chosen for an earlier checkout
    trackViewItem(product, settings.currency);
    setSearchParams({ item: product._id }, { state: { openedHere: true } });
  };

  const handleCloseCustomize = () => {
    if (location.state?.openedHere) navigate(-1);
    else setSearchParams({}, { replace: true }); // opened from a link or after a refresh
  };

  // The item is gone or sold out: just show the collection
  useEffect(() => {
    if (itemId && food_list.length > 0 && !modalProduct) setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, food_list]);

  const filteredList = food_list.filter((item) => {
    return (
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()))
    );
  });

  const updateScrollButtons = () => {
    if (trackRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = trackRef.current;
      setCanScrollLeft(scrollLeft > 10);
      setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 10);
    }
  };

  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 768);
      updateScrollButtons();
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Reset scroll and index when search query or list changes
  useEffect(() => {
    setActiveIndex(0);
    if (trackRef.current) {
      trackRef.current.scrollLeft = 0;
    }
    setTimeout(updateScrollButtons, 100);
  }, [searchQuery, filteredList.length]);

  // Get scroll step (card width + gap) for smooth peek scrolling
  const getCardStep = () => {
    if (!trackRef.current) return 320;
    const card = trackRef.current.querySelector(".client-product-card");
    if (!card) return trackRef.current.clientWidth;
    const style = window.getComputedStyle(trackRef.current);
    const gap = parseFloat(style.gap) || 18;
    return card.clientWidth + gap;
  };

  // Track active collection card on horizontal scroll
  const handleScroll = () => {
    if (trackRef.current) {
      const { scrollLeft } = trackRef.current;
      const step = getCardStep();
      if (step > 0) {
        const index = Math.round(scrollLeft / step);
        setActiveIndex(Math.min(Math.max(0, index), filteredList.length - 1));
      }
      updateScrollButtons();
    }
  };

  const scrollPrev = () => {
    if (trackRef.current) {
      const step = getCardStep();
      trackRef.current.scrollBy({ left: -step, behavior: "smooth" });
    }
  };

  const scrollNext = () => {
    if (trackRef.current) {
      const step = getCardStep();
      trackRef.current.scrollBy({ left: step, behavior: "smooth" });
    }
  };

  const scrollToIndex = (idx) => {
    if (trackRef.current) {
      const step = getCardStep();
      trackRef.current.scrollTo({ left: idx * step, behavior: "smooth" });
      setActiveIndex(idx);
    }
  };

    return (
      <section className="catalog-section" id="collection">
        {/* Hero / Showcase Header */}
        <div className="collection-hero-wrap">
          <div className="collection-hero-text">
            <h1 className="collection-main-heading">Crafted for Your Unique Identity</h1>
            <p className="collection-subheading">
              Select an item, add customization, and order with Ethiopian bank or Telebirr transfer.
            </p>
          </div>

          {/* Search Bar */}
          <div className="catalog-search-bar">
            <svg className="search-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Search here"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="catalog-search-input"
            />
            {searchQuery && (
              <button className="clear-search-btn" onClick={() => setSearchQuery("")}>✕</button>
            )}
          </div>
        </div>

        {/* Horizontal Collection Cards Carousel */}
        {filteredList.length === 0 ? (
          <div className="empty-collection-box aura-glass">
            <div className="empty-box-icon">🎨</div>
            <h3>No Items Found</h3>
            <p>No customizable products match your criteria.</p>
          </div>
        ) : (
          <div className="collection-carousel-container">
            {/* Header navigation bar with item counter and navigation arrows —
                turned off: the items are now a vertical grid, so there is nothing to scroll sideways */}
            {false && filteredList.length > 1 && (
              <div className="collection-carousel-header">
                <span className="collection-counter-badge">
                  <span className="counter-dot">●</span>{" "}
                  {filteredList.length > 1
                    ? `Items ${activeIndex + 1}–${Math.min(activeIndex + 2, filteredList.length)} of ${filteredList.length}`
                    : `Item ${activeIndex + 1} of ${filteredList.length}`}
                </span>
                <div className="collection-carousel-arrows">
                  <button
                    type="button"
                    className="carousel-arrow-btn"
                    onClick={scrollPrev}
                    disabled={!canScrollLeft}
                    aria-label="Previous collection item"
                    title="Previous item"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    className="carousel-arrow-btn"
                    onClick={scrollNext}
                    disabled={!canScrollRight}
                    aria-label="Next collection item"
                    title="Next item"
                  >
                    →
                  </button>
                </div>
              </div>
            )}

            {/* Horizontal scrollable track with peek on next card */}
            <div
              className={`products-horizontal-track products-grid ${
                filteredList.length > 2 ? "has-peek" : "single-item"
              }`}
              ref={trackRef}
              onScroll={handleScroll}
            >
              {filteredList.map((product) => (
                <FoodItem
                  key={product._id}
                  product={product}
                  currency={settings.currency}
                  onCustomize={() => handleOpenCustomize(product)}
                />
              ))}
            </div>

            {/* Pagination dots below cards — turned off with the sideways scrolling */}
            {false && filteredList.length > 1 && (
              <div className="collection-pagination-dots">
                {filteredList.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`collection-dot ${idx === activeIndex ? "active" : ""}`}
                    onClick={() => scrollToIndex(idx)}
                    aria-label={`Go to item ${idx + 1}`}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Customization Modal */}
        {modalProduct && (
          <CustomizeModal
            key={modalProduct._id}
            product={modalProduct}
            isOpen
            onClose={handleCloseCustomize}
            // Coming back from checkout: show what was chosen
            initialItem={buyNowItem?.foodId === modalProduct._id ? buyNowItem : null}
          />
        )}
      </section>
    );
  };

  export default FoodDisplay;
