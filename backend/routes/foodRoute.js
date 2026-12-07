import express from "express";
import { addFood, updateFood, listFood, reorderFood, removeFood } from "../controllers/foodController.js";
import { upload } from "../middleware/multerConfig.js";
import { adminAuth } from "../middleware/auth.js";
import { withUploadErrors, uploadOptionImage } from "../controllers/uploadController.js";

const foodRouter = express.Router();

foodRouter.get("/list",     listFood);
foodRouter.post("/add",     adminAuth, upload.single("image"), addFood);
foodRouter.post("/update",  adminAuth, upload.single("image"), updateFood);
foodRouter.post("/reorder", adminAuth, reorderFood);
foodRouter.post("/remove",  adminAuth, removeFood);
// Photo for one colour / chocolate / wine option of an item
foodRouter.post("/option-image", adminAuth, withUploadErrors(upload.single("image")), uploadOptionImage);

export default foodRouter;
