import React from "react";
import PhotoUpload from "./PhotoUpload";
import { getImageUrl } from "../../context/StoreContext";
import { getComponentOptions, swatchColor, componentInfo } from "../../utils/itemTypes";

/**
 * Personalisation fields for one gift in a package (everything except the mug's stickers and name).
 * Props:
 *   comp          — the gift from the package ({ type, colorOptions, ... })
 *   value         — { uploadedImage, initials, memorableDate, selectedOptionId }
 *   onChange      — receives a partial update
 *   url, currency, onUploadingChange
 */
const GiftComponentFields = ({ comp, value, onChange, url, currency, onUploadingChange, hidePhoto = false }) => {
  const type = comp.type;
  const { kind: optionKind, options } = getComponentOptions(comp);
  // Candles and mugs are picked from small photos, colours from colour dots
  // const pickByPhoto = optionKind === "candle" || optionKind === "mug";
  const pickByPhoto = optionKind === "candle" || optionKind === "mug" || optionKind === "mirror";
  // Mugs and mirrors: one look has nothing to choose, so only its photo shows
  const isLook = optionKind === "mug" || optionKind === "mirror";
  const initials = value.initials || "";
  const initialsLength = type === "wineglass" ? 2 : 1;

  const setLetter = (idx, raw, input) => {
    const letter = raw.replace(/[^a-zA-Z]/g, "").toUpperCase().slice(-1);
    const chars = initials.padEnd(initialsLength, " ").split("");
    chars[idx] = letter || " ";
    onChange({ initials: chars.join("").replace(/ /g, "").slice(0, initialsLength) });
    if (letter && idx < initialsLength - 1) {
      const nextInput = input.parentElement.querySelectorAll("input")[idx + 1];
      if (nextInput) nextInput.focus();
    }
  };

  return (
    <>
      {/* Photo of the mug / mirror / wine glasses, uploaded by the admin
          (in a package it is the small photo on the gift's title row instead) */}
      {!hidePhoto && ["mug", "mirror", "wineglass"].includes(type) && comp.image && !((type === "mug" || type === "mirror") && options.length > 0) && (
        <div className="cust-section-box gift-photo-preview">
          <img src={getImageUrl(comp.image, url)} alt={componentInfo(type).label} />
        </div>
      )}

      {/* Customer photo upload — turned off: the admin now provides the mug and mirror photos.
      {(type === "mug" || type === "mirror") && (
        <div className="cust-section-box">
          <div className="section-title-row">
            <label className="cust-section-title">
              📷 {type === "mirror" ? "Photo for the Mirror" : "Photo for the Mug (Optional)"}
            </label>
          </div>
          <PhotoUpload
            value={value.uploadedImage || ""}
            onChange={(img) => onChange({ uploadedImage: img })}
            url={url}
            required={type === "mirror"}
            onUploadingChange={onUploadingChange}
          />
        </div>
      )}
      */}

      {/* Initial letter(s): mirror 1, wine glasses 2 (both optional) */}
      {(type === "mirror" || type === "wineglass") && (
        <div className="cust-section-box">
          <div className="section-title-row">
            <label className="cust-section-title">
              🔤{" "}
              {type === "wineglass" && <>Your Two Initials <span className="optional-tag">(Optional)</span></>}
              {type === "mirror" && <>Initial Letter for the Mirror <span className="optional-tag">(Optional)</span></>}
            </label>
            <span className="char-count-badge">{initials.length}/{initialsLength}</span>
          </div>
          <div className="initials-input-row">
            {Array.from({ length: initialsLength }).map((_, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <span className="initials-amp">&amp;</span>}
                <input
                  type="text"
                  autoCapitalize="characters"
                  maxLength={2}
                  className="form-input initial-letter-input"
                  placeholder={idx === 0 ? "A" : "B"}
                  value={initials[idx] || ""}
                  onChange={(e) => setLetter(idx, e.target.value, e.target)}
                />
              </React.Fragment>
            ))}
          </div>
          <p className="cust-field-hint">
            {type === "wineglass" && "One letter for each of you (A-Z), or leave empty."}
            {type === "mirror" && "One letter (A-Z) to go on the mirror, or leave empty."}
          </p>
        </div>
      )}

      {/* Memorable date (wine glasses) */}
      {type === "wineglass" && (
        <div className="cust-section-box">
          <label className="cust-section-title">
            💞 Your Memorable Date <span className="optional-tag">(Optional)</span>
          </label>
          <input
            type="date"
            className="form-input memorable-date-input"
            value={value.memorableDate || ""}
            onChange={(e) => onChange({ memorableDate: e.target.value })}
          />
          <p className="cust-field-hint">An anniversary, the day you met, a wedding day…</p>
        </div>
      )}

      {/* Colour / chocolate type / wine */}
      {optionKind && options.length > 0 && (
        <div className="cust-section-box">
          <div className="section-title-row">
            <label className="cust-section-title">
              {optionKind === "color" && <>🎨 Choose a Colour</>}
              {optionKind === "mug" && (options.length > 1 ? <>☕ Choose Your Mug</> : <>☕ Your Mug</>)}
              {optionKind === "mirror" && (options.length > 1 ? <>🪞 Choose Your Mirror</> : <>🪞 Your Mirror</>)}
              {optionKind === "candle" && <>🕯️ Choose Your Candle</>}
              {optionKind === "chocolate" && <>🍫 Choose Your Chocolate</>}
              {optionKind === "wine" && <>🍷 Add a Bottle of Wine (Optional)</>}
            </label>
          </div>
          {/* Mugs, colours and candles: the chosen one's photo, with small choices below it
              (colours as colour dots, mugs and candles as small photos) */}
          {(optionKind === "color" || pickByPhoto) && (() => {
            const selected = options.find((opt) => String(opt._id) === value.selectedOptionId);
            const shown = selected || options[0];
            return (
              <>
                {shown?.image && (
                  <div className="color-preview">
                    <img src={getImageUrl(shown.image, url)} alt={shown.name} />
                    <span className="color-preview-name">
                      {selected ? selected.name : pickByPhoto ? `Tap a ${optionKind} to choose` : "Tap a colour to choose"}
                    </span>
                  </div>
                )}
                {/* A single mug has nothing to choose, so only its photo shows */}
                {!(isLook && options.length === 1) && (
                <div className="color-swatch-row">
                  {options.map((opt) => {
                    const isSelected = String(opt._id) === value.selectedOptionId;
                    return (
                      <button
                        key={opt._id}
                        type="button"
                        title={opt.name}
                        aria-label={opt.name}
                        className={`color-swatch ${pickByPhoto ? "photo-swatch" : ""} ${isLook ? "mug-swatch" : ""} ${isSelected ? "selected" : ""}`}
                        style={
                          pickByPhoto
                            ? opt.image
                              ? { backgroundImage: `url(${getImageUrl(opt.image, url)})` }
                              : undefined
                            : { background: swatchColor(opt) }
                        }
                        onClick={() => onChange({ selectedOptionId: String(opt._id) })}
                      >
                        {pickByPhoto && !opt.image && (optionKind === "mug" ? "☕" : optionKind === "mirror" ? "🪞" : "🕯️")}
                      </button>
                    );
                  })}
                </div>
                )}
                {selected && Number(selected.extraPrice) > 0 && (
                  <p className="cust-field-hint">+{selected.extraPrice} {currency}</p>
                )}
              </>
            );
          })()}

          {optionKind !== "color" && !pickByPhoto && (
          <div className={`option-choice-grid ${optionKind}`}>
            {optionKind === "wine" && (
              <button
                type="button"
                className={`option-choice-card ${!value.selectedOptionId ? "selected" : ""}`}
                onClick={() => onChange({ selectedOptionId: "" })}
              >
                <span className="option-choice-noimg">🥂</span>
                <span className="option-choice-name">No wine</span>
                <span className="option-choice-price">Glasses only</span>
              </button>
            )}
            {options.map((opt) => {
              const isSelected = String(opt._id) === value.selectedOptionId;
              return (
                <button
                  key={opt._id}
                  type="button"
                  className={`option-choice-card ${isSelected ? "selected" : ""}`}
                  onClick={() =>
                    onChange({ selectedOptionId: isSelected && optionKind === "wine" ? "" : String(opt._id) })
                  }
                >
                  {opt.image ? (
                    <img src={getImageUrl(opt.image, url)} alt={opt.name} className="option-choice-img" />
                  ) : (
                    <span className="option-choice-noimg">
                      {optionKind === "chocolate" ? "🍫" : optionKind === "wine" ? "🍷" : "🎨"}
                    </span>
                  )}
                  <span className="option-choice-name">{opt.name}</span>
                  {Number(opt.extraPrice) > 0 && (
                    <span className="option-choice-price">+{opt.extraPrice} {currency}</span>
                  )}
                  {isSelected && <span className="option-choice-check">✓</span>}
                </button>
              );
            })}
          </div>
          )}
        </div>
      )}
    </>
  );
};

export default GiftComponentFields;
