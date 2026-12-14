import fs from "fs";
import crypto from "crypto";
import { uploadToCloudinary } from "../config/cloudinary.js";

export const CUSTOMER_DESIGN_FOLDER = "aura/customer-designs";

// Small in-memory limit on public uploads per IP, so the endpoint cannot be used to fill storage
const UPLOAD_WINDOW_MS = 60 * 60 * 1000;
const MAX_UPLOADS_PER_WINDOW = 30;
const uploadsByIp = new Map();

export const limitCustomerUploads = (req, res, next) => {
  const now = Date.now();
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const recent = (uploadsByIp.get(ip) || []).filter((t) => now - t < UPLOAD_WINDOW_MS);
  if (recent.length >= MAX_UPLOADS_PER_WINDOW) {
    return res.status(429).json({ success: false, message: "Too many photo uploads. Please try again later." });
  }
  recent.push(now);
  uploadsByIp.set(ip, recent);
  if (uploadsByIp.size > 5000) {
    for (const [key, times] of uploadsByIp) {
      if (!times.some((t) => now - t < UPLOAD_WINDOW_MS)) uploadsByIp.delete(key);
    }
  }
  next();
};

// Wraps a multer middleware so a rejected file returns a readable message instead of a 500
export const withUploadErrors = (middleware) => (req, res, next) =>
  middleware(req, res, (err) => {
    if (!err) return next();
    const message = err.code === "LIMIT_FILE_SIZE" ? "That photo is too large. Please choose one under the size limit." : err.message;
    return res.status(400).json({ success: false, message });
  });

const storeUpload = (folder) => async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "Please choose a photo to upload." });
    }
    const image = await uploadToCloudinary(req.file.path, folder);
    if (!image) {
      return res.status(500).json({ success: false, message: "The photo could not be saved. Please try again." });
    }
    res.json({ success: true, image });
  } catch (error) {
    console.error("Upload failed:", error);
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlink(req.file.path, () => {});
    res.status(500).json({ success: false, message: "The photo could not be saved. Please try again." });
  }
};

// Customer photo for a mug, mirror, etc.
export const uploadCustomerDesign = storeUpload(CUSTOMER_DESIGN_FOLDER);
// Admin photo for a colour, chocolate or wine option
export const uploadOptionImage = storeUpload("aura/items");
// Screenshot of the customer's payment (used instead of a transaction ID)
export const PAYMENT_PROOF_FOLDER = "aura/payment-proofs";
export const uploadPaymentProof = storeUpload(PAYMENT_PROOF_FOLDER);

// Fingerprint (SHA-256) of a stored payment screenshot, so the exact same file can be spotted on a second order.
// Returns "" if the file cannot be read; the order then goes ahead and the store checks it by hand.
export const hashPaymentProof = async (image) => {
  try {
    let bytes;
    if (/^https:\/\//.test(image)) {
      const res = await fetch(image, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) return "";
      bytes = Buffer.from(await res.arrayBuffer());
    } else {
      bytes = await fs.promises.readFile(`uploads/${image}`);
    }
    return crypto.createHash("sha256").update(bytes).digest("hex");
  } catch (e) {
    console.warn("Could not fingerprint a payment screenshot:", e.message);
    return "";
  }
};

// A customer photo reference is only accepted if this server stored it
export const isOwnCustomerDesign = (image) => isOwnUpload(image, CUSTOMER_DESIGN_FOLDER);
export const isOwnPaymentProof = (image) => isOwnUpload(image, PAYMENT_PROOF_FOLDER);

const isOwnUpload = (image, folder) => {
  if (typeof image !== "string" || !image || image.length > 500) return false;
  if (/^https:\/\//.test(image)) {
    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    let parsed;
    try {
      parsed = new URL(image);
    } catch (e) {
      return false;
    }
    if (parsed.hostname !== "res.cloudinary.com") return false;
    if (cloud && !parsed.pathname.startsWith(`/${cloud}/`)) return false;
    return parsed.pathname.includes(`/${folder}/`);
  }
  // Local fallback when Cloudinary is not configured: a file multer created in uploads/
  return /^\d+-\d+\.(jpe?g|png|webp)$/.test(image) && fs.existsSync(`uploads/${image}`);
};
