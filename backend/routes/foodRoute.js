import express from "express";
import { addFood, updateFood, listFood, reorderFood, removeFood, setFoodStatus } from "../controllers/foodController.js";
import { upload } from "../middleware/multerConfig.js";
import { adminAuth, optionalAdmin } from "../middleware/auth.js";
import { withUploadErrors, uploadOptionImage } from "../controllers/uploadController.js";

const foodRouter = express.Router();

// foodRouter.get("/list",     listFood);
// Customers get only visible items; the admin gets all of them
foodRouter.get("/list",     optionalAdmin, listFood);
foodRouter.post("/add",     adminAuth, upload.single("image"), addFood);
foodRouter.post("/update",  adminAuth, upload.single("image"), updateFood);
foodRouter.post("/reorder", adminAuth, reorderFood);
foodRouter.post("/remove",  adminAuth, removeFood);
// Hide an item from customers, or mark it sold out
foodRouter.post("/status",  adminAuth, setFoodStatus);
// Photo for one colour / chocolate / wine option of an item
foodRouter.post("/option-image", adminAuth, withUploadErrors(upload.single("image")), uploadOptionImage);

export default foodRouter;
