import React, { useEffect, useState } from "react";
import "./Stickers.css";
import axios from "axios";
import { toast } from "react-toastify";
import { getImageUrl, PHOTO_SIZE } from "../../assets/assets";
import { prepareImage } from "../../utils/imageUpload";

const Stickers = ({ url }) => {
  const [stickers, setStickers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [category] = useState("General");
  const [stickerType, setStickerType] = useState("Mix"); // 'Mix' or 'Fixed'
  const [stockQuantity, setStockQuantity] = useState("50");
  // const [typeFilter, setTypeFilter] = useState("All");
  // Mix and Fixed are arranged separately, so there is no "All" list
  const [typeFilter, setTypeFilter] = useState("Mix");
  // Drag and drop: the sticker being dragged, and the shown list's order while dragging
  const [dragId, setDragId] = useState(null);
  const [dragOrder, setDragOrder] = useState(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [uploading, setUploading] = useState(false);

  // Edit Sticker State
  const [editingSticker, setEditingSticker] = useState(null);
  const [editName, setEditName] = useState("");
  const [editStickerType, setEditStickerType] = useState("Mix");
  const [editStockQuantity, setEditStockQuantity] = useState("50");
  const [editFile, setEditFile] = useState(null);
  const [editPreview, setEditPreview] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Arrange stickers: the order here is the order customers see them in
  const saveStickerOrder = async (newList) => {
    const previous = stickers;
    setStickers(newList);
    try {
      const res = await axios.post(`${url}/api/sticker/reorder`, { ids: newList.map((s) => s._id) });
      if (!res.data.success) throw new Error(res.data.message);
    } catch (e) {
      setStickers(previous);
      toast.error("Could not save the sticker order");
    }
  };

  // Moves a sticker before or after its neighbour in the list being shown (All, Mix or Fixed)
  const moveSticker = (sticker, direction, visible) => {
    const pos = visible.findIndex((s) => s._id === sticker._id);
    const neighbour = visible[pos + direction];
    if (!neighbour) return;
    const newList = [...stickers];
    const a = newList.findIndex((s) => s._id === sticker._id);
    const b = newList.findIndex((s) => s._id === neighbour._id);
    [newList[a], newList[b]] = [newList[b], newList[a]];
    saveStickerOrder(newList);
  };

  // ---- Drag and drop (mouse and touch): hold the ⠿ handle and move the sticker to its new place ----
  const shownStickers = (list) => list.filter((st) => (st.stickerType || "Mix") === typeFilter);

  const startDrag = (e, sticker) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId); // keep getting moves after leaving the handle
    } catch (err) {
      // not available; moves still arrive while over the handle
    }
    setDragId(sticker._id);
    setDragOrder(shownStickers(stickers).map((s) => s._id));
  };

  const moveDrag = (e) => {
    if (!dragId) return;
    // Scroll the page when the finger or mouse nears the top or bottom edge
    if (e.clientY < 90) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
    const overId = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-sticker-id]")?.dataset.stickerId;
    if (!overId || overId === dragId) return;
    setDragOrder((order) => {
      if (!order) return order;
      const from = order.indexOf(dragId);
      const to = order.indexOf(overId);
      if (from < 0 || to < 0) return order;
      const next = [...order];
      next.splice(from, 1);
      next.splice(to, 0, dragId);
      return next;
    });
  };

  const endDrag = () => {
    if (!dragId) return;
    const order = dragOrder;
    setDragId(null);
    setDragOrder(null);
    const shown = shownStickers(stickers);
    if (!order || order.every((id, i) => shown[i]?._id === id)) return; // nothing moved
    // Put the new Mix (or Fixed) order back into the full list; the other type keeps its places
    const byId = new Map(stickers.map((s) => [s._id, s]));
    const queue = order.map((id) => byId.get(id));
    saveStickerOrder(stickers.map((s) => ((s.stickerType || "Mix") === typeFilter ? queue.shift() : s)));
  };

  const moveStickerToFirst = (sticker) => {
    saveStickerOrder([sticker, ...stickers.filter((s) => s._id !== sticker._id)]);
    toast.success(`"${sticker.name}" is now first`);
  };

  const fetchStickers = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${url}/api/sticker/list`);
      if (res.data.success) {
        setStickers(res.data.data);
      }
    } catch (e) {
      toast.error("Failed to load sticker library");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStickers();
  }, []);

  const handleFileSelect = async (e) => {
    const picked = e.target.files[0];
    if (!picked) return;

    const isImage = (picked.type && picked.type.startsWith("image/")) ||
      /\.(jpe?g|png|webp|gif|svg|bmp|jfif|heic|heif)$/i.test(picked.name);
    if (!isImage) {
      toast.error("Please upload photo/graphic formats only (SVG, PNG, JPG, WEBP, GIF)");
      return;
    }

    // Read fully and shrink big phone photos so the upload works on the first try
    let selected;
    try {
      selected = await prepareImage(picked);
    } catch (err) {
      toast.error("That photo could not be opened. Please try again or choose another one.");
      return;
    }

    if (selected.size > 10 * 1024 * 1024) {
      toast.error("File size exceeds 10MB");
      return;
    }

    setFile(selected);
    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      setPreview(loadEvent.target.result);
    };
    reader.onerror = () => {
      try {
        setPreview(URL.createObjectURL(selected));
      } catch (err) {
        console.error("Preview creation error:", err);
      }
    };
    reader.readAsDataURL(selected);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      toast.error("Please select a sticker graphic or photo");
      return;
    }
    if (!name.trim()) {
      toast.error("Please enter a sticker title");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      formData.append("category", category);
      formData.append("stickerType", stickerType);
      formData.append("stockQuantity", stockQuantity !== "" ? stockQuantity : "50");
      formData.append("image", file);

      const res = await axios.post(`${url}/api/sticker/add`, formData);
      if (res.data.success) {
        toast.success(`Sticker added to library with ${stockQuantity} units in stock!`);
        setName("");
        setStickerType("Mix");
        setStockQuantity("50");
        setFile(null);
        setPreview("");
        await fetchStickers();
      } else {
        toast.error(res.data.message || "Failed to upload sticker");
      }
    } catch (e) {
      toast.error("Error uploading sticker");
    } finally {
      setUploading(false);
    }
  };

  // Start editing a sticker
  const handleStartEdit = (st) => {
    setEditingSticker(st);
    setEditName(st.name || "");
    setEditStickerType(st.stickerType || "Mix");
    setEditStockQuantity(st.stockQuantity !== undefined ? String(st.stockQuantity) : "50");
    setEditFile(null);
    setEditPreview(getImageUrl(st.image, url, PHOTO_SIZE.small));
  };

  const handleCloseEdit = () => {
    setEditingSticker(null);
    setEditName("");
    setEditStickerType("Mix");
    setEditStockQuantity("50");
    setEditFile(null);
    setEditPreview("");
  };

  const handleEditFileSelect = async (e) => {
    const picked = e.target.files[0];
    if (!picked) return;

    let selected;
    try {
      selected = await prepareImage(picked);
    } catch (err) {
      toast.error("That photo could not be opened. Please try again or choose another one.");
      return;
    }

    if (selected.size > 10 * 1024 * 1024) {
      toast.error("File size exceeds 10MB");
      return;
    }

    setEditFile(selected);
    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      setEditPreview(loadEvent.target.result);
    };
    reader.onerror = () => {
      try {
        setEditPreview(URL.createObjectURL(selected));
      } catch (err) { }
    };
    reader.readAsDataURL(selected);
  };

  const handleUpdateSticker = async (e) => {
    e.preventDefault();
    if (!editingSticker) return;
    if (!editName.trim()) {
      toast.error("Please enter a sticker title");
      return;
    }

    setSavingEdit(true);
    try {
      const formData = new FormData();
      formData.append("id", editingSticker._id);
      formData.append("name", editName.trim());
      formData.append("stickerType", editStickerType);
      formData.append("stockQuantity", editStockQuantity !== "" ? editStockQuantity : "0");
      if (editFile) {
        formData.append("image", editFile);
      }

      const res = await axios.post(`${url}/api/sticker/update`, formData);
      if (res.data.success) {
        toast.success("Sticker updated successfully!");
        handleCloseEdit();
        await fetchStickers();
      } else {
        toast.error(res.data.message || "Failed to update sticker");
      }
    } catch (e) {
      toast.error("Error updating sticker");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this sticker from global library?")) return;
    try {
      const res = await axios.post(`${url}/api/sticker/remove`, { id });
      if (res.data.success) {
        toast.success("Sticker removed");
        if (editingSticker?._id === id) {
          handleCloseEdit();
        }
        await fetchStickers();
      } else {
        toast.error(res.data.message || "Failed to delete");
      }
    } catch (e) {
      toast.error("Error deleting sticker");
    }
  };

  return (
    <div className="stickers-page fade-in">
      <div className="stickers-page-header">
        <div>
          <h1 className="page-heading">Global Sticker Gallery</h1>
          <p className="page-subheading">
            Manage custom graphic stickers, classifications, inventory count, and availability for customer customization
          </p>
        </div>
      </div>

      <div className="stickers-layout-grid">
        {/* Left: Upload Form */}
        <div className="sticker-upload-card aura-card">
          <div className="card-header-row">
            <div className="header-icon-badge">✨</div>
            <div>
              <h2 className="card-section-title">Upload New Sticker</h2>
              <p className="card-section-desc">Add PNG, SVG, or graphic photos under 10MB</p>
            </div>
          </div>

          <form onSubmit={handleUpload} className="sticker-form">
            <div className="sticker-dropzone">
              <input
                type="file"
                id="sticker-file-input"
                accept="image/*"
                onChange={handleFileSelect}
                hidden
              />
              <label htmlFor="sticker-file-input" className="sticker-dropzone-label">
                {preview ? (
                  <div className="sticker-preview-wrap">
                    <img src={preview} alt="Sticker Preview" className="sticker-preview-img" />
                    <span className="sticker-change-tag">Click to change</span>
                  </div>
                ) : (
                  <div className="sticker-empty-wrap">
                    <span className="sticker-upload-icon">🎨</span>
                    <span className="sticker-upload-text">Choose Sticker Graphic</span>
                    <span className="sticker-upload-hint">SVG or transparent PNG recommended (&lt;10MB)</span>
                  </div>
                )}
              </label>
            </div>

            <div className="form-group">
              <label className="form-label">Sticker Name <span className="label-req">*</span></label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Aura Crown / Cosmic Butterfly"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Classification / Type <span className="label-req">*</span></label>
              <select
                className="form-input"
                value={stickerType}
                onChange={(e) => setStickerType(e.target.value)}
              >
                <option value="Mix">🎨 Mix (Customer chooses based on theme)</option>
                <option value="Fixed">📌 Fixed (Fixed placement / Standard)</option>
              </select>
              <small className="form-field-hint" style={{ color: "#64748b", fontSize: "0.8rem", marginTop: "4px", display: "block" }}>
                Classify sticker as Mix or Fixed for customer customization.
              </small>
            </div>

            <div className="form-group">
              <label className="form-label">Stock Quantity (In-Stock Units) <span className="label-req">*</span></label>
              <input
                type="number"
                min="0"
                className="form-input"
                placeholder="e.g. 50"
                value={stockQuantity}
                onChange={(e) => setStockQuantity(e.target.value)}
                required
              />
              <small className="form-field-hint" style={{ color: "#64748b", fontSize: "0.8rem", marginTop: "4px", display: "block" }}>
                Decreases automatically with each order. Reaching 0 marks it OUT.
              </small>
            </div>

            <button type="submit" className="btn-primary btn-block" disabled={uploading}>
              {uploading ? "Uploading Graphic..." : "Add to Library"}
            </button>
          </form>
        </div>

        {/* Right: Library Grid */}
        <div className="sticker-library-card aura-card">
          <div className="card-header-row justify-between" style={{ flexWrap: "wrap", gap: "10px" }}>
            <div>
              <h2 className="card-section-title">Active Library ({stickers.length})</h2>
              {/* <p className="card-section-desc">Classified into Mix and Fixed • Click any sticker to edit details or stock</p> */}
              <p className="card-section-desc">Drag ⠿ to set the order customers see • Click a sticker to edit it</p>
            </div>

            {/* Classification Filter Tabs */}
            <div className="sticker-type-filters" style={{ display: "flex", gap: "6px" }}>
              {/* {["All", "Mix", "Fixed"].map((type) => { */}
              {["Mix", "Fixed"].map((type) => {
                const count = type === "All"
                  ? stickers.length
                  : stickers.filter((s) => (s.stickerType || "Mix") === type).length;
                return (
                  <button
                    key={type}
                    type="button"
                    className={`filter-btn-pill ${typeFilter === type ? "active" : ""}`}
                    onClick={() => setTypeFilter(type)}
                    style={{
                      padding: "5px 12px",
                      borderRadius: "20px",
                      fontSize: "0.82rem",
                      fontWeight: "600",
                      cursor: "pointer",
                      border: "1px solid #cbd5e1",
                      background: typeFilter === type ? "#2563eb" : "#f8fafc",
                      color: typeFilter === type ? "#fff" : "#475569",
                      transition: "all 0.15s ease"
                    }}
                  >
                    {type === "Mix" ? "🎨 Mix" : type === "Fixed" ? "📌 Fixed" : "All"} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="loading-state">
              <div className="spinner"></div>
              <p>Loading stickers...</p>
            </div>
          ) : stickers.length === 0 ? (
            <div className="empty-stickers-box">
              <p>No stickers in library yet. Upload your first sticker on the left.</p>
            </div>
          ) : (
            <div className={`stickers-gallery-grid ${dragId ? "is-dragging" : ""}`}>
              {(dragOrder
                ? dragOrder.map((id) => stickers.find((s) => s._id === id)).filter(Boolean)
                : stickers.filter((st) => {
                    if (typeFilter === "All") return true;
                    return (st.stickerType || "Mix") === typeFilter;
                  })
              )
                .map((st, pos, visible) => {
                  const isFixed = (st.stickerType || "Mix") === "Fixed";
                  const stock = typeof st.stockQuantity === "number" ? st.stockQuantity : 50;
                  const isOut = stock <= 0;

                  return (
                      <div
                        key={st._id}
                        data-sticker-id={st._id}
                        className={`gallery-sticker-item ${isOut ? "item-out-of-stock" : ""} ${dragId === st._id ? "is-dragged" : ""}`}
                        onClick={() => handleStartEdit(st)}
                        title="Click sticker to edit details or stock"
                      >
                        <button
                          type="button"
                          className="btn-delete-sticker"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(st._id);
                          }}
                          title="Delete Sticker"
                          aria-label="Delete Sticker"
                        >
                          ✕
                        </button>

                        <div className="gallery-sticker-media">
                          <img
                            src={getImageUrl(st.image, url, PHOTO_SIZE.small)}
                            alt={st.name}
                            className="gallery-sticker-img"
                          />
                          <span
                            className="sticker-type-badge"
                            style={{
                              position: "absolute",
                              top: "6px",
                              left: "6px",
                              fontSize: "0.72rem",
                              fontWeight: "700",
                              padding: "2px 8px",
                              borderRadius: "10px",
                              background: isFixed ? "#f1f5f9" : "#e0e7ff",
                              color: isFixed ? "#334155" : "#3730a3",
                              border: isFixed ? "1px solid #cbd5e1" : "1px solid #c7d2fe"
                            }}
                          >
                            {isFixed ? "📌 Fixed" : "🎨 Mix"}
                          </span>
                        </div>
                        <div className="gallery-sticker-meta">
                          <strong className="gallery-sticker-name" title={st.name}>{st.name}</strong>
                          {isOut ? (
                            <span className="sticker-stock-badge badge-out">🔴 OUT</span>
                          ) : (
                            <span className="sticker-stock-badge badge-in">📦 {stock} left</span>
                          )}
                          <span className="sticker-click-hint">Click to edit</span>
                          {/* Drag handle: hold and move to arrange (customers see stickers in this order) */}
                          <div
                            className="sticker-drag-handle"
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => startDrag(e, st)}
                            onPointerMove={moveDrag}
                            onPointerUp={endDrag}
                            onPointerCancel={endDrag}
                            title="Hold and drag to change the order"
                            aria-label={`Drag ${st.name} to change its place`}
                          >
                            <span className="drag-dots">⠿</span> #{pos + 1}
                          </div>
                          {/* Arrow buttons: replaced by drag and drop
                          <div className="sticker-order-bar" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="sticker-order-btn"
                              disabled={pos === 0}
                              onClick={() => moveSticker(st, -1, visible)}
                              title="Move earlier"
                              aria-label={`Move ${st.name} earlier`}
                            >
                              ◀
                            </button>
                            <span className="sticker-order-num">#{pos + 1}</span>
                            <button
                              type="button"
                              className="sticker-order-btn"
                              disabled={pos === visible.length - 1}
                              onClick={() => moveSticker(st, 1, visible)}
                              title="Move later"
                              aria-label={`Move ${st.name} later`}
                            >
                              ▶
                            </button>
                            {pos > 0 && (
                              <button
                                type="button"
                                className="sticker-order-btn first"
                                onClick={() => moveStickerToFirst(st)}
                                title="Show this sticker first"
                              >
                                ⇤ 1st
                              </button>
                            )}
                          </div>
                          */}
                        </div>
                      </div>
                      );
                })}
                    </div>
                  )
                }
        </div>
      </div>

        {/* Edit Sticker Modal */}
        {editingSticker && (
          <div className="sticker-edit-modal-backdrop" onClick={handleCloseEdit}>
            <div className="sticker-edit-modal-content aura-card" onClick={(e) => e.stopPropagation()}>
              <div className="sticker-modal-header">
                <div className="modal-title-wrap">
                  <span className="modal-icon-badge">✏️</span>
                  <div>
                    <h3 className="modal-title">Edit Sticker</h3>
                    <p className="modal-subtitle">Modify name, type, graphic, or available stock</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="sticker-modal-close"
                  onClick={handleCloseEdit}
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleUpdateSticker} className="edit-sticker-form">
                <div className="edit-image-row">
                  <div className="edit-preview-box">
                    <img src={editPreview} alt="Sticker preview" className="edit-preview-img" />
                  </div>
                  <div className="edit-image-action-box">
                    <label htmlFor="edit-sticker-file-input" className="btn-secondary-sm btn-change-graphic">
                      🖼️ Change Graphic
                    </label>
                    <input
                      id="edit-sticker-file-input"
                      type="file"
                      accept="image/*"
                      onChange={handleEditFileSelect}
                      style={{ display: "none" }}
                    />
                    <small className="form-field-hint">Optional. Leave untouched to keep the current graphic.</small>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Sticker Name <span className="label-req">*</span></label>
                  <input
                    type="text"
                    className="form-input"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="e.g. Aura Crown"
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Classification / Type <span className="label-req">*</span></label>
                  <select
                    className="form-input"
                    value={editStickerType}
                    onChange={(e) => setEditStickerType(e.target.value)}
                  >
                    <option value="Mix">🎨 Mix (Customer chooses based on theme)</option>
                    <option value="Fixed">📌 Fixed (Fixed placement / Standard)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Available Stock Quantity <span className="label-req">*</span></label>
                  <div className="stock-input-wrapper">
                    <input
                      type="number"
                      min="0"
                      className="form-input"
                      value={editStockQuantity}
                      onChange={(e) => setEditStockQuantity(e.target.value)}
                      required
                    />
                    <div className="stock-quick-actions">
                      <button
                        type="button"
                        className="btn-stock-pill mark-out"
                        onClick={() => setEditStockQuantity("0")}
                        title="Set stock to 0 (Mark OUT)"
                      >
                        Set to 0 (OUT)
                      </button>
                      <button
                        type="button"
                        className="btn-stock-pill"
                        onClick={() => setEditStockQuantity("50")}
                      >
                        50
                      </button>
                      <button
                        type="button"
                        className="btn-stock-pill"
                        onClick={() => setEditStockQuantity("100")}
                      >
                        100
                      </button>
                    </div>
                  </div>
                  <small className="form-field-hint" style={{ color: "#64748b", fontSize: "0.8rem", marginTop: "4px", display: "block" }}>
                    When stock reaches 0, the customer app flags this sticker as <strong>OUT</strong> and prevents selection.
                  </small>
                </div>

                <div className="sticker-modal-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleCloseEdit}
                    disabled={savingEdit}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={savingEdit}
                  >
                    {savingEdit ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
      );
};

      export default Stickers;
