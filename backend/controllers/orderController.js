import { isOutOfStock, releasePackageStock, reservePackageStock } from "../utils/packageStock.js";
import mongoose from "mongoose";
import orderModel from "../models/orderModel.js";
import stickerModel from "../models/stickerModel.js";
import foodModel, { COLOR_TYPES, componentsOf, isCustomType } from "../models/foodModel.js";
import settingModel from "../models/settingModel.js";
import { notifyAdminsOfOrder, getVapidPublicKey, savePushSubscription } from "../services/pushService.js";
import { verifyOrderPayment, verifierProviderFor } from "../config/paymentVerifier.js";
import { isOwnCustomerDesign, isOwnPaymentProof, hashPaymentProof } from "./uploadController.js";
import { textProblem, textRuleOf } from "../utils/giftText.js";
import { checkFulfillmentDate, isValidDateString } from "../utils/schedule.js";
import { isInsideDeliveryArea, parseSpot } from "../utils/deliveryArea.js";

// Orders are only accepted while the database is reachable, so a paid order can never be lost in memory
const requireDb = (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message: "The store is temporarily unavailable. Please try again in a moment."
    });
  }
  next();
};

// Phone number format: 9 digits after 0, 251, or +251
const ETHIOPIAN_PHONE_REGEX = /^(?:\+251|251|0)\d{9}$/;

const MAX_ITEM_QUANTITY = 1000;

const rejectOrder = (req, res, message) => res.status(400).json({ success: false, message });

const MAX_REFERENCE_LENGTH = 300;
// Most Mix stickers a customer can put on one mug
const MAX_MIX_STICKERS = 3;

// Customer-facing wording for a payment the verifier turned down
const rejectionMessage = (verification, method, minAmount) => {
  const reason = verification.reasons?.[0] || {};
  const provider = method.provider;
  switch (reason.code) {
    case "invalid_reference":
      return /telebirr/i.test(provider)
        ? "That is not a valid Telebirr transaction ID or receipt link. Please check it and try again."
        : "That is not a valid CBE receipt link or FT reference. Please check it and try again.";
    case "receipt_not_found":
      return `We could not find a ${provider} payment with that transaction ID. Please check it and try again.`;
    case "not_completed":
      return "That payment has not completed yet. Please try again once it has gone through.";
    case "receiver_mismatch":
      return `That payment was not sent to the store's ${provider} account (${method.accountNumber}).`;
    case "amount_too_low":
      return `That payment is ${verification.receipt?.amount ?? "less than"} ETB, but the prepayment for this order is ${minAmount} ETB.`;
    case "paid_before_order":
      return "That payment was made too long before this order, so it cannot be used for it.";
    case "already_used":
      return "That payment has already been used for another order.";
    default:
      return reason.message || "We could not accept that payment. Please check the transaction ID and try again.";
  }
};

// Map-distance delivery pricing, replaced by fixed-price delivery locations. Kept for reference.
// // Same 4 tiers the storefront shows (<5km, 5-10km, 10-15km, >15km)
// const computeDeliveryFee = (distanceKm, tiers = {}) => {
//   if (distanceKm <= 0) return 0;
//   if (distanceKm < 5) return Number(tiers.under5) || 0;
//   if (distanceKm < 10) return Number(tiers.between5and10) || 0;
//   if (distanceKm <= 15) return Number(tiers.between10and15) || 0;
//   return Number(tiers.over15) || 0;
// };

const MAX_CUSTOM_TEXT = 7;
// Extra charge for a name written on a mug sold on its own; free when the mug is in a package (must match frontend/src/utils/itemTypes.js)
const MUG_NAME_FEE = 100;

const COMPONENT_LABELS = {
  mug: "mug",
  mirror: "mirror",
  keychain: "keychain",
  scrunchy: "scrunchy",
  minibag: "mini bag",
  hairpin: "hair pin",
  candle: "candle",
  chocolate: "chocolate",
  wineglass: "wine glasses"
};

// Which option list each gift type picks from
const optionKindFor = ({ type, custom }) => {
  // Kinds the admin added: one by its photo, a colour, or nothing
  if (isCustomType(type)) {
    if (custom?.choice === "photo") return { kind: "photo", field: "customOptions", label: "style", required: true };
    if (custom?.choice === "color") return { kind: "color", field: "customOptions", label: "colour", required: true };
    return null;
  }
  if (type === "mug") return { kind: "mug", field: "mugOptions", label: "mug look", required: true };
  if (type === "mirror") return { kind: "mirror", field: "mirrorOptions", label: "mirror", required: true };
  if (COLOR_TYPES.includes(type)) return { kind: "color", field: "colorOptions", label: "colour", required: true };
  if (type === "candle") return { kind: "candle", field: "candleOptions", label: "candle", required: true };
  if (type === "chocolate") return { kind: "chocolate", field: "chocolateOptions", label: "chocolate type", required: true };
  if (type === "wineglass") return { kind: "wine", field: "wineOptions", label: "wine", required: false };
  return null;
};

// Check what the customer chose for one gift in the package.
// Returns { component, extraPrice } with clean values taken from the database, or { error }.
const buildComponent = (product, comp, chosen) => {
  const type = comp.type;
  const name = componentsOf(product).length > 1 ? `the ${comp.custom?.label || COMPONENT_LABELS[type]} in "${product.name}"` : `"${product.name}"`;
  const component = { type, uploadedImage: "", customText: "", initials: "", memorableDate: "" };
  let extraPrice = 0;

  if (isCustomType(type)) {
    component.custom = { label: comp.custom?.label || "Item", icon: comp.custom?.icon || "🎁" };
  }

  // Optional and free: a name or text for an item the admin added
  if (comp.custom?.text) {
    const text = String(chosen.customText || "").normalize("NFC").trim().replace(/\s+/g, " ");
    const problem = textProblem(text, textRuleOf(comp.custom));
    if (problem) return { error: `The text for ${name} ${problem}.` };
    component.customText = text;
  }

  if (type === "mug" || type === "mirror") {
    const image = String(chosen.uploadedImage || "");
    if (image && !isOwnCustomerDesign(image)) {
      return { error: `The photo for ${name} could not be found. Please upload it again.` };
    }
    // Mug and mirror photos are set by the admin now; a customer photo is optional (older carts)
    // if (type === "mirror" && !image) {
    //   return { error: `Please upload a photo for ${name}.` };
    // }
    component.uploadedImage = image;
  }

  if (type === "mug") {
    // The written name is optional. It costs MUG_NAME_FEE extra on a single mug, and is free in a package
    const text = String(chosen.customText || "").trim();
    if (text.length > MAX_CUSTOM_TEXT) {
      return { error: `The name on ${name} can be at most ${MAX_CUSTOM_TEXT} characters.` };
    }
    component.customText = text;
    if (text && componentsOf(product).length === 1) extraPrice += MUG_NAME_FEE;
  }

  if (type === "mirror") {
    const initial = String(chosen.initials || "").trim().toUpperCase();
    // The letter is optional; when given it must be one letter A-Z
    if (initial && !/^[A-Z]$/.test(initial)) {
      return { error: `Please enter one letter (A-Z) for ${name}, or leave it empty.` };
    }
    component.initials = initial;
  }

  if (type === "wineglass") {
    // Both the initials and the memorable date are optional
    const initials = String(chosen.initials || "").replace(/[^A-Za-z]/g, "").toUpperCase();
    if (initials && !/^[A-Z]{2}$/.test(initials)) {
      return { error: `Please enter both initials (A-Z) for ${name}, or leave them empty.` };
    }
    const memorableDate = String(chosen.memorableDate || "").trim();
    if (memorableDate && !isValidDateString(memorableDate)) {
      return { error: `The memorable date for ${name} is not a valid date.` };
    }
    component.initials = initials;
    component.memorableDate = memorableDate;
  }

  const optionKind = optionKindFor(comp);
  if (optionKind) {
    const available = (comp[optionKind.field] || []).filter((opt) => opt.active !== false);
    const wantedId = String(chosen.selectedOption?.id || chosen.selectedOption?._id || "");
    let option = wantedId ? available.find((opt) => String(opt._id) === wantedId) : null;
    // A mug with only one look has nothing to choose (carts saved before looks existed don't send one)
    if ((type === "mug" || type === "mirror" || optionKind.kind === "photo") && !wantedId && available.length === 1) option = available[0];
    if (wantedId && !option) {
      return { error: `The ${optionKind.label} you chose for ${name} is no longer available. Please choose again.` };
    }
    if (!option && optionKind.required && available.length > 0) {
      return { error: `Please choose a ${optionKind.label} for ${name}.` };
    }
    if (option) {
      const optionPrice = Math.max(0, Number(option.extraPrice) || 0);
      extraPrice += optionPrice;
      component.selectedOption = {
        kind: optionKind.kind,
        id: String(option._id),
        name: option.name,
        image: option.image || "",
        hex: option.hex || "",
        extraPrice: optionPrice
      };
    }
  }

  // Optional extras of a kind the admin added
  if (isCustomType(type)) {
    const wanted = [...new Set((Array.isArray(chosen.selectedExtras) ? chosen.selectedExtras : []).map((e) => String(e?.id || "")).filter(Boolean))];
    const available = comp.custom?.extras ? (comp.extraOptions || []).filter((opt) => opt.active !== false) : [];
    const picked = wanted.map((id) => available.find((opt) => String(opt._id) === id));
    if (picked.some((opt) => !opt)) {
      return { error: `An extra you chose for ${name} is no longer available. Please choose again.` };
    }
    if (picked.length > 1 && !comp.custom.extrasMany) return { error: `You can add only one extra to ${name}.` };
    component.selectedExtras = picked.map((opt) => ({
      id: String(opt._id),
      name: opt.name,
      image: opt.image || "",
      extraPrice: Math.max(0, Number(opt.extraPrice) || 0)
    }));
    extraPrice += component.selectedExtras.reduce((sum, e) => sum + e.extraPrice, 0);
  }

  return { component, extraPrice };
};

// Check the choices for every gift in the package
const buildCustomization = (product, itm) => {
  const chosenList = Array.isArray(itm.components) ? itm.components : [];
  const components = [];
  let extraPrice = 0;
  for (const comp of componentsOf(product)) {
    // Carts saved before packages carried the mug's name at the top level
    const chosen = chosenList.find((c) => c?.type === comp.type) ||
      (comp.type === "mug" ? { customText: itm.customText, uploadedImage: itm.uploadedImage } : {});
    const result = buildComponent(product, comp, chosen);
    if (result.error) return { error: result.error };
    components.push(result.component);
    extraPrice += result.extraPrice;
  }
  return { components, extraPrice };
};

// Turn the client's cart into order items using catalog names, prices and images from the database
const buildPricedItems = async (rawItems) => {
  let clientItems = rawItems;
  if (typeof rawItems === "string") {
    try {
      clientItems = JSON.parse(rawItems);
    } catch (e) {
      clientItems = null;
    }
  }
  if (!Array.isArray(clientItems) || clientItems.length === 0) {
    return { error: "Your cart is empty. Please add at least one item." };
  }

  const ids = clientItems.map((itm) => itm?.foodId);
  if (ids.some((id) => !id || !mongoose.Types.ObjectId.isValid(id))) {
    return { error: "Your cart contains an item we could not recognise. Please re-add it." };
  }
  const products = await foodModel.find({ _id: { $in: ids } });
  const productById = new Map(products.map((p) => [String(p._id), p]));

  const stickerIds = clientItems.flatMap((itm) =>
    Array.isArray(itm.selectedStickers) ? itm.selectedStickers.map((st) => st?.id || st?._id) : []
  );
  if (stickerIds.some((id) => !id || !mongoose.Types.ObjectId.isValid(id))) {
    return { error: "Your cart contains a sticker we could not recognise. Please re-select your stickers." };
  }
  const stickerDocs = await stickerModel.find({ _id: { $in: stickerIds } });
  const stickerById = new Map(stickerDocs.map((st) => [String(st._id), st]));

  const items = [];
  for (const itm of clientItems) {
    const product = productById.get(String(itm.foodId));
    if (!product) {
      return { error: `"${itm.name || "An item"}" is no longer available. Please remove it from your cart.` };
    }
    // Hidden or sold-out items cannot be ordered
    if (product.hidden) {
      return { error: `"${product.name}" is no longer available. Please remove it from your cart.` };
    }
    if (product.soldOut || isOutOfStock(product)) {
      return { error: `"${product.name}" is sold out. Please remove it from your cart.` };
    }
    const quantity = Number(itm.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ITEM_QUANTITY) {
      return { error: `Invalid quantity for "${product.name}".` };
    }
    const custom = buildCustomization(product, itm);
    if (custom.error) {
      return { error: custom.error };
    }
    const mug = custom.components.find((c) => c.type === "mug");

    // Stickers are printed on the mug only
    const selectedStickers = [];
    const clientStickers = mug && Array.isArray(itm.selectedStickers) ? itm.selectedStickers : [];
    for (const st of clientStickers) {
      const sticker = stickerById.get(String(st.id || st._id));
      if (!sticker) {
        return { error: `The sticker "${st.name || "you selected"}" is no longer available. Please re-select your stickers.` };
      }
      selectedStickers.push({ id: String(sticker._id), name: sticker.name, image: sticker.image });
    }
    // Up to 3 Mix stickers, or 1 Fixed sticker on its own
    const chosen = selectedStickers.map((st) => stickerById.get(st.id));
    const fixedCount = chosen.filter((st) => st.stickerType === "Fixed").length;
    const mixCount = chosen.length - fixedCount;
    if (new Set(selectedStickers.map((st) => st.id)).size !== selectedStickers.length) {
      return { error: `The same sticker was chosen twice on "${product.name}". Please re-select your stickers.` };
    }
    if (mixCount > MAX_MIX_STICKERS) {
      return { error: `You can choose up to ${MAX_MIX_STICKERS} Mix stickers on "${product.name}".` };
    }
    if (fixedCount > 1 || (fixedCount === 1 && mixCount > 0)) {
      return { error: `A Fixed sticker can't be combined with other stickers on "${product.name}".` };
    }
    items.push({
      foodId: String(product._id),
      name: product.name,
      price: product.price + custom.extraPrice,
      basePrice: product.price,
      // Prepayment for one of this item (null = the store-wide amount)
      prepayment: product.prepayment ?? null,
      noPickup: Boolean(product.noPickup),
      quantity,
      image: product.image,
      components: custom.components,
      customText: mug?.customText || "",
      selectedStickers
    });
  }
  return { items };
};

// How many of each sticker an order uses: sticker id -> quantity
const stickerNeedsFromItems = (items) => {
  const needs = new Map();
  for (const itm of items || []) {
    for (const st of itm.selectedStickers || []) {
      if (st.id && mongoose.Types.ObjectId.isValid(st.id)) {
        needs.set(String(st.id), (needs.get(String(st.id)) || 0) + itm.quantity);
      }
    }
  }
  return needs;
};

const releaseStickerStock = async (needs) => {
  for (const [id, qty] of needs) {
    await stickerModel.updateOne({ _id: id }, { $inc: { stockQuantity: qty } });
  }
};

// Take stock for every sticker, or take nothing. Each decrement only succeeds if enough stock is left,
// so two simultaneous orders cannot both get the last sticker.
const reserveStickerStock = async (needs, { skipDeleted = false } = {}) => {
  const ids = [...needs.keys()];
  // Stickers created before stock tracking have no quantity yet; give them the default
  await stickerModel.updateMany(
    { _id: { $in: ids }, stockQuantity: { $not: { $type: "number" } } },
    { $set: { stockQuantity: 50 } }
  );

  const taken = new Map();
  for (const [id, qty] of needs) {
    const result = await stickerModel.updateOne(
      { _id: id, stockQuantity: { $gte: qty } },
      { $inc: { stockQuantity: -qty } }
    );
    if (result.modifiedCount === 1) {
      taken.set(id, qty);
      continue;
    }
    const sticker = await stickerModel.findById(id).select("name stockQuantity");
    if (!sticker && skipDeleted) continue;
    await releaseStickerStock(taken);
    const left = sticker?.stockQuantity || 0;
    return {
      ok: false,
      message: !sticker
        ? "A selected sticker is no longer available."
        : left <= 0
          ? `The sticker "${sticker.name}" is sold out.`
          : `Only ${left} of the sticker "${sticker.name}" left, but ${qty} needed.`
    };
  }
  return { ok: true, taken };
};

// Guest Order Submission with Payment Proof
const submitGuestOrder = async (req, res) => {
  try {
    // const cleanPrimaryPhone = String(req.body.customerPhone || "").trim().replace(/[\s-]/g, "");
    // Spaces, hyphens, dots and brackets are ignored; 9 digits alone (911223344) get a leading 0
    const tidyPhone = (value) => {
      const p = String(value || "").trim().replace(/[\s\-().]/g, "");
      return /^[79]\d{8}$/.test(p) ? `0${p}` : p;
    };
    const cleanPrimaryPhone = tidyPhone(req.body.customerPhone);
    if (!ETHIOPIAN_PHONE_REGEX.test(cleanPrimaryPhone)) {
      return rejectOrder(req, res, "Primary phone number must have 9 digits after 0, 251, or +251");
    }

    // const cleanSecondaryPhone = String(req.body.secondaryPhone || "").trim().replace(/[\s-]/g, "");
    const cleanSecondaryPhone = tidyPhone(req.body.secondaryPhone);
    if (cleanSecondaryPhone && !ETHIOPIAN_PHONE_REGEX.test(cleanSecondaryPhone)) {
      return rejectOrder(req, res, "Additional phone number must have 9 digits after 0, 251, or +251");
    }

    // Proof of payment: a screenshot plus the payer's name; the store checks it in its bank app. Who paid
    // does not matter, only that the money reached the store's account.
    const paymentReference = String(req.body.paymentReference || "").trim();
    const paymentProof = typeof req.body.paymentProof === "string" ? req.body.paymentProof.trim() : "";
    if (paymentProof && !isOwnPaymentProof(paymentProof)) {
      return rejectOrder(req, res, "The payment screenshot could not be found. Please upload it again.");
    }
    if (!paymentProof) {
      return rejectOrder(req, res, "Please upload a screenshot of your payment.");
    }
    // The transaction number is optional now (when given, Telebirr and CBE ones are still checked automatically)
    // if (!paymentReference) {
    //   return rejectOrder(req, res, "Please enter the transaction number shown on your payment screenshot.");
    // }
    // The name on the account that paid, so the store can find the payment in its bank app
    const payerName = String(req.body.payerName || "").trim().replace(/\s+/g, " ").slice(0, 80);
    if (!payerName) {
      return rejectOrder(req, res, "Please enter the payer's name (the name on the account that paid).");
    }
    if (paymentReference.length > MAX_REFERENCE_LENGTH) {
      return rejectOrder(req, res, "That transaction ID or receipt link is too long. Please check it.");
    }

    const deliveryType = req.body.deliveryType === "Pickup" ? "Pickup" : "Delivery";
    // Same-day urgent orders are switched off: the earliest pickup is tomorrow
    // const isUrgent = req.body.isUrgent === "true" || req.body.isUrgent === true;
    const isUrgent = false;

    const deliveryDate = String(req.body.deliveryDate || "").trim();
    const settings = (await settingModel.findOne({})) || new settingModel();
    const dateError = checkFulfillmentDate(deliveryType, deliveryDate, settings.deliveryDays);
    if (dateError) {
      return rejectOrder(req, res, dateError);
    }

    // Rebuild items and every amount from the database; client-sent prices and totals are ignored
    const priced = await buildPricedItems(req.body.items);
    if (priced.error) {
      return rejectOrder(req, res, priced.error);
    }
    const items = priced.items;

    // Packages without store pickup are always delivered, free, to the spot the customer marked on the map.
    // They are ordered apart from items that have store pickup and paid delivery.
    const freeDelivery = items.some((itm) => itm.noPickup);
    let deliverySpot = null;
    if (freeDelivery) {
      const free = items.find((itm) => itm.noPickup);
      if (items.some((itm) => !itm.noPickup)) {
        return rejectOrder(req, res, `"${free.name}" comes with free delivery and is ordered on its own. Please order it separately from your other items.`);
      }
      if (deliveryType === "Pickup") {
        return rejectOrder(req, res, `Store pickup is not available for "${free.name}". It is delivered to you for free.`);
      }
      deliverySpot = parseSpot(req.body.customerCoordinates);
      if (!deliverySpot) {
        return rejectOrder(req, res, "Please mark your delivery spot on the map. If you don't see the map, refresh the page.");
      }
      if (!isInsideDeliveryArea(deliverySpot)) {
        return rejectOrder(req, res, "We only deliver inside Addis Ababa. Please choose a spot in the city.");
      }
    }

    // Delivery is priced by the location the customer picked (free delivery has no location, only a spot on the map)
    let deliveryLocation = { id: "", name: "", price: 0 };
    if (deliveryType === "Delivery" && !freeDelivery) {
      const location = (settings.deliveryLocations || []).find(
        (loc) => loc.active !== false && String(loc._id) === String(req.body.deliveryLocationId || "")
      );
      if (!location) {
        return rejectOrder(req, res, "Please choose one of the delivery locations.");
      }
      deliveryLocation = { id: String(location._id), name: location.name, price: Math.max(0, Number(location.price) || 0) };
    }
    // const distanceKm = Math.max(0, Number(req.body.distanceKm) || 0);
    const distanceKm = 0;
    const subtotal = items.reduce((sum, itm) => sum + itm.price * itm.quantity, 0);
    const totalQuantity = items.reduce((sum, itm) => sum + itm.quantity, 0);
    // const deliveryFee = deliveryType === "Pickup" ? 0 : computeDeliveryFee(distanceKm, settings.deliveryTiers);
    const deliveryFee = deliveryType === "Pickup" ? 0 : deliveryLocation.price;
    const urgentFee = isUrgent ? Number(settings.urgentFee) || 0 : 0;
    const totalAmount = subtotal + deliveryFee + urgentFee;
    // const prepaymentAmount = Math.min(totalAmount, (Number(settings.prepaymentPerItem) || 0) * totalQuantity);
    // Each item has its own prepayment; items without one use the store-wide amount from Settings
    const defaultPrepayment = Number(settings.prepaymentPerItem) || 0;
    const prepaymentAmount = Math.min(
      totalAmount,
      items.reduce((sum, itm) => sum + (itm.prepayment ?? defaultPrepayment) * itm.quantity, 0)
    );

    // The account the customer paid into must be one of the store's own active accounts
    const activeMethods = (settings.paymentMethods || []).filter((pm) => pm.active !== false);
    const paymentMethod =
      activeMethods.find((pm) => pm.provider === req.body.paymentMethod && pm.accountNumber === req.body.paymentAccount) ||
      activeMethods.find((pm) => pm.provider === req.body.paymentMethod);
    if (!paymentMethod) {
      return rejectOrder(req, res, "Please choose one of the store's payment methods.");
    }

    // One payment, one order (also covers payments that can only be checked by hand)
    const reusedBy = await orderModel.findOne(
      paymentReference
        ? { paymentReference: { $regex: new RegExp(`^${escapeRegex(paymentReference)}$`, "i") }, status: { $ne: "Cancelled" } }
        : { paymentProof: paymentProof, status: { $ne: "Cancelled" } }
    );
    if (reusedBy) {
      return rejectOrder(req, res, "That payment has already been used for another order.");
    }
    // The exact same screenshot file sent for a second order
    const paymentProofHash = await hashPaymentProof(paymentProof);
    if (paymentProofHash && (await orderModel.exists({ paymentProofHash, status: { $ne: "Cancelled" } }))) {
      return rejectOrder(req, res, "That payment screenshot has already been used for another order. Please send the screenshot of this payment.");
    }

    const stickerNeeds = stickerNeedsFromItems(items);
    const reservation = await reserveStickerStock(stickerNeeds);
    if (!reservation.ok) {
      return rejectOrder(req, res, `${reservation.message} Please update your cart.`);
    }

    // Packages: take one of each limited gift
    const packageReservation = await reservePackageStock(items);
    if (!packageReservation.ok) {
      await releaseStickerStock(stickerNeeds);
      return rejectOrder(req, res, `${packageReservation.message} Please update your cart.`);
    }

    let newOrder;
    try {
      const deliveryAddress = deliveryType === "Delivery" ? String(req.body.deliveryAddress || "").trim().slice(0, 300) : "";

      let customerCoordinates = { lat: 0, lng: 0 };
      if (deliverySpot) {
        customerCoordinates = deliverySpot;
      } else if (req.body.customerCoordinates) {
        try {
          customerCoordinates = typeof req.body.customerCoordinates === "string" 
            ? JSON.parse(req.body.customerCoordinates) 
            : req.body.customerCoordinates;
        } catch (e) {}
      }

      // Auto-extract GPS coordinates if embedded in deliveryAddress (e.g. "GPS: 8.96048, 38.7106")
      if ((!customerCoordinates?.lat || !customerCoordinates?.lng) && req.body.deliveryAddress) {
        const match = req.body.deliveryAddress.match(/([-+]?\d{1,2}\.\d+)[,\s]+([-+]?\d{1,3}\.\d+)/);
        if (match) {
          const pLat = parseFloat(match[1]);
          const pLng = parseFloat(match[2]);
          if (!isNaN(pLat) && !isNaN(pLng)) {
            customerCoordinates = { lat: pLat, lng: pLng };
          }
        }
      }

      // Generate unique order number (e.g., AUR-9482)
      const randomCode = Math.floor(1000 + Math.random() * 9000);
      const orderNumber = `AUR-${new Date().getFullYear().toString().slice(-2)}${randomCode}`;

      newOrder = new orderModel({
        orderNumber: orderNumber,
        customerName: req.body.customerName || "Guest Customer",
        customerPhone: cleanPrimaryPhone,
        secondaryPhone: cleanSecondaryPhone,
        customerEmail: req.body.customerEmail || "",
        deliveryType: deliveryType,
        deliveryAddress: deliveryAddress || (freeDelivery ? "Marked on the map" : ""),
        deliveryLocation: deliveryLocation,
        freeDelivery: freeDelivery,
        customerCoordinates: customerCoordinates,
        distanceKm: distanceKm,
        deliveryFee: deliveryFee,
        isUrgent: isUrgent,
        urgentFee: urgentFee,
        items: items,
        packageStock: packageReservation.taken,
        subtotal: subtotal,
        totalAmount: totalAmount,
        prepaymentAmount: prepaymentAmount,
        paymentMethod: paymentMethod.provider,
        paymentAccount: paymentMethod.accountNumber,
        paymentReference: paymentReference,
        paymentProof: paymentProof,
        paymentProofHash: paymentProofHash,
        payerName: payerName,
        notes: req.body.notes || "",
        deliveryDate: deliveryDate,
        status: "Ordered"
      });

      await newOrder.save();
    } catch (saveError) {
      // The order was not stored, so give the stickers and package stock back
      await releaseStickerStock(stickerNeeds).catch(() => {});
      await releasePackageStock(packageReservation.taken).catch(() => {});
      throw saveError;
    }

    // Check the payment against the provider's own receipt
    const verifierProvider = verifierProviderFor(paymentMethod.provider);
    let verification = {
      status: "needs_manual",
      reasons: paymentReference
        ? [{ code: "provider_not_supported", message: `${paymentMethod.provider} payments can't be checked automatically` }]
        : [{ code: "screenshot_only", message: "the customer sent a payment screenshot; compare it with your account" }],
      receipt: null,
      checkId: null
    };
    // A screenshot alone cannot be checked automatically
    if (verifierProvider && paymentReference) {
      try {
        verification = await verifyOrderPayment({
          provider: verifierProvider,
          reference: paymentReference,
          receiver: paymentMethod,
          minAmount: prepaymentAmount,
          order: newOrder
        });
      } catch (verifyError) {
        console.error("Payment verification error:", verifyError);
        verification = {
          status: "needs_manual",
          reasons: [{ code: "verifier_error", message: "the payment could not be checked automatically" }],
          receipt: null,
          checkId: null
        };
      }
    }

    if (verification.status === "rejected") {
      // The payment does not cover this order, so the order is not kept
      await orderModel.deleteOne({ _id: newOrder._id });
      await releaseStickerStock(stickerNeeds).catch(() => {});
      await releasePackageStock(packageReservation.taken).catch(() => {});
      return res.status(400).json({
        success: false,
        paymentStatus: "rejected",
        message: rejectionMessage(verification, paymentMethod, prepaymentAmount)
      });
    }

    const receipt = verification.receipt;
    newOrder.paymentVerification = {
      status: verification.status,
      reasons: verification.reasons || [],
      checkId: verification.checkId || "",
      checkedAt: new Date(),
      receipt: receipt
        ? {
            transactionId: receipt.transactionId,
            amount: receipt.amount,
            payerName: receipt.payerName,
            receiverName: receipt.receiverName,
            receiverAccount: receipt.receiverAccount,
            paidAt: receipt.paidAt
          }
        : undefined
    };
    if (verification.status === "verified") {
      newOrder.status = "Payment Verified";
      newOrder.statusTimes.paymentVerified = new Date();
    }
    await newOrder.save();

    // Trigger website push notification to admin phone & devices
    try {
      notifyAdminsOfOrder(newOrder);
    } catch (pushErr) {
      console.warn("Could not dispatch push notification:", pushErr.message);
    }

    res.json({
      success: true,
      paymentStatus: verification.status,
      message:
        verification.status === "verified"
          ? "Order placed and payment confirmed!"
          : "Order placed! The store will confirm your payment shortly.",
      orderNumber: newOrder.orderNumber,
      order: newOrder
    });
  } catch (error) {
    console.error("Error submitting guest order:", error);
    res.status(500).json({ success: false, message: "Failed to submit order: " + error.message });
  }
};

// Listing orders for admin panel
const listOrders = async (req, res) => {
  try {
    const orders = await orderModel.find({}).sort({ createdAt: -1 });
    res.json({ success: true, data: orders });
  } catch (error) {
    console.error("Error listing orders:", error);
    res.status(500).json({ success: false, message: "Error fetching orders" });
  }
};

// Update order status
const ALLOWED_STATUSES = ["Ordered", "Payment Verified", "Completed", "Delivered", "Cancelled"];
// Where the time of each status is kept in statusTimes
const STATUS_TIME_FIELDS = {
  "Payment Verified": "paymentVerified",
  Completed: "completed",
  Delivered: "delivered",
  Cancelled: "cancelled"
};

const updateStatus = async (req, res) => {
  try {
    const { orderId, status } = req.body;
    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status. Allowed statuses: Ordered, Payment Verified, Completed, Delivered, Cancelled"
      });
    }
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    const order = await orderModel.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const wasCancelled = order.status === "Cancelled";
    const willBeCancelled = status === "Cancelled";
    const stickerNeeds = stickerNeedsFromItems(order.items);
    let updatedOrder;

    // Save when the status changed. Choosing the same status again keeps the first time.
    const change = { status };
    if (order.status !== status && STATUS_TIME_FIELDS[status]) {
      change[`statusTimes.${STATUS_TIME_FIELDS[status]}`] = new Date();
    }

    if (!wasCancelled && willBeCancelled) {
      // Cancelling returns the order's stickers and package gifts to stock. The status filter makes sure
      // a repeated request cannot return them twice.
      updatedOrder = await orderModel.findOneAndUpdate(
        { _id: orderId, status: { $ne: "Cancelled" } },
        change,
        { new: true }
      );
      if (updatedOrder) {
        await releaseStickerStock(stickerNeeds);
        await releasePackageStock(updatedOrder.packageStock);
      }
    } else if (wasCancelled && !willBeCancelled) {
      // Re-opening a cancelled order needs its stickers again
      const reservation = await reserveStickerStock(stickerNeeds, { skipDeleted: true });
      if (!reservation.ok) {
        return res.status(409).json({
          success: false,
          message: `Cannot re-open this order. ${reservation.message}`
        });
      }
      const packageReservation = await reservePackageStock(order.items);
      if (!packageReservation.ok) {
        await releaseStickerStock(reservation.taken);
        return res.status(409).json({
          success: false,
          message: `Cannot re-open this order. ${packageReservation.message}`
        });
      }
      updatedOrder = await orderModel.findOneAndUpdate(
        { _id: orderId, status: "Cancelled" },
        { ...change, packageStock: packageReservation.taken },
        { new: true }
      );
      if (!updatedOrder) {
        await releaseStickerStock(reservation.taken);
        await releasePackageStock(packageReservation.taken);
      }
    } else {
      updatedOrder = await orderModel.findByIdAndUpdate(orderId, change, { new: true });
    }

    // Another request changed the order first; report its current state
    if (!updatedOrder) updatedOrder = await orderModel.findById(orderId);
    if (!updatedOrder) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    return res.json({ success: true, message: "Order status updated", data: updatedOrder });
  } catch (error) {
    console.error("Error updating status:", error);
    res.status(500).json({ success: false, message: "Error updating status" });
  }
};

// Helper to escape regex special characters
const escapeRegex = (str) => (str ? str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "");

// Track order by Order Number or Phone Number
const trackOrder = async (req, res) => {
  try {
    const { query } = req.params;
    if (!query) {
      return res.status(400).json({ success: false, message: "Please provide order ID or phone number" });
    }

    const trimmedQuery = query.trim();
    const queryDigits = trimmedQuery.replace(/\D/g, "");
    const escapedQuery = escapeRegex(trimmedQuery);

    // Always match orderNumber (case-insensitive) or exact phone
    const orConditions = [
      { orderNumber: { $regex: new RegExp(`^${escapedQuery}$`, "i") } },
      { customerPhone: trimmedQuery },
      { secondaryPhone: trimmedQuery }
    ];

    if (queryDigits.length >= 8) {
      // In Ethiopian numbers (+2519... / 09... / +2517... / 07...), the last 9 digits uniquely identify subscriber
      const coreDigits = queryDigits.length >= 9 ? queryDigits.slice(-9) : queryDigits;
      // Allow optional formatting like spaces, hyphens, brackets, dots
      const digitPattern = coreDigits.split("").join("[\\s\\-\\(\\)\\.]*");
      const phoneRegex = new RegExp(digitPattern, "i");

      orConditions.push({ customerPhone: { $regex: phoneRegex } });
      orConditions.push({ secondaryPhone: { $regex: phoneRegex } });
    }

    const orders = await orderModel.find({ $or: orConditions }).sort({ createdAt: -1, date: -1 });

    if (!orders || orders.length === 0) {
      return res.status(404).json({ success: false, message: "No orders found matching your search" });
    }

    // Anyone who knows the phone number can see this, so the customer's exact spot is left out (the admin has it)
    const visible = orders.map((order) => {
      const { customerCoordinates, ...rest } = order.toJSON();
      return rest.freeDelivery ? { ...rest, deliveryAddress: "" } : rest;
    });
    res.json({ success: true, data: visible });
  } catch (error) {
    console.error("Error tracking order:", error);
    res.status(500).json({ success: false, message: "Error tracking order" });
  }
};

// Get VAPID Public Key for client subscription
const getVapidPublicKeyHandler = async (req, res) => {
  try {
    const key = getVapidPublicKey();
    res.json({ success: true, publicKey: key });
  } catch (error) {
    res.status(500).json({ success: false, message: "Error retrieving VAPID key" });
  }
};

// Subscribe admin browser to push notifications
const subscribePushHandler = async (req, res) => {
  try {
    const { subscription, adminName } = req.body;
    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({ success: false, message: "Subscription endpoint is required" });
    }
    await savePushSubscription(subscription, adminName || "Admin");
    res.json({ success: true, message: "Push notifications successfully enabled on this device" });
  } catch (error) {
    console.error("Error subscribing to push:", error);
    res.status(500).json({ success: false, message: "Failed to save push subscription: " + error.message });
  }
};

// Test push notification dispatch (for admin verification)
const testPushHandler = async (req, res) => {
  try {
    const isUrgent = req.body.isUrgent === true || req.body.isUrgent === "true";
    await notifyAdminsOfOrder({
      _id: "test-id",
      orderNumber: "AUR-TEST" + Math.floor(100 + Math.random() * 900),
      customerName: "Test Order Customer",
      totalAmount: 1250,
      isUrgent: isUrgent
    });
    res.json({ success: true, message: `Test push sent! (${isUrgent ? "Urgent" : "Standard"})` });
  } catch (error) {
    res.status(500).json({ success: false, message: "Test push failed: " + error.message });
  }
};

export {
  requireDb,
  submitGuestOrder, 
  listOrders, 
  updateStatus, 
  trackOrder,
  getVapidPublicKeyHandler,
  subscribePushHandler,
  testPushHandler
};

