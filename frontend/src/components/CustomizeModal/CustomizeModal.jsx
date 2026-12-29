import React, { useState, useContext, useEffect, useRef } from "react";
import ReactDOM from "react-dom";
import "./CustomizeModal.css";
import { StoreContext, getImageUrl, PHOTO_SIZE } from "../../context/StoreContext";
import { toast } from "react-toastify";
import { useNavigate } from "react-router-dom";
import GiftComponentFields from "./GiftComponentFields";
import OrderPreview from "./OrderPreview";
import { componentsOf, extraChoices, componentInfo, getComponentOptions, isChoiceOut, MUG_NAME_FEE, mugNameFee } from "../../utils/itemTypes";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import StickerScroll from "../StickerScroll/StickerScroll";
import {
  getNearestAddisPlace,
  reverseGeocodeCoordinates,
  searchAddisPlaces
} from "../../utils/geocoding";

// Fix Leaflet's broken default icon paths in Vite
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
});

// Colored marker factory
const makeColorIcon = (color) => L.divIcon({
  className: "",
  html: `<div style="width:18px;height:18px;background:${color};border:3px solid #fff;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`,
  iconAnchor: [9, 9],
  popupAnchor: [0, -9],
});

// Design customers see: 1 = the original scrolling window (every gift open), 2 = folding gifts with the
// espresso header band, 3 = step by step.
// Design 1 was chosen; 2 and 3 are kept here unused.
const DEFAULT_CUSTOMIZE_LAYOUT = 1;

// A sticker is told apart by its own id, not its name: a Mix and a Fixed sticker can share a name
const stickerKey = (s) => String(s?._id || s?.id || s?.name || "");
const sameSticker = (a, b) => stickerKey(a) === stickerKey(b);

// Most Mix stickers on one mug (a Fixed sticker goes on its own)
const MAX_MIX_STICKERS = 3;

// What was chosen for each gift of a cart / checkout item, in the form this window keeps it
const choicesFromItem = (item) =>
  Object.fromEntries(
    (item?.components || []).map((c) => [
      c.type,
      {
        uploadedImage: c.uploadedImage || "",
        initials: c.initials || "",
        memorableDate: c.memorableDate || "",
        customText: c.type === "mug" ? "" : c.customText || "",
        selectedOptionId: c.selectedOption?.id || "",
        extraIds: (c.selectedExtras || []).map((e) => e.id)
      }
    ])
  );

// initialItem: the item as it was sent to checkout, when the customer comes back to change it
const CustomizeModal = ({ product, isOpen, onClose, initialItem = null }) => {
  const navigate = useNavigate();
  const {
    url,
    stickers_list,
    settings,
    cartItems,
    cartDeliveryInfo,
    clearCart,
    addCustomizedItemToCart,
    startBuyNow,
    clearBuyNow,
    calculateDistanceToStore,
    calculateRouteToStore,
    computeDeliveryFee
  } = useContext(StoreContext);

  const hasCartDelivery = cartItems.length > 0 && !!cartDeliveryInfo;
  const [showLocationConflictModal, setShowLocationConflictModal] = useState(false);
  const [validationError, setValidationError] = useState("");

  const [customText, setCustomText] = useState(initialItem?.customText || "");
  const fontStyle = "modern";
  const [selectedStickers, setSelectedStickers] = useState(initialItem?.selectedStickers || []);
  // Cart item waiting for the customer to confirm the order preview (Order & Pay)
  const [previewItem, setPreviewItem] = useState(null);
  useEffect(() => {
    if (!isOpen) setPreviewItem(null);
  }, [isOpen]);
  const [stickerTab, setStickerTab] = useState(
    initialItem?.selectedStickers?.some((s) => s.stickerType === "Fixed") ? "Fixed" : "Mix"
  ); // 'Mix' or 'Fixed'

  // Gifts in this package and what the customer chose for each:
  // type -> { uploadedImage, initials, memorableDate, selectedOptionId }
  const components = componentsOf(product);
  const hasMug = components.some((c) => c.type === "mug");
  const [choices, setChoices] = useState(() => choicesFromItem(initialItem));
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Compact layout: one gift section open at a time (the first one to start), and a photo shown large when tapped
  const [openGift, setOpenGift] = useState("");
  const [zoomImage, setZoomImage] = useState("");
  // Which design is shown (1 original scrolling, 2 folding with header band, 3 step by step).
  const layout = DEFAULT_CUSTOMIZE_LAYOUT;
  // Used by the localhost design switcher while the designs were being compared:
  // const [layout, setLayoutState] = useState(() => {
  //   const saved = Number(localStorage.getItem("aura_customize_layout"));
  //   return [1, 2, 3].includes(saved) && import.meta.env.DEV ? saved : DEFAULT_CUSTOMIZE_LAYOUT;
  // });
  // const setLayout = (value) => {
  //   setLayoutState(value);
  //   localStorage.setItem("aura_customize_layout", String(value));
  // };
  // Step by step (design 3, packages only): which gift is shown; components.length = the review step
  const [step, setStep] = useState(0);
  const stepperOn = layout === 3 && components.length > 1;
  useEffect(() => {
    if (isOpen && product) setOpenGift(componentsOf(product)[0]?.type || "");
    if (isOpen) setStep(0);
    if (!isOpen) setZoomImage("");
  }, [isOpen, product]);

  const updateChoice = (type, patch) => {
    setChoices((prev) => ({ ...prev, [type]: { ...(prev[type] || {}), ...patch } }));
    setValidationError("");
  };

  // Mugs, colours, candles and chocolate start on the default the admin marked, or else the first option; the customer can change it (wine stays optional)
  useEffect(() => {
    if (!isOpen || !product) return;
    setChoices((prev) => {
      let next = prev;
      for (const comp of components) {
        const { kind, options: all } = getComponentOptions(comp);
        if (kind === "wine") continue; // optional
        // Choices that ran out are never preselected
        const options = all.filter((o) => !isChoiceOut(o));
        const current = prev[comp.type]?.selectedOptionId;
        if (options.length === 0 || options.some((o) => String(o._id) === current)) continue;
        const start = options.find((o) => o.isDefault) || options[0];
        next = { ...next, [comp.type]: { ...(prev[comp.type] || {}), selectedOptionId: String(start._id) } };
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, product]);

  // Quietly load the photos of the other choices too, so tapping one shows it at once
  useEffect(() => {
    if (!isOpen || !product || navigator.connection?.saveData) return;
    const timer = setTimeout(() => {
      for (const comp of components) {
        for (const opt of getComponentOptions(comp).options) {
          if (!opt.image || isChoiceOut(opt)) continue;
          const photo = new Image();
          photo.fetchPriority = "low"; // after the photos already on the screen
          photo.src = getImageUrl(opt.image, url, PHOTO_SIZE.medium);
        }
      }
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, product]);

  // The option (colour / chocolate / wine) chosen for a gift, from the package's own list
  const chosenOption = (comp) => {
    const { kind, options } = getComponentOptions(comp);
    const opt = options.find((o) => String(o._id) === choices[comp.type]?.selectedOptionId);
    return opt ? { kind, opt } : null;
  };
  // Optional extras the customer added to a gift
  const chosenExtras = (comp) =>
    extraChoices(comp).filter((o) => !isChoiceOut(o) && (choices[comp.type]?.extraIds || []).includes(String(o._id)));
  // Chosen options and extras plus the fee for a written name (single mug only; free in a package)
  const extrasTotal =
    components.reduce(
      (sum, comp) =>
        sum +
        (Number(chosenOption(comp)?.opt.extraPrice) || 0) +
        chosenExtras(comp).reduce((s, o) => s + (Number(o.extraPrice) || 0), 0),
      0
    ) +
    (hasMug ? mugNameFee(customText, components.length > 1) : 0);
  const [isOutsideAddis, setIsOutsideAddis] = useState(false);
  // Quantity is always 1 per cart item — add another item to the cart for more

  // Check if coordinates fall outside the greater Addis Ababa metropolitan area
  const isLocationOutsideAddis = (lat, lng) => {
    if (!lat || !lng) return false;
    // Addis Ababa metropolitan area coordinates range
    if (lat < 8.80 || lat > 9.15 || lng < 38.62 || lng > 38.95) {
      return true;
    }
    return false;
  };

  // Written name change handler: max 7 chars, only English letters, numbers, spaces
  const handleWrittenNameChange = (e) => {
    const raw = e.target.value;
    const filtered = raw.replace(/[^a-zA-Z0-9 ]/g, "").slice(0, 7);
    setCustomText(filtered);
  };

  // Delivery vs Pickup
  const [deliveryType, setDeliveryType] = useState("Delivery");
  const [customerLocation, setCustomerLocation] = useState("");
  const [customerCoordinates, setCustomerCoordinates] = useState(null);
  const [calculatedDistance, setCalculatedDistance] = useState(0);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [isRouting, setIsRouting] = useState(false);
  const [routeDuration, setRouteDuration] = useState(null);
  const [isRoadRoute, setIsRoadRoute] = useState(false);
  const routingReqRef = useRef(0);

  // Place search & geocoding state
  const [placeSearchQuery, setPlaceSearchQuery] = useState("");
  const [placeSearchResults, setPlaceSearchResults] = useState([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [isResolvingAddress, setIsResolvingAddress] = useState(false);
  const searchTimeoutRef = useRef(null);
  const searchContainerRef = useRef(null);

  // Close search dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setShowSearchDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handlePlaceSearchInput = (val) => {
    setPlaceSearchQuery(val);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    if (!val.trim()) {
      setPlaceSearchResults([]);
      setShowSearchDropdown(false);
      setIsSearchingPlaces(false);
      return;
    }

    setIsSearchingPlaces(true);
    setShowSearchDropdown(true);

    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchAddisPlaces(val);
        setPlaceSearchResults(results);
      } catch (err) {
        console.error("Place search error:", err);
      } finally {
        setIsSearchingPlaces(false);
      }
    }, 250);
  };

  const handleSelectPlaceResult = (result) => {
    const fullPlaceName = `${result.title}, ${result.subtitle}`;
    setPlaceSearchQuery(result.title);
    setShowSearchDropdown(false);
    setCustomerLocation(fullPlaceName);

    if (mapRef.current) {
      mapRef.current.setView([result.lat, result.lng], 15, { animate: true });
      placeCustomerPin(result.lat, result.lng, mapRef.current, false, fullPlaceName);
    }
  };

  // Map refs
  const mapRef = useRef(null);         // leaflet map instance
  const mapContainerRef = useRef(null);// DOM container
  const customerMarkerRef = useRef(null);
  const storeMarkerRef = useRef(null);
  const lineRef = useRef(null);

  const storeCoords = settings.storeCoordinates || { lat: 8.9956, lng: 38.7891 };

  // Filter available stickers for this product
  const availableStickers = stickers_list.filter((sticker) => {
    if (!product?.stickers || product.stickers.length === 0) return true;
    return product.stickers.includes(sticker.name) || product.stickers.includes(sticker._id);
  });

  // Classify stickers into Mix and Fixed
  const mixStickers = availableStickers.filter((s) => (s.stickerType || "Mix") === "Mix");
  const fixedStickers = availableStickers.filter((s) => (s.stickerType || "Mix") === "Fixed");


  // ── LOCK BODY SCROLL & ESC KEY LISTENER ─────────────────────────────
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Sync with established cart delivery info when opening modal
  useEffect(() => {
    if (!isOpen) return;
    if (hasCartDelivery && cartDeliveryInfo) {
      setDeliveryType(cartDeliveryInfo.deliveryType || "Delivery");
      setCustomerCoordinates(cartDeliveryInfo.customerCoordinates || null);
      setCustomerLocation(cartDeliveryInfo.customerLocation || "");
      setCalculatedDistance(cartDeliveryInfo.distanceKm || 0);
      setDeliveryFee(cartDeliveryInfo.deliveryFee || 0);
      setRouteDuration(cartDeliveryInfo.routeDuration || null);
      setIsRoadRoute(Boolean(cartDeliveryInfo.routeCoordinates && cartDeliveryInfo.routeCoordinates.length > 0));
    }
  }, [isOpen, hasCartDelivery, cartDeliveryInfo]);

  // ── INITIALIZE MAP ──────────────────────────────────────────
  useEffect(() => {
    if (!isOpen || !product || deliveryType !== "Delivery") return;

    // Small delay so the container is visible in the DOM
    const timer = setTimeout(() => {
      if (!mapContainerRef.current) return;
      if (mapRef.current) return; // already initialized

      const center = [storeCoords.lat, storeCoords.lng];
      const map = L.map(mapContainerRef.current, {
        center,
        zoom: 13,
        zoomControl: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      // Store pin (fixed, red)
      storeMarkerRef.current = L.marker([storeCoords.lat, storeCoords.lng], {
        icon: makeColorIcon("#ef4444"),
        title: settings.storeName || "Store Location",
      }).addTo(map).bindPopup(`<b>📍 ${settings.storeName || "Aura Store"}</b>`);

      mapRef.current = map;

      // If cart already has a location, place its pin and route immediately
      if (hasCartDelivery && cartDeliveryInfo?.customerCoordinates) {
        placeCustomerPin(
          cartDeliveryInfo.customerCoordinates.lat,
          cartDeliveryInfo.customerCoordinates.lng,
          map,
          true
        );
      }

      // Allow clicking the map to drop a delivery pin (if not locked to cart)
      map.on("click", (e) => {
        if (hasCartDelivery) {
          setShowLocationConflictModal(true);
        } else {
          placeCustomerPin(e.latlng.lat, e.latlng.lng, map, false);
        }
      });
    }, 150);

    return () => clearTimeout(timer);
  }, [isOpen, product, deliveryType, hasCartDelivery]);

  // Destroy map when switching to Pickup or closing
  useEffect(() => {
    if (deliveryType === "Pickup" && mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
      customerMarkerRef.current = null;
      storeMarkerRef.current = null;
      lineRef.current = null;
    }
  }, [deliveryType]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  const placeCustomerPin = async (lat, lng, map, isLocked = false, customPlaceName = null) => {
    const m = map || mapRef.current;
    if (!m) return;

    setValidationError("");
    const coords = { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
    setCustomerCoordinates(coords);

    const outside = isLocationOutsideAddis(lat, lng);
    setIsOutsideAddis(outside);
    if (outside && !isLocked) {
      toast.warn("⚠️ Note: We do not deliver outside Addis Ababa. Please choose Store Pickup or mark a location within Addis Ababa.");
    }

    // Remove existing customer marker & line
    if (customerMarkerRef.current) {
      customerMarkerRef.current.remove();
    }
    if (lineRef.current) {
      lineRef.current.remove();
    }

    const canDrag = !isLocked && !hasCartDelivery;

    // Determine initial place name: customPlaceName > existing shared location > nearest known Addis place
    const initialLocationName =
      customPlaceName ||
      (hasCartDelivery && cartDeliveryInfo?.customerLocation
        ? cartDeliveryInfo.customerLocation
        : getNearestAddisPlace(lat, lng));

    if (!hasCartDelivery || !customerLocation || customPlaceName) {
      setCustomerLocation(initialLocationName);
    }

    // Place customer pin (blue)
    const marker = L.marker([lat, lng], {
      icon: makeColorIcon("#2563eb"),
      draggable: canDrag,
      title: canDrag ? initialLocationName : "Shared Cart Delivery Location (Locked)",
    }).addTo(m).bindPopup(
      canDrag
        ? `<b>📍 ${initialLocationName}</b><br><small>Drag pin to fine-tune</small>`
        : `<b>📍 ${initialLocationName}</b><br><small>All items in this cart deliver here</small>`
    );

    if (canDrag) {
      marker.openPopup();
      marker.on("dragend", (e) => {
        const pos = e.target.getLatLng();
        placeCustomerPin(pos.lat, pos.lng, m, false);
      });
    }

    customerMarkerRef.current = marker;

    // Temporary direct polyline while road route is being calculated
    lineRef.current = L.polyline(
      [[storeCoords.lat, storeCoords.lng], [lat, lng]],
      { color: "#2563eb", weight: 3, dashArray: "6 4", opacity: 0.55 }
    ).addTo(m);

    setIsRouting(true);
    const reqId = ++routingReqRef.current;

    // Background address refinement via reverse geocoding if user clicked or dragged manually
    if (!isLocked && !customPlaceName && !hasCartDelivery) {
      setIsResolvingAddress(true);
      reverseGeocodeCoordinates(lat, lng)
        .then((resolvedName) => {
          if (reqId === routingReqRef.current && resolvedName) {
            setCustomerLocation(resolvedName);
            if (customerMarkerRef.current) {
              customerMarkerRef.current.bindPopup(
                `<b>📍 ${resolvedName}</b><br><small>Drag pin to fine-tune</small>`
              );
            }
          }
        })
        .catch((err) => {
          console.warn("Reverse geocode fallback used:", err);
        })
        .finally(() => {
          if (reqId === routingReqRef.current) {
            setIsResolvingAddress(false);
          }
        });
    }

    try {
      const route = await calculateRouteToStore(lat, lng);
      // Discard result if user moved pin in the meantime
      if (reqId !== routingReqRef.current) return;

      if (lineRef.current) {
        lineRef.current.remove();
      }

      if (route.isRoadRoute && route.coordinates.length > 0) {
        // Draw the actual driving route along streets
        lineRef.current = L.polyline(route.coordinates, {
          color: "#2563eb",
          weight: 4,
          opacity: 0.85,
          lineJoin: "round",
          lineCap: "round",
        }).addTo(m);
        setIsRoadRoute(true);
        setRouteDuration(route.durationMin);
      } else {
        // Fallback straight dashed line
        lineRef.current = L.polyline(
          [[storeCoords.lat, storeCoords.lng], [lat, lng]],
          { color: "#2563eb", weight: 3, dashArray: "6 4", opacity: 0.65 }
        ).addTo(m);
        setIsRoadRoute(false);
        setRouteDuration(null);
      }

      setCalculatedDistance(route.distanceKm);
      setDeliveryFee(computeDeliveryFee(route.distanceKm));

      // Fit map view smoothly to show the route between store and customer
      if (lineRef.current && m) {
        m.fitBounds(lineRef.current.getBounds(), { padding: [35, 35], maxZoom: 15 });
      }
    } catch (err) {
      if (reqId !== routingReqRef.current) return;
      console.error("Routing error:", err);
      const fallbackDist = calculateDistanceToStore(lat, lng);
      setCalculatedDistance(fallbackDist);
      setDeliveryFee(computeDeliveryFee(fallbackDist));
      setIsRoadRoute(false);
      setRouteDuration(null);
    } finally {
      if (reqId === routingReqRef.current) {
        setIsRouting(false);
      }
    }
  };

  // Reset distance & routing when switching to Pickup
  useEffect(() => {
    if (deliveryType === "Pickup") {
      setCalculatedDistance(0);
      setDeliveryFee(0);
      setIsRoadRoute(false);
      setRouteDuration(null);
    }
  }, [deliveryType]);

  const handleToggleDeliveryType = (type) => {
    if (hasCartDelivery && type !== cartDeliveryInfo.deliveryType) {
      setShowLocationConflictModal(true);
      return;
    }
    setDeliveryType(type);
    setValidationError("");
  };

  const toggleSticker = (sticker) => {
    const isOut = typeof sticker.stockQuantity === "number" && sticker.stockQuantity <= 0;
    if (isOut) {
      toast.warning(`"${sticker.name}" is sold out!`);
      return;
    }

    // const isFixed = (sticker.stickerType || "Mix") === "Fixed" || fixedStickers.some((f) => f.name === sticker.name) || stickerTab === "Fixed";
    // const isAlreadySelected = selectedStickers.some((s) => s.name === sticker.name);
    const isFixed = sticker.stickerType
      ? sticker.stickerType === "Fixed"
      : fixedStickers.some((f) => sameSticker(f, sticker)) || stickerTab === "Fixed";
    const isAlreadySelected = selectedStickers.some((s) => sameSticker(s, sticker));

    if (isFixed) {
      if (isAlreadySelected) {
        setSelectedStickers([]);
      } else {
        // Fixed stickers do not allow multiple selections and automatically deselect any previously selected Mixed stickers
        setSelectedStickers([
          { name: sticker.name, image: sticker.image, id: stickerKey(sticker), stickerType: "Fixed" }
        ]);
      }
    } else {
      // Mixed sticker
      if (isAlreadySelected) {
        setSelectedStickers(selectedStickers.filter((s) => !sameSticker(s, sticker)));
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
        // Selecting a Mixed sticker automatically deselects any previously selected Fixed stickers, allowing multiple Mixed stickers
        const currentMixOnly = selectedStickers.filter(
          (s) => (s.stickerType || "Mix") !== "Fixed" && !fixedStickers.some((f) => sameSticker(f, s))
        );
        setSelectedStickers([
          ...currentMixOnly,
          { name: sticker.name, image: sticker.image, id: stickerKey(sticker), stickerType: "Mix" }
        ]);
      }
    }
  };

  const handleDetectLocation = () => {
    if (hasCartDelivery) {
      setShowLocationConflictModal(true);
      return;
    }
    if (!("geolocation" in navigator)) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }
    setDetectingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setDetectingLocation(false);
        placeCustomerPin(latitude, longitude, null, false);
        // Pan map to user location
        if (mapRef.current) {
          mapRef.current.setView([latitude, longitude], 15);
        }
        toast.success("📍 Location pinned on map! Drag the blue pin to adjust.");
      },
      (error) => {
        setDetectingLocation(false);
        toast.error("Could not get GPS location. Please tap on the map to pin your delivery spot.");
      }
    );
  };

  // Message for one gift whose personalisation is incomplete, or ""
  const giftError = (comp) => {
    const c = choices[comp.type] || {};
    const label = componentInfo(comp).label.toLowerCase();
    const hasOptions = getComponentOptions(comp).options.length > 0;
    // The mug and mirror photos are now uploaded by the admin, so customers no longer send one
    // if (comp.type === "mirror" && !c.uploadedImage) return "Please upload the photo for the mirror 📷";
    // The mirror letter is optional now
    // if (comp.type === "mirror" && !/^[A-Z]$/.test(c.initials || "")) return "Please enter one initial letter (A-Z) for the mirror.";
    // Wine glass initials and date are optional; only half-filled initials are refused
    if (comp.type === "wineglass" && c.initials && !/^[A-Z]{2}$/.test(c.initials)) return "Please enter both initials (A-Z) for the wine glasses, or leave them empty.";
    // if (comp.type === "wineglass" && !c.memorableDate) return "Please choose your memorable date 💞";
    const { kind } = getComponentOptions(comp);
    if (hasOptions && kind !== "wine" && !chosenOption(comp)) {
      return kind === "color" ? `Please choose a colour for the ${label} 🎨` : `Please choose your ${label} ${componentInfo(comp).icon}`;
    }
    return "";
  };

  // The first incomplete gift: { message, type }, or null when everything is filled in
  const getPersonalisationError = () => {
    if (uploadingPhoto) return { message: "Please wait for your photo to finish uploading.", type: "" };
    for (const comp of components) {
      const message = giftError(comp);
      if (message) return { message, type: comp.type };
    }
    return null;
  };

  // Scroll to the gift that still needs filling in, focus its field and flash it
  const goToIncompleteGift = (type, alreadyOpened = false) => {
    // Step by step: go to that gift's step first
    if (type && !alreadyOpened && stepperOn) {
      const idx = components.findIndex((c) => c.type === type);
      if (idx >= 0 && idx !== step) {
        setStep(idx);
        setTimeout(() => goToIncompleteGift(type, true), 80);
        return;
      }
    }
    // Open that gift's section first, then find the field once it is on screen
    if (type && !alreadyOpened && openGift !== type) {
      setOpenGift(type);
      setTimeout(() => goToIncompleteGift(type, true), 80);
      return;
    }
    const block = document.querySelector(`[data-gift="${type}"]`);
    if (!block) return;
    const field = block.querySelector("input:not([type=hidden]), .color-swatch, .option-choice-card");
    const target = field?.closest(".cust-section-box") || block;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.remove("needs-attention");
    void target.offsetWidth; // restart the flash if it is already showing
    target.classList.add("needs-attention");
    setTimeout(() => target.classList.remove("needs-attention"), 2200);
    if (field && field.tagName === "INPUT") setTimeout(() => field.focus({ preventScroll: true }), 350);
  };

  const handleAddToCart = (directCheckout = false) => {
    const personalisationError = getPersonalisationError();
    if (personalisationError) {
      // Take the customer straight to the field instead of showing a box in the footer
      toast.error(personalisationError.message);
      goToIncompleteGift(personalisationError.type);
      return;
    }

    /* Pickup / delivery is now chosen on the Order & Pay page, not per item.
    if (deliveryType === "Delivery" && !customerCoordinates) {
      const msg = "Please choose your delivery location on the map (or select Store Pickup) to proceed 📍";
      setValidationError(msg);
      toast.error(msg);
      if (mapContainerRef.current) {
        mapContainerRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    if (deliveryType === "Delivery" && isOutsideAddis) {
      toast.error("Addis Ababa Delivery Only: We do not offer delivery outside Addis Ababa");
      return;
    }
    */
    setValidationError("");

    const payload = {
      foodId: product._id,
      name: product.name,
      price: product.price + extrasTotal,
      basePrice: product.price,
      image: product.image,
      quantity: 1,
      // The mug's name and stickers are also kept on the item itself (cart editing, sticker stock)
      customText: hasMug ? customText : "",
      selectedStickers: hasMug ? selectedStickers : [],
      components: components.map((comp) => {
        const c = choices[comp.type] || {};
        const chosen = chosenOption(comp);
        return {
          type: comp.type,
          ...(comp.custom ? { custom: { label: comp.custom.label, icon: comp.custom.icon } } : {}),
          uploadedImage: comp.type === "mug" || comp.type === "mirror" ? c.uploadedImage || "" : "",
          customText: comp.type === "mug" ? customText : comp.custom?.text ? (c.customText || "").trim() : "",
          initials: ["mirror", "wineglass"].includes(comp.type) ? c.initials || "" : "",
          memorableDate: comp.type === "wineglass" ? c.memorableDate || "" : "",
          selectedOption: chosen
            ? {
                kind: chosen.kind,
                id: String(chosen.opt._id),
                name: chosen.opt.name,
                image: chosen.opt.image || "",
                hex: chosen.opt.hex || "",
                extraPrice: Number(chosen.opt.extraPrice) || 0
              }
            : null,
          ...(comp.custom
            ? {
                selectedExtras: chosenExtras(comp).map((o) => ({
                  id: String(o._id),
                  name: o.name,
                  image: o.image || "",
                  extraPrice: Number(o.extraPrice) || 0
                }))
              }
            : {})
        };
      }),
      // Delivery is chosen at checkout now
      // deliveryType,
      // distanceKm: calculatedDistance,
      // deliveryFee,
      // customerLocation: deliveryType === "Delivery" ? customerLocation : "Store Pickup",
      // customerCoordinates,
    };

    // Step by step: the customer already saw the review step, so go straight to Order & Pay
    if (directCheckout && stepperOn) {
      startBuyNow(payload);
      navigate("/order", { state: { fromItem: true } });
      return;
    }

    // Order & Pay: show the customer a preview of the order first
    if (directCheckout) {
      setPreviewItem(payload);
      return;
    }

    addCustomizedItemToCart(payload);
    onClose();
  };

  // The customer confirmed the preview: add it and go to Order & Pay
  const confirmPreview = () => {
    if (!previewItem) return;
    // Order & Pay checks out this item on its own; the cart is left as it is
    // addCustomizedItemToCart(previewItem);
    startBuyNow(previewItem);
    // The window stays in the history, so "Back" at checkout returns to it
    navigate("/order", { state: { fromItem: true } });
  };

  if (!isOpen || !product) return null;

  const itemPrice = product.price + extrasTotal;
  const isPackage = components.length > 1;
  // A single colour item previews the chosen colour's photo; a package always shows its own photo
  const previewOption = !isPackage ? chosenOption(components[0])?.opt : null;
  // const itemTotal = itemPrice + (deliveryType === "Delivery" ? deliveryFee : 0);

  // What was chosen for one gift, in a few words ("AURA" · 2 stickers, K, Black)
  const giftSummary = (comp) => {
    const c = choices[comp.type] || {};
    return [
      comp.type === "mug" && customText ? `"${customText}"` : "",
      comp.type === "mug" && selectedStickers.length
        ? `${selectedStickers.length} sticker${selectedStickers.length > 1 ? "s" : ""}`
        : "",
      comp.custom?.text && c.customText ? `"${c.customText}"` : "",
      c.initials || "",
      c.memorableDate || "",
      chosenOption(comp)?.opt?.name || "",
      ...chosenExtras(comp).map((o) => o.name)
    ]
      .filter(Boolean)
      .join(" · ");
  };


  // Stickers and written name for the mug
  const renderMugSections = () => (
    <>
            {/* The written name comes first, then the stickers */}
            {/* Written Name (Max 7 characters, English words & numbers only) */}
            <div className="cust-section-box">
              <div className="section-title-row">
                <label className="cust-section-title">
                  ✍️ Written Name <span className="optional-tag">{components.length > 1 ? "(Optional)" : `(Optional, +${MUG_NAME_FEE} ${settings.currency})`}</span>
                </label>
                <span 
                  className="char-count-badge" 
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: "600",
                    color: customText.length >= 7 ? "#dc2626" : "#64748b"
                  }}
                >
                  {/* {customText.length}/7 characters */}
                  {customText.length}/7
                </span>
              </div>

              <div className="custom-text-input-wrap">
                <input
                  type="text"
                  maxLength={7}
                  className="form-input custom-print-input"
                  placeholder="e.g. AURA / NO. 7"
                  value={customText}
                  onChange={handleWrittenNameChange}
                />
              </div>
            </div>

            {/* Sticker Selection (Classified into Mix and Fixed) */}
            <div className="cust-section-box">
              <div className="section-title-row">
                <label className="cust-section-title">
                  ✨ Select Stickers
                </label>
                <span className="selection-count-badge">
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
              {/* Classification Tabs: Mix vs Fixed */}
              <div className="sticker-class-tabs">
                <button
                  type="button"
                  className={`sticker-tab-btn ${stickerTab === "Mix" ? "active" : ""}`}
                  onClick={() => setStickerTab("Mix")}
                >
                  🎨 Mix ({mixStickers.length})
                </button>
                <button
                  type="button"
                  className={`sticker-tab-btn ${stickerTab === "Fixed" ? "active" : ""}`}
                  onClick={() => setStickerTab("Fixed")}
                >
                  📌 Fixed ({fixedStickers.length})
                </button>
              </div>

              {/* Scrollable Sticker Section (2 per row) */}
              <StickerScroll className="cust-stickers-scroll-wrap">
                <div className="cust-stickers-grid">
                  {(stickerTab === "Mix" ? mixStickers : fixedStickers).length === 0 ? (
                    <p className="no-stickers-note">
                      No {stickerTab.toLowerCase()} stickers available for this item.
                    </p>
                  ) : (
                    (stickerTab === "Mix" ? mixStickers : fixedStickers).map((st) => {
                      const isSelected = selectedStickers.some((s) => sameSticker(s, st));
                      const isOut = typeof st.stockQuantity === "number" && st.stockQuantity <= 0;
                      return (
                        <div
                          key={st._id}
                          className={`cust-sticker-card ${isSelected ? "selected" : ""} ${isOut ? "is-out-of-stock disabled" : ""}`}
                          onClick={() => {
                            if (isOut) {
                              toast.warning(`"${st.name}" is sold out!`);
                              return;
                            }
                            toggleSticker(st);
                          }}
                          title={isOut ? `"${st.name}" is sold out` : isSelected ? `Selected: ${st.name}` : `Select ${st.name}`}
                          aria-disabled={isOut}
                        >
                          <div className="cust-sticker-img-container">
                            <img
                              src={getImageUrl(st.image, url, PHOTO_SIZE.small)}
                              alt={st.name}
                              className="cust-sticker-img"
                            />
                            {isOut && <span className="cust-sticker-out-flag">Sold Out</span>}
                            {isSelected && !isOut && (
                              <span className="cust-sticker-check-icon">✓</span>
                            )}
                          </div>
                          {/* Name on the picked card: removed because it made the card grow. "Selected Stickers" below shows it.
                          {isSelected && (
                            <div className="cust-sticker-selected-label">
                              <span className="cust-sticker-name">{st.name}</span>
                            </div>
                          )}
                          */}
                        </div>
                      );
                    })
                  )}
                </div>
              </StickerScroll>

              {/* Note placed right below the scrollable sticker section */}
              {/* Mix note: removed, the 0/3 badge already says it
              {stickerTab === "Mix" && (
                <div className="mix-theme-note-card">
                  <span className="mix-note-icon">💡</span>
                  <div className="mix-note-text">
                    <strong>Note:</strong> Up to {MAX_MIX_STICKERS} stickers allowed
                  </div>
                </div>
              )}
              */}

              {stickerTab === "Fixed" && (
                <div className="mix-theme-note-card" style={{ background: "#fef3c7", borderColor: "#fde68a" }}>
                  <span className="mix-note-icon">📌</span>
                  <div className="mix-note-text" style={{ color: "#92400e" }}>
                    <strong>Note:</strong> Single stickers only
                  </div>
                </div>
              )}

              {/* Selected Stickers field below the note — always visible */}
              <div className="selected-stickers-summary-box">
                <div className="selected-stickers-summary-header">
                  <span className="summary-header-label">Selected Stickers ({selectedStickers.length})</span>
                  {selectedStickers.length > 0 && (
                    <button
                      type="button"
                      className="btn-clear-stickers-text"
                      onClick={() => setSelectedStickers([])}
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {selectedStickers.length > 0 ? (
                  <div className="selected-stickers-names-chips">
                    {selectedStickers.map((s, idx) => (
                      <span key={idx} className="selected-sticker-name-chip">
                        {s.image && <img src={getImageUrl(s.image, url, PHOTO_SIZE.small)} alt="" className="chip-mini-img" />}
                        <span className="chip-name-label">{s.name}</span>
                        <button
                          type="button"
                          className="chip-remove-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSticker(s);
                          }}
                          title={`Remove ${s.name}`}
                          aria-label={`Remove ${s.name}`}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="no-selected-stickers-hint">
                    No stickers selected yet. Tap any sticker above to select.
                  </p>
                )}
              </div>
            </div>
    </>
  );

  return ReactDOM.createPortal(
    <div className="modal-backdrop customize-full-page">
      <div
        className={`customize-modal-card fade-in layout-${layout} cm-styled`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Grab Bar */}
        <div className="sheet-grab-bar mobile-only">
          <div className="grab-pill"></div>
        </div>

        {/* Header — design 1: plain title */}
        {/* Design 1 used to have this plain white title; it now shares the header band below */}
        {false && layout === 1 && (
          <div className="customize-modal-header">
            <div className="header-text-block">
              <h2 className="cust-product-title">Customize {product.name}</h2>
            </div>
            <button className="modal-close-btn" onClick={onClose} aria-label="Close">✕</button>
          </div>
        )}
        {/* Header band (designs 2 and 3): photo, name and price of what is being personalised */}
        {/* Header band: every design */}
        {(
        <div className="customize-modal-header cust-hero-header">
          <button
            type="button"
            className="cust-hero-thumb"
            onClick={() => setZoomImage(previewOption?.image || product.image)}
            aria-label="See the photo larger"
          >
            <img src={getImageUrl(previewOption?.image || product.image, url, PHOTO_SIZE.small)} alt={product.name} />
          </button>
          <div className="header-text-block">
            <span className="cust-hero-kicker">{isPackage ? `🎁 Package · ${components.length} items` : "✨ Personalise your gift"}</span>
            {/* <h2 className="cust-product-title">Customize {product.name}</h2> */}
            <h2 className="cust-product-title">{product.name}</h2>
            <span className="cust-hero-price">
              {itemPrice} <small>{settings.currency}</small>
            </span>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        )}

        <div className="customize-modal-body">
          {/* Design switcher, used while comparing the designs (design 1 was chosen)
          {import.meta.env.DEV && (
            <div className="layout-switcher">
              <span>Design:</span>
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={layout === n ? "active" : ""}
                  onClick={() => {
                    setLayout(n);
                    setStep(0);
                  }}
                >
                  {n === 1 ? "1 Scrolling" : n === 2 ? "2 Folding" : "3 Step by step"}
                </button>
              ))}
            </div>
          )}
          */}

          {/* Design 1: small photo, name and price row; designs 2 and 3 show these in the header band */}
          {product.description && !(stepperOn && step > 0) && (
            <p className="cust-hero-desc">{product.description}</p>
          )}
          {/* Design 1 (the original scrolling window): the big photo with name and price at the top */}
          {/* Not shown now: the header band already has the photo, name and price */}
          {false && layout === 1 && (
            <div className="live-preview-box">
              <div className="preview-image-container">
                <img
                  src={getImageUrl(previewOption?.image || product.image, url)}
                  alt={previewOption ? `${product.name} — ${previewOption.name}` : product.name}
                  className="preview-base-img"
                />
                {!isPackage && hasMug && customText && (
                  <div className={`live-custom-text-overlay ${fontStyle.toLowerCase()}`}>
                    <span>{customText}</span>
                  </div>
                )}
              </div>
              <div className="preview-meta">
                <h3 className="product-modal-name">{product.name}</h3>
                <p className="product-modal-price">
                  {itemPrice} <span className="currency-tag">{settings.currency}</span>
                </p>
                {product.description && <p className="product-modal-desc">{product.description}</p>}
              </div>
            </div>
          )}

          {/* Small photo / name / price row (an earlier compact version, not used now) */}
          <div className="compact-product-row" hidden>
            <button
              type="button"
              className="compact-product-thumb"
              onClick={() => setZoomImage(previewOption?.image || product.image)}
              aria-label="See the photo larger"
            >
              <img src={getImageUrl(previewOption?.image || product.image, url, PHOTO_SIZE.small)} alt={product.name} />
            </button>
            <div className="compact-product-info">
              <h3>{product.name}</h3>
              <p>
                {itemPrice} <span className="currency-tag">{settings.currency}</span>
              </p>
              {product.description && <span className="compact-product-desc">{product.description}</span>}
            </div>
          </div>

          {/* Top Live Preview Banner — replaced by the compact row above (kept for reference)
          <div className="live-preview-box">
            <div className="preview-image-container">
              <img
                src={getImageUrl(previewOption?.image || product.image, url)}
                alt={previewOption ? `${product.name} — ${previewOption.name}` : product.name}
                className="preview-base-img"
              />
              {!isPackage && hasMug && customText && (
                <div className={`live-custom-text-overlay ${fontStyle.toLowerCase()}`}>
                  <span>{customText}</span>
                </div>
              )}
            </div>

            <div className="preview-meta">
              <h3 className="product-modal-name">{product.name}</h3>
              <p className="product-modal-price">
                {itemPrice} <span className="currency-tag">{settings.currency}</span>
              </p>
              {product.description && (
                <p className="product-modal-desc">{product.description}</p>
              )}
            </div>
          </div>
          */}

          {/* Step by step: the steps along the top (tap one to jump to it) */}
          {stepperOn && (
            <div className="step-bar">
              {[...components, { type: "__review" }].map((comp, idx) => {
                const isReview = comp.type === "__review";
                const info = isReview ? { icon: "👀", label: "Review" } : componentInfo(comp);
                const done = !isReview && !giftError(comp);
                return (
                  <button
                    key={comp.type}
                    type="button"
                    className={`step-dot ${idx === step ? "current" : ""} ${done ? "done" : ""}`}
                    onClick={() => setStep(idx)}
                    title={info.label}
                  >
                    <span className="step-dot-icon">{done && idx !== step ? "✓" : info.icon}</span>
                    <span className="step-dot-label">{info.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Form Sections */}
          <div className="cust-form-sections">
            {/* One block per gift in the package */}
            {/* Packages: one folding section per gift — tap a gift to open it; "Next" moves on to the following one */}
            {components.map((comp, idx) => {
              const info = componentInfo(comp);
              // Design 1 shows every gift open, one after another (no folding)
              const isGiftOpen = !isPackage || stepperOn || layout === 1 || openGift === comp.type;
              const chosen = chosenOption(comp)?.opt;
              const thumb = chosen?.image || comp.image || "";
              const done = !giftError(comp);
              const nextComp = components[idx + 1];
              // Short summary shown on a closed gift ("Red", "Name: AURA", "Initial: K")
              const summary = giftSummary(comp);
              // Step by step: only the current gift is shown
              if (stepperOn && idx !== step) return null;
              return (
                <div
                  key={comp.type}
                  data-gift={comp.type}
                  className={
                    !isPackage
                      ? "gift-single-card"
                      : layout === 1
                      ? "gift-component-block gift-fold gift-scroll-card"
                      : `gift-component-block gift-fold ${isGiftOpen ? "open" : ""}`
                  }
                >
                  {/* Step by step: the gift's photo and name, with "Step 2 of 5" */}
                  {stepperOn && (
                    <div className="gift-fold-header step-gift-header">
                      {thumb ? (
                        <button
                          type="button"
                          className="gift-fold-thumb"
                          onClick={() => setZoomImage(thumb)}
                          aria-label={`See the ${info.label} photo larger`}
                        >
                          <img src={getImageUrl(thumb, url, PHOTO_SIZE.small)} alt={info.label} />
                        </button>
                      ) : (
                        <span className="gift-fold-thumb icon">{info.icon}</span>
                      )}
                      <div className="gift-fold-title">
                        <span className="gift-fold-name">
                          {info.icon} {info.label}
                        </span>
                        <span className="gift-fold-summary">
                          Step {idx + 1} of {components.length}
                        </span>
                      </div>
                      <span className={`gift-fold-status ${done ? "done" : ""}`}>{done ? "✓" : "!"}</span>
                    </div>
                  )}
                  {/* Design 1: the gift's name and ✓ on a title row; its big photo and fields follow, always open */}
                  {isPackage && layout === 1 && (
                    <div className="gift-fold-header">
                      <span className="gift-fold-thumb icon">{info.icon}</span>
                      <div className="gift-fold-title">
                        <span className="gift-fold-name">{info.label}</span>
                      </div>
                      <span className={`gift-fold-status ${done ? "done" : ""}`}>{done ? "✓" : "!"}</span>
                    </div>
                  )}
                  {isPackage && !stepperOn && layout !== 1 && (
                    <div className="gift-fold-header">
                      {thumb ? (
                        <button
                          type="button"
                          className="gift-fold-thumb"
                          onClick={() => setZoomImage(thumb)}
                          aria-label={`See the ${info.label} photo larger`}
                        >
                          <img src={getImageUrl(thumb, url, PHOTO_SIZE.small)} alt={info.label} />
                        </button>
                      ) : (
                        <span className="gift-fold-thumb icon">{info.icon}</span>
                      )}
                      <button
                        type="button"
                        className="gift-fold-title"
                        onClick={() => setOpenGift(isGiftOpen ? "" : comp.type)}
                        aria-expanded={isGiftOpen}
                      >
                        <span className="gift-fold-name">
                          {info.icon} {info.label}
                        </span>
                        {!isGiftOpen && summary && <span className="gift-fold-summary">{summary}</span>}
                      </button>
                      <span className={`gift-fold-status ${done ? "done" : ""}`}>{done ? "✓" : "!"}</span>
                      {/* Arrow: design 1 a plain arrow (tap the name), design 2 a button that opens / closes this gift */}
                      {layout === 1 ? (
                        <span className="gift-fold-chevron">{isGiftOpen ? "▴" : "▾"}</span>
                      ) : (
                        <button
                          type="button"
                          className={`gift-fold-chevron ${isGiftOpen ? "open" : ""}`}
                          onClick={() => setOpenGift(isGiftOpen ? "" : comp.type)}
                          aria-expanded={isGiftOpen}
                          aria-label={isGiftOpen ? `Close ${info.label}` : `Open ${info.label}`}
                        >
                          ▾
                        </button>
                      )}
                    </div>
                  )}
                  {isGiftOpen && (
                    <div className="gift-fold-body">
                      <GiftComponentFields
                        comp={comp}
                        value={choices[comp.type] || {}}
                        onChange={(patch) => updateChoice(comp.type, patch)}
                        url={url}
                        currency={settings.currency}
                        onUploadingChange={setUploadingPhoto}
                        hidePhoto={isPackage && layout !== 1}
                      />
                      {comp.type === "mug" && renderMugSections()}
                      {/* "Next" button: design 1 only (design 2 uses the arrows, design 3 the footer buttons) */}
                      {/* "Next" button: not used (design 2 uses the arrows, design 3 the footer buttons) */}
                      {false && isPackage && nextComp && (
                        <button
                          type="button"
                          className="gift-fold-next"
                          onClick={() => {
                            const message = giftError(comp);
                            if (message) {
                              toast.error(message);
                              goToIncompleteGift(comp.type, true);
                              return;
                            }
                            setOpenGift(nextComp.type);
                            setTimeout(() => {
                              document
                                .querySelector(`[data-gift="${nextComp.type}"]`)
                                ?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }, 60);
                          }}
                        >
                          Next: {componentInfo(nextComp).icon} {componentInfo(nextComp).label} ›
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Step by step, last step: review everything before Add to Cart / Order & Pay */}
            {stepperOn && step === components.length && (
              <div className="step-review">
                <h4 className="step-review-title">👀 Review your gift</h4>
                {components.map((comp, idx) => {
                  const info = componentInfo(comp);
                  const thumb = chosenOption(comp)?.opt?.image || comp.image || "";
                  const message = giftError(comp);
                  return (
                    <div key={comp.type} className={`step-review-row ${message ? "missing" : ""}`}>
                      {thumb ? (
                        <img className="gift-fold-thumb" src={getImageUrl(thumb, url, PHOTO_SIZE.small)} alt={info.label} />
                      ) : (
                        <span className="gift-fold-thumb icon">{info.icon}</span>
                      )}
                      <div className="step-review-text">
                        <strong>
                          {info.icon} {info.label}
                        </strong>
                        <span>{message || giftSummary(comp) || "As shown"}</span>
                      </div>
                      <button type="button" className="step-review-change" onClick={() => setStep(idx)}>
                        Change
                      </button>
                    </div>
                  );
                })}
                <div className="step-review-prices">
                  <div>
                    <span>Package price</span>
                    <span>
                      {product.price} {settings.currency}
                    </span>
                  </div>
                  {hasMug && mugNameFee(customText, isPackage) > 0 && (
                    <div>
                      <span>+ Written name on the mug</span>
                      <span>
                        {MUG_NAME_FEE} {settings.currency}
                      </span>
                    </div>
                  )}
                  {components
                    .map((comp) => chosenOption(comp)?.opt)
                    .filter((opt) => Number(opt?.extraPrice) > 0)
                    .map((opt) => (
                      <div key={opt._id}>
                        <span>+ {opt.name}</span>
                        <span>
                          {opt.extraPrice} {settings.currency}
                        </span>
                      </div>
                    ))}
                  <div className="step-review-total">
                    <span>Item total</span>
                    <span>
                      {itemPrice} {settings.currency}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* ── Delivery map section: pickup / delivery is now chosen on the Order & Pay page. ──
                Kept for reference. To restore, remove this wrapper and un-escape the inner comment ends (star-backslash-slash). ──
            {/* 3. Fulfillment & Delivery Location *\/}
            <div className="cust-section-box">
              <label className="cust-section-title">
                📍 3. Fulfillment & Delivery Location
              </label>

              {/* Outside Addis Ababa Notice *\/}
              <div className="addis-delivery-notice-banner">
                <span className="addis-notice-icon">⚠️</span>
                <div className="addis-notice-text">
                  <strong>Addis Ababa Delivery Only: We do not offer delivery outside Addis Ababa</strong>
                </div>
              </div>

              {hasCartDelivery && (
                <div className="cart-locked-delivery-banner">
                  <div className="locked-banner-top">
                    <span className="locked-badge-icon">🔒 📍</span>
                    <div className="locked-text-wrap">
                      <h4 className="locked-title">Order Delivery Location (Shared Cart)</h4>
                      <p className="locked-subtitle">
                        All items in one cart deliver to the same address.
                      </p>
                    </div>
                  </div>

                  <div className="locked-details-grid">
                    <div className="locked-detail-pill">
                      <span className="pill-lbl">Fulfillment:</span>
                      <strong>{cartDeliveryInfo.deliveryType === "Pickup" ? "🏬 Store Pickup" : "🚚 Door Delivery"}</strong>
                    </div>
                    {cartDeliveryInfo.deliveryType === "Delivery" && (
                      <>
                        <div className="locked-detail-pill">
                          <span className="pill-lbl">Destination:</span>
                          <strong className="text-truncate">{cartDeliveryInfo.customerLocation || "Pinned Location"}</strong>
                        </div>
                        <div className="locked-detail-pill">
                          <span className="pill-lbl">Route Distance:</span>
                          <strong>{cartDeliveryInfo.distanceKm} km</strong>
                        </div>
                        <div className="locked-detail-pill highlight">
                          <span className="pill-lbl">Order Delivery Fee:</span>
                          <strong>{cartDeliveryInfo.deliveryFee} {settings.currency}</strong>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="locked-action-row">
                    <button
                      type="button"
                      className="btn-order-diff-location"
                      onClick={() => setShowLocationConflictModal(true)}
                    >
                      🔀 Want to deliver to a different location? (Order Individually)
                    </button>
                  </div>
                </div>
              )}

              <div className="delivery-type-toggle">
                <button
                  type="button"
                  className={`toggle-option ${deliveryType === "Delivery" ? "active" : ""}`}
                  onClick={() => handleToggleDeliveryType("Delivery")}
                  disabled={hasCartDelivery && cartDeliveryInfo.deliveryType !== "Delivery"}
                >
                  🚚 Door Delivery
                </button>
                <button
                  type="button"
                  className={`toggle-option ${deliveryType === "Pickup" ? "active" : ""}`}
                  onClick={() => handleToggleDeliveryType("Pickup")}
                  disabled={hasCartDelivery && cartDeliveryInfo.deliveryType !== "Pickup"}
                >
                  🏬 Store Pickup (Free)
                </button>
              </div>

              {deliveryType === "Delivery" ? (
                <div className="delivery-calc-details">
                  {/* Map instructions + GPS button *\/}
                  <div className="map-instruction-row">
                    <p className="map-hint">
                      {hasCartDelivery ? (
                        <span><strong>Shared Cart Location:</strong> Pin is locked to your current cart. To change address, order individually below.</span>
                      ) : (
                        <span><strong>Tap the exact location on the map on your own for a precise location.</strong> Drag the blue pin to fine-tune.</span>
                      )}
                    </p>
                    {!hasCartDelivery && (
                      <button
                        type="button"
                        className="btn-gps-detect"
                        onClick={handleDetectLocation}
                        disabled={detectingLocation}
                      >
                        {detectingLocation ? "Locating…" : "📍 Use My GPS"}
                      </button>
                    )}
                  </div>

                  {/* 🔍 Place Search Field in Picking Delivery Location *\/}
                  {!hasCartDelivery && (
                    <div className="place-search-container" ref={searchContainerRef}>
                      <div className="place-search-input-box">
                        <span className="place-search-icon">🔍</span>
                        <input
                          type="text"
                          className="place-search-input"
                          placeholder="Search neighborhood or place (e.g. Bole, Sarbet, CMC, Kazanchis)..."
                          value={placeSearchQuery}
                          onChange={(e) => handlePlaceSearchInput(e.target.value)}
                          onFocus={() => {
                            if (placeSearchResults.length > 0) setShowSearchDropdown(true);
                          }}
                        />
                        {isSearchingPlaces && <span className="place-search-spinner"></span>}
                        {placeSearchQuery && (
                          <button
                            type="button"
                            className="place-search-clear-btn"
                            onClick={() => {
                              setPlaceSearchQuery("");
                              setPlaceSearchResults([]);
                              setShowSearchDropdown(false);
                            }}
                            aria-label="Clear search"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      {/* Autocomplete Dropdown *\/}
                      {showSearchDropdown && placeSearchResults.length > 0 && (
                        <div className="place-search-dropdown">
                          {placeSearchResults.map((result, idx) => (
                            <button
                              key={idx}
                              type="button"
                              className="place-search-item"
                              onClick={() => handleSelectPlaceResult(result)}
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
                  )}

                  {/* Leaflet Map Container *\/}
                  <div
                    ref={mapContainerRef}
                    className={`delivery-map-container ${hasCartDelivery ? "locked-map" : ""} ${validationError && !customerCoordinates ? "delivery-needs-attention" : ""}`}
                    id="delivery-map"
                  />

                  {/* Map legend *\/}
                  <div className="map-legend-row">
                    <span className="legend-dot red"></span><span>Store</span>
                    <span className="legend-dot blue"></span><span>{hasCartDelivery ? "Cart delivery point (Shared)" : "Your delivery point"}</span>
                    {isRoadRoute && (
                      <>
                        <span className="legend-line blue"></span><span>Road Route</span>
                      </>
                    )}
                  </div>

                  {/* Outside Addis Alert under map if user pins outside *\/}
                  {isOutsideAddis && (
                    <div className="outside-addis-warning-box">
                      <span>⚠️</span>
                      <div>
                        <strong>Addis Ababa Delivery Only: We do not offer delivery outside Addis Ababa</strong>
                      </div>
                    </div>
                  )}

                  {/* Delivery Location / Drop-off Details (Displays resolved place name) *\/}
                  {!hasCartDelivery && (
                    <div className="location-detail-field-wrap">
                      <div className="location-detail-header">
                        <label className="location-detail-label">
                          <span className="loc-pin-icon">📍</span>
                          <span>Delivery Location / Drop-off Details</span>
                        </label>
                        {isResolvingAddress && (
                          <span className="resolving-address-badge">
                            <span className="resolving-dot"></span> Finding place name...
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        className="form-input delivery-location-display-input"
                        placeholder="Click map or search above to select place (e.g. Bole Medhanialem, Addis Ababa)"
                        value={customerLocation}
                        onChange={(e) => setCustomerLocation(e.target.value)}
                      />
                    </div>
                  )}

                  {/* Distance & Fee summary *\/}
                  <div className="distance-fee-card">
                    <div className="metric-col">
                      <span className="metric-label">Store Location:</span>
                      <strong className="metric-val text-truncate">{settings.storeAddress}</strong>
                    </div>
                    <div className="metric-col">
                      <span className="metric-label">Route Distance:</span>
                      <div className="metric-val highlight">
                        {isRouting ? (
                          <span className="routing-spinner-wrap">
                            <span className="routing-spinner"></span> Routing...
                          </span>
                        ) : calculatedDistance > 0 ? (
                          <div className="route-metric-wrap">
                            <span>{calculatedDistance} km</span>
                            <span className="route-badge">
                              {isRoadRoute ? "🚗 Road route" : "📏 Straight-line"}
                            </span>
                          </div>
                        ) : (
                          "— Pin not set"
                        )}
                      </div>
                    </div>
                    <div className="metric-col fee-col">
                      <span className="metric-label">Delivery Fee:</span>
                      <strong className="metric-fee">
                        {deliveryFee > 0 ? `${deliveryFee} ${settings.currency}` : "—"}
                      </strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="pickup-info-box">
                  <p>📍 <strong>Store Address:</strong> {settings.storeAddress}</p>
                  <p className="pickup-note">No delivery charge. Pick up your custom printed order directly from our store in Addis Ababa.</p>
                </div>
              )}
            </div>*/}

          </div>
        </div>

        {/* Sticky Footer — Price + Actions */}
        <div className="customize-modal-footer">
          <div className="footer-price-breakdown">
            <div className="total-line-row">
              <span className="breakdown-label">Item Total:</span>
              <span className="breakdown-val">
                {itemPrice} <span className="currency-unit">{settings.currency}</span>
              </span>
            </div>
            {/* <span className="prepay-settle-hint">🚚 Pickup or delivery & 💳 prepayment (ቀብድ) are chosen at Order & Pay</span> */}
            {/* Previous per-item delivery hints (delivery is chosen at checkout now)
            {hasCartDelivery ? (
              <span className="prepay-settle-hint">
                🚚 Delivery fee ({cartDeliveryInfo.deliveryFee} {settings.currency}) & Prepayment settled at checkout
              </span>
            ) : deliveryType === "Delivery" && deliveryFee > 0 ? (
              <span className="prepay-settle-hint">
                🚚 Delivery fee: {deliveryFee} {settings.currency} (applied once to order) • Prepayment at checkout
              </span>
            ) : (
              <span className="prepay-settle-hint">💳 Prepayment (ቀብድ) settled at checkout</span>
            )}
            */}
          </div>

          {/* Footer error box: replaced by scrolling to the field that needs filling in (kept for reference)
          {validationError && (
            <div className="cust-validation-alert" role="alert">
              <span className="alert-icon">⚠️</span>
              <span className="alert-msg">{validationError}</span>
            </div>
          )}
          */}

          {/* Step by step: Back / Next until the review step */}
          {stepperOn && step < components.length && (
            <div className="footer-action-buttons">
              {step > 0 && (
                <button type="button" className="btn-add-cart" onClick={() => setStep(step - 1)}>
                  ‹ Back
                </button>
              )}
              <button
                type="button"
                className="btn-proceed-checkout"
                disabled={uploadingPhoto}
                onClick={() => {
                  const message = giftError(components[step]);
                  if (message) {
                    toast.error(message);
                    goToIncompleteGift(components[step].type, true);
                    return;
                  }
                  setStep(step + 1);
                  document.querySelector(".customize-modal-body")?.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                {step === components.length - 1 ? "Review ›" : "Next ›"}
              </button>
            </div>
          )}

          {(!stepperOn || step === components.length) && (
          <div className="footer-action-buttons">
            {stepperOn && (
              <button type="button" className="btn-add-cart step-back-btn" onClick={() => setStep(step - 1)} aria-label="Back">
                ‹
              </button>
            )}
            <button
              type="button"
              className="btn-add-cart"
              onClick={() => handleAddToCart(false)}
              disabled={uploadingPhoto}
            >
              Add to Cart
            </button>
            <button
              type="button"
              className="btn-proceed-checkout"
              onClick={() => handleAddToCart(true)}
              disabled={uploadingPhoto}
            >
              Order & Pay →
            </button>
          </div>
          )}
        </div>

        {/* A photo shown large after tapping a small one */}
        {zoomImage && (
          <div className="photo-zoom-overlay" onClick={() => setZoomImage("")}>
            <img src={getImageUrl(zoomImage, url, PHOTO_SIZE.large)} alt="" />
            <button type="button" className="modal-close-btn" aria-label="Close photo">✕</button>
          </div>
        )}

        {/* Preview of the order before going to Order & Pay */}
        {previewItem && (
          <OrderPreview
            item={previewItem}
            giftPhotos={Object.fromEntries(components.filter((c) => c.image).map((c) => [c.type, c.image]))}
            freeDelivery={Boolean(product.noPickup)}
            url={url}
            currency={settings.currency}
            onEdit={() => setPreviewItem(null)}
            onConfirm={confirmPreview}
          />
        )}

        {/* ── Single delivery location conflict modal: no longer needed, delivery is chosen once at checkout.
            Kept for reference. To restore, remove this wrapper and un-escape the inner comment ends (star-backslash-slash). ──
        {/* Single Delivery Location Conflict Modal *\/}
        {showLocationConflictModal && (
          <div className="conflict-modal-overlay" onClick={() => setShowLocationConflictModal(false)}>
            <div className="conflict-modal-card fade-in" onClick={(e) => e.stopPropagation()}>
              <div className="conflict-modal-header">
                <span className="conflict-icon">📍</span>
                <h3>Single Delivery Location Per Order</h3>
                <button
                  type="button"
                  className="conflict-close-btn"
                  onClick={() => setShowLocationConflictModal(false)}
                >
                  ✕
                </button>
              </div>

              <div className="conflict-modal-body">
                <p className="conflict-primary-msg">
                  All items in one cart must be delivered to the <strong>same location</strong>.
                </p>
                <div className="conflict-current-box">
                  <span className="conflict-box-lbl">Current Cart Location:</span>
                  <strong>{cartDeliveryInfo?.customerLocation || "Pinned delivery location"}</strong>
                  <small>({cartItems.length} item{cartItems.length > 1 ? "s" : ""} currently in cart)</small>
                </div>
                <p className="conflict-secondary-msg">
                  If you want to send items to a <strong>different location</strong>, they must be ordered individually. What would you like to do?
                </p>
              </div>

              <div className="conflict-modal-actions">
                <button
                  type="button"
                  className="btn-conflict-checkout"
                  onClick={() => {
                    setShowLocationConflictModal(false);
                    onClose();
                    clearBuyNow();
                    navigate("/order");
                  }}
                >
                  1️⃣ Checkout Current Order First ({cartItems.length} item{cartItems.length > 1 ? "s" : ""}) →
                </button>
                <button
                  type="button"
                  className="btn-conflict-clear"
                  onClick={() => {
                    clearCart();
                    setShowLocationConflictModal(false);
                    setCustomerCoordinates(null);
                    setCustomerLocation("");
                    setCalculatedDistance(0);
                    setDeliveryFee(0);
                    if (customerMarkerRef.current) customerMarkerRef.current.remove();
                    if (lineRef.current) lineRef.current.remove();
                    toast.info("Cart cleared. You can now set a new location for this individual order.");
                  }}
                >
                  2️⃣ Start Fresh Order (Clear Cart & Pin New Location)
                </button>
                <button
                  type="button"
                  className="btn-conflict-cancel"
                  onClick={() => setShowLocationConflictModal(false)}
                >
                  Keep Current Cart Location
                </button>
              </div>
            </div>
          </div>
        )}*/}
      </div>
    </div>,
    document.body
  );
};

export default CustomizeModal;
