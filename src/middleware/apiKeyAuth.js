// Middleware xác thực X-API-Key từ Client.
const logEvent = require("../services/auditLogger");
const Site = require("../models/Site");
const redisClient = require("../config/redis");

async function apiKeyAuth(req, res, next) {
    const key = req.headers["x-api-key"];

    if (!key) {
        await logEvent(req, "API_KEY_MISSING", "blocked", "unknown");
        return res.status(401).json({
            status: "error",
            message: "API key missing",
        });
    }

    try {
        let siteName = null;

        // Kiểm tra Redis cache
        const isRedisReady = redisClient?.status === "ready";
        if (isRedisReady) {
            siteName = await redisClient.get(`site_key:${key}`);
        }

        // Lấy từ MongoDB nếu cache miss hoặc Redis offline
        if (!siteName) {
            const site = await Site.findOne({ apiKey: key });

            if (!site) {
                await logEvent(req, "API_KEY_INVALID", "blocked", "unknown");
                return res.status(403).json({
                    status: "error",
                    message: "Invalid API key",
                });
            }

            siteName = site.name;

            // Lưu vào Redis cache (TTL 1h)
            if (isRedisReady) {
                await redisClient.set(`site_key:${key}`, siteName, "EX", 3600);
            }
        }

        // Lưu thông tin site vào request
        req.site = siteName;
        next();
    } catch (error) {
        console.error("API Key Auth Error:", error);
        return res.status(500).json({
            status: "error",
            message: "Internal server error during authentication",
        });
    }
}

module.exports = apiKeyAuth;