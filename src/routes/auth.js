// API login/logout và quản lý token blacklist.
const express = require("express");
const jwt = require("jsonwebtoken");
const crypto = require("node:crypto");
const router = express.Router();
const Admin = require("../models/Admin");
const redisClient = require("../config/redis");
const { RateLimiterRedis, RateLimiterMemory } = require("rate-limiter-flexible");
const { JWT_SECRET } = require("../config/secrets");
const JWT_EXPIRES = "8h";

// Login Rate Limiter (5 lần/15 phút)
const loginLimiterMemory = new RateLimiterMemory({
    keyPrefix: "rl_login_fail",
    points: 5,
    duration: 900
});

let loginLimiterRedis = null;
if (redisClient) {
    loginLimiterRedis = new RateLimiterRedis({
        storeClient: redisClient,
        keyPrefix: "rl_login_fail",
        points: 5,
        duration: 900,
        insuranceLimiter: loginLimiterMemory
    });
}

// Xác thực mật khẩu PBKDF2
function verifyPassword(password, storedPassword) {
    if (!storedPassword?.includes(":")) return false;
    const [salt, hash] = storedPassword.split(":");
    const checkHash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
    return hash === checkHash;
}

async function checkIpLoginLimit(limiter, clientIp, res) {
    if (clientIp === "::1" || clientIp === "127.0.0.1" || clientIp === "localhost" || !limiter) {
        return false;
    }
    try {
        const ipStats = await limiter.get(clientIp);
        if (ipStats && ipStats.remainingPoints <= 0) {
            res.status(429).json({
                status: "error",
                message: "Quá nhiều lần thử đăng nhập thất bại. IP của bạn tạm thời bị khóa. Vui lòng quay lại sau 15 phút."
            });
            return true;
        }
    } catch (limiterErr) {
        console.error("Lỗi login check rate limit:", limiterErr.message);
    }
    return false;
}

async function consumeLoginAttempt(limiter, clientIp, res) {
    if (clientIp === "::1" || clientIp === "127.0.0.1" || clientIp === "localhost" || !limiter) {
        return false;
    }
    try {
        await limiter.consume(clientIp);
    } catch (error_) {
        console.error("Login attempt limit consumed error:", error_.message || error_);
        res.status(429).json({
            status: "error",
            message: "Tài khoản hoặc mật khẩu không đúng. IP của bạn hiện đã bị tạm khoá 15 phút do thử quá giới hạn."
        });
        return true;
    }
    return false;
}

// POST /auth/login
router.post("/login", async (req, res) => {
    let clientIp = req.headers["x-test-ip"] || req.ip;
    if (clientIp.includes("::ffff:")) clientIp = clientIp.replace("::ffff:", "");

    const limiter = (redisClient?.status === "ready") ? loginLimiterRedis : loginLimiterMemory;

    // Kiểm tra IP có bị khóa không
    const isIpBlocked = await checkIpLoginLimit(limiter, clientIp, res);
    if (isIpBlocked) return;

    try {
        const { username, password } = req.body;

        const admin = await Admin.findOne({ username });

        if (!admin || !verifyPassword(password, admin.password)) {
            // Tiêu hao điểm đăng nhập lỗi
            const isLimitReached = await consumeLoginAttempt(limiter, clientIp, res);
            if (isLimitReached) return;

            return res.status(401).json({
                status: "error",
                message: "Sai tên đăng nhập hoặc mật khẩu"
            });
        }

        const token = jwt.sign(
            {
                username: admin.username,
                role: admin.role || "superadmin",
                assignedSites: admin.assignedSites || []
            },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES }
        );

        // Ghi token vào HttpOnly cookie
        res.cookie("admin_token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            maxAge: 8 * 60 * 60 * 1000
        });

        res.json({ status: "success", message: "Đăng nhập thành công" });
    } catch (err) {
        console.error("Login route error:", err.message);
        res.status(500).json({ status: "error", message: "Internal server error" });
    }
});

// POST /auth/logout
router.post("/logout", async (req, res) => {
    try {
        const token = req.cookies?.admin_token ||
            (req.headers.authorization?.startsWith("Bearer ")
                ? req.headers.authorization.slice(7)
                : null);

        if (token) {
            try {
                // Xác thực JWT trước khi đưa vào blacklist
                const decoded = jwt.verify(token, JWT_SECRET);
                if (decoded?.exp) {
                    const timeLeft = decoded.exp - Math.floor(Date.now() / 1000);
                    // Blacklist token nếu chưa hết hạn
                    if (timeLeft > 0 && redisClient?.status === "ready") {
                        await redisClient.set(`blacklist_token:${token}`, "1", "EX", timeLeft);
                    }
                }
            } catch (err) {
                // Bỏ qua lỗi verify token khi logout
                console.debug("Skipping blacklist: token verification failed during logout: %s", err.message);
            }
        }
    } catch (err) {
        console.error("Logout blacklist error:", err.message);
        // Luôn xóa cookie khi logout
    }

    res.clearCookie("admin_token");
    res.json({ status: "success", message: "Đã đăng xuất" });
});

// GET /auth/verify
router.get("/verify", (req, res) => {
    const token = req.cookies?.admin_token;
    if (!token) return res.status(401).json({ status: "error", authenticated: false });

    try {
        const payload = jwt.verify(token, JWT_SECRET);
        res.json({
            status: "success",
            authenticated: true,
            user: payload.username,
            role: payload.role,
            assignedSites: payload.assignedSites || []
        });
    } catch {
        res.status(401).json({ status: "error", authenticated: false });
    }
});

module.exports = router;
