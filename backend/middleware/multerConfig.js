import multer from "multer";
import path from "path";
import fs from "fs";

// Ensure uploads folder exists
if (!fs.existsSync("uploads")) {
  fs.mkdirSync("uploads", { recursive: true });
}

// Storage Engine
const storage = multer.diskStorage({
  destination: "uploads",
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uniqueSuffix}${ext}`);
  }
});

// Phones sometimes send a photo without a type ("application/octet-stream"); then the file extension decides
const TYPE_BY_EXTENSION = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".heif": "image/heif"
};
const photoType = (file) => {
  const type = String(file.mimetype || "").toLowerCase();
  if (type && type !== "application/octet-stream") return type;
  return TYPE_BY_EXTENSION[path.extname(file.originalname || "").toLowerCase()] || type;
};

// Photo format filter
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = [
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/svg+xml",
    // iPhone photos; Cloudinary turns them into JPG
    "image/heic",
    "image/heif"
  ];
  if (allowedMimeTypes.includes(photoType(file))) {
    cb(null, true);
  } else {
    cb(new Error("Only photo formats (JPEG, PNG, WEBP, GIF, SVG) under 10MB are allowed!"), false);
  }
};

export const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
  fileFilter: fileFilter
});

// Photos customers send for printing on their gift: common photo formats only (no SVG, which can carry scripts)
const CUSTOMER_IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"];
export const customerUpload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }, // 5MB max
  fileFilter: (req, file, cb) => {
    if (CUSTOMER_IMAGE_TYPES.includes(photoType(file))) {
      cb(null, true);
    } else {
      cb(new Error("Please choose a JPG, PNG or WEBP photo under 5MB."), false);
    }
  }
});
