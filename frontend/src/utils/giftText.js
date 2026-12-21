// Text a customer writes on an item the admin added. The admin sets how many characters are allowed
// (spaces are not counted) and whether numbers may be used. Letters of any language are fine, symbols are not.
// Must match backend/utils/giftText.js
const DEFAULT_TEXT_MAX = 7;

export const textRuleOf = (custom) => ({
  max: Number(custom?.textMax) > 0 ? Number(custom.textMax) : DEFAULT_TEXT_MAX,
  numbers: custom?.textNumbers !== false
});

const isSpace = (ch) => /\s/u.test(ch);
const isAllowedChar = (ch, rule) =>
  isSpace(ch) || /[\p{L}\p{M}]/u.test(ch) || (rule.numbers && /\p{N}/u.test(ch));

// Characters used, without spaces
export const countText = (text) => [...String(text || "").normalize("NFC")].filter((ch) => !isSpace(ch)).length;

// Drops what is not allowed while the customer types, and stops at the limit
export const cleanGiftText = (value, rule) => {
  let used = 0;
  let out = "";
  for (const ch of String(value || "").normalize("NFC")) {
    if (!isAllowedChar(ch, rule)) continue;
    if (isSpace(ch) && (out === "" || isSpace(out[out.length - 1]))) continue; // no leading or double spaces
    if (!isSpace(ch) && ++used > rule.max) break;
    out += ch;
  }
  return out;
};

// "Up to 10 letters and numbers, spaces not counted"
export const textRuleHint = (rule) => {
  return `Up to ${rule.max} characters, spaces not counted. You can use ${rule.numbers ? "letters and numbers" : "letters only"}.`;
};
