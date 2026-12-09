import { Router } from "express";
import { listCategories, createComplaint } from "../controllers/complaintController.js";

const router = Router();

router.get("/categories", listCategories);
router.post("/", createComplaint);

export default router;