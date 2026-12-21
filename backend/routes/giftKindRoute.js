import express from "express";
import { addGiftKind, listGiftKinds, removeGiftKind, restoreGiftKind, updateGiftKind } from "../controllers/giftKindController.js";
import { adminAuth } from "../middleware/auth.js";

// Kinds of items: the built-in ones (Mug, Mirror...) and the ones the admin adds
const giftKindRouter = express.Router();

giftKindRouter.get("/list", adminAuth, listGiftKinds);
giftKindRouter.post("/add", adminAuth, addGiftKind);
giftKindRouter.post("/update", adminAuth, updateGiftKind);
giftKindRouter.post("/remove", adminAuth, removeGiftKind);
giftKindRouter.post("/restore", adminAuth, restoreGiftKind);

export default giftKindRouter;
