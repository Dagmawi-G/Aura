import foodModel, { COMPONENT_TYPES, sortComponents } from "../models/foodModel.js";
import fs from "fs";
import { uploadToCloudinary, deleteFromCloudinary } from "../config/cloudinary.js";
import { resolveStock } from "../utils/packageStock.js";
import { kindsForSaving } from "./giftKindController.js";

const OPTION_FIELDS = ["mugOptions", "mirrorOptions", "colorOptions", "candleOptions", "chocolateOptions", "wineOptions", "customOptions", "extraOptions"];

// Options arrive as JSON from the admin form; keep only well-formed entries
const parseOptions = (raw) => {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch (e) {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const options = list
    .map((opt) => ({
      ...(opt?._id ? { _id: String(opt._id) } : {}),
      name: String(opt?.name || "").trim().slice(0, 60),
      image: typeof opt?.image === "string" ? opt.image : "",
      extraPrice: Math.max(0, Number(opt?.extraPrice) || 0),
      stock: opt?.stock,       // settled by resolveStock before saving
      stockWas: opt?.stockWas,
      hex: /^#[0-9a-fA-F]{6}$/.test(opt?.hex || "") ? opt.hex.toLowerCase() : "",
      active: opt?.active !== false && opt?.active !== "false",
      isDefault: opt?.isDefault === true || opt?.isDefault === "true"
    }))
    .filter((opt) => opt.name);
  // At most one default, and only one customers can actually choose
  const defaultIndex = options.findIndex((opt) => opt.isDefault && opt.active);
  return options.map((opt, i) => ({ ...opt, isDefault: i === defaultIndex }));
};

// Package contents from the admin form: known gift types, each once, with their option lists
// (kinds: from kindsForSaving)
const parseComponents = (raw, kinds) => {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  const components = [];
  for (const comp of list) {
    const type = comp?.type;
    const custom = kinds.custom.get(type);
    if ((!COMPONENT_TYPES.includes(type) && !custom) || kinds.removed.has(type) || seen.has(type)) continue;
    seen.add(type);
    components.push({
      type,
      stock: comp.stock,       // settled by resolveStock before saving
      stockWas: comp.stockWas,
      ...(custom ? { custom } : {}),
      image: typeof comp.image === "string" ? comp.image : "",
      mugOptions: parseOptions(comp.mugOptions),
      mirrorOptions: type === "mirror" ? parseOptions(comp.mirrorOptions) : [],
      colorOptions: parseOptions(comp.colorOptions),
      candleOptions: parseOptions(comp.candleOptions),
      chocolateOptions: parseOptions(comp.chocolateOptions),
      wineOptions: parseOptions(comp.wineOptions),
      customOptions: custom && custom.choice !== "none" ? parseOptions(comp.customOptions) : [],
      extraOptions: custom ? parseOptions(comp.extraOptions) : []
    });
  }
  return sortComponents(components);
};

const optionImages = (food) =>
  (food.components || [])
    .flatMap((comp) => [comp.image, ...OPTION_FIELDS.flatMap((field) => (comp[field] || []).map((opt) => opt.image))])
    .filter(Boolean);

// Add Food / Product Item
const addFood = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Item photo is required" });
    }

    let stickers = [];
    if (req.body.stickers) {
      try {
        stickers = typeof req.body.stickers === "string" ? JSON.parse(req.body.stickers) : req.body.stickers;
      } catch (e) {
        stickers = [req.body.stickers];
      }
    }

    const uploadedImage = await uploadToCloudinary(req.file.path, "aura/items");

    const food = new foodModel({
      name: req.body.name,
      description: req.body.description || "",
      price: Number(req.body.price),
      prepayment: parsePrepayment(req.body.prepayment),
      noPickup: isYes(req.body.noPickup),
      category: req.body.category || "General",
      image: uploadedImage || req.file.filename,
      components: resolveStock(parseComponents(req.body.components, await kindsForSaving()) || []),
      stickers: stickers
    });

    await food.save();
    res.json({ success: true, message: "Item added successfully", data: food });
  } catch (error) {
    console.error("Error adding food item:", error);
    res.status(500).json({ success: false, message: "Error adding item: " + error.message });
  }
};

// A yes / no choice from the admin form (form data arrives as text)
const isYes = (value) => value === true || value === "true";

// Prepayment for one item: empty means "use the amount in Settings"
const parsePrepayment = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

// Update Food / Product Item
const updateFood = async (req, res) => {
  try {
    const { id, name, description, price, category } = req.body;

    const food = await foodModel.findById(id);
    if (!food) {
      return res.status(404).json({ success: false, message: "Item not found" });
    }

    let stickers = food.stickers;
    if (req.body.stickers !== undefined) {
      try {
        stickers = typeof req.body.stickers === "string" ? JSON.parse(req.body.stickers) : req.body.stickers;
      } catch (e) {
        stickers = food.stickers;
      }
    }

    // If a new image was uploaded, upload to Cloudinary and clean up old image
    if (req.file) {
      const uploadedImage = await uploadToCloudinary(req.file.path, "aura/items");
      await deleteFromCloudinary(food.image);
      food.image = uploadedImage || req.file.filename;
    }

    food.name        = name        || food.name;
    food.description = description !== undefined ? description : food.description;
    food.price       = price       ? Number(price) : food.price;
    if (req.body.prepayment !== undefined) food.prepayment = parsePrepayment(req.body.prepayment);
    if (req.body.noPickup !== undefined) food.noPickup = isYes(req.body.noPickup);
    food.category    = category    || food.category;
    food.stickers    = stickers;

    // Replace the package contents if sent, and clean up photos of options that were removed
    const oldOptionImages = optionImages(food);
    const components = req.body.components !== undefined ? parseComponents(req.body.components, await kindsForSaving(food.components)) : null;
    if (components) food.components = resolveStock(components, food.components);
    const keptImages = new Set(optionImages(food));
    for (const img of oldOptionImages) {
      if (!keptImages.has(img)) await deleteFromCloudinary(img);
    }

    // Orders may have used stock while the photos were being handled, so settle the quantities last
    if (components) {
      const fresh = await foodModel.findById(id).select("components");
      food.components = resolveStock(components, fresh?.components);
    }
    await food.save();
    res.json({ success: true, message: "Item updated successfully", data: food });
  } catch (error) {
    console.error("Error updating food item:", error);
    res.status(500).json({ success: false, message: "Error updating item: " + error.message });
  }
};

// List all food items
const listFood = async (req, res) => {
  try {
    // const foods = await foodModel.find({}).sort({ order: 1, createdAt: -1 });
    // Hidden items are left out for customers; the admin sees everything
    const filter = req.admin ? {} : { hidden: { $ne: true } };
    const foods = await foodModel.find(filter).sort({ order: 1, createdAt: -1 });
    res.json({ success: true, data: foods });
  } catch (error) {
    console.error("Error listing food items:", error);
    res.status(500).json({ success: false, message: "Error fetching items" });
  }
};

// Hide / show an item, or mark it sold out / back in stock
const setFoodStatus = async (req, res) => {
  try {
    const { id, hidden, soldOut } = req.body;
    const update = {};
    if (typeof hidden === "boolean") update.hidden = hidden;
    if (typeof soldOut === "boolean") update.soldOut = soldOut;
    if (Object.keys(update).length === 0) {
      return res.status(400).json({ success: false, message: "Nothing to change" });
    }
    const food = await foodModel.findByIdAndUpdate(id, { $set: update }, { new: true });
    if (!food) return res.status(404).json({ success: false, message: "Item not found" });
    res.json({ success: true, data: food });
  } catch (error) {
    console.error("Error changing item status:", error);
    res.status(500).json({ success: false, message: "Error changing item status" });
  }
};

// Reorder food items in bulk
const reorderFood = async (req, res) => {
  try {
    const { items } = req.body; // array of item IDs or { id, order } objects in desired order
    if (!items || !Array.isArray(items)) {
      return res.status(400).json({ success: false, message: "Invalid items array" });
    }

    const bulkOps = items.map((item, index) => {
      const id = typeof item === "string" ? item : (item.id || item._id);
      const orderNum = typeof item === "object" && item.order !== undefined ? item.order : index;
      return {
        updateOne: {
          filter: { _id: id },
          update: { $set: { order: orderNum } }
        }
      };
    });

    if (bulkOps.length > 0) {
      await foodModel.bulkWrite(bulkOps);
    }

    res.json({ success: true, message: "Item order updated successfully" });
  } catch (error) {
    console.error("Error reordering food items:", error);
    res.status(500).json({ success: false, message: "Error updating order: " + error.message });
  }
};

// Remove food item
const removeFood = async (req, res) => {
  try {
    const foodId = req.body.id;
    const food = await foodModel.findById(foodId);
    if (!food) {
      return res.status(404).json({ success: false, message: "Item not found" });
    }
    await deleteFromCloudinary(food.image);
    for (const img of optionImages(food)) await deleteFromCloudinary(img);
    await foodModel.findByIdAndDelete(foodId);
    res.json({ success: true, message: "Item removed successfully" });
  } catch (error) {
    console.error("Error removing food item:", error);
    res.status(500).json({ success: false, message: "Error removing item" });
  }
};

export { addFood, updateFood, listFood, reorderFood, removeFood, setFoodStatus };

