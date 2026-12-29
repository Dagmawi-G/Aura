import React, { useState, useEffect } from "react";
import ReactDOM from "react-dom";
import "./AddItemModal.css";
import axios from "axios";
import { toast } from "react-toastify";
import { getImageUrl, PHOTO_SIZE } from "../../assets/assets";
import { COLOR_TYPES, componentInfo, componentsOf, giftChoices, hasOwnStock, sortComponents } from "../../assets/itemTypes";
import OptionEditor from "./OptionEditor";
import GiftKinds from "./GiftKinds";
import GiftPhotoEditor from "./GiftPhotoEditor";
import { prepareImage } from "../../utils/imageUpload";

// Gifts whose photo the admin uploads for a package (customers see it while customising)
// (mugs have a list of looks instead, each with its own photo)
const GIFT_PHOTO_TYPES = ["mirror", "wineglass"];

const cleanOptions = (list = []) =>
  list.map((opt) => ({
    ...(opt._id ? { _id: opt._id } : {}),
    name: opt.name || "",
    image: opt.image || "",
    extraPrice: Number(opt.extraPrice) || 0,
    hex: opt.hex || "",
    active: opt.active !== false,
    isDefault: opt.isDefault === true,
    // Quantity left (packages). stockWas is what the form opened with, so the server can tell if it was changed
    stock: opt.stock ?? "",
    ...(opt.stockWas !== undefined ? { stockWas: opt.stockWas } : opt._id ? { stockWas: opt.stock ?? "" } : {})
  }));

// Mug looks saved for an item. A mug from before looks existed starts with its one photo as the first look.
const mugLooksOf = (comp) => {
  const looks = cleanOptions(comp.mugOptions);
  return looks.length === 0 && comp.image ? cleanOptions([{ name: "Mug 1", image: comp.image }]) : looks;
};

// Mirror looks saved for an item. A package mirror from before looks existed starts with its one photo.
const mirrorLooksOf = (comp) => {
  const looks = cleanOptions(comp.mirrorOptions);
  return looks.length === 0 && comp.image ? cleanOptions([{ name: "Mirror 1", image: comp.image }]) : looks;
};

// Mugs (and mirrors) are told apart by their photo, so the name is optional: unnamed ones become "Mug 1", "Mug 2"…
const nameMugLooks = (list, prefix = "Mug") => {
  const looks = cleanOptions(list).filter((opt) => opt.image || opt.name.trim());
  const used = new Set(looks.map((opt) => opt.name.trim()).filter(Boolean));
  return looks.map((opt) => {
    if (opt.name.trim()) return opt;
    let n = 1;
    while (used.has(`${prefix} ${n}`)) n++;
    used.add(`${prefix} ${n}`);
    return { ...opt, name: `${prefix} ${n}` };
  });
};

// A quantity saved for the whole gift (before each choice had its own) moves to its only choice
const withGiftStock = (looks, comp) =>
  typeof comp.stock === "number" && looks.length === 1 && looks[0].stock === ""
    ? [{ ...looks[0], stock: comp.stock }]
    : looks;

/**
 * AddItemModal — dual-mode: Add new item OR Edit existing item.
 * Props:
 *   isOpen      {boolean}  — controls visibility
 *   onClose     {fn}       — called when closing
 *   url         {string}   — backend base URL
 *   onItemAdded {fn}       — called after a successful save (refresh list)
 *   editItem    {object|null} — if set, modal opens in Edit mode pre-filled with this item's data
 */
const AddItemModal = ({ isOpen, onClose, url, onItemAdded, editItem = null }) => {
  const isEditMode = Boolean(editItem);

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  // Prepayment (ቀብድ) for one of this item; empty = use the amount in Settings
  const [prepayment, setPrepayment] = useState("");
  // The store-wide prepayment from Settings, shown as the default
  const [defaultPrepayment, setDefaultPrepayment] = useState(500);
  const [description, setDescription] = useState("");
  // No store pickup: customers mark a spot on the map and delivery is free
  const [noPickup, setNoPickup] = useState(false);
  const [image, setImage] = useState(null);          // new file upload (null = keep existing)
  const [imagePreview, setImagePreview] = useState("");
  const [loading, setLoading] = useState(false);

  // Gifts included in this package and the choices customers get for each
  const [components, setComponents] = useState([{ type: "mug" }]);
  const hasComponent = (type) => components.some((c) => c.type === type);
  const hasMug = hasComponent("mug");

  // "package": a gift collection of several items; "single": one item sold on its own
  const [itemKind, setItemKind] = useState("package");
  const isSingle = itemKind === "single";
  // Quantities are for packages (two items or more)
  const hasStock = !isSingle && components.length > 1;

  const changeItemKind = (kind) => {
    if (kind === itemKind) return;
    setItemKind(kind);
    // A single item keeps just one of the package's items (the first one)
    if (kind === "single") setComponents(components.slice(0, 1));
  };

  // Single item: choose which item it is
  const newGift = (type, names) => ({
    type,
    ...names,
    mugOptions: [], mirrorOptions: [], colorOptions: [], candleOptions: [], chocolateOptions: [], wineOptions: [], customOptions: [], extraOptions: []
  });
  // Kinds the admin added travel with a copy of their name and what customers do with them
  const namesOf = (kind) => {
    if (!kind.name || kind.builtIn) return {};
    const { name: label, icon, choice, text, textMax, textNumbers, extras, extrasLabel, extrasMany } = kind;
    return { custom: { label, icon, choice, text, textMax, textNumbers, extras, extrasLabel, extrasMany } };
  };

  const chooseSingleType = (type, names) => {
    if (hasComponent(type)) return;
    setComponents([newGift(type, names)]);
  };

  const toggleComponent = (type, names) => {
    if (isSingle) return chooseSingleType(type, names);
    if (hasComponent(type)) {
      setComponents(components.filter((c) => c.type !== type));
    } else {
      // Keep the package contents in the standard order
      setComponents(sortComponents([...components, newGift(type, names)]));
    }
  };

  const setComponentImage = (type, image) => {
    setComponents(components.map((c) => (c.type === type ? { ...c, image } : c)));
  };

  const setComponentStock = (type, stock) => {
    setComponents(components.map((c) => (c.type === type ? { ...c, stock } : c)));
  };

  const setComponentOptions = (type, field, list) => {
    setComponents(components.map((c) => (c.type === type ? { ...c, [field]: list } : c)));
  };

  // Stickers library
  const [allStickers, setAllStickers] = useState([]);
  const [selectedStickers, setSelectedStickers] = useState([]);
  const [showStickerUpload, setShowStickerUpload] = useState(false);
  const [newStickerName, setNewStickerName] = useState("");
  const [newStickerFile, setNewStickerFile] = useState(null);
  const [newStickerPreview, setNewStickerPreview] = useState("");

  const fetchDefaultPrepayment = async () => {
    try {
      const res = await axios.get(`${url}/api/setting`);
      const value = res.data?.data?.prepaymentPerItem;
      if (value !== undefined && value !== null) setDefaultPrepayment(Number(value) || 0);
    } catch (e) {
      // keep the fallback
    }
  };

  const fetchStickers = async () => {
    try {
      const res = await axios.get(`${url}/api/sticker/list`);
      if (res.data.success) {
        setAllStickers(res.data.data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // When modal opens, load stickers and pre-fill form if editing
  useEffect(() => {
    if (isOpen) {
      fetchStickers();
      fetchDefaultPrepayment();
      if (isEditMode && editItem) {
        setName(editItem.name || "");
        setPrice(String(editItem.price || ""));
        setPrepayment(editItem.prepayment != null ? String(editItem.prepayment) : "");
        setDescription(editItem.description || "");
        setNoPickup(Boolean(editItem.noPickup));
        setSelectedStickers(editItem.stickers || []);
        setComponents(
          componentsOf(editItem).map((c) => ({
            type: c.type,
            ...(c.custom ? { custom: c.custom } : {}),
            image: c.image || "",
            stock: typeof c.stock === "number" ? String(c.stock) : "",
            // The quantity when the form opened, so the server can tell whether it was changed here
            stockWas: typeof c.stock === "number" ? String(c.stock) : "",
            mugOptions: c.type === "mug" ? withGiftStock(mugLooksOf(c), c) : [],
            mirrorOptions: c.type === "mirror" ? withGiftStock(mirrorLooksOf(c), c) : [],
            colorOptions: withGiftStock(cleanOptions(c.colorOptions), c),
            candleOptions: withGiftStock(cleanOptions(c.candleOptions), c),
            chocolateOptions: withGiftStock(cleanOptions(c.chocolateOptions), c),
            wineOptions: cleanOptions(c.wineOptions),
            customOptions: cleanOptions(c.customOptions),
            extraOptions: cleanOptions(c.extraOptions)
          }))
        );
        setItemKind(componentsOf(editItem).length === 1 ? "single" : "package");
        setImage(null); // no new upload yet
        setImagePreview(""); // will show existing via existingImageUrl below
      } else {
        // Reset for Add mode
        setName("");
        setPrice("");
        setPrepayment("");
        setDescription("");
        setNoPickup(false);
        setSelectedStickers([]);
        setComponents([{ type: "mug" }]);
        setItemKind("package");
        setImage(null);
        setImagePreview("");
      }
    }
  }, [isOpen, editItem]);

  // Lock body scroll and handle Escape key
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Existing image URL (Edit mode, no new file selected)
  const existingImageUrl = isEditMode && editItem?.image
    ? getImageUrl(editItem.image, url, PHOTO_SIZE.card)
    : null;

  const displayPreview = imagePreview || existingImageUrl;

  const handleImageChange = async (e) => {
    const picked = e.target.files[0];
    if (!picked) return;

    const isImage = (picked.type && picked.type.startsWith("image/")) ||
      /\.(jpe?g|png|webp|gif|svg|bmp|jfif|heic|heif)$/i.test(picked.name);
    if (!isImage) {
      toast.error("Invalid format. Please upload photo formats only (JPG, PNG, WEBP, SVG, GIF).");
      return;
    }

    // Read fully and shrink big phone photos so saving works on the first try
    let file;
    try {
      file = await prepareImage(picked);
    } catch (err) {
      toast.error("That photo could not be opened. Please try again or choose another one.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error("File size exceeds 10MB limit. Please choose a smaller photo.");
      return;
    }

    setImage(file);
    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      setImagePreview(loadEvent.target.result);
    };
    reader.onerror = () => {
      try {
        setImagePreview(URL.createObjectURL(file));
      } catch (err) {
        console.error("Preview creation error:", err);
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleSticker = (stickerName) => {
    if (selectedStickers.includes(stickerName)) {
      setSelectedStickers(selectedStickers.filter((s) => s !== stickerName));
    } else {
      setSelectedStickers([...selectedStickers, stickerName]);
    }
  };

  const handleQuickUploadSticker = async (e) => {
    e.preventDefault();
    if (!newStickerFile) {
      toast.error("Please choose a sticker image (< 10MB)");
      return;
    }
    try {
      const formData = new FormData();
      formData.append("name", newStickerName || "Sticker");
      formData.append("stockQuantity", "50");
      formData.append("image", newStickerFile);

      const res = await axios.post(`${url}/api/sticker/add`, formData);
      if (res.data.success) {
        toast.success("Sticker added to gallery!");
        await fetchStickers();
        setSelectedStickers([...selectedStickers, res.data.data.name]);
        setShowStickerUpload(false);
        setNewStickerName("");
        setNewStickerFile(null);
        setNewStickerPreview("");
      }
    } catch (err) {
      toast.error("Failed to upload sticker");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!isEditMode && !image) {
      toast.error("Please upload an item photo");
      return;
    }
    if (!name.trim() || !price) {
      toast.error("Please fill in item name and price");
      return;
    }
    const optionsFor = (list) => cleanOptions(list).filter((opt) => opt.name.trim());
    // Choices of a kind the admin added: names are optional for photos, like the mugs
    const addedChoicesOf = (comp) =>
      comp.custom.choice === "photo"
        ? nameMugLooks(giftChoices(comp), componentInfo(comp).label)
        : comp.custom.choice === "color"
        ? optionsFor(giftChoices(comp)).map((opt) => ({ ...opt, hex: opt.hex || "#d8a7b1" }))
        : [];
    if (components.length === 0) {
      toast.error(isSingle ? "Please choose which item this is" : "Please choose at least one item in this package");
      return;
    }
    for (const comp of components) {
      if (comp.custom) continue; // checked below
      const kindName = componentInfo(comp).label;
      if (comp.type === "mug" && nameMugLooks(comp.mugOptions).some((opt) => !opt.image)) {
        toast.error(`Every ${kindName} needs its own photo`);
        return;
      }
      // A single mug without looks is sold as its main photo shows it
      if (comp.type === "mug" && !isSingle && nameMugLooks(comp.mugOptions).length === 0) {
        toast.error(`Please add at least one ${kindName} photo`);
        return;
      }
      if (comp.type === "mirror" && nameMugLooks(comp.mirrorOptions, "Mirror").some((opt) => !opt.image)) {
        toast.error(`Every ${kindName} needs its own photo`);
        return;
      }
      // A package mirror needs at least one mirror photo (a single mirror can use the main photo)
      if (comp.type === "mirror" && !isSingle && nameMugLooks(comp.mirrorOptions, "Mirror").length === 0) {
        toast.error(`Please add at least one ${kindName} photo`);
        return;
      }
      // A single item uses its main photo, so only packages need a separate mirror / wine glasses photo
      // (the mirror's photos are now its list of mirrors above)
      if (!isSingle && GIFT_PHOTO_TYPES.includes(comp.type) && comp.type !== "mirror" && !comp.image) {
        toast.error(`Please upload a photo for the ${componentInfo(comp).label}`);
        return;
      }
      if (COLOR_TYPES.includes(comp.type) && optionsFor(comp.colorOptions).some((opt) => !opt.image)) {
        toast.error(`Every ${componentInfo(comp).label} colour needs its own photo`);
        return;
      }
      if (COLOR_TYPES.includes(comp.type) && optionsFor(comp.colorOptions).length === 0) {
        toast.error(`Please add at least one colour for the ${componentInfo(comp).label}`);
        return;
      }
      if (comp.type === "candle" && optionsFor(comp.candleOptions).length === 0) {
        toast.error(`Please add at least one ${kindName}`);
        return;
      }
      if (comp.type === "candle" && optionsFor(comp.candleOptions).some((opt) => !opt.image)) {
        toast.error(`Every ${kindName} needs its own photo`);
        return;
      }
      if (comp.type === "chocolate" && optionsFor(comp.chocolateOptions).length === 0) {
        toast.error(`Please add at least one ${kindName} type`);
        return;
      }
    }
    // Kinds the admin added
    for (const comp of components.filter((c) => c.custom && c.custom.choice !== "none")) {
      const { label } = componentInfo(comp);
      const { choice } = comp.custom;
      const list = addedChoicesOf(comp);
      if (choice === "photo" && isSingle && list.length === 0) continue; // sold as its main photo shows it
      if (list.length === 0) {
        toast.error(choice === "color" ? `Please add at least one colour for the ${label}` : `Please add at least one ${label} photo`);
        return;
      }
      if (list.some((opt) => !opt.image)) {
        toast.error(`Every ${label}${choice === "color" ? " colour" : ""} needs its own photo`);
        return;
      }
    }
    // An extra without a name would be left out silently
    const unnamed = components.find(
      (c) => c.custom?.extras && (c.extraOptions || []).some((opt) => !opt.name.trim() && (opt.image || Number(opt.extraPrice) > 0))
    );
    if (unnamed) {
      toast.error(`Please give every one of the ${unnamed.custom.extrasLabel || "extras"} a name (${unnamed.custom.label})`);
      return;
    }
    // Packages: every choice needs its quantity
    const showMissingQuantity = (message, selector = ".option-stock.is-missing input") => {
      toast.error(message);
      const box = document.querySelector(selector);
      box?.scrollIntoView({ behavior: "smooth", block: "center" });
      box?.focus({ preventScroll: true });
    };
    if (hasStock) {
      for (const comp of components) {
        const label = componentInfo(comp).label;
        if (hasOwnStock(comp) && String(comp.stock ?? "").trim() === "") {
          showMissingQuantity(`Please enter the quantity of the ${label}`, `.own-stock-${comp.type}`);
          return;
        }
        const named = comp.custom ? addedChoicesOf(comp) : comp.type === "mug" ? nameMugLooks(comp.mugOptions) : comp.type === "mirror" ? nameMugLooks(comp.mirrorOptions, "Mirror") : optionsFor(giftChoices(comp));
        const missing = [...named, ...(comp.custom?.extras ? optionsFor(comp.extraOptions) : [])].find((opt) => opt.active !== false && String(opt.stock ?? "").trim() === "");
        if (missing) {
          showMissingQuantity(`Please enter the quantity of "${missing.name}" (${label})`);
          return;
        }
      }
    }
    const cleanComponents = components.map((comp) => ({
      type: comp.type,
      // Gifts with nothing to pick have one quantity; every other gift has one per choice
      stock: hasOwnStock(comp) ? comp.stock ?? "" : "",
      ...(hasOwnStock(comp) ? { stockWas: comp.stockWas } : {}),
      // image: !isSingle && GIFT_PHOTO_TYPES.includes(comp.type) ? comp.image || "" : "",
      // A package mirror's photo is its first mirror (shown on the gift's title row)
      image:
        !isSingle && comp.type === "mirror"
          ? nameMugLooks(comp.mirrorOptions, "Mirror")[0]?.image || ""
          : !isSingle && (GIFT_PHOTO_TYPES.includes(comp.type) || comp.custom?.choice === "none")
          ? comp.image || ""
          : "",
      mugOptions: comp.type === "mug" ? nameMugLooks(comp.mugOptions) : [],
      mirrorOptions: comp.type === "mirror" ? nameMugLooks(comp.mirrorOptions, "Mirror") : [],
      colorOptions: COLOR_TYPES.includes(comp.type) ? optionsFor(comp.colorOptions) : [],
      candleOptions: comp.type === "candle" ? optionsFor(comp.candleOptions) : [],
      chocolateOptions: comp.type === "chocolate" ? optionsFor(comp.chocolateOptions) : [],
      wineOptions: comp.type === "wineglass" ? optionsFor(comp.wineOptions) : [],
      customOptions: comp.custom ? addedChoicesOf(comp) : [],
      extraOptions: comp.custom ? optionsFor(comp.extraOptions) : []
    }));

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      formData.append("price", price);
      formData.append("prepayment", prepayment === "" ? "" : String(Math.max(0, Number(prepayment) || 0)));
      formData.append("description", description);
      formData.append("noPickup", String(noPickup));
      formData.append("components", JSON.stringify(cleanComponents));
      formData.append("stickers", JSON.stringify(hasMug ? selectedStickers : []));

      if (isEditMode) {
        formData.append("id", editItem._id);
        if (image) formData.append("image", image); // only send if new image selected
        const res = await axios.post(`${url}/api/food/update`, formData);
        if (res.data.success) {
          toast.success("Item updated successfully!");
          onItemAdded();
          onClose();
        } else {
          toast.error(res.data.message || "Failed to update item");
        }
      } else {
        formData.append("image", image);
        const res = await axios.post(`${url}/api/food/add`, formData);
        if (res.data.success) {
          toast.success("Item added to catalog!");
          onItemAdded();
          onClose();
        } else {
          toast.error(res.data.message || "Failed to add item");
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Error saving item");
    } finally {
      setLoading(false);
    }
  };

  // One gift's section: its choices by photo or by colour, or just a photo and a quantity
  const renderAddedGift = (comp) => {
    if (!comp.custom?.extras) return renderAddedChoices(comp);
    const label = comp.custom.extrasLabel || "Extras";
    return (
      <React.Fragment key={comp.type}>
        {renderAddedChoices(comp)}
        <OptionEditor
          title={`➕ ${label} for the ${componentInfo(comp).label} (optional add-on)`}
          subtitle={`Customers may add ${comp.custom.extrasMany ? "any of these" : "one of these"}. The extra price is added to the total.`}
          options={comp.extraOptions || []}
          onChange={(list) => setComponentOptions(comp.type, "extraOptions", list)}
          url={url}
          namePlaceholder="Name"
          allowDefault={false}
          showStock={hasStock}
        />
      </React.Fragment>
    );
  };

  const renderAddedChoices = (comp) => {
    const info = componentInfo(comp);
    const { choice } = comp.custom;
    if (choice !== "none") {
      return (
        <OptionEditor
          key={comp.type}
          title={`${info.icon} ${info.label}${choice === "color" ? " Colours" : " to choose from"}`}
          subtitle={
            choice === "color"
              ? "Pick the swatch colour and upload the photo customers see when they choose it."
              : `Upload a photo for each one. Customers pick one by its photo, so a name is optional.${isSingle ? " Leave empty to sell just the one in the main photo." : ""}`
          }
          options={giftChoices(comp)}
          onChange={(list) => setComponentOptions(comp.type, "customOptions", list)}
          url={url}
          namePlaceholder={choice === "color" ? "e.g. Baby Pink" : "Name (optional)"}
          photoRequired
          showStock={hasStock}
          showColor={choice === "color"}
        />
      );
    }
    // Nothing to pick: an optional photo and one quantity (a single item has its main photo)
    if (isSingle) return null;
    return (
      <React.Fragment key={comp.type}>
        <GiftPhotoEditor
          title={`${info.icon} ${info.label} Photo`}
          required={false}
          value={comp.image || ""}
          onChange={(img) => setComponentImage(comp.type, img)}
          url={url}
        />
        {hasStock && (
          <div className="form-group">
            <label className="form-label">{info.icon} {info.label} Quantity <span className="label-req">*</span></label>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              className={`form-input wineglass-stock own-stock-${comp.type}`}
              placeholder="e.g. 10"
              value={comp.stock ?? ""}
              onChange={(e) => setComponentStock(comp.type, e.target.value.replace(/[^\d]/g, ""))}
            />
          </div>
        )}
      </React.Fragment>
    );
  };

  return ReactDOM.createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card fade-in" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              {isEditMode ? "Edit Catalog Item" : "Add New Catalog Item"}
            </h2>
            <p className="modal-subtitle">
              {isEditMode
                ? "Update product details, pricing, or photo"
                : "Add custom apparel, merchandise, or accessories"}
            </p>
          </div>
          <button className="modal-close-btn" onClick={onClose}>✕</button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form-wrap">
          <div className="modal-body">
            {/* Gift collection or one item on its own */}
            <div className="item-kind-toggle">
              <button
                type="button"
                className={`item-kind-btn ${!isSingle ? "active" : ""}`}
                onClick={() => changeItemKind("package")}
              >
                🎁 Gift Collection
              </button>
              <button
                type="button"
                className={`item-kind-btn ${isSingle ? "active" : ""}`}
                onClick={() => changeItemKind("single")}
              >
                🛍️ Single Item
              </button>
            </div>

            <div className="modal-grid">
            {/* Left Col: Photo upload */}
            <div className="form-group">
              <label className="form-label">
                Item Photo {!isEditMode && <span className="label-req">*</span>}
                <span className="label-hint">(&lt; 10MB, JPG/PNG/WEBP)</span>
                {isEditMode && !image && (
                  <span className="label-hint" style={{ color: "#10b981" }}> — Current photo kept</span>
                )}
              </label>
              <div className="upload-dropzone">
                <input
                  type="file"
                  id="item-photo-input"
                  accept="image/*"
                  onChange={handleImageChange}
                  hidden
                />
                <label htmlFor="item-photo-input" className="dropzone-label">
                  {displayPreview ? (
                    <div className="dropzone-preview-wrap">
                      <img src={displayPreview} alt="Preview" className="dropzone-img" />
                      <div className="dropzone-overlay">Click to {isEditMode ? "replace" : "change"} photo</div>
                    </div>
                  ) : (
                    <div className="dropzone-empty">
                      <div className="dropzone-icon">📷</div>
                      <p className="dropzone-text">Click to upload photo</p>
                      <p className="dropzone-sub">Max size 10MB. Photo formats only.</p>
                    </div>
                  )}
                </label>
              </div>
            </div>

            {/* Right Col: Details */}
            <div className="form-fields">

              <div className="form-group">
                <label className="form-label">
                  {isSingle ? "Item Name" : "Package Name"} <span className="label-req">*</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={isSingle ? "e.g. Pink Scrunchy" : "e.g. Valentine Love Box"}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Price <span className="label-req">*</span></label>
                  <div className="input-prefix-wrap">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className="form-input with-prefix"
                      placeholder="e.g. 1200"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Prepayment (ቀብድ) <span className="label-opt">(per item)</span></label>
                  <div className="input-prefix-wrap">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      className="form-input with-prefix"
                      placeholder={`Default: ${defaultPrepayment} ETB`}
                      value={prepayment}
                      onChange={(e) => setPrepayment(e.target.value)}
                    />
                  </div>
                  {/* <span className="prepay-field-hint">What the customer pays upfront for one of this item. Leave empty to use the amount in Settings.</span> */}
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Description <span className="label-opt">(Optional)</span></label>
                <textarea
                  rows="3"
                  className="form-input"
                  placeholder="Material specifications, fabric details, sizing info..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              {/* Store pickup, or free delivery only */}
              <label className={`no-pickup-option ${noPickup ? "on" : ""}`}>
                <input type="checkbox" checked={noPickup} onChange={(e) => setNoPickup(e.target.checked)} />
                <span>
                  <strong>🚚 Remove store pickup (free delivery)</strong>
                  <small>Customers mark their spot on the map and pay nothing for delivery. Include your delivery cost in the price.</small>
                </span>
              </label>
            </div>
          </div>

          {/* What's in this package */}
          <div className="form-group package-contents">
            <label className="form-label">
              {isSingle ? "Which item is this?" : "What's in this package?"} <span className="label-req">*</span>
            </label>
            <p className="label-subtext">
              {isSingle
                ? "Pick one. Customers personalise it before ordering, and the photo above is shown on the collection page."
                : "Tick every item included. Customers personalise each one, and the package photo above is shown on the collection page."}
            </p>
            <div className="package-contents-grid">
              {/* The chips of the built-in kinds were here; GiftKinds shows them too now, with edit and delete */}
              {/* Every kind of item, and "+ New Item" */}
              <GiftKinds
                url={url}
                components={components}
                onToggle={(kind) => toggleComponent(kind.type, namesOf(kind))}
                onLoaded={(kinds) =>
                  // Current names, and a new item does not start with a deleted kind
                  setComponents((prev) =>
                    prev
                      .filter((c) => isEditMode || !kinds.some((k) => k.type === c.type && k.removed))
                      .map((c) => {
                        const kind = kinds.find((k) => k.type === c.type);
                        return kind ? { ...c, ...namesOf(kind) } : c;
                      })
                  )
                }
                onSaved={(kind, isNew) => {
                  // A new one is ticked straight away; an edited one is updated here too
                  if (isNew) toggleComponent(kind.type, namesOf(kind));
                  else {
                    setComponents((prev) => prev.map((c) => (c.type === kind.type ? { ...c, ...namesOf(kind) } : c)));
                    onItemAdded();
                  }
                }}
                onDeleted={(kind) => {
                  setComponents((prev) => prev.filter((c) => c.type !== kind.type));
                  onItemAdded();
                }}
              />
            </div>
          </div>

          {/* One quantity per gift: replaced by a quantity on every choice (Mug 1, Mug 2...) below
           Packages: how many of each item are left. When one reaches 0 the package is sold out 
          {!isSingle && components.length > 1 && (
            <div className="form-group package-stock">
              <label className="form-label">Quantity in Stock <span className="label-opt">(Optional)</span></label>
              <p className="label-subtext">When one item runs out, the package shows Sold Out. Leave empty for no limit.</p>
              <div className="package-stock-grid">
                {components.map((comp) => (
                  <label key={comp.type} className="package-stock-field">
                    <span>{componentInfo(comp).icon} {componentInfo(comp).label}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      className="form-input"
                      placeholder="No limit"
                      value={comp.stock ?? ""}
                      onChange={(e) => setComponentStock(comp.type, e.target.value.replace(/[^\d]/g, ""))}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
          */}

          {components.map((comp) => {
            const info = componentInfo(comp);
            if (comp.type === "mug" || comp.type === "mirror") {
              return (
                <React.Fragment key={comp.type}>
                  {/* Mugs: customers choose one by its photo */}
                  {comp.type === "mug" && (
                    <OptionEditor
                      title={`${info.icon} ${info.label === "Mug" ? "Mugs" : info.label} to choose from`}
                      subtitle={`Upload a photo for each mug. Customers pick one by its photo, so a name is optional.${isSingle ? " Leave empty to sell just the mug in the main photo." : ""}`}
                      options={comp.mugOptions || []}
                      onChange={(list) => setComponentOptions(comp.type, "mugOptions", list)}
                      url={url}
                      namePlaceholder="Name (optional)"
                      photoRequired
                      showStock={hasStock}
                    />
                  )}
                  {/* Mirrors: customers choose one by its photo; add more mirrors to give them a choice */}
                  {comp.type === "mirror" && (
                    <OptionEditor
                      title={`${info.icon} ${info.label === "Mirror" ? "Mirrors" : info.label} to choose from`}
                      subtitle={`Upload a photo for each mirror. Add another mirror to let customers choose; a name is optional.${isSingle ? " Leave empty to sell just the mirror in the main photo." : ""}`}
                      options={comp.mirrorOptions || []}
                      onChange={(list) => setComponentOptions(comp.type, "mirrorOptions", list)}
                      url={url}
                      namePlaceholder="Name (optional)"
                      photoRequired
                      showStock={hasStock}
                    />
                  )}
                  {/* A single item already has its main photo */}
                  {/* The mirror's photo is now its list of mirrors above */}
                  {!isSingle && comp.type !== "mug" && comp.type !== "mirror" && (
                  <GiftPhotoEditor
                    title={`${info.icon} ${info.label} Photo`}
                    value={comp.image || ""}
                    onChange={(img) => setComponentImage(comp.type, img)}
                    url={url}
                  />
                  )}
                  {/* Printable stickers belong to the mug, so they sit right under its photo */}
                  {comp.type === "mug" && (
                    <div className="form-group stickers-section">
                      <div className="stickers-header">
                        <div>
                          <label className="form-label">Attach Printable Stickers</label>
                          <p className="label-subtext">
                            Choose which stickers customers can select when customizing this item
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn-text-action"
                          onClick={() => setShowStickerUpload(!showStickerUpload)}
                        >
                          {showStickerUpload ? "− Cancel" : "+ Upload New Sticker"}
                        </button>
                      </div>
          
                      {showStickerUpload && (
                        <div className="quick-sticker-upload">
                          <div className="quick-upload-row">
                            <input
                              type="text"
                              placeholder="Sticker Name"
                              className="form-input form-input-sm"
                              value={newStickerName}
                              onChange={(e) => setNewStickerName(e.target.value)}
                            />
                            <input
                              type="file"
                              accept="image/*"
                              className="form-file-sm"
                              onChange={async (e) => {
                                const picked = e.target.files[0];
                                let f = null;
                                if (picked) {
                                  try {
                                    f = await prepareImage(picked);
                                  } catch (err) {
                                    toast.error("That photo could not be opened. Please try again.");
                                    return;
                                  }
                                }
                                if (f && f.size <= 10 * 1024 * 1024) {
                                  setNewStickerFile(f);
                                  setNewStickerPreview(URL.createObjectURL(f));
                                } else if (f) {
                                  toast.error("Max file size 10MB");
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="btn-accent-sm"
                              onClick={handleQuickUploadSticker}
                            >
                              Add to Gallery
                            </button>
                          </div>
                        </div>
                      )}
          
                      <div className="stickers-picker-grid">
                        {allStickers.length === 0 ? (
                          <p className="no-stickers-text">No stickers in gallery yet. Click "Upload New Sticker" above.</p>
                        ) : (
                          allStickers.map((sticker) => {
                            const isSelected = selectedStickers.includes(sticker.name);
                            return (
                              <div
                                key={sticker._id}
                                className={`sticker-chip ${isSelected ? "selected" : ""}`}
                                onClick={() => toggleSticker(sticker.name)}
                              >
                                <img
                                  src={getImageUrl(sticker.image, url, PHOTO_SIZE.small)}
                                  alt={sticker.name}
                                  className="sticker-chip-img"
                                />
                                <span className="sticker-chip-title">
                                  {sticker.name}
                                  {typeof sticker.stockQuantity === "number" && sticker.stockQuantity <= 0 ? " (OUT)" : ""}
                                </span>
                                {isSelected && <span className="sticker-check">✓</span>}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </React.Fragment>
              );
            }
            // Kinds the admin added
            if (comp.custom) return renderAddedGift(comp);
            if (COLOR_TYPES.includes(comp.type)) {
              return (
                <OptionEditor
                  key={comp.type}
                  title={`${info.icon} ${info.label} Colours`}
                  subtitle="Pick the swatch colour and upload the photo customers see when they choose it. Extra price is usually 0."
                  options={comp.colorOptions || []}
                  onChange={(list) => setComponentOptions(comp.type, "colorOptions", list)}
                  url={url}
                  namePlaceholder="e.g. Baby Pink"
                  photoRequired
                  showStock={hasStock}
                  showColor
                />
              );
            }
            if (comp.type === "candle") {
              return (
                <OptionEditor
                  key={comp.type}
                  title={`${info.icon} ${info.label === "Candle" ? "Candles" : info.label}`}
                  subtitle="Upload a photo for each candle. Customers pick one from small photos. Extra price is added to the package price."
                  options={comp.candleOptions || []}
                  onChange={(list) => setComponentOptions(comp.type, "candleOptions", list)}
                  url={url}
                  namePlaceholder="e.g. Vanilla Rose"
                  photoRequired
                  showStock={hasStock}
                />
              );
            }
            if (comp.type === "chocolate") {
              return (
                <OptionEditor
                  key={comp.type}
                  title={`${info.icon} ${info.label} Types`}
                  subtitle="Customers pick one. Extra price is added to the package price."
                  options={comp.chocolateOptions || []}
                  onChange={(list) => setComponentOptions(comp.type, "chocolateOptions", list)}
                  url={url}
                  namePlaceholder="e.g. Dark 70%"
                  showStock={hasStock}
                />
              );
            }
            if (comp.type === "wineglass") {
              return (
                <React.Fragment key={comp.type}>
                  {/* Photo of the wine glasses shown to customers (a single item uses its main photo) */}
                  {!isSingle && (
                    <GiftPhotoEditor
                      title={`${info.icon} ${info.label} Photo`}
                      value={comp.image || ""}
                      onChange={(img) => setComponentImage(comp.type, img)}
                      url={url}
                    />
                  )}
                  {/* The glasses have no choices, so they have one quantity */}
                  {hasStock && (
                    <div className="form-group">
                      <label className="form-label">{info.icon} {info.label} Quantity <span className="label-req">*</span></label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        className="form-input wineglass-stock own-stock-wineglass"
                        placeholder="e.g. 10"
                        value={comp.stock ?? ""}
                        onChange={(e) => setComponentStock(comp.type, e.target.value.replace(/[^\d]/g, ""))}
                      />
                    </div>
                  )}
                  <OptionEditor
                    title="🍷 Wines (optional add-on)"
                    subtitle="Customers may add one wine; its extra price is added to the package price."
                    options={comp.wineOptions || []}
                    onChange={(list) => setComponentOptions(comp.type, "wineOptions", list)}
                    url={url}
                    namePlaceholder="e.g. Rift Valley Red"
                    allowDefault={false}
                    showStock={hasStock}
                  />
                </React.Fragment>
              );
            }
            return null;
          })}

        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading
              ? isEditMode ? "Saving Changes..." : "Adding Item..."
              : isEditMode ? "Save Changes" : "Publish Item"}
          </button>
        </div>
      </form>
      </div>
    </div>,
    document.body
  );
};

export default AddItemModal;
