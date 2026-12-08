import React, { useState } from "react";
import { toast } from "react-toastify";
import { prepareImage, postUploadWithRetry, uploadErrorMessage } from "../../utils/imageUpload";
import { getImageUrl } from "../../assets/assets";

/**
 * Editable list of choices for an item: colours, chocolate types or wines.
 * Each choice has a name, an optional photo, an extra price and an on/off switch.
 * Props:
 *   title, subtitle  {string}
 *   options          {array}  — [{ _id?, name, image, extraPrice, active }]
 *   onChange         {fn}     — receives the new array
 *   url              {string} — backend base URL
 *   namePlaceholder  {string}
 *   showExtraPrice   {boolean}
 *   photoRequired    {boolean} — only a hint; the admin can still save without one
 */
const OptionEditor = ({
  title,
  subtitle,
  options,
  onChange,
  url,
  namePlaceholder = "Name",
  showExtraPrice = true,
  photoRequired = false,
  showColor = false
}) => {
  const [uploadingIndex, setUploadingIndex] = useState(-1);

  const update = (index, patch) => {
    onChange(options.map((opt, i) => (i === index ? { ...opt, ...patch } : opt)));
  };

  const remove = (index) => {
    onChange(options.filter((_, i) => i !== index));
  };

  const add = () => {
    onChange([...options, { name: "", image: "", extraPrice: 0, hex: showColor ? "#d8a7b1" : "", active: true }]);
  };

  const handlePhoto = async (index, picked) => {
    if (!picked) return;
    setUploadingIndex(index);
    try {
      // Read fully and shrink big phone photos so the upload works on the first try
      const file = await prepareImage(picked);
      if (file.size > 10 * 1024 * 1024) {
        toast.error("File size exceeds 10MB limit. Please choose a smaller photo.");
        return;
      }
      const res = await postUploadWithRetry(`${url}/api/food/option-image`, () => {
        const formData = new FormData();
        formData.append("image", file);
        return formData;
      });
      if (res.data.success) {
        update(index, { image: res.data.image });
      } else {
        toast.error(res.data.message || "Photo upload failed");
      }
    } catch (err) {
      toast.error(uploadErrorMessage(err, "Photo upload failed"));
    } finally {
      setUploadingIndex(-1);
    }
  };

  return (
    <div className="form-group option-editor">
      <div className="stickers-header">
        <div>
          <label className="form-label">{title}</label>
          {subtitle && <p className="label-subtext">{subtitle}</p>}
        </div>
        <button type="button" className="btn-text-action" onClick={add}>
          + Add
        </button>
      </div>

      {options.length === 0 ? (
        <p className="no-stickers-text">Nothing added yet. Click "+ Add" above.</p>
      ) : (
        <div className="option-rows">
          {options.map((opt, index) => {
            const inputId = `option-photo-${title.replace(/\W/g, "")}-${index}`;
            return (
              <div key={opt._id || index} className={`option-row ${opt.active === false ? "inactive" : ""}`}>
                <label htmlFor={inputId} className="option-photo" title="Upload photo">
                  {uploadingIndex === index ? (
                    <span className="option-photo-empty">…</span>
                  ) : opt.image ? (
                    <img src={getImageUrl(opt.image, url)} alt={opt.name || "Option"} />
                  ) : (
                    <span className="option-photo-empty">{photoRequired ? "📷*" : "📷"}</span>
                  )}
                </label>
                <input
                  id={inputId}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    handlePhoto(index, e.target.files[0]);
                    e.target.value = "";
                  }}
                />
                {showColor && (
                  <input
                    type="color"
                    className="option-color"
                    title="Swatch colour customers see"
                    value={opt.hex || "#d8a7b1"}
                    onChange={(e) => update(index, { hex: e.target.value })}
                  />
                )}
                <input
                  type="text"
                  className="form-input form-input-sm option-name"
                  placeholder={namePlaceholder}
                  value={opt.name}
                  maxLength={60}
                  onChange={(e) => update(index, { name: e.target.value })}
                />
                {showExtraPrice && (
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="form-input form-input-sm option-price"
                    placeholder="+ Price"
                    title="Extra price added when this is chosen"
                    value={opt.extraPrice ?? 0}
                    onChange={(e) => update(index, { extraPrice: e.target.value })}
                  />
                )}
                <label className="option-active" title="Customers can choose it">
                  <input
                    type="checkbox"
                    checked={opt.active !== false}
                    onChange={(e) => update(index, { active: e.target.checked })}
                  />
                  On
                </label>
                <button type="button" className="option-remove" onClick={() => remove(index)} title="Remove">
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default OptionEditor;
