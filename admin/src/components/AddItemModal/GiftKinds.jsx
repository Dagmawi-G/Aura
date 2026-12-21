import React, { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { COMPONENT_TYPES, componentInfo } from "../../assets/itemTypes";
import "./GiftKinds.css";

// The built-in kinds, shown until the list has loaded
const BUILT_INS = COMPONENT_TYPES.map((t) => ({ _id: t.value, type: t.value, builtIn: true, removed: false, name: t.label, icon: t.icon }));
const hintOf = (type) => COMPONENT_TYPES.find((t) => t.value === type)?.hint;

const ICONS = ["🎁", "📿", "💍", "⌚", "🧴", "🌹", "🧸", "🕶️", "👛", "🧢", "👕", "🧣", "🖼️", "📔", "🖊️", "🍪", "☕", "🎈"];
const NEW_KIND = { name: "", icon: "🎁", choice: "none", text: false, textMax: 7, textNumbers: true, extras: false, extrasLabel: "", extrasMany: false };
const CHOICES = [
  { value: "none", label: "Nothing to pick" },
  { value: "photo", label: "🖼️ Pick one by its photo" },
  { value: "color", label: "🎨 Pick a colour" }
];

/**
 * All kinds of items: Mug, Mirror... and the ones the admin added. Each has its chip with edit and delete;
 * "+ New Item" adds one. Rendered inside the "What's in this package?" grid.
 * Props:
 *   url
 *   components  — what the item being edited contains
 *   onToggle    — (kind) a chip was clicked
 *   onLoaded    — (kinds) the list was loaded
 *   onSaved     — (kind, isNew) a kind was added or changed
 *   onDeleted   — (kind) a kind was deleted everywhere
 */
const GiftKinds = ({ url, components, onToggle, onLoaded, onSaved, onDeleted }) => {
  const [kinds, setKinds] = useState(BUILT_INS);
  const [draft, setDraft] = useState(null); // { _id?, name, icon, choice, text }
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  const fetchKinds = async () => {
    try {
      const res = await axios.get(`${url}/api/gift-kind/list`);
      const list = res.data.data || [];
      setKinds(list);
      return list;
    } catch (e) {
      toast.error("Could not load the items you added");
      return null;
    }
  };

  useEffect(() => {
    fetchKinds().then((list) => list && onLoaded(list));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const included = (type) => components.some((c) => c.type === type);
  const shown = kinds.filter((k) => !k.removed);
  const removed = kinds.filter((k) => k.removed);
  // Kinds deleted since, but still on the item being edited
  const orphans = components.filter((c) => !shown.some((k) => k.type === c.type));

  const save = async () => {
    if (!draft.name.trim()) {
      toast.error("Please enter a name for the item");
      return;
    }
    if (draft.text && !(Number(draft.textMax) >= 1 && Number(draft.textMax) <= 100)) {
      toast.error("The number of characters must be between 1 and 100");
      return;
    }
    setBusy(true);
    try {
      const isNew = !draft._id;
      const res = await axios.post(`${url}/api/gift-kind/${isNew ? "add" : "update"}`, {
        id: draft._id,
        name: draft.name,
        icon: draft.icon,
        choice: draft.choice,
        text: draft.text,
        textMax: Number(draft.textMax) || undefined,
        textNumbers: draft.textNumbers,
        extras: draft.extras,
        extrasLabel: draft.extrasLabel,
        extrasMany: draft.extrasMany
      });
      await fetchKinds();
      setDraft(null);
      onSaved(res.data.data, isNew);
      toast.success(isNew ? `"${res.data.data.name}" added` : `"${res.data.data.name}" saved`);
    } catch (e) {
      toast.error(e.response?.data?.message || "Could not save the item");
    } finally {
      setBusy(false);
    }
  };

  // Shows which catalog items use it, from a fresh list
  const askDelete = async (kind) => {
    setDraft(null);
    const fresh = await fetchKinds();
    if (fresh) setDeleting(fresh.find((k) => k._id === kind._id) || null);
  };

  const remove = async () => {
    setBusy(true);
    try {
      await axios.post(`${url}/api/gift-kind/remove`, { id: deleting._id });
      toast.success(`"${deleting.name}" deleted`);
      onDeleted(deleting);
      setDeleting(null);
      await fetchKinds();
    } catch (e) {
      toast.error(e.response?.data?.message || "Could not delete the item");
    } finally {
      setBusy(false);
    }
  };

  const restore = async (kind) => {
    setBusy(true);
    try {
      await axios.post(`${url}/api/gift-kind/restore`, { id: kind._id });
      await fetchKinds();
      toast.success(`"${kind.name}" is back. Add it to your packages again if you need it there.`);
    } catch (e) {
      toast.error(e.response?.data?.message || "Could not bring the item back");
    } finally {
      setBusy(false);
    }
  };

  const openDraft = (values) => {
    setDeleting(null);
    setDraft(values);
  };

  return (
    <>
      {shown.map((kind) => (
        <div key={kind._id} className="gift-kind-chip">
          <button
            type="button"
            className={`package-chip ${included(kind.type) ? "selected" : ""}`}
            onClick={() => onToggle(kind)}
            title={hintOf(kind.type)}
          >
            <span className="package-chip-icon">{kind.icon}</span>
            <span className="package-chip-label">{kind.name}</span>
            {included(kind.type) && <span className="sticker-check">✓</span>}
          </button>
          <div className="gift-kind-actions">
            {/* Only the items the admin added can be edited */}
            {!kind.builtIn && (
              <button type="button" onClick={() => openDraft({ ...NEW_KIND, ...kind })}>
                Edit
              </button>
            )}
            {/* The whole store is about mugs, so Mug cannot be deleted */}
            {kind.type !== "mug" && (
              <button type="button" className="danger" onClick={() => askDelete(kind)}>
                Delete
              </button>
            )}
          </div>
        </div>
      ))}
      {orphans.map((comp) => (
        <button key={comp.type} type="button" className="package-chip selected" onClick={() => onToggle({ type: comp.type })}>
          <span className="package-chip-icon">{componentInfo(comp).icon}</span>
          <span className="package-chip-label">{componentInfo(comp).label}</span>
          <span className="sticker-check">✓</span>
        </button>
      ))}
      <button
        type="button"
        className="package-chip new-kind-chip"
        onClick={() => openDraft(NEW_KIND)}
      >
        <span className="package-chip-icon">＋</span>
        <span className="package-chip-label">New Item</span>
      </button>

      {removed.length > 0 && (
        <div className="gift-kind-removed">
          <span>Deleted:</span>
          {removed.map((kind) => (
            <button key={kind._id} type="button" disabled={busy} onClick={() => restore(kind)} title="Bring it back to the list">
              {kind.icon} {kind.name} · Bring back
            </button>
          ))}
        </div>
      )}

      {draft && (
        <div className="gift-kind-panel">
          <strong>{draft._id ? "Edit item" : "New item"}</strong>
          <input
            type="text"
            className="form-input"
            placeholder="Name, e.g. Bracelet"
            value={draft.name}
            maxLength={30}
            autoFocus
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={(e) => {
              // Enter saves this item, not the whole package
              if (e.key === "Enter") {
                e.preventDefault();
                if (!busy) save();
              }
            }}
          />
          <div className="gift-kind-icons">
            {[...new Set([draft.icon, ...ICONS])].map((icon) => (
              <button
                key={icon}
                type="button"
                className={draft.icon === icon ? "selected" : ""}
                aria-label={`Icon ${icon}`}
                onClick={() => setDraft({ ...draft, icon })}
              >
                {icon}
              </button>
            ))}
          </div>
          <span className="label-subtext">What does the customer do with it?</span>
          <div className="gift-kind-choices">
            {CHOICES.map((c) => (
              <button
                key={c.value}
                type="button"
                className={draft.choice === c.value ? "selected" : ""}
                aria-pressed={draft.choice === c.value}
                onClick={() => setDraft({ ...draft, choice: c.value })}
              >
                {c.label}
              </button>
            ))}
          </div>
          {draft._id && draft.choice !== kinds.find((k) => k._id === draft._id)?.choice && (
            <p className="gift-kind-note">Check the products that use it afterwards: they may need new photos, colours or quantities.</p>
          )}
          <label className="gift-kind-text">
            <input type="checkbox" checked={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.checked })} />
            ✍️ Can also write a name or text
          </label>
          {draft.text && (
            <div className="gift-kind-text-rules">
              <label>
                Characters allowed (without spaces)
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="100"
                  className="form-input"
                  value={draft.textMax}
                  onChange={(e) => setDraft({ ...draft, textMax: e.target.value.replace(/[^\d]/g, "") })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (!busy) save();
                    }
                  }}
                />
              </label>
              <label className="gift-kind-text">
                <input type="checkbox" checked={draft.textNumbers} onChange={(e) => setDraft({ ...draft, textNumbers: e.target.checked })} />
                Numbers allowed (1, 2, 3)
              </label>
            </div>
          )}
          {/* Optional extras: their list (photos, prices, quantities) is filled in on each product */}
          <label className="gift-kind-text">
            <input type="checkbox" checked={draft.extras} onChange={(e) => setDraft({ ...draft, extras: e.target.checked })} />
            ➕ Customers can add optional extras
          </label>
          {draft.extras && (
            <div className="gift-kind-text-rules">
              <label>
                What to call them
                <input
                  type="text"
                  className="form-input gift-kind-extras-name"
                  placeholder="e.g. Gift Boxes"
                  maxLength={30}
                  value={draft.extrasLabel}
                  onChange={(e) => setDraft({ ...draft, extrasLabel: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (!busy) save();
                    }
                  }}
                />
              </label>
              <label className="gift-kind-text">
                <input type="checkbox" checked={draft.extrasMany} onChange={(e) => setDraft({ ...draft, extrasMany: e.target.checked })} />
                Customers can add more than one
              </label>
            </div>
          )}
          <div className="gift-kind-buttons">
            <button type="button" className="btn-secondary" onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button type="button" className="btn-kind-save" disabled={busy} onClick={save}>
              {busy ? "Saving..." : draft._id ? "Save Item" : "Add Item"}
            </button>
          </div>
        </div>
      )}

      {deleting && (
        <div className="gift-kind-panel danger" role="alert">
          <strong>
            Delete {deleting.icon} {deleting.name}?
          </strong>
          {deleting.inPackages.length > 0 && (
            <p>
              It will be taken out of: <b>{deleting.inPackages.join(", ")}</b>. Their prices stay the same.
            </p>
          )}
          {deleting.soldAlone.length > 0 && (
            <p>
              Sold on its own, so it will be hidden from customers: <b>{deleting.soldAlone.join(", ")}</b>.
            </p>
          )}
          {deleting.inPackages.length + deleting.soldAlone.length === 0 && <p>No item in your catalog uses it.</p>}
          {deleting.builtIn && <p>You can bring it back to this list later.</p>}
          <div className="gift-kind-buttons">
            <button type="button" className="btn-secondary" onClick={() => setDeleting(null)}>
              Keep it
            </button>
            <button type="button" className="btn-kind-save delete" disabled={busy} onClick={remove}>
              {busy ? "Deleting..." : "Delete"}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default GiftKinds;
