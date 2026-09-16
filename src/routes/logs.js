// API tra cứu nhật ký audit log bảo mật.
const express = require("express");
const router = express.Router();
const Log = require("../models/Log");

// GET /logs
router.get("/", async (req, res) => {
    try {
        const { status, site } = req.query;

        let query = {};
        const { role, assignedSites = [] } = req.admin || {};

        // Áp dụng bộ lọc
        if (status) {
            query.status = status;
        }

        // Kiểm tra phân quyền truy cập Site
        if (site && site !== "All") {
            if (role !== "superadmin" && !assignedSites.includes(site)) {
                return res.status(403).json({ status: "error", message: "Access denied to this site's audit logs." });
            }
            query.site = site;
        } else if (role !== "superadmin") {
            // Siteadmin: Chỉ xem log của các site được giao
            query.site = { $in: assignedSites };
        }

        const logs = await Log.find(query)
            .sort({ timestamp: -1 })
            .limit(20);

        res.json({
            status: "success",
            data: logs
        });
    } catch (err) {
        console.error("Fetch logs failed:", err.message);
        res.status(500).json({
            status: "error",
            message: "Cannot fetch logs"
        });
    }
});

module.exports = router;