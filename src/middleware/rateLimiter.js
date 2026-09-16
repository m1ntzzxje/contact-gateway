// Middleware giới hạn tần suất gửi tin nhắn (burst, daily, site quota).
const { RateLimiterRedis, RateLimiterMemory } = require("rate-limiter-flexible");
const logEvent = require("../services/auditLogger");
const { blockIp } = require("../utils/firewallUtils");
const redisClient = require("../config/redis");

// Khởi tạo memory limiters (dự phòng)
const ipBurstLimiterMemory = new RateLimiterMemory({
    keyPrefix: "rl_ip_burst",
    points: 3,
    duration: 300
});

const ipDailyLimiterMemory = new RateLimiterMemory({
    keyPrefix: "rl_ip_daily",
    points: 5,
    duration: 86400
});

const siteLimiterMemory = new RateLimiterMemory({
    keyPrefix: "rl_site",
    points: 200,
    duration: 86400
});

// Khởi tạo Redis limiters
let ipBurstLimiterRedis = null;
let ipDailyLimiterRedis = null;
let siteLimiterRedis = null;

if (redisClient) {
    ipBurstLimiterRedis = new RateLimiterRedis({
        storeClient: redisClient,
        keyPrefix: "rl_ip_burst",
        points: 3,
        duration: 300,
        insuranceLimiter: ipBurstLimiterMemory // Fallback memory nếu Redis offline
    });

    ipDailyLimiterRedis = new RateLimiterRedis({
        storeClient: redisClient,
        keyPrefix: "rl_ip_daily",
        points: 5,
        duration: 86400,
        insuranceLimiter: ipDailyLimiterMemory
    });

    siteLimiterRedis = new RateLimiterRedis({
        storeClient: redisClient,
        keyPrefix: "rl_site",
        points: 200,
        duration: 86400,
        insuranceLimiter: siteLimiterMemory
    });
}

// Các hàm helper
async function logSpamToDb(req, clientIp, fingerprint, reason) {
    try {
        const { name, email, message } = req.body || {};
        const Message = require("../models/Message");
        await Message.create({
            site: req.site || "unknown",
            senderName: name || "Fingerprint Spammer Probe",
            senderEmail: email || "fingerprint@threat.intel",
            content: message || `Proxy Residential Bypass attempt: device fingerprint ${fingerprint} submitted too many messages under rotating IPs.`,
            ip: clientIp,
            fingerprint: fingerprint,
            status: "blocked",
            isRead: true,
            blockReason: reason
        });

        // Cập nhật UI live qua Socket
        try {
            const { emitNewMessage } = require("../utils/socket");
            emitNewMessage({ site: req.site || "unknown" });
        } catch (sockErr) {
            console.error("Socket emit failed:", sockErr.message);
        }
    } catch (dbErr) {
        console.error("Fingerprint WAF logging failed:", dbErr.message);
    }
}

async function handleFingerprintCheck(req, clientIp, isRedisReady) {
    const fingerprint = req.body?._client_fingerprint;
    if (!fingerprint || fingerprint === 'no-fp' || !isRedisReady) {
        return false;
    }

    const fpKey = `rl_fp:${fingerprint}`;
    const fpCount = await redisClient.incr(fpKey);
    if (fpCount === 1) {
        await redisClient.expire(fpKey, 300); // Hết hạn sau 5 phút
    }

    if (fpCount > 3) {
        const reason = `Device Fingerprint Spam (FP: ${fingerprint})`;
        // Gửi > 3 tin trong 5 phút -> chặn IP
        await blockIp(clientIp, reason, 1440);
        await logEvent(req, "FP_RATE_LIMIT_EXCEEDED", "blocked", req.site);

        // Lưu log chặn vân tay
        await logSpamToDb(req, clientIp, fingerprint, reason);
        return true;
    }
    return false;
}

async function logDailyBlockToDb(req, clientIp, reason) {
    try {
        const { name, email, message } = req.body || {};
        const Message = require("../models/Message");
        await Message.create({
            site: req.site || "unknown",
            senderName: name || "IP Daily Limit Probe",
            senderEmail: email || "ratelimit@threat.intel",
            content: message || "Rate-limit threshold reached: blocked due to sending too many requests in 24 hours.",
            ip: clientIp,
            fingerprint: req.body?._client_fingerprint || "unknown",
            status: "blocked",
            isRead: true,
            blockReason: reason
        });

        // Cập nhật UI live qua Socket
        try {
            const { emitNewMessage } = require("../utils/socket");
            emitNewMessage({ site: req.site || "unknown" });
        } catch (sockErr) {
            console.error("Socket emit failed:", sockErr.message);
        }
    } catch (dbErr) {
        console.error("Daily IP limit WAF logging failed:", dbErr.message);
    }
}

// Middleware Rate Limiter chính
async function rateLimitMiddleware(req, res, next) {
    let clientIp = req.headers["x-test-ip"] || req.ip;
    if (clientIp.includes("::ffff:")) clientIp = clientIp.replace("::ffff:", "");

    // Miễn trừ IP localhost
    if (clientIp === "::1" || clientIp === "127.0.0.1" || clientIp === "localhost") {
        return next();
    }

    const siteKey = req.site || "unknown_site";

    // Chọn bộ limit (Redis hoặc Memory)
    const isRedisReady = redisClient?.status === "ready";
    const burstLimiter = isRedisReady ? ipBurstLimiterRedis : ipBurstLimiterMemory;
    const dailyLimiter = isRedisReady ? ipDailyLimiterRedis : ipDailyLimiterMemory;
    const quotaLimiter = isRedisReady ? siteLimiterRedis : siteLimiterMemory;

    try {
        // Kiểm tra Device Fingerprint
        const isFpSpam = await handleFingerprintCheck(req, clientIp, isRedisReady);
        if (isFpSpam) {
            return res.status(403).json({
                status: "blocked",
                message: "Your device has been temporarily restricted due to excessive message submission."
            });
        }

        // Kiểm tra Site Quota
        try {
            await quotaLimiter.consume(siteKey);
        } catch (error_) {
            console.warn(`[WAF] Site quota exceeded for ${siteKey}:`, error_.message || error_);
            await logEvent(req, "SITE QUOTA EXCEEDED", "blocked", req.site);
            return res.status(429).json({
                status: "blocked",
                message: "Daily message quota for this site has been exceeded."
            });
        }

        // Kiểm tra Daily IP
        try {
            await dailyLimiter.consume(clientIp);
        } catch (error_) {
            console.warn("[WAF] Daily IP limit exceeded for", clientIp, error_.message || error_);
            const reason = "Daily IP Rate Limit Exceeded (>5 msgs/day)";
            // Chặn IP 24h nếu vượt hạn mức
            const blockDuration = 24 * 60;
            await blockIp(clientIp, reason, blockDuration);

            await logEvent(req, "IP_AUTO_BLOCKED_DAILY", "blocked", req.site);

            // Lưu log daily block vào DB
            await logDailyBlockToDb(req, clientIp, reason);

            return res.status(403).json({
                status: "forbidden",
                message: `You have reached your daily limit. IP blocked for 24 hours.`
            });
        }

        // Kiểm tra Burst IP
        await burstLimiter.consume(clientIp);

        // Vượt qua tất cả kiểm tra -> Cho qua
        next();
    } catch (error_) {
        // Bị chặn bưởi Burst Limit
        console.warn("[WAF] Burst limit exceeded for", clientIp, error_.message || error_);
        await logEvent(req, "RATE LIMIT BURST EXCEEDED", "blocked", req.site);
        return res.status(429).json({
            status: "blocked",
            message: "You are sending messages too fast. Please wait a few minutes."
        });
    }
}

module.exports = rateLimitMiddleware;