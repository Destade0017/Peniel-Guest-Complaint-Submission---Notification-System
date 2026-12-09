import { getPublicCategories } from "../config/complaint-routing.js"

export const listCategories = (req, res) => {
    const categories = getPublicCategories();

    res.status(200).json({
        status: "ok",
        message: "...",
        data: {
            data: categories
        }
    })
};