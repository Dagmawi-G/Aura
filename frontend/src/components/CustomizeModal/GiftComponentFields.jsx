import React from "react";
import PhotoUpload from "./PhotoUpload";
import { getImageUrl, PHOTO_SIZE } from "../../context/StoreContext";
import { getComponentOptions, swatchColor, componentInfo, extraChoices, isChoiceOut } from "../../utils/itemTypes";
import { cleanGiftText, countText, textRuleHint, textRuleOf } from "../../utils/giftText";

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
  const pickByPhoto = ["candle", "mug", "mirror", "photo"].includes(optionKind);
  // Mugs and mirrors: one look has nothing to choose, so only its photo shows
  const isLook = ["mug", "mirror", "photo"].includes(optionKind);
  const info = componentInfo(comp);
  const extras = extraChoices(comp);
  const extraIds = value.extraIds || [];
  const toggleExtra = (id) => {
    const others = comp.custom.extrasMany ? extraIds.filter((x) => x !== id) : [];
    onChange({ extraIds: extraIds.includes(id) ? others : [...others, id] });
  };
  // A name or text, if the admin switched it on for this kind of item
  const hasText = comp.custom?.text === true;
  const textRule = textRuleOf(comp.custom);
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
      {!hidePhoto && comp.image && (type === "wineglass" || options.length === 0) && (
        <div className="cust-section-box gift-photo-preview">
          <img src={getImageUrl(comp.image, url, PHOTO_SIZE.medium)} alt={componentInfo(comp).label} />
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
              {type === "mirror" && <>Initial Letter for the {info.label} <span className="optional-tag">(Optional)</span></>}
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
            {type === "mirror" && `One letter (A-Z) to go on the ${info.label.toLowerCase()}, or leave empty.`}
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
              {optionKind === "mug" && <>{info.icon} {options.length > 1 ? "Choose Your" : "Your"} {info.label}</>}
              {optionKind === "mirror" && <>{info.icon} {options.length > 1 ? "Choose Your" : "Your"} {info.label}</>}
              {optionKind === "photo" && <>{info.icon} {options.length > 1 ? "Choose Your" : "Your"} {info.label}</>}
              {optionKind === "candle" && <>{info.icon} Choose Your {info.label}</>}
              {optionKind === "chocolate" && <>{info.icon} Choose Your {info.label}</>}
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
                    <img src={getImageUrl(shown.image, url, PHOTO_SIZE.medium)} alt={shown.name} />
                    <span className="color-preview-name">
                      {selected ? selected.name : pickByPhoto ? `Tap a ${optionKind === "photo" ? "photo" : info.label.toLowerCase()} to choose` : "Tap a colour to choose"}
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
                        title={isChoiceOut(opt) ? `${opt.name} (sold out)` : opt.name}
                        aria-label={isChoiceOut(opt) ? `${opt.name}, sold out` : opt.name}
                        disabled={isChoiceOut(opt)}
                        className={`color-swatch ${pickByPhoto ? "photo-swatch" : ""} ${isLook ? "mug-swatch" : ""} ${isChoiceOut(opt) ? "is-out" : ""} ${isSelected ? "selected" : ""}`}
                        style={
                          pickByPhoto
                            ? opt.image
                              ? { backgroundImage: `url(${getImageUrl(opt.image, url, PHOTO_SIZE.small)})` }
                              : undefined
                            : { background: swatchColor(opt) }
                        }
                        onClick={() => onChange({ selectedOptionId: String(opt._id) })}
                      >
                        {pickByPhoto && !opt.image && (optionKind === "mug" ? "☕" : optionKind === "mirror" ? "🪞" : optionKind === "photo" ? info.icon : "🕯️")}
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
                  className={`option-choice-card ${isChoiceOut(opt) ? "is-out" : ""} ${isSelected ? "selected" : ""}`}
                  disabled={isChoiceOut(opt)}
                  onClick={() =>
                    onChange({ selectedOptionId: isSelected && optionKind === "wine" ? "" : String(opt._id) })
                  }
                >
                  {opt.image ? (
                    <img src={getImageUrl(opt.image, url, PHOTO_SIZE.medium)} alt={opt.name} className="option-choice-img" />
                  ) : (
                    <span className="option-choice-noimg">
                      {optionKind === "chocolate" ? "🍫" : optionKind === "wine" ? "🍷" : "🎨"}
                    </span>
                  )}
                  <span className="option-choice-name">{opt.name}</span>
                  {isChoiceOut(opt) && <span className="option-choice-out">Sold Out</span>}
                  {Number(opt.extraPrice) > 0 && !isChoiceOut(opt) && (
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

      {/* A name or text, if the admin switched it on */}
      {hasText && (
        <div className="cust-section-box">
          <label className="cust-section-title">
            ✍️ Name or Text for the {info.label} <span className="optional-tag">(Optional)</span>
              <span className="gift-text-count">{countText(value.customText)}/{textRule.max}</span>
          </label>
          <input
            type="text"
            className="form-input"
            placeholder="e.g. Hana"
            value={value.customText || ""}
            onChange={(e) => {
              // Phone keyboards that build a letter in steps (e.g. Amharic) are left alone until it is done
              const composing = e.nativeEvent.isComposing;
              onChange({ customText: composing ? e.target.value : cleanGiftText(e.target.value, textRule) });
            }}
            onCompositionEnd={(e) => onChange({ customText: cleanGiftText(e.target.value, textRule) })}
            onBlur={(e) => onChange({ customText: cleanGiftText(e.target.value, textRule) })}
          />
          <p className="cust-field-hint">{textRuleHint(textRule)}</p>
        </div>
      )}
      {/* Optional extras of an item the admin added, e.g. a gift box */}
      {extras.length > 0 && (
        <div className="cust-section-box">
          <label className="cust-section-title">
            ➕ Add {comp.custom.extrasLabel || "Extras"} <span className="optional-tag">(Optional)</span>
          </label>
          {comp.custom.extrasMany && extras.length > 1 && <p className="cust-field-hint">You can add more than one.</p>}
          <div className="option-choice-grid extras">
            {extras.map((opt) => {
              const id = String(opt._id);
              const isOut = isChoiceOut(opt);
              const isSelected = extraIds.includes(id) && !isOut;
              return (
                <button
                  key={id}
                  type="button"
                  className={`option-choice-card ${isOut ? "is-out" : ""} ${isSelected ? "selected" : ""}`}
                  disabled={isOut}
                  aria-pressed={isSelected}
                  onClick={() => toggleExtra(id)}
                >
                  {opt.image ? (
                    <img src={getImageUrl(opt.image, url, PHOTO_SIZE.medium)} alt={opt.name} className="option-choice-img" />
                  ) : (
                    <span className="option-choice-noimg">➕</span>
                  )}
                  <span className="option-choice-name">{opt.name}</span>
                  {isOut && <span className="option-choice-out">Sold Out</span>}
                  {Number(opt.extraPrice) > 0 && !isOut && (
                    <span className="option-choice-price">+{opt.extraPrice} {currency}</span>
                  )}
                  {isSelected && <span className="option-choice-check">✓</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {comp.custom && !hasText && options.length === 0 && extras.length === 0 && (
        <p className="cust-field-hint">Included. There is nothing to choose for this one.</p>
      )}
    </>
  );
};

export default GiftComponentFields;
