// API quản lý tin nhắn liên hệ.
const express = require("express");
const router = express.Router();
const Message = require("../models/Message");
const geoip = require("geoip-lite");

// Giới hạn phạm vi query dựa trên quyền của Admin
function buildSiteFilter(req, requestedSite) {
    const { role, assignedSites = [] } = req.admin || {};

    if (role === "superadmin") {
        if (requestedSite && requestedSite !== "All") {
            return { site: requestedSite };
        }
        return {};
    }

    if (requestedSite && requestedSite !== "All") {
        if (!assignedSites.includes(requestedSite)) {
            return null;
        }
        return { site: requestedSite };
    }

    if (assignedSites.length === 0) {
        return null;
    }
    return { site: { $in: assignedSites } };
}

// GET /messages
router.get("/", async (req, res) => {
    try {
        const { site, isRead, status, limit = 50, page = 1 } = req.query;

        const siteFilter = buildSiteFilter(req, site);
        if (siteFilter === null) {
            return res.status(403).json({
                status: "error",
                message: "Access denied: You do not have permission to view messages from this site."
            });
        }

        const query = { ...siteFilter };
        if (isRead !== undefined) query.isRead = isRead === "true";
        
        if (status === "blocked") {
            query.status = "blocked";
        } else {
            query.status = { $ne: "blocked" };
        }

        const skip = (Number.parseInt(page, 10) - 1) * Number.parseInt(limit, 10);

        const [messages, total] = await Promise.all([
            Message.find(query)
                .sort({ timestamp: -1 })
                .skip(skip)
                .limit(Number.parseInt(limit, 10)),
            Message.countDocuments(query)
        ]);

        // Đếm thư chưa đọc theo phân quyền
        const unreadQuery = { ...siteFilter, isRead: false, status: { $ne: "blocked" } };
        const unreadCount = await Message.countDocuments(unreadQuery);

        const processedMessages = messages.map(msg => {
            const msgObj = msg.toObject();
            if (msgObj.ip) {
                const geo = geoip.lookup(msgObj.ip);
                msgObj.country = geo ? geo.country : "LOCAL";
            } else {
                msgObj.country = "LOCAL";
            }
            return msgObj;
        });

        res.json({
            status: "success",
            data: {
                messages: processedMessages,
                total,
                unreadCount,
                page: Number.parseInt(page, 10),
                pages: Math.ceil(total / Number.parseInt(limit, 10)),
                accessMeta: {
                    role: req.admin?.role,
                    assignedSites: req.admin?.assignedSites || []
                }
            }
        });
    } catch (err) {
        console.error("Messages fetch error:", err);
        res.status(500).json({ status: "error", message: "Cannot fetch messages" });
    }
});

// PATCH /messages/:id/read
router.patch("/:id/read", async (req, res) => {
    try {
        const message = await Message.findById(req.params.id);
        if (!message) return res.status(404).json({ status: "error", message: "Message not found" });

        // Kiểm tra phân quyền truy cập Site
        const { role, assignedSites = [] } = req.admin || {};
        if (role !== "superadmin" && !assignedSites.includes(message.site)) {
            return res.status(403).json({ status: "error", message: "Access denied: Cannot modify messages from this site." });
        }

        await Message.findByIdAndUpdate(req.params.id, { isRead: true });
        res.json({ status: "success" });
    } catch (err) {
        console.error("Mark message read failed:", err.message);
        res.status(500).json({ status: "error", message: "Cannot update message" });
    }
});

// DELETE /messages/:id
router.delete("/:id", async (req, res) => {
    try {
        const { role } = req.admin || {};
        if (role !== "superadmin") {
            return res.status(403).json({
                status: "error",
                message: "Access denied: Only superadmin can delete messages."
            });
        }

        await Message.findByIdAndDelete(req.params.id);
        res.json({ status: "success" });
    } catch (err) {
        console.error("Delete message failed:", err.message);
        res.status(500).json({ status: "error", message: "Cannot delete message" });
    }
});

module.exports = router;
