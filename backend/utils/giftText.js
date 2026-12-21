// Text a customer writes on an item the admin added. The admin sets how many characters are allowed
// (spaces are not counted) and whether numbers may be used. Letters of any language are fine, symbols are not.
// Must match frontend/src/utils/giftText.js
export const DEFAULT_TEXT_MAX = 7;
export const TEXT_MAX_LIMIT = 100;

export const textRuleOf = (custom) => ({
  max: Number(custom?.textMax) > 0 ? Number(custom.textMax) : DEFAULT_TEXT_MAX,
  numbers: custom?.textNumbers !== false
});

const isLetter = (ch) => /[\p{L}\p{M}]/u.test(ch);
const isNumber = (ch) => /\p{N}/u.test(ch);
const isSpace = (ch) => /\s/u.test(ch);

// Characters used, without spaces
const countText = (text) => [...String(text || "").normalize("NFC")].filter((ch) => !isSpace(ch)).length;

// What is wrong with the text, or ""
export const textProblem = (text, rule) => {
  const chars = [...text];
  if (chars.some((ch) => isNumber(ch)) && !rule.numbers) return "cannot have numbers";
  if (chars.some((ch) => !isSpace(ch) && !isLetter(ch) && !isNumber(ch))) return "cannot have symbols";
  if (countText(text) > rule.max) return `can be at most ${rule.max} characters, spaces not counted`;
  return "";
};
