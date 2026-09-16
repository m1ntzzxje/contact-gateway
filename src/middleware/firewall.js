// Middleware chặn IP đen (MongoDB/Redis) hoặc theo Geo-Blocking.
const Blacklist = require("../models/Blacklist");
const logEvent = require("../services/auditLogger");
const logger = require("../utils/logger");
const redisClient = require("../config/redis");
const ipRangeCheck = require("ip-range-check");
const geoip = require("geoip-lite");

// Parse whitelist khi khởi động.
const staticWhitelist = process.env.WHITELIST_IPS 
    ? process.env.WHITELIST_IPS.split(',').map(ip => ip.trim()) 
    : ["::1", "127.0.0.1", "localhost"];

function checkGeoBlock(clientIp) {
    const geo = geoip.lookup(clientIp);
    const envBlocked = process.env.GEO_BLOCK_COUNTRIES;
    
    // Read from env variable, fallback to default [CN, RU] if not set in .env.
    // If set to empty string (e.g. GEO_BLOCK_COUNTRIES=), blocking is fully disabled.
    const blockedCountries = envBlocked === undefined
        ? ["CN", "RU"]
        : envBlocked.split(',').map(c => c.trim().toUpperCase()).filter(Boolean);

    if (geo && blockedCountries.includes(geo.country)) {
        return geo.country;
    }
    return null;
}

async function findBlockedEntry(clientIp) {
    // Kiểm tra IP cụ thể
    let blockedEntry = await Blacklist.findOne({ ip: clientIp });

    // Kiểm tra dải CIDR
    if (!blockedEntry) {
        const cidrRecords = await Blacklist.find({ ip: { $regex: '/' } });
        for (const record of cidrRecords) {
            if (ipRangeCheck(clientIp, record.ip)) {
                blockedEntry = record;
                break;
            }
        }
    }
    return blockedEntry;
}

// Middleware Firewall chính
async function firewall(req, res, next) {
    // Lấy IP client
    let clientIp = req.headers["x-test-ip"] || req.ip;

    if (clientIp.includes("::ffff:")) {
        clientIp = clientIp.replace("::ffff:", "");
    }

    // Bỏ qua nếu thuộc Whitelist
    if (staticWhitelist.includes(clientIp)) {
        return next();
    }

    // Kiểm tra Geo-blocking
    const blockedCountry = checkGeoBlock(clientIp);
    if (blockedCountry) {
        logger.warn(`[FIREWALL] Blocked request from ${clientIp} (Country: ${blockedCountry})`);
        await logEvent(req, `GEO_BLOCKED_${blockedCountry}`, "blocked", req.site);
        return res.status(403).json({
            status: "forbidden",
            message: "Access denied from your location."
        });
    }

    try {
        // Kiểm tra Redis cache
        if (redisClient?.status === "ready") {
            const cachedBlock = await redisClient.get(`blacklist:${clientIp}`);
            if (cachedBlock) {
                const blockInfo = JSON.parse(cachedBlock);
                return res.status(403).json({
                    status: "forbidden",
                    message: "Your IP has been temporarily blocked due to suspicious activity.",
                    reason: blockInfo.reason,
                    expiresAt: blockInfo.expiresAt
                });
            }
        }

        // Kiểm tra Database & dải CIDR
        const blockedEntry = await findBlockedEntry(clientIp);

        if (blockedEntry && new Date() < blockedEntry.expiresAt) {
            // Cache kết quả vào Redis
            if (redisClient?.status === "ready") {
                const ttl = Math.floor((blockedEntry.expiresAt.getTime() - Date.now()) / 1000);
                if (ttl > 0) {
                    const blockData = JSON.stringify({ reason: blockedEntry.reason, expiresAt: blockedEntry.expiresAt });
                    await redisClient.set(`blacklist:${clientIp}`, blockData, "EX", ttl);
                }
            }

            logger.warn(`[FIREWALL] Blocked request from ${clientIp} (Reason: ${blockedEntry.reason})`);
            
            return res.status(403).json({
                status: "forbidden",
                message: "Your IP has been temporarily blocked due to suspicious activity.",
                reason: blockedEntry.reason,
                expiresAt: blockedEntry.expiresAt
            });
        }

        next();
    } catch (error) {
        logger.error(`Firewall Error: ${error.message}`);
        next();
    }
}

module.exports = firewall;
