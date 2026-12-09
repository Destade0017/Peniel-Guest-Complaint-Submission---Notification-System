import { CATEGORIES, getPublicCategories } from "../config/complaint-routing.js"

export const listCategories = (req, res) => {
    getPublicCategories();

    res.status(200).json({
        status: "ok",
        message: "...",
        data: {
            data: CATEGORIES
        }
    })
};