import express from "express";
import {
  requireDb,
  submitGuestOrder,
  listOrders,
  updateStatus,
  trackOrder,
  getVapidPublicKeyHandler,
  subscribePushHandler,
  testPushHandler
} from "../controllers/orderController.js";
import { adminAuth } from "../middleware/auth.js";
import { customerUpload } from "../middleware/multerConfig.js";
import {
  limitCustomerUploads,
  withUploadErrors,
  uploadCustomerDesign,
  uploadPaymentProof
} from "../controllers/uploadController.js";

const orderRouter = express.Router();

// Public (storefront)
orderRouter.post("/submit", requireDb, submitGuestOrder);
orderRouter.get("/track/:query", requireDb, trackOrder);
orderRouter.get("/vapid-key", getVapidPublicKeyHandler);
// Photo a customer wants printed on a mug or mirror (uploaded while customising, before checkout)
orderRouter.post("/upload-design", limitCustomerUploads, withUploadErrors(customerUpload.single("image")), uploadCustomerDesign);
// Screenshot of the payment, when the customer sends that instead of a transaction ID
orderRouter.post("/upload-payment-proof", limitCustomerUploads, withUploadErrors(customerUpload.single("image")), uploadPaymentProof);

// Admin only
orderRouter.get("/list", adminAuth, listOrders);
orderRouter.post("/status", adminAuth, updateStatus);
orderRouter.post("/subscribe-push", adminAuth, subscribePushHandler);
orderRouter.post("/test-push", adminAuth, testPushHandler);

export default orderRouter;