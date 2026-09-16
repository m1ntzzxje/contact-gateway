// API thống kê số liệu thời gian thực của các site.
const express = require("express");
const router = express.Router();
const Log = require("../models/Log");

// GET /stats
router.get("/", async (req, res) => {
    try {
        const now = new Date();
        const last24h = new Date(now - 24 * 60 * 60 * 1000);

        const { site } = req.query;
        const { role, assignedSites = [] } = req.admin || {};
        
        const matchQuery = {};
        if (site && site !== "All") {
            // Kiểm tra phân quyền truy cập Site
            if (role !== "superadmin" && !assignedSites.includes(site)) {
                return res.status(403).json({ status: "error", message: "Access denied to this site's stats." });
            }
            matchQuery.site = site;
        } else if (role !== "superadmin" && assignedSites.length > 0) {
            matchQuery.site = { $in: assignedSites };
        }

        // Tổng số request
        const totalRequests = await Log.countDocuments(matchQuery);

        // Thống kê theo status
        const totalBlocked = await Log.countDocuments({ ...matchQuery, status: "blocked" });
        const totalAllowed = await Log.countDocuments({ ...matchQuery, status: "allowed" });

        // Thống kê block rate
        const blockRate = totalRequests > 0
            ? ((totalBlocked / totalRequests) * 100).toFixed(1) + "%"
            : "0%";

        // Thống kê các kiểu tấn công hàng đầu
        const topAttackTypes = await Log.aggregate([
            { $match: { ...matchQuery, status: "blocked" } },
            { $group: { _id: "$event", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 5 }
        ]);

        // Thống kê IP tấn công hàng đầu
        const topAttackerIPs = await Log.aggregate([
            { $match: { ...matchQuery, status: "blocked" } },
            { $group: { _id: "$ip", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 5 }
        ]);

        // Thống kê request theo site
        const requestsBySite = await Log.aggregate([
            { $match: matchQuery },
            { 
                $group: { 
                    _id: { $ifNull: ["$site", "unknown"] }, 
                    count: { $sum: 1 } 
                } 
            },
            { $sort: { count: -1 } }
        ]);

        // Biểu đồ Timeline 24h
        const last24hTimeline = await Log.aggregate([
            { $match: { ...matchQuery, timestamp: { $gte: last24h } } },
            {
                $group: {
                    _id: { $hour: "$timestamp" },
                    count: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 0, hour: "$_id", count: 1 } }
        ]);

        res.json({
            status: "success",
            data: {
                totalRequests,
                totalBlocked,
                totalAllowed,
                blockRate,
                topAttackTypes,
                topAttackerIPs,
                requestsBySite,
                last24hTimeline
            }
        });
    } catch (err) {
        console.error("Stats error:", err);
        res.status(500).json({ status: "error", message: "Cannot fetch stats" });
    }
});

module.exports = router;
