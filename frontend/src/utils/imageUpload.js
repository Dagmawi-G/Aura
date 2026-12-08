import axios from "axios";

// Phone photos are resized to at most this many pixels on the longer side before upload
const MAX_SIDE = 1800;
// Photos already this small (in a normal format) are sent untouched
const SMALL_ENOUGH = 1.5 * 1024 * 1024;

const TYPE_BY_EXTENSION = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif"
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Some phones send no type (or a generic one) for gallery photos; fall back to the file extension
const typeOf = (file) => {
  if (file.type && file.type !== "application/octet-stream") return file.type.toLowerCase();
  const ext = String(file.name || "").split(".").pop().toLowerCase();
  return TYPE_BY_EXTENSION[ext] || "image/jpeg";
};

// Read the whole file into memory. Photos picked from Google Photos / iCloud are sometimes still
// downloading when chosen, so the first read fails; trying again a moment later works.
const readFully = async (file) => {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const buffer = await file.arrayBuffer();
      if (buffer.byteLength > 0) return buffer;
      lastError = new Error("The photo is empty");
    } catch (err) {
      lastError = err;
    }
    await sleep(700 * (attempt + 1));
  }
  throw lastError || new Error("The photo could not be read");
};

const decode = (blob) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    const src = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(src);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(src);
      reject(new Error("The photo could not be opened"));
    };
    img.src = src;
  });

/**
 * Turn a picked photo into a reliable, upload-sized file:
 * read fully into memory, and resize big photos (keeping PNG transparency).
 * If the browser cannot open the format (e.g. HEIC on Android), the original bytes are sent.
 */
export const prepareImage = async (file) => {
  const type = typeOf(file);
  const buffer = await readFully(file);
  const original = new File([buffer], file.name || "photo", { type });

  const normal = ["image/jpeg", "image/png", "image/webp"].includes(type);
  if ((normal && original.size <= SMALL_ENOUGH) || type === "image/gif" || type === "image/svg+xml") {
    return original;
  }

  try {
    const img = await decode(original);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const outType = type === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outType, 0.85));
    if (!blob || blob.size === 0 || blob.size >= original.size) return original;
    const base = String(file.name || "photo").replace(/\.[^.]+$/, "");
    return new File([blob], `${base}.${outType === "image/png" ? "png" : "jpg"}`, { type: outType });
  } catch (err) {
    return original;
  }
};

/**
 * POST a photo upload, trying again when the connection drops, times out or the server hiccups.
 * makeFormData is called for every attempt so each try sends a fresh body.
 * Not for requests that create records (they could be created twice).
 */
export const postUploadWithRetry = async (endpoint, makeFormData, { attempts = 3, timeout = 90000 } = {}) => {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await axios.post(endpoint, makeFormData(), { timeout });
    } catch (err) {
      lastError = err;
      const status = err.response?.status;
      // The server answered with a real refusal (bad file, too many uploads): trying again will not help
      if (status && status < 500) throw err;
      if (attempt < attempts - 1) await sleep(1500 * (attempt + 1));
    }
  }
  throw lastError;
};

// Readable message for a failed upload
export const uploadErrorMessage = (err, fallback = "Photo upload failed. Please try again.") => {
  if (err?.response?.data?.message) return err.response.data.message;
  if (err?.code === "ECONNABORTED") return "The upload took too long. Please check your connection and try again.";
  if (err?.message === "Network Error") return "Could not reach the store. Please check your connection and try again.";
  return fallback;
};
