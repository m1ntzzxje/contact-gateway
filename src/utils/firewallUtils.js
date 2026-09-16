// Tiện ích khóa IP tự động và đồng bộ danh sách đen.
const Blacklist = require("../models/Blacklist");
const redisClient = require("../config/redis");

// Chặn IP và đồng bộ MongoDB/Redis.
async function blockIp(ip, reason = "Suspicious activity", durationMinutes = 30) {
    if (!ip || ip === "::1" || ip === "127.0.0.1") return;

    const expiresAt = new Date(Date.now() + durationMinutes * 60000);

    try {
        // Lưu vào Redis cache.
        if (redisClient?.status === "ready") {
            const ttlSeconds = durationMinutes * 60;
            const blockData = JSON.stringify({ reason, expiresAt });
            await redisClient.set(`blacklist:${ip}`, blockData, "EX", ttlSeconds);
        }

        // Lưu vào MongoDB.
        await Blacklist.findOneAndUpdate(
            { ip },
            { 
                reason, 
                blockedAt: new Date(), 
                expiresAt 
            },
            { upsert: true, new: true }
        );
        console.log(`[FIREWALL] IP ${ip} has been blocked for ${durationMinutes} minutes. Reason: ${reason}`);
    } catch (error) {
        console.error("Failed to block IP:", error.message);
    }
}

module.exports = { blockIp };
