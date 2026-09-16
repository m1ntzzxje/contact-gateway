// API quản lý và phân quyền website cho Operator.
const express = require("express");
const crypto = require("node:crypto");
const router = express.Router();
const Admin = require("../models/Admin");

// Mã hóa mật khẩu PBKDF2
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
    return `${salt}:${hash}`;
}

// Chỉ cho phép Superadmin
router.use((req, res, next) => {
    if (req.admin?.role !== "superadmin") {
        return res.status(403).json({
            status: "error",
            message: "Access denied: Only superadmin can manage operator accounts."
        });
    }
    next();
});

// GET /api/admin/users
router.get("/", async (req, res) => {
    try {
        const users = await Admin.find({})
            .select("-password")
            .sort({ createdAt: -1 });

        res.json({
            status: "success",
            data: users
        });
    } catch (err) {
        console.error("Fetch operators failed:", err.message);
        res.status(500).json({ status: "error", message: "Cannot fetch operator list." });
    }
});

// POST /api/admin/users
router.post("/", async (req, res) => {
    try {
        const rawUsername = String(req.body.username ?? '');
        const rawPassword = String(req.body.password ?? '');
        const rawRole = String(req.body.role ?? '');
        const { assignedSites } = req.body;

        if (!rawUsername || !rawPassword || !rawRole) {
            return res.status(400).json({ status: "error", message: "Username, password and role are required." });
        }

        const username = rawUsername.trim();
        const password = rawPassword.trim();
        const role = rawRole.trim();

        const existingUser = await Admin.findOne({ username });
        if (existingUser) {
            return res.status(400).json({ status: "error", message: "Username already exists." });
        }

        const newUser = await Admin.create({
            username,
            password: hashPassword(password),
            role,
            assignedSites: Array.isArray(assignedSites) ? assignedSites : []
        });

        res.json({
            status: "success",
            message: `Operator ${newUser.username} created successfully.`
        });
    } catch (err) {
        console.error("Create operator failed:", err.message);
        res.status(500).json({ status: "error", message: "Failed to create operator." });
    }
});

// PUT /api/admin/users/:id
router.put("/:id", async (req, res) => {
    try {
        const userToUpdate = await Admin.findById(req.params.id);

        if (!userToUpdate) {
            return res.status(404).json({ status: "error", message: "User not found." });
        }

        // Chuẩn hóa và làm sạch body fields
        const rawRole = req.body.role == null ? null : String(req.body.role).trim();
        const rawPassword = req.body.password == null ? null : String(req.body.password).trim();
        const { assignedSites } = req.body;

        if (rawRole) userToUpdate.role = rawRole;
        if (Array.isArray(assignedSites)) userToUpdate.assignedSites = assignedSites;

        if (rawPassword) {
            userToUpdate.password = hashPassword(rawPassword);
        }

        await userToUpdate.save();
        res.json({
            status: "success",
            message: `Operator ${userToUpdate.username} updated successfully.`
        });
    } catch (err) {
        console.error("Update operator failed:", err.message);
        res.status(500).json({ status: "error", message: "Failed to update operator." });
    }
});

// DELETE /api/admin/users/:id
router.delete("/:id", async (req, res) => {
    try {
        const userToDelete = await Admin.findById(req.params.id);
        if (!userToDelete) {
            return res.status(404).json({ status: "error", message: "User not found." });
        }

        // Ngăn Superadmin tự xóa chính mình
        if (userToDelete.username === req.admin?.username) {
            return res.status(400).json({ status: "error", message: "Security violation: You cannot delete your own account." });
        }

        await Admin.findByIdAndDelete(req.params.id);
        res.json({
            status: "success",
            message: `Operator ${userToDelete.username} deleted successfully.`
        });
    } catch (err) {
        console.error("Delete operator failed:", err.message);
        res.status(500).json({ status: "error", message: "Failed to delete operator." });
    }
});

module.exports = router;
