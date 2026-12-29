import axios from "axios";
import { createContext, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { cartItemUnitPrice, componentsOf, extraChoices, giftChoices, isSoldOut, packageStockLeft } from "../utils/itemTypes";
import { trackAddToCart } from "../utils/analytics";

export const StoreContext = createContext(null);

// Haversine formula to calculate accurate distance between two geographic coordinates in km
export function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
  const R = 6371; // Radius of the earth in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) *
      Math.cos(deg2rad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c; // Distance in km
  return Number(d.toFixed(2));
}

function deg2rad(deg) {
  return deg * (Math.PI / 180);
}

// Fetch driving route distance and road geometry from OSRM, with graceful fallback to Haversine
export async function getRouteDetails(storeLat, storeLng, destLat, destLng) {
  if (!storeLat || !storeLng || !destLat || !destLng) {
    return {
      success: false,
      distanceKm: 0,
      durationMin: 0,
      coordinates: [],
      isRoadRoute: false,
    };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    // OSRM coordinates format: {lng},{lat}
    const url = `https://router.project-osrm.org/route/v1/driving/${storeLng},${storeLat};${destLng},${destLat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (data.code === "Ok" && data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const distKm = Number((route.distance / 1000).toFixed(2));
        const durationMin = Math.max(1, Math.round(route.duration / 60));
        // Leaflet expects [lat, lng], whereas GeoJSON is [lng, lat]
        const coordinates = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
        return {
          success: true,
          distanceKm: distKm,
          durationMin,
          coordinates,
          isRoadRoute: true,
        };
      }
    }
  } catch (err) {
    console.warn("OSRM routing service unavailable or timed out, falling back to straight-line distance:", err);
  }

  // Fallback to Haversine straight-line distance
  const straightDist = getDistanceFromLatLonInKm(storeLat, storeLng, destLat, destLng);
  return {
    success: false,
    distanceKm: straightDist,
    durationMin: Math.max(1, Math.round((straightDist / 30) * 60)),
    coordinates: [
      [storeLat, storeLng],
      [destLat, destLng],
    ],
    isRoadRoute: false,
  };
}

// Widths photos are loaded at. The originals are about 2.4 MB each, so each place asks for a copy that fits it.
// Few sizes on purpose: the same copy is then reused around the store instead of downloaded again.
export const PHOTO_SIZE = {
  small: 240, // thumbnails, stickers, small choices
  medium: 600, // the chosen option's photo, option cards, the cart
  card: 800, // package cards
  large: 1400 // a photo opened large
};

// Helper to format image URL (supports Cloudinary absolute URLs and local relative files)
// With a size (see PHOTO_SIZE), Cloudinary sends a lighter copy; without one, the original.
export function getImageUrl(image, baseUrl, size) {
  if (!image) return "";
  if (typeof image === "string" && (image.startsWith("http://") || image.startsWith("https://"))) {
    // SVG drawings are already light and sharp at any size
    if (size && image.startsWith("https://res.cloudinary.com/") && !/\.svg$/i.test(image)) {
      return image.replace(/\/image\/upload\/(?=v\d+\/)/, `/image/upload/f_auto,q_auto,c_limit,w_${size}/`);
    }
    return image;
  }
  return `${baseUrl}/images/${image}`;
}

const StoreContextProvider = (props) => {
  const url = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";
  const [food_list, setFoodList] = useState([]);
  const [stickers_list, setStickersList] = useState([]);
  const [settings, setSettings] = useState({
    storeName: "Aura collection",
    storeAddress: "Bole Medhanialem, Addis Ababa, Ethiopia",
    storeCoordinates: { lat: 8.9956, lng: 38.7891 },
    deliveryRatePerKm: 25,
    deliveryTiers: { under5: 200, between5and10: 350, between10and15: 500, over15: 700 },
    urgentFee: 100,
    storePhone: "+251 911 223 344",
    prepaymentPerItem: 500,
    currency: "ETB",
    paymentMethods: []
  });

  // Guest cart items: array of customized items
  const [cartItems, setCartItems] = useState(() => {
    try {
      const saved = localStorage.getItem("aura_guest_cart");
      // Re-price saved items, so one added under older price rules matches what the server charges
      return saved ? JSON.parse(saved).map((item) => ({ ...item, price: cartItemUnitPrice(item) })) : [];
    } catch (e) {
      return [];
    }
  });

  // Single map delivery location for the entire cart/order. Pickup / delivery is now chosen
  // at checkout, so this stays empty; a location saved by the old map flow is discarded.
  // const [cartDeliveryInfo, setCartDeliveryInfo] = useState(() => {
  //   try {
  //     const saved = localStorage.getItem("aura_cart_delivery_info");
  //     return saved ? JSON.parse(saved) : null;
  //   } catch (e) {
  //     return null;
  //   }
  // });
  const [cartDeliveryInfo, setCartDeliveryInfo] = useState(() => {
    try {
      localStorage.removeItem("aura_cart_delivery_info");
    } catch (e) {}
    return null;
  });

  // Save cart to local storage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem("aura_guest_cart", JSON.stringify(cartItems));
      if (cartItems.length === 0) {
        setCartDeliveryInfo(null);
        localStorage.removeItem("aura_cart_delivery_info");
      }
    } catch (e) {}
  }, [cartItems]);

  // Persist cart delivery info
  useEffect(() => {
    try {
      if (cartDeliveryInfo) {
        localStorage.setItem("aura_cart_delivery_info", JSON.stringify(cartDeliveryInfo));
      } else {
        localStorage.removeItem("aura_cart_delivery_info");
      }
    } catch (e) {}
  }, [cartDeliveryInfo]);

  const fetchFoodList = async () => {
    try {
      const res = await axios.get(url + "/api/food/list");
      if (res.data.success) {
        setFoodList(res.data.data);
      }
    } catch (e) {
      console.error("Error loading products:", e);
    }
  };

  const fetchStickers = async () => {
    try {
      const res = await axios.get(url + "/api/sticker/list");
      if (res.data.success) {
        setStickersList(res.data.data);
      }
    } catch (e) {
      console.error("Error loading stickers:", e);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await axios.get(url + "/api/setting");
      if (res.data.success) {
        setSettings(res.data.data);
      }
    } catch (e) {
      console.error("Error loading settings:", e);
    }
  };

  useEffect(() => {
    fetchFoodList();
    fetchStickers();
    fetchSettings();

    // Periodic client-side keep-alive ping every 8 minutes while browsing
    const pingInterval = setInterval(() => {
      axios.get(`${url}/api/ping`).catch(() => {});
    }, 8 * 60 * 1000);

    return () => clearInterval(pingInterval);
  }, []);

  // Add customized item to cart (enforcing single delivery location per cart)
  const addCustomizedItemToCart = (itemPayload) => {
    const cartItemId = `item-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    // Map delivery per cart is replaced by choosing pickup / delivery at checkout.
    /*
    // Determine the single delivery location to enforce for this cart
    let activeDelivery = cartDeliveryInfo;
    if (!activeDelivery || cartItems.length === 0) {
      activeDelivery = {
        deliveryType: itemPayload.deliveryType || "Delivery",
        customerCoordinates: itemPayload.customerCoordinates || null,
        customerLocation: itemPayload.customerLocation || "",
        distanceKm: itemPayload.distanceKm || 0,
        deliveryFee: itemPayload.deliveryFee || 0,
        routeCoordinates: itemPayload.routeCoordinates || null,
        routeDuration: itemPayload.routeDuration || null,
      };
      setCartDeliveryInfo(activeDelivery);
    }
    */

    const newItem = buildCartItem(itemPayload, cartItemId);

    setCartItems((prev) => [...prev, newItem]);
    trackAddToCart(newItem, settings.currency);
    toast.success("Customized item added to your cart!");
    return newItem;
  };

  // Order & Pay straight from the customise window: this one item is checked out on its own
  // and is NOT added to the cart. Kept in sessionStorage so a page refresh at checkout keeps it.
  const [buyNowItem, setBuyNowItemState] = useState(() => {
    try {
      const saved = sessionStorage.getItem("aura_buy_now_item");
      const item = saved ? JSON.parse(saved) : null;
      return item ? { ...item, price: cartItemUnitPrice(item) } : null;
    } catch (e) {
      return null;
    }
  });

  const setBuyNowItem = (item) => {
    setBuyNowItemState(item);
    try {
      if (item) sessionStorage.setItem("aura_buy_now_item", JSON.stringify(item));
      else sessionStorage.removeItem("aura_buy_now_item");
    } catch (e) {}
  };

  const startBuyNow = (itemPayload) => {
    const item = buildCartItem(itemPayload, `buynow-${Date.now()}`);
    setBuyNowItem(item);
    return item;
  };

  const clearBuyNow = () => setBuyNowItem(null);

  // What was typed at checkout, so going back to change the item does not lose it (in memory only, until a refresh)
  const checkoutDraft = useRef({});

  // The shape stored for a cart (or buy-now) item
  function buildCartItem(itemPayload, cartItemId) {
    return {
      cartItemId,
      foodId: itemPayload.foodId,
      name: itemPayload.name,
      price: itemPayload.price,
      image: itemPayload.image,
      quantity: itemPayload.quantity || 1,
      basePrice: itemPayload.basePrice ?? itemPayload.price,
      customText: itemPayload.customText || "",
      selectedStickers: itemPayload.selectedStickers || [],
      components: itemPayload.components || [],
      // Used until the products have loaded (see isFreeDelivery)
      noPickup: Boolean(food_list.find((f) => String(f._id) === String(itemPayload.foodId))?.noPickup),
      // Inherit single shared delivery location for this cart (map delivery, no longer used)
      // deliveryType: activeDelivery.deliveryType,
      // distanceKm: activeDelivery.distanceKm,
      // deliveryFee: activeDelivery.deliveryFee,
      // customerLocation: activeDelivery.customerLocation,
      // customerCoordinates: activeDelivery.customerCoordinates,
      // routeDuration: activeDelivery.routeDuration,
    };
  }

  // Packages without store pickup are delivered free to a spot on the map. They are ordered apart from other
  // items, so a cart holding both kinds is checked out in two orders: "free" and "other".
  const isFreeDelivery = (item) => {
    const product = food_list.find((f) => String(f._id) === String(item?.foodId));
    return Boolean(product ? product.noPickup : item?.noPickup);
  };
  const splitCart = (items) => {
    const free = items.filter(isFreeDelivery);
    const other = items.filter((item) => !isFreeDelivery(item));
    return { free, other, isMixed: free.length > 0 && other.length > 0 };
  };

  // Take out what was just ordered; the rest of the cart stays
  const removeOrderedItems = (ordered) => {
    const ids = new Set(ordered.map((item) => item.cartItemId));
    setCartItems((prev) => prev.filter((item) => !ids.has(item.cartItemId)));
  };

  // Remove item from cart
  const removeFromCart = (cartItemId) => {
    setCartItems((prev) => {
      const remaining = prev.filter((item) => item.cartItemId !== cartItemId);
      if (remaining.length === 0) {
        setCartDeliveryInfo(null);
        localStorage.removeItem("aura_cart_delivery_info");
      }
      return remaining;
    });
    toast.info("Item removed from cart");
  };

  // Message when the items need more of a package than is left in stock, or ""
  const stockProblem = (items) => {
    const needs = new Map(); // per package
    const picks = new Map(); // per choice (Mug 1, a colour...)
    for (const itm of items || []) {
      const foodId = String(itm.foodId);
      const quantity = Number(itm.quantity) || 0;
      needs.set(foodId, (needs.get(foodId) || 0) + quantity);
      for (const comp of itm.components || []) {
        for (const id of [comp.selectedOption?.id, ...(comp.selectedExtras || []).map((e) => e.id)]) {
          if (id) picks.set(`${foodId}:${comp.type}:${id}`, (picks.get(`${foodId}:${comp.type}:${id}`) || 0) + quantity);
        }
      }
    }
    for (const [foodId, quantity] of needs) {
      const product = food_list.find((f) => String(f._id) === foodId);
      if (!product) continue;
      if (isSoldOut(product)) return `"${product.name}" is sold out. Please remove it from your cart.`;
      const gifts = componentsOf(product);
      if (gifts.length > 1) {
        for (const gift of gifts) {
          for (const opt of [...giftChoices(gift), ...extraChoices(gift)]) {
            const needed = picks.get(`${foodId}:${gift.type}:${opt._id}`) || 0;
            if (typeof opt.stock !== "number" || needed <= opt.stock) continue;
            return opt.stock <= 0
              ? `"${opt.name}" in "${product.name}" is sold out. Please remove it and choose another.`
              : `Only ${opt.stock} of "${opt.name}" in "${product.name}" left. Please lower the quantity.`;
          }
        }
      }
      const left = packageStockLeft(product);
      if (left !== null && quantity > left) return `Only ${left} of "${product.name}" left. Please lower the quantity.`;
    }
    return "";
  };

  // Update quantity
  const updateCartQuantity = (cartItemId, delta) => {
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.cartItemId === cartItemId) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  // Update details of an existing cart item (custom text, selected stickers, quantity)
  const updateCartItem = (cartItemId, updatedFields) => {
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.cartItemId === cartItemId) {
          return { ...item, ...updatedFields };
        }
        return item;
      })
    );
    toast.success("Order details updated!");
  };

  const clearCart = () => {
    setCartItems([]);
    setCartDeliveryInfo(null);
    localStorage.removeItem("aura_guest_cart");
    localStorage.removeItem("aura_cart_delivery_info");
  };

  // Start fresh order for a new location individually
  const clearCartAndSetLocation = (newDeliveryInfo) => {
    setCartItems([]);
    setCartDeliveryInfo(newDeliveryInfo);
    localStorage.removeItem("aura_guest_cart");
    if (newDeliveryInfo) {
      localStorage.setItem("aura_cart_delivery_info", JSON.stringify(newDeliveryInfo));
    }
  };

  // Total amount calculations
  const getCartSubtotal = () => {
    return cartItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  };

  // Delivery fee is applied once to the entire cart. It now depends on the location picked
  // at checkout, so the cart itself carries no fee.
  // const getCartDeliveryFee = () => {
  //   if (cartItems.length === 0) return 0;
  //   if (cartDeliveryInfo?.deliveryType === "Pickup") return 0;
  //   return cartDeliveryInfo?.deliveryFee || 0;
  // };
  const getCartDeliveryFee = () => 0;

  // Delivery locations customers can choose at checkout
  const getDeliveryLocations = () => (settings.deliveryLocations || []).filter((loc) => loc.active !== false);

  const getTotalCartAmount = () => {
    return getCartSubtotal() + getCartDeliveryFee();
  };

  const getTotalItemCount = () => {
    return cartItems.reduce((acc, item) => acc + item.quantity, 0);
  };

  // Calculate distance in km from store coordinates
  const calculateDistanceToStore = (customerLat, customerLng) => {
    if (!settings.storeCoordinates?.lat || !settings.storeCoordinates?.lng) {
      return 0;
    }
    return getDistanceFromLatLonInKm(
      settings.storeCoordinates.lat,
      settings.storeCoordinates.lng,
      customerLat,
      customerLng
    );
  };

  // Calculate fee from distance using 4 tiered pricing categories (<5km, 5-10km, 10-15km, >15km)
  const computeDeliveryFee = (distKm) => {
    if (distKm <= 0) return 0;
    const tiers = settings.deliveryTiers || { under5: 200, between5and10: 350, between10and15: 500, over15: 700 };
    if (distKm < 5) return tiers.under5 !== undefined ? tiers.under5 : (tiers.under10 || 200);
    if (distKm < 10) return tiers.between5and10 !== undefined ? tiers.between5and10 : (tiers.under10 || 350);
    if (distKm <= 15) return tiers.between10and15 !== undefined ? tiers.between10and15 : (tiers.between10and20 || 500);
    return tiers.over15 !== undefined ? tiers.over15 : (tiers.over20 || 700);
  };

  // Calculate total prepayment (ቀብድ) based on quantity
  // const computePrepayment = (totalQuantity) => {
  //   const perItem = settings.prepaymentPerItem ?? 500;
  //   return perItem * totalQuantity;
  // };
  // Each item has its own prepayment set by the admin; items without one use the amount in Settings
  const computePrepayment = (items) => {
    const perItemDefault = settings.prepaymentPerItem ?? 500;
    if (!Array.isArray(items)) return perItemDefault * (Number(items) || 0);
    return items.reduce((sum, itm) => {
      const product = food_list.find((f) => String(f._id) === String(itm.foodId));
      const perItem = product?.prepayment ?? perItemDefault;
      return sum + perItem * (Number(itm.quantity) || 0);
    }, 0);
  };

  // Calculate road route details (or fallback to straight-line) from store coordinates
  const calculateRouteToStore = async (customerLat, customerLng) => {
    const storeLat = settings.storeCoordinates?.lat || 8.9956;
    const storeLng = settings.storeCoordinates?.lng || 38.7891;
    return await getRouteDetails(storeLat, storeLng, customerLat, customerLng);
  };

  const contextValue = {
    url,
    food_list,
    stickers_list,
    settings,
    cartItems,
    cartDeliveryInfo,
    setCartDeliveryInfo,
    clearCartAndSetLocation,
    addCustomizedItemToCart,
    removeFromCart,
    isFreeDelivery,
    splitCart,
    removeOrderedItems,
    updateCartQuantity,
    stockProblem,
    updateCartItem,
    clearCart,
    buyNowItem,
    startBuyNow,
    clearBuyNow,
    checkoutDraft,
    getCartSubtotal,
    getCartDeliveryFee,
    getDeliveryLocations,
    getTotalCartAmount,
    getTotalItemCount,
    calculateDistanceToStore,
    calculateRouteToStore,
    getRouteDetails,
    getImageUrl,
    computeDeliveryFee,
    computePrepayment,
    fetchFoodList,
    fetchSettings,
    fetchStickers
  };

  return (
    <StoreContext.Provider value={contextValue}>
      {props.children}
    </StoreContext.Provider>
  );
};

export default StoreContextProvider;
