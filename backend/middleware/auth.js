import jwt from "jsonwebtoken";
import userModel from "../models/userModel.js";

const adminAuth = async (req, res, next) => {
  const token = req.headers.token || req.headers.authorization?.replace("Bearer ", "");
  if (!token) {
    return res.status(401).json({ success: false, message: "Admin access required. Please login." });
  }
  try {
    const token_decode = jwt.verify(token, process.env.JWT_SECRET);
    const user = await userModel.findById(token_decode.id);
    if (!user || user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Access denied. Administrator privileges required." });
    }
    req.admin = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role
    };
    req.body.adminId = user._id;
    next();
  } catch (error) {
    console.error("Admin auth error:", error);
    res.status(401).json({ success: false, message: "Invalid or expired admin token" });
  }
};

// Lets a request through either way; sets req.admin only when a valid admin token was sent
const optionalAdmin = async (req, res, next) => {
  const token = req.headers.token || req.headers.authorization?.replace("Bearer ", "");
  if (!token) return next();
  try {
    const token_decode = jwt.verify(token, process.env.JWT_SECRET);
    const user = await userModel.findById(token_decode.id);
    if (user && user.role === "admin") req.admin = { id: user._id, role: user.role };
  } catch (error) {
    // not an admin; treated as a customer
  }
  next();
};

export { adminAuth, optionalAdmin };

