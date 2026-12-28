import React, { useContext, useState, useEffect, useRef, useMemo } from "react";
import "./PlaceOrder.css";
import { StoreContext } from "../../context/StoreContext";
import axios from "axios";
import { toast } from "react-toastify";
import { useNavigate, Link, useLocation, useSearchParams } from "react-router-dom";
import BankLogo, { getPaymentProviderInfo } from "../../components/BankLogos/BankLogos";
import { searchAddisPlaces } from "../../utils/geocoding";
import { sanitizePhoneInput, isValidEthiopianPhone } from "../../utils/phone";
import { getAvailableDates, getDeliveryDays, shortDeliveryDays, deliveryDayNames, describeDate, formatDateLong } from "../../utils/schedule";
import { describeComponents } from "../../utils/itemTypes";
import PhotoUpload from "../../components/CustomizeModal/PhotoUpload";
import DeliveryMap from "../../components/DeliveryMap/DeliveryMap";
import { trackBeginCheckout, trackPaymentProof, trackPurchase } from "../../utils/analytics";

// Short personalisation summary of a cart / order item, one part per gift in the package
const personalisationSummary = (item) => describeComponents(item).join(" | ");

// What to type in the payment reference field for each kind of account
const referenceHintFor = (provider = "") => {
  if (/telebirr/i.test(provider)) {
    return {
      placeholder: "e.g. CHQ0FJ403O",
      hint: "Shown on your screenshot and in your Telebirr SMS. Checked instantly with Telebirr."
    };
  }
  if (/\bcbe\b|commercial bank/i.test(provider)) {
    return {
      placeholder: "e.g. https://mbreciept.cbe.com.et/... or FT24123ABC12",
      hint: "The FT reference on your screenshot, or the receipt link from your CBE SMS. Checked instantly with CBE."
    };
  }
  return {
    placeholder: "e.g. transaction / reference number",
    hint: "The reference shown on your screenshot. The store checks it in its bank app and confirms shortly."
  };
};

const PlaceOrder = () => {
  const navigate = useNavigate();
  const {
    url,
    cartItems: cartItemsInCart,
    buyNowItem,
    clearBuyNow,
    checkoutDraft,
    cartDeliveryInfo,
    clearCart,
    isFreeDelivery,
    splitCart,
    removeOrderedItems,
    getCartSubtotal,
    getCartDeliveryFee,
    getTotalCartAmount,
    getTotalItemCount,
    computePrepayment,
    stockProblem,
    fetchFoodList,
    getDeliveryLocations,
    settings,
    fetchSettings
  } = useContext(StoreContext);

  // Order & Pay from the customise window checks out just that item (it is not in the cart);
  // otherwise the whole cart is checked out.
  // const cartItems = useMemo(() => (buyNowItem ? [buyNowItem] : cartItemsInCart), [buyNowItem, cartItemsInCart]);
  // A cart with both free delivery packages and other items is ordered in two parts, chosen on the cart page (?items=free / other)
  const [searchParams] = useSearchParams();
  const cartPart = searchParams.get("items");
  const { free: freeItems, other: otherItems, isMixed } = splitCart(cartItemsInCart);
  const freeIds = freeItems.map((item) => item.cartItemId).join();
  const cartItems = useMemo(() => {
    if (buyNowItem) return [buyNowItem];
    if (!isMixed) return cartItemsInCart;
    return cartPart === "other" ? otherItems : freeItems;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buyNowItem, cartItemsInCart, isMixed, cartPart, freeIds]);
  // Packages without store pickup: delivered free to a spot the customer marks on the map
  const freeDelivery = cartItems.length > 0 && cartItems.every(isFreeDelivery);

  // What was already filled in, when the customer went back to change the item and returned
  const draft = checkoutDraft.current;

  // Pickup or delivery, chosen here for the whole order
  const [chosenDeliveryType, setDeliveryType] = useState(draft.chosenDeliveryType || "");
  const deliveryType = freeDelivery ? "Delivery" : chosenDeliveryType;
  const [deliveryLocationId, setDeliveryLocationId] = useState(draft.deliveryLocationId || "");
  const deliveryLocations = getDeliveryLocations();
  const selectedLocation = deliveryLocations.find((loc) => String(loc._id) === deliveryLocationId) || null;
  const deliveryDays = getDeliveryDays(settings); // chosen by the admin
  const availableDates = getAvailableDates(deliveryType, deliveryDays);

  // Customer Information
  const [customerName, setCustomerName] = useState(draft.customerName || "");
  const [customerPhone, setCustomerPhone] = useState(draft.customerPhone || "");
  const [customerSecondaryPhone, setCustomerSecondaryPhone] = useState(draft.customerSecondaryPhone || "");
  const [chosenDate, setDeliveryDate] = useState(draft.deliveryDate || "");
  // A date kept from before only counts while it is one of the dates offered
  const deliveryDate = availableDates.includes(chosenDate) ? chosenDate : "";
  // The spot marked on the map and its name (free delivery)
  const [deliveryAddress, setDeliveryAddress] = useState(draft.deliveryAddress || "");
  const [customerCoordinates, setCustomerCoordinates] = useState(draft.customerCoordinates || null);
  const [addressSuggestions, setAddressSuggestions] = useState([]);
  const [showAddressSuggestions, setShowAddressSuggestions] = useState(false);
  const addressSearchRef = useRef(null);
  const addressTimeoutRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (addressSearchRef.current && !addressSearchRef.current.contains(e.target)) {
        setShowAddressSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleAddressChange = (val) => {
    setDeliveryAddress(val);
    if (addressTimeoutRef.current) clearTimeout(addressTimeoutRef.current);

    if (!val || val.trim().length < 2) {
      setAddressSuggestions([]);
      setShowAddressSuggestions(false);
      return;
    }

    addressTimeoutRef.current = setTimeout(async () => {
      try {
        const matches = await searchAddisPlaces(val);
        setAddressSuggestions(matches);
        setShowAddressSuggestions(matches.length > 0);
      } catch (e) { }
    }, 250);
  };

  const [notes, setNotes] = useState(draft.notes || "");
  // Same-day urgent orders are switched off (the earliest pickup is tomorrow); kept for the commented-out UI
  const [isUrgent, setIsUrgent] = useState(false);

  // Payment Selection & Transaction Reference
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState(draft.selectedPaymentMethod || "");
  const [selectedPaymentAccount, setSelectedPaymentAccount] = useState(draft.selectedPaymentAccount || "");
  const [paymentReference, setPaymentReference] = useState("");
  // Proof of payment: the screenshot plus the transaction number shown on it (both required)
  // const [proofMode, setProofMode] = useState("screenshot");
  const proofMode = "both";
  // Name on the account that paid, when someone else paid (optional)
  const [payerName, setPayerName] = useState(draft.payerName || "");
  const [paymentProof, setPaymentProof] = useState(draft.paymentProof || "");
  const [uploadingProof, setUploadingProof] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [copiedRef, setCopiedRef] = useState(false);

  // State after successful submission
  const [submittedOrder, setSubmittedOrder] = useState(null);
  const [submittedPaymentStatus, setSubmittedPaymentStatus] = useState("");
  const [leftInCart, setLeftInCart] = useState(0); // the other part of the cart, still to be ordered
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    checkoutDraft.current = submittedOrder
      ? leftInCart > 0
        ? { customerName, customerPhone, customerSecondaryPhone } // for the second order
        : {}
      : {
          chosenDeliveryType, deliveryLocationId, customerName, customerPhone, customerSecondaryPhone, deliveryDate,
          deliveryAddress, customerCoordinates, notes, selectedPaymentMethod, selectedPaymentAccount, payerName, paymentProof
        };
  });

  // A mixed cart opened without choosing a part first (e.g. an old link): choose it on the cart page
  const mustChoosePart = !buyNowItem && !submittedOrder && isMixed && cartPart !== "free" && cartPart !== "other";
  useEffect(() => {
    if (mustChoosePart) navigate("/cart", { replace: true });
  }, [mustChoosePart, navigate]);

  // Count that checkout was opened
  useEffect(() => {
    trackBeginCheckout(cartItems, settings.currency);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleProofChange = (proof) => {
    setPaymentProof(proof);
    if (proof && !paymentProof) trackPaymentProof(cartItems, settings.currency, selectedPaymentMethod);
  };

  // Back to the customise window with everything still chosen, or to the cart when the cart is checked out
  const location = useLocation();
  const handleBack = () => {
    if (!buyNowItem) navigate("/cart");
    else if (location.state?.fromItem) navigate(-1);
    else navigate(`/?item=${buyNowItem.foodId}`, { replace: true });
  };

  // const subtotal = getCartSubtotal();
  const subtotal = cartItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  // const deliveryFee = getCartDeliveryFee();
  const deliveryFee = deliveryType === "Delivery" && !freeDelivery ? Number(selectedLocation?.price) || 0 : 0;
  const configuredUrgentFee = settings.urgentFee !== undefined ? settings.urgentFee : 100;
  const urgentFee = isUrgent ? configuredUrgentFee : 0;
  const total = subtotal + deliveryFee + urgentFee;
  // const totalItemCount = getTotalItemCount ? getTotalItemCount() : cartItems.reduce((s, i) => s + i.quantity, 0);
  const totalItemCount = cartItems.reduce((s, i) => s + i.quantity, 0);

  // Helper to format local date as YYYY-MM-DD
  const getTodayStr = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  // Helper to check if a date string matches today (local or UTC)
  const isTodayDate = (dateStr) => {
    if (!dateStr) return false;
    const localToday = getTodayStr();
    const utcToday = new Date().toISOString().split("T")[0];
    return dateStr === localToday || dateStr === utcToday;
  };

  // When customer changes the pickup/delivery date
  const handleDateChange = (val) => {
    setDeliveryDate(val);
    if (!val) {
      if (isUrgent) {
        setIsUrgent(false);
      }
      return;
    }

    if (isTodayDate(val)) {
      if (!isUrgent) {
        setIsUrgent(true);
        const orderLabel = deliveryType === "Pickup" ? "pickup" : "delivery";
        toast.info(
          `⚡ Today's ${orderLabel} automatically marked as Urgent (+${configuredUrgentFee} ${settings.currency})`
        );
      }
    } else {
      if (isUrgent) {
        setIsUrgent(false);
      }
    }
  };

  // When toggling urgent order, auto-set date to today, or empty on uncheck
  const handleUrgentToggle = (checked) => {
    setIsUrgent(checked);
    if (checked) {
      const todayStr = getTodayStr();
      setDeliveryDate(todayStr);
      const orderLabel = deliveryType === "Pickup" ? "pickup" : "delivery";
      toast.info(`⚡ Urgent Same-Day Order enabled for today's ${orderLabel} (+${configuredUrgentFee} ${settings.currency})`);
    } else {
      setDeliveryDate("");
      toast.info("Urgent order unchecked. Please select a future date for standard order.");
    }
  };


  // Fixed required prepayment deposit (automatically calculated and fixed, capped at total)
  const prepaymentAmount = Math.min(
    total,
    computePrepayment
      ? computePrepayment(cartItems)
      : (settings.prepaymentPerItem ?? 500) * totalItemCount
  );
  const remainingBalance = Math.max(0, total - prepaymentAmount);

  // Determine delivery type from cart (map delivery; now chosen on this page)
  // const deliveryType = cartDeliveryInfo?.deliveryType || (cartItems.some((i) => i.deliveryType === "Delivery") ? "Delivery" : "Pickup");

  const handleChooseDeliveryType = (type) => {
    setDeliveryType(type);
    // Keep the chosen date only if it is still allowed for the new choice
    if (deliveryDate && !getAvailableDates(type, deliveryDays).includes(deliveryDate)) {
      setDeliveryDate("");
    }
  };

  /* Pre-fill location and coordinates from the map delivery flow (no longer used)
  useEffect(() => {
    if (cartDeliveryInfo?.customerLocation && cartDeliveryInfo.customerLocation !== "Store Pickup") {
      setDeliveryAddress(cartDeliveryInfo.customerLocation);
    } else if (cartItems.length > 0) {
      const itemWithLoc = cartItems.find((i) => i.customerLocation && i.customerLocation !== "Store Pickup");
      if (itemWithLoc) {
        setDeliveryAddress(itemWithLoc.customerLocation);
      }
    }

    if (cartDeliveryInfo?.customerCoordinates) {
      setCustomerCoordinates(cartDeliveryInfo.customerCoordinates);
    } else if (cartItems.length > 0) {
      const itemWithCoords = cartItems.find((i) => i.customerCoordinates && (i.customerCoordinates.lat || i.customerCoordinates.lng));
      if (itemWithCoords) {
        setCustomerCoordinates(itemWithCoords.customerCoordinates);
      }
    }
  }, [cartDeliveryInfo, cartItems]);
  */

  // Set default payment method once settings load
  useEffect(() => {
    if (settings.paymentMethods && settings.paymentMethods.length > 0 && !selectedPaymentMethod) {
      const firstActive = settings.paymentMethods.find((pm) => pm.active) || settings.paymentMethods[0];
      setSelectedPaymentMethod(firstActive.provider);
      setSelectedPaymentAccount(firstActive.accountNumber);
    }
  }, [settings]);

  // 1-Click Copy Handlers
  const handleCopyAccount = (accountNumber, id) => {
    navigator.clipboard.writeText(accountNumber);
    setCopiedId(id);
    toast.success(`Copied Account Number "${accountNumber}" to clipboard!`);
    setTimeout(() => {
      setCopiedId(null);
    }, 2500);
  };

  const handleCopyOrderRef = (ref) => {
    navigator.clipboard.writeText(ref);
    setCopiedRef(true);
    toast.success(`Order ID "${ref}" copied!`);
    setTimeout(() => setCopiedRef(false), 2500);
  };

  // What stops the order, shown next to the Submit button (and as a pop-up), with the page scrolled to the field
  const [formError, setFormError] = useState("");
  const failOrder = (message, fieldId) => {
    toast.error(message);
    setFormError(message);
    const el = fieldId && document.getElementById(fieldId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      if (typeof el.focus === "function" && /^(INPUT|TEXTAREA)$/.test(el.tagName)) el.focus({ preventScroll: true });
    }
  };

  // Check the stock and the delivery days when checkout opens, before the customer pays
  useEffect(() => {
    fetchFoodList();
    fetchSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const stockMessage = stockProblem(cartItems);

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    setFormError("");

    // if (!customerName.trim() || !customerPhone.trim()) {
    //   toast.error("Please provide your name and phone number");
    //   return;
    // }
    if (cartItems.length === 0) {
      return failOrder("Your cart is empty. Please add an item first.");
    }
    if (stockMessage) {
      return failOrder(stockMessage, "co-stock");
    }
    if (!customerName.trim()) {
      return failOrder("Please enter your name.", "co-name");
    }
    if (!customerPhone.trim()) {
      return failOrder("Please enter your phone number.", "co-phone");
    }

    if (!isValidEthiopianPhone(customerPhone)) {
      const digits = customerPhone.replace(/\D/g, "").length;
      return failOrder(
        `Your phone number looks incomplete (${digits} digits). Please enter it like 0911223344 or +251911223344.`,
        "co-phone"
      );
    }

    if (customerSecondaryPhone.trim() && !isValidEthiopianPhone(customerSecondaryPhone)) {
      return failOrder("The additional phone number looks incomplete. Please fix it or leave it empty.", "co-phone2");
    }

    if (!deliveryType) {
      return failOrder("Please choose Store Pickup or Delivery.", "co-fulfillment");
    }

    if (freeDelivery && !customerCoordinates) {
      return failOrder("Please mark your delivery spot on the map.", "co-map");
    }

    if (deliveryType === "Delivery" && !freeDelivery && !selectedLocation) {
      return failOrder("Please choose your delivery location.", "co-location");
    }

    if (!deliveryDate) {
      return failOrder(`Please choose your ${deliveryType === "Pickup" ? "pickup" : "delivery"} date.`, "co-date");
    }

    if (!selectedPaymentMethod) {
      return failOrder("Please choose the account you paid to.", "co-payment-method");
    }

    // if (deliveryType === "Delivery" && !deliveryAddress.trim()) {
    //   toast.error("Please provide your delivery address or area");
    //   return;
    // }

    if (uploadingProof) {
      return failOrder("Please wait for your screenshot to finish uploading.", "co-proof");
    }
    if (!paymentProof) {
      return failOrder("Please upload a screenshot of your payment.", "co-proof");
    }
    // The transaction number is no longer asked for
    // if (!paymentReference.trim()) {
    //   toast.error("Please enter the transaction number shown on your payment screenshot");
    //   return;
    // }
    if (!payerName.trim()) {
      return failOrder("Please enter the payer's name (the name on the account that paid).", "co-payer");
    }

    setSubmitting(true);
    try {
      // const coords = customerCoordinates || cartDeliveryInfo?.customerCoordinates || cartItems[0]?.customerCoordinates || null;
      const res = await axios.post(`${url}/api/order/submit`, {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        secondaryPhone: customerSecondaryPhone.trim(),
        customerEmail: "",
        deliveryType,
        deliveryDate,
        deliveryLocationId: deliveryType === "Delivery" && !freeDelivery ? deliveryLocationId : "",
        // deliveryAddress: deliveryType === "Delivery" ? deliveryAddress.trim() : "",
        deliveryAddress: freeDelivery ? deliveryAddress.trim() : "",
        customerCoordinates: freeDelivery ? customerCoordinates : undefined,
        // customerCoordinates: coords && coords.lat && coords.lng ? coords : undefined,
        // distanceKm: cartDeliveryInfo?.distanceKm || cartItems[0]?.distanceKm || 0,
        // isUrgent,
        paymentMethod: selectedPaymentMethod,
        paymentAccount: selectedPaymentAccount,
        paymentReference: paymentReference.trim(),
        paymentProof: paymentProof,
        payerName: payerName.trim(),
        notes: notes.trim(),
        items: cartItems
      });
      if (res.data.success) {
        setSubmittedOrder(res.data.order);
        setSubmittedPaymentStatus(res.data.paymentStatus || "");
        trackPurchase(cartItems, settings.currency, deliveryFee, selectedPaymentMethod);
        if (res.data.order?.orderNumber) {
          localStorage.setItem("aura_last_order", res.data.order.orderNumber);
        }
        // A buy-now order leaves the cart untouched
        if (buyNowItem) clearBuyNow();
        else if (isMixed) {
          setLeftInCart(cartItemsInCart.length - cartItems.length);
          removeOrderedItems(cartItems);
        } else clearCart();
        toast.success(res.data.message || "Order placed successfully!");
        fetchFoodList(); // the stock went down
      } else {
        failOrder(res.data.message || "Your order could not be submitted. Please try again.");
      }
    } catch (err) {
      console.error(err);
      // toast.error(err.response?.data?.message || "Error submitting order");
      if (err.response) fetchSettings(); // the store may have changed its delivery days or places since the page opened
      failOrder(
        err.response?.data?.message ||
          (err.response
            ? "Your order could not be submitted. Please try again."
            : "Could not reach the store. Please check your internet connection and try again.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  // If order was successfully placed, render Order Confirmation
  if (submittedOrder) {
    const isSubmittedUrgent = submittedOrder.isUrgent;
    const storeContactPhone = settings.storePhone || "+251 911 223 344";

    return (
      <div className="order-success-view aura-glass fade-in">
        <div className="success-badge-icon">🎉</div>
        <h1 className="success-main-title">Order Submitted Successfully!</h1>
        <p className="success-subtitle">
          {submittedPaymentStatus === "verified"
            ? "✅ Your payment has been confirmed, and your order is going into custom printing."
            : "Your payment proof has been received. The store will confirm it shortly and start custom printing."}
        </p>

        {/* Urgent Call-To-Action Banner */}
        {isSubmittedUrgent && (
          <div className="urgent-receipt-banner">
            <div className="urgent-badge-pill">⚡ URGENT SAME-DAY ORDER</div>
            <h3 className="urgent-alert-title">🚨 Call Seller to Fast-Track Your Order!</h3>
            <p className="urgent-alert-text">
              Because you requested an <strong>Urgent Same-Day Order</strong>, please call the seller immediately with Order ID <strong>#{submittedOrder.orderNumber}</strong> so production and dispatch start without delay!
            </p>
            <a href={`tel:${storeContactPhone.replace(/\s+/g, '')}`} className="btn-call-seller-urgent">
              📞 Call Seller Now ({storeContactPhone})
            </a>
          </div>
        )}

        <div className="order-receipt-card">
          <div className="receipt-header">
            <span className="receipt-label">Order Reference</span>
            <div className="receipt-order-id-wrap">
              <strong className="receipt-order-id">{submittedOrder.orderNumber}</strong>
              {isSubmittedUrgent && <span className="urgent-tag-small">⚡ Urgent</span>}
              <button
                type="button"
                className="btn-copy-receipt-ref"
                onClick={() => handleCopyOrderRef(submittedOrder.orderNumber)}
              >
                {copiedRef ? "✓ Copied" : "📋 Copy"}
              </button>
            </div>
          </div>

          <div className="receipt-meta-grid">
            <div className="receipt-meta-item">
              <span className="meta-label">Order Buyer's Name</span>
              <strong className="meta-val">{submittedOrder.customerName}</strong>
            </div>
            <div className="receipt-meta-item">
              <span className="meta-label">Primary Phone</span>
              <strong className="meta-val">{submittedOrder.customerPhone}</strong>
            </div>
            {submittedOrder.secondaryPhone && (
              <div className="receipt-meta-item">
                <span className="meta-label">Additional Phone</span>
                <strong className="meta-val">{submittedOrder.secondaryPhone}</strong>
              </div>
            )}
            <div className="receipt-meta-item">
              <span className="meta-label">Fulfillment</span>
              <strong className="meta-val">
                {submittedOrder.deliveryType === "Pickup"
                  ? "🏬 Store Pickup"
                  : submittedOrder.freeDelivery
                  ? `🚚 Free delivery — ${submittedOrder.deliveryAddress}`
                  : `🚚 Delivery${submittedOrder.deliveryLocation?.name ? ` — ${submittedOrder.deliveryLocation.name}` : ""}`}
              </strong>
            </div>
            {submittedOrder.deliveryDate && (
              <div className="receipt-meta-item">
                <span className="meta-label">Target Date</span>
                <strong className="meta-val highlight" style={{ color: isSubmittedUrgent ? "#b45309" : "#d97706" }}>
                  {isSubmittedUrgent ? "⚡ Today (Same-Day Express)" : `📅 ${formatDateLong(submittedOrder.deliveryDate)}`}
                </strong>
              </div>
            )}
            <div className="receipt-meta-item">
              <span className="meta-label">Total Amount</span>
              <strong className="meta-val">
                {submittedOrder.totalAmount} {settings.currency}
              </strong>
            </div>
            <div className="receipt-meta-item">
              <span className="meta-label">Prepayment (ቀብድ)</span>
              <strong className="meta-val highlight" style={{ color: "#10b981" }}>
                {submittedOrder.prepaymentAmount || 0} {settings.currency}
              </strong>
            </div>
            <div className="receipt-meta-item">
              <span className="meta-label">Balance on Delivery</span>
              <strong className="meta-val" style={{ color: "#f59e0b" }}>
                {Math.max(0, (submittedOrder.totalAmount || 0) - (submittedOrder.prepaymentAmount || 0))} {settings.currency}
              </strong>
            </div>
          </div>

          <div className="receipt-items-summary">
            <h4 className="receipt-items-heading">Customized Items ({submittedOrder.items?.length})</h4>
            {submittedOrder.items?.map((item, idx) => (
              <div key={idx} className="receipt-item-row">
                <div className="receipt-item-left">
                  <span>{item.quantity}x</span>
                  <strong>{item.name}</strong>
                  {item.customText && (
                    <span className="receipt-print-tag">✍️ Written Name: "{item.customText}"</span>
                  )}
                  {personalisationSummary(item) && (
                    <span className="receipt-print-tag">{personalisationSummary(item)}</span>
                  )}
                </div>
                <span>{item.price * item.quantity} {settings.currency}</span>
              </div>
            ))}
            {isSubmittedUrgent && (
              <div className="receipt-item-row urgent-item-row">
                <div className="receipt-item-left">
                  <strong>⚡ Urgent Same-Day Express Surcharge</strong>
                </div>
                <span>+{submittedOrder.urgentFee || configuredUrgentFee} {settings.currency}</span>
              </div>
            )}
          </div>
        </div>

        {/* The other part of a mixed cart */}
        {leftInCart > 0 && (
          <div className="left-in-cart-note">
            <span>🛍️ You still have {leftInCart} {leftInCart === 1 ? "item" : "items"} in your cart to order.</span>
            <Link to="/cart">Order {leftInCart === 1 ? "it" : "them"} now →</Link>
          </div>
        )}

        <div className="success-actions-row">
          <Link
            to={`/track?query=${submittedOrder.orderNumber}`}
            className="btn-track-order"
          >
            Track Order Status →
          </Link>
          <Link to="/" className="btn-return-home">
            Continue Browsing Collection
          </Link>
        </div>
      </div>
    );
  }

  // If cart is empty and not submitted
  if (cartItems.length === 0) {
    return (
      <div className="empty-cart-view aura-glass fade-in">
        <div className="empty-cart-icon">🛍️</div>
        <h2>No Items to Checkout</h2>
        <p>Your cart is empty. Choose and customize items first.</p>
        <Link to="/" className="btn-browse-collection">
          Browse Collection
        </Link>
      </div>
    );
  }

  const activePaymentMethods = (settings.paymentMethods || []).filter((pm) => pm.active);
  const selectedActiveMethod = activePaymentMethods.find((pm) => pm.provider === selectedPaymentMethod) || activePaymentMethods[0];
  const storePhoneDisplay = settings.storePhone || "+251 911 223 344";

  return (
    <div className="place-order-page fade-in">
      <button type="button" className="btn-checkout-back" onClick={handleBack} disabled={submitting || uploadingProof}>
        ← {buyNowItem ? "Back to customise" : "Back to cart"}
      </button>
      <div className="checkout-header">
        <h1 className="page-heading">Pre-Payment & Order Submission</h1>
        <p className="page-subheading">
          Complete transfer to any of our official accounts, upload a screenshot of the payment with the payer's name, and submit for fulfillment
        </p>
      </div>

      {stockMessage && (
        <div className="checkout-form-error" id="co-stock" role="alert">
          ⚠️ {stockMessage}
        </div>
      )}

      {/* noValidate: our own checks run and explain what is missing (the browser's checks often stop the button silently on phones) */}
      <form onSubmit={handleSubmitOrder} className="checkout-grid-layout" noValidate>
        {/* Left Column: Customer & Delivery Info */}
        <div className="checkout-left-col">
          <div className="checkout-section-card aura-glass">
            <h2 className="section-card-title">👤 1. Customer & Delivery Information</h2>
            <div className="form-fields-group">
              <div className="form-group">
                <label className="form-label">
                  Order Buyer's Name <span className="label-req">*</span>
                </label>
                <input
                  id="co-name"
                  type="text"
                  className="form-input"
                  placeholder="Name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Primary Phone Number <span className="label-req">*</span></label>
                  {/* No maxLength: a pasted "+251-911-223-344" must be cleaned before it is cut to size */}
                  <input
                    id="co-phone"
                    type="tel"
                    inputMode="tel"
                    className="form-input"
                    placeholder="e.g. 0911223344 or +251911223344"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(sanitizePhoneInput(e.target.value))}
                    required
                  />
                  <span className="field-hint">9 digits after 0, 251, or +251</span>
                </div>

                <div className="form-group">
                  <label className="form-label">Additional Phone Number (Optional)</label>
                  <input
                    id="co-phone2"
                    type="tel"
                    inputMode="tel"
                    className="form-input"
                    placeholder="e.g. 0922334455 (Backup contact)"
                    value={customerSecondaryPhone}
                    onChange={(e) => setCustomerSecondaryPhone(sanitizePhoneInput(e.target.value))}
                  />
                  <span className="field-hint">9 digits after 0, 251, or +251</span>
                </div>
              </div>

              {/* 📍 No store pickup: free delivery to a spot on the map */}
              {freeDelivery && (
                <div className="form-group" id="co-map">
                  <div className="delivery-spot-head">
                    <label className="form-label">📍 Your Delivery Spot <span className="label-req">*</span></label>
                    <span className="free-delivery-tag">🚚 Free Delivery</span>
                  </div>
                  <span className="field-hint">
                    {cartItems.length === 1 ? "This item is" : "These items are"} delivered to you at no extra cost, anywhere in Addis Ababa. Store pickup is not available.
                  </span>
                  <DeliveryMap
                    spot={customerCoordinates}
                    address={deliveryAddress}
                    onSpotChange={setCustomerCoordinates}
                    onAddressChange={setDeliveryAddress}
                  />
                </div>
              )}

              {/* 🏬 Pickup or 🚚 Delivery for the whole order */}
              {!freeDelivery && (
              <div className="form-group" id="co-fulfillment">
                <label className="form-label">How would you like to get your order? <span className="label-req">*</span></label>
                <div className="fulfillment-choice-row">
                  <button
                    type="button"
                    className={`fulfillment-choice ${deliveryType === "Pickup" ? "active" : ""}`}
                    onClick={() => handleChooseDeliveryType("Pickup")}
                  >
                    <span className="fulfillment-choice-icon">🏬</span>
                    <span className="fulfillment-choice-title">Store Pickup</span>
                    <span className="fulfillment-choice-sub">Free • from tomorrow</span>
                  </button>
                  <button
                    type="button"
                    className={`fulfillment-choice ${deliveryType === "Delivery" ? "active" : ""}`}
                    onClick={() => handleChooseDeliveryType("Delivery")}
                    disabled={deliveryLocations.length === 0}
                    title={deliveryLocations.length === 0 ? "Delivery is not available right now" : ""}
                  >
                    <span className="fulfillment-choice-icon">🚚</span>
                    <span className="fulfillment-choice-title">Delivery</span>
                    <span className="fulfillment-choice-sub">
                      {deliveryLocations.length === 0 ? "Not available right now" : shortDeliveryDays(deliveryDays)}
                    </span>
                  </button>
                </div>
              </div>
              )}

              {deliveryType === "Pickup" && (
                <div className="pickup-address-note">
                  📍 <strong>Pickup at:</strong> {settings.storeAddress}
                </div>
              )}

              {deliveryType === "Delivery" && !freeDelivery && (
                <>
                  <div className="form-group" id="co-location">
                    <label className="form-label">Delivery Location <span className="label-req">*</span></label>
                    <div className="location-choice-grid">
                      {deliveryLocations.map((loc) => (
                        <button
                          key={loc._id}
                          type="button"
                          className={`location-choice ${deliveryLocationId === String(loc._id) ? "active" : ""}`}
                          onClick={() => setDeliveryLocationId(String(loc._id))}
                        >
                          <span className="location-choice-name">📍 {loc.name}</span>
                          <span className="location-choice-price">{loc.price} {settings.currency}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* House / landmark details: removed from checkout (kept for reference)
                  <div className="form-group">
                    <label className="form-label">House / Landmark Details (Optional)</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g. next to Edna Mall, House #142"
                      value={deliveryAddress}
                      maxLength={300}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                    />
                  </div>
                  */}
                </>
              )}

              {deliveryType && (
                <div className="form-group" id="co-date">
                  <label className="form-label">
                    📅 {deliveryType === "Pickup" ? "Pickup Date" : "Delivery Date"} <span className="label-req">*</span>
                  </label>
                  <div className="date-chip-row">
                    {availableDates.map((date) => {
                      const d = describeDate(date);
                      return (
                        <button
                          key={date}
                          type="button"
                          className={`date-chip ${deliveryDate === date ? "active" : ""}`}
                          onClick={() => setDeliveryDate(date)}
                        >
                          <span className="date-chip-weekday">{d.weekday}</span>
                          <span className="date-chip-day">{d.day}</span>
                          <span className="date-chip-month">{d.month}</span>
                        </button>
                      );
                    })}
                  </div>
                  {/* Shown in red, with the days in bold */}
                  <span className="field-hint important-hint">
                    {deliveryType === "Pickup" ? (
                      <>Pickup is available from <strong>tomorrow</strong> onwards.</>
                    ) : (
                      deliveryDays.length === 0 ? (
                        "Loading the delivery days…"
                      ) : deliveryDays.length === 7 ? (
                        <>We deliver <strong>every day</strong>.</>
                      ) : (
                        <>
                          We deliver on{" "}
                          {deliveryDayNames(deliveryDays).map((name, i, all) => (
                            <React.Fragment key={name}>
                              {i > 0 && (i === all.length - 1 ? " and " : ", ")}
                              <strong>{name}</strong>
                            </React.Fragment>
                          ))}
                          .
                        </>
                      )
                    )}
                  </span>
                </div>
              )}

              {/* ── Previous date picker + map-based address (replaced by the pickup / delivery choice above). Kept for reference. ──
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">
                    📅 {deliveryType === "Pickup" ? "Pickup Date" : "Delivery Date"} <span className="label-req">*</span>
                  </label>
                  <input
                    type="date"
                    className={`form-input ${isUrgent ? "urgent-date-input" : ""}`}
                    min={getTodayStr()}
                    value={deliveryDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    required
                  />
                  {isUrgent && (
                    <span className="urgent-date-hint">
                      ⚡ Today selected — Urgent Same-Day Order applied (+{configuredUrgentFee} {settings.currency})
                    </span>
                  )}
                </div>

                {deliveryType === "Delivery" ? (
                  <div className="form-group checkout-address-group" ref={addressSearchRef}>
                    <label className="form-label">Delivery Address / Drop-off Details <span className="label-req">*</span></label>
                    <div className="checkout-address-input-wrap">
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g. Bole Medhanialem, next to Edna Mall, House #142"
                        value={deliveryAddress}
                        onChange={(e) => handleAddressChange(e.target.value)}
                        onFocus={() => {
                          if (addressSuggestions.length > 0) setShowAddressSuggestions(true);
                        }}
                        required
                      />
                      {showAddressSuggestions && addressSuggestions.length > 0 && (
                        <div className="place-search-dropdown checkout-address-dropdown">
                          {addressSuggestions.map((result, idx) => (
                            <button
                              key={idx}
                              type="button"
                              className="place-search-item"
                              onClick={() => {
                                setDeliveryAddress(`${result.title}, ${result.subtitle}`);
                                if (result.lat && result.lng) {
                                  setCustomerCoordinates({ lat: result.lat, lng: result.lng });
                                }
                                setShowAddressSuggestions(false);
                              }}
                            >
                              <span className="place-item-icon">📍</span>
                              <div className="place-item-text">
                                <strong className="place-item-title">{result.title}</strong>
                                <span className="place-item-subtitle">{result.subtitle}</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="form-group">
                    <label className="form-label">Pickup Location</label>
                    <input
                      type="text"
                      className="form-input pickup-loc-readonly"
                      value="🏬 Aura Store Pickup (Addis Ababa)"
                      readOnly
                      disabled
                    />
                  </div>
                )}
              </div>

              */}

              {/* ── Urgent same-day order card: switched off, the earliest pickup is tomorrow. Kept for reference. ──
              {/* ⚡ Urgent Same-Day Order Toggle Card - positioned directly under the pickup/delivery date *\/}
              <div className={`urgent-order-card ${isUrgent ? "active" : ""}`}>
                <div className="urgent-toggle-top">
                  <label className="urgent-checkbox-label">
                    <input
                      type="checkbox"
                      className="urgent-checkbox-input"
                      checked={isUrgent}
                      onChange={(e) => handleUrgentToggle(e.target.checked)}
                    />
                    <div className="urgent-checkbox-custom">
                      {isUrgent && <span>✓</span>}
                    </div>
                    <div className="urgent-label-text">
                      <div className="urgent-title-row">
                        <span className="urgent-bolt-icon">⚡</span>
                        <strong className="urgent-title">Urgent Order (Same-Day Express)</strong>
                        <span className="urgent-fee-tag">+{configuredUrgentFee} {settings.currency}</span>
                      </div>
                      <p className="urgent-subtext">
                        {deliveryType === "Pickup"
                          ? "Priority printing & express same-day pickup."
                          : "Priority printing & express same-day delivery."}
                      </p>
                    </div>
                  </label>
                </div>

                {/* Important recommendation to call seller *\/}
                {isUrgent && (
                  <div className="urgent-call-recommendation">
                    <div className="rec-header">
                      <span className="rec-icon">📞</span>
                      <strong className="rec-title">Please Call to Notify the Seller:</strong>
                    </div>
                    <p className="rec-body">
                      For guaranteed same-day delivery, please call or WhatsApp the seller directly at{" "}
                      <a href={`tel:${storePhoneDisplay.replace(/\s+/g, '')}`} className="rec-phone-link">
                        <strong>{storePhoneDisplay}</strong>
                      </a>{" "}
                      after submitting this order to fast-track your priority preparation!
                    </p>
                  </div>
                )}
              </div>

              */}

              <div className="form-group">
                <label className="form-label">Order Notes / Printing Instructions (Optional)</label>
                <textarea
                  rows="2"
                  className="form-input"
                  placeholder="Specific placement details, gift wrapping notes, or delivery timing preferences..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* 2. Fixed Prepayment (ቀብድ) */}
          <div className="checkout-section-card aura-glass prepay-checkout-card">
            <div className="section-card-header-row">
              <h2 className="section-card-title">💰 2. Prepayment (ቀብድ)</h2>
              <span className="min-deposit-pill">Fixed Amount</span>
            </div>

            <div className="prepay-settle-box">
              {/* Prepayment Summary Cards */}
              <div className="prepay-summary-grid">
                <div className="prepay-sum-card deposit-now">
                  <span className="sum-label">✅ Prepayment Amount (To Transfer Now)</span>
                  <strong className="sum-amount">{prepaymentAmount} {settings.currency}</strong>
                  <span className="sum-desc">Enter the transaction ID below</span>
                </div>
                <div className="prepay-sum-card balance-later">
                  <span className="sum-label">📦 Remaining Balance (on {deliveryType || "Pickup / Delivery"})</span>
                  <strong className="sum-amount">{remainingBalance} {settings.currency}</strong>
                  <span className="sum-desc">Collect upon handover</span>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Official Payment Method Symbols & Copyable Details Pop-up */}
          <div className="checkout-section-card aura-glass payment-method-selector-card" id="co-payment-method">
            <div className="section-card-header-row">
              <h2 className="section-card-title">💳 3. Choose Payment Method</h2>
              <span className="copy-hint-pill">Tap Symbol to View & Copy Account</span>
            </div>
            <p className="payment-instructions-sub">
              Tap any payment provider symbol below to pop up the copyable account number and account name for your transfer:
            </p>

            {/* Provider Symbols Row / Grid */}
            <div className="payment-symbols-grid">
              {activePaymentMethods.map((pm, idx) => {
                const isSelected = (selectedPaymentMethod || activePaymentMethods[0]?.provider) === pm.provider;
                const info = getPaymentProviderInfo(pm.provider);
                return (
                  <button
                    key={pm._id || idx}
                    type="button"
                    className={`payment-symbol-chip brand-${info.key} ${isSelected ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedPaymentMethod(pm.provider);
                      setSelectedPaymentAccount(pm.accountNumber);
                    }}
                  >
                    <BankLogo provider={pm.provider} size={28} />
                    <span className="pm-symbol-name">{pm.provider}</span>
                    {isSelected && <span className="pm-symbol-check">✓</span>}
                  </button>
                );
              })}
            </div>

            {/* Pop-up / Expanded Account Details Card with 1-Click Copy */}
            {selectedActiveMethod && (
              <div className="payment-active-detail-popup fade-in">
                <div className="popup-header-bar">
                  <div className="popup-provider-badge">
                    <BankLogo provider={selectedActiveMethod.provider} size={36} />
                    <div className="popup-provider-titles">
                      <strong className="popup-provider-title">{selectedActiveMethod.provider}</strong>
                      <span className="popup-provider-sub">Verified Account Details</span>
                    </div>
                  </div>
                  <span className="popup-ready-pill">✓ 1-Click Copy Number</span>
                </div>

                <div className="popup-fields-container">
                  {/* Account Name Row */}
                  <div className="popup-field-card">
                    <div className="popup-field-text">
                      <span className="popup-field-label">Account Name</span>
                      <strong className="popup-field-value">{selectedActiveMethod.accountName}</strong>
                    </div>
                  </div>

                  {/* Account Number Row */}
                  <div className="popup-field-card highlight-number-card">
                    <div className="popup-field-text">
                      <span className="popup-field-label">Account Number</span>
                      <strong className="popup-field-value code-font account-number-display">
                        {selectedActiveMethod.accountNumber}
                      </strong>
                    </div>
                    <button
                      type="button"
                      className={`btn-popup-copy btn-copy-highlight ${copiedId === (selectedActiveMethod._id || selectedActiveMethod.provider) ? "copied" : ""}`}
                      onClick={() => handleCopyAccount(selectedActiveMethod.accountNumber, selectedActiveMethod._id || selectedActiveMethod.provider)}
                    >
                      {copiedId === (selectedActiveMethod._id || selectedActiveMethod.provider) ? "✓ Copied Number!" : "📋 Copy Number"}
                    </button>
                  </div>
                </div>

                {/* Amount to transfer banner */}
                <div className="popup-transfer-amount-banner">
                  <span>💰 Transfer Amount (ቀብድ):</span>
                  <strong>{prepaymentAmount} {settings.currency}</strong>
                </div>

                {selectedActiveMethod.instructions && (
                  <p className="popup-instruction-text">
                    💡 <strong>Instructions:</strong> {selectedActiveMethod.instructions}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Payment Reference & Final Submission */}
        <div className="checkout-right-col">
          {/* Order Summary Box */}
          <div className="checkout-summary-box aura-glass">
            <h3 className="summary-card-heading">Order Breakdown</h3>
            <div className="summary-items-preview">
              {cartItems.map((item) => (
                <div key={item.cartItemId} className="summary-item-line">
                  <div className="item-text-info">
                    <strong>{item.quantity}x {item.name}</strong>
                    {item.customText && (
                      <span className="summary-custom-text">Written Name: "{item.customText}"</span>
                    )}
                    {item.selectedStickers && item.selectedStickers.length > 0 && (
                      <span className="summary-stickers-text">
                        ✨ {item.selectedStickers.map((s) => s.name).join(", ")}
                      </span>
                    )}
                    {personalisationSummary(item) && (
                      <span className="summary-stickers-text">{personalisationSummary(item)}</span>
                    )}
                  </div>
                  <span className="item-line-price">
                    {item.price * item.quantity} {settings.currency}
                  </span>
                </div>
              ))}
            </div>

            <div className="summary-totals-block">
              <div className="total-detail-line">
                <span>Items Subtotal:</span>
                <span>{subtotal} {settings.currency}</span>
              </div>
              <div className="total-detail-line">
                <span>
                  {deliveryType === "Delivery"
                    ? `Delivery Fee${selectedLocation ? ` (${selectedLocation.name})` : ""}:`
                    : deliveryType === "Pickup" ? "Store Pickup:" : "Delivery Fee:"}
                </span>
                <span>
                  {freeDelivery ? (
                    <span className="free-delivery-tag">Free</span>
                  ) : deliveryFee > 0 ? (
                    `${deliveryFee} ${settings.currency}`
                  ) : (
                    "0 " + settings.currency
                  )}
                </span>
              </div>
              {isUrgent && (
                <div className="total-detail-line urgent-fee-line">
                  <span>⚡ Urgent Same-Day Fee:</span>
                  <span className="urgent-fee-amount">+{urgentFee} {settings.currency}</span>
                </div>
              )}
              <div className="total-detail-line final-total-line">
                <span>Total Due:</span>
                <span className="grand-total-val">
                  {total} {settings.currency}
                </span>
              </div>
              {prepaymentAmount > 0 && (
                <>
                  <div className="total-detail-line prepayment-line">
                    <span>💰 ቀብድ (Pay Now):</span>
                    <span className="prepay-now-val">{prepaymentAmount} {settings.currency}</span>
                  </div>
                  <div className="total-detail-line remaining-line">
                    <span>🕒 Remaining on {deliveryType || "Pickup / Delivery"}:</span>
                    <span className="remaining-now-val">{remainingBalance} {settings.currency}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Payment Reference Card */}
          <div className="payment-proof-card aura-glass">
            <div className="proof-header">
              <h3 className="proof-title">🧾 Proof of Payment</h3>
              <span className="label-req">* Required</span>
            </div>

            {/* How the customer proves the payment: now always the screenshot AND its transaction number
            <div className="proof-mode-toggle" role="tablist">
              <button
                type="button"
                className={`proof-mode-btn ${proofMode === "screenshot" ? "active" : ""}`}
                onClick={() => setProofMode("screenshot")}
              >
                📸 Screenshot
              </button>
              <button
                type="button"
                className={`proof-mode-btn ${proofMode === "reference" ? "active" : ""}`}
                onClick={() => setProofMode("reference")}
              >
                🔢 Transaction ID / Link
              </button>
            </div>
            */}

            <p className="proof-desc">
              After transferring <strong>{prepaymentAmount} {settings.currency}</strong> to {selectedPaymentMethod || "Aura"},{" "}
              upload a screenshot of the payment confirmation and enter the name on the account that paid.
            </p>

            {proofMode !== "reference" && (
              <div className="form-group">
                <label className="form-label">📸 Payment screenshot</label>
                <div id="co-proof" />
                <PhotoUpload
                  value={paymentProof}
                  onChange={handleProofChange}
                  url={url}
                  endpoint="/api/order/upload-payment-proof"
                  emptyText="Tap to upload your payment screenshot"
                  onUploadingChange={setUploadingProof}
                />
                <span className="field-hint">
                  The amount, date and transaction number must be visible.
                </span>
              </div>
            )}

            {/* Transaction number: no longer asked for (the store checks each payment by the screenshot and payer's name)
            {proofMode !== "screenshot" && (
            <div className="form-group">
              <label className="form-label">🔢 Transaction number</label>
              <input
                type="text"
                className="form-input"
                placeholder={referenceHintFor(selectedPaymentMethod).placeholder}
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                maxLength={300}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                required
              />
              <span className="field-hint">{referenceHintFor(selectedPaymentMethod).hint}</span>
            </div>
            )}
            */}

            {/* The name on the account that paid: the store looks for it in its bank app */}
            <div className="form-group">
              <label className="form-label">
                👤 Payer's name <span className="label-req">*</span>
              </label>
              <input
                type="text"
                className="form-input"
                id="co-payer"
                placeholder="Name on the account that paid"
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                maxLength={80}
                autoComplete="name"
                required
              />
              <span className="field-hint">As it appears on the Telebirr or bank account that sent the money.</span>
            </div>

            {/* Why the order was not sent, right above the button */}
            {formError && (
              <div className="checkout-form-error" role="alert">
                ⚠️ {formError}
              </div>
            )}

            <button
              type="submit"
              className="btn-submit-order"
              disabled={submitting || uploadingProof}
            >
              {/* {submitting ? "Checking payment & submitting..." : `Submit Order — Pay ቀብድ ${prepaymentAmount} ${settings.currency} Now`} */}
              {submitting
                ? "Checking payment & submitting..."
                : uploadingProof
                ? "Uploading your screenshot..."
                : `Submit Order — Pay ቀብድ ${prepaymentAmount} ${settings.currency} Now`}
            </button>

            <p className="instant-verification-note">
              🔒 The store checks your payment and confirms your order shortly.
            </p>
          </div>
        </div>
      </form>

    </div>
  );
};

export default PlaceOrder;
