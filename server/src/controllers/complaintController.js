import { getPublicCategories, resolveRouting } from "../config/complaint-routing.js";
import prisma from "../db/prisma.js";
import { generateComplaintReference } from "../utils/reference-number.js";

export const listCategories = (req, res) => {
    const categories = getPublicCategories();

    res.status(200).json({
        data: categories
    })
};


export const createComplaint = async (req, res) => {
    try {
        const { guestName, roomNumber, phone, email, category, subject, description } = req.body;

        if (!guestName || !roomNumber || !phone || !email || !category || !subject || !description) {
            return res.status(400).json({
                status: "error",
                message: "All fields are required"
            });
        }

        const resolvedRoute = resolveRouting(category);
        if (!resolvedRoute) {
            return res.status(400).json({
                status: "false",
                message: "Invalid category"
            })
        }

        const complaint = await prisma.complaint.create({
            data: {
                guestName,
                roomNumber,
                phone,
                email,
                category,
                subject,
                description,
                reference: generateComplaintReference(),
                departmentKey: resolvedRoute.departmentKey,
                notifications: {
                    create: {},
                }
            }
        })

        res.status(201).json({
            status: "success",
            message: "Complaint submitted successfully",
            data: {
                reference: complaint.reference,
            },
        });
    } catch (error) {
        console.error("Failed to create complaint:", error.message)
        return res.status(500).json({
            status: "false",
            message: "Internal server error while creating complaint"
        })
    }
}