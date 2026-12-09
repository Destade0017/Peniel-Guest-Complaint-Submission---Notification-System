import { Router } from "express";
import { listCategories } from "../controllers/complaintController.js";

const router = Router();

router.get("/categories", listCategories)

export default router;