// Middleware xác thực Admin bằng JWT token.
const jwt = require("jsonwebtoken");
const redisClient = require("../config/redis");
const { JWT_SECRET } = require("../config/secrets");

async function checkBlacklist(token) {
    if (redisClient?.status === "ready") {
        const isBlacklisted = await redisClient.get(`blacklist_token:${token}`);
        if (isBlacklisted) return true;
    }
    return false;
}

// Middleware JWT Auth
async function jwtAuth(req, res, next) {
    // Lấy token từ Cookie hoặc Header
    const token = req.cookies?.admin_token ||
        (req.headers.authorization?.startsWith("Bearer ")
            ? req.headers.authorization.slice(7)
            : null);

    if (!token) {
        // Redirect nếu là trang .html, ngược lại trả về JSON
        if (req.originalUrl.endsWith(".html") || req.originalUrl === "/") {
            return res.redirect("/login.html");
        }
        return res.status(401).json({ status: "error", message: "Authentication required" });
    }

    try {
        // Kiểm tra blacklist trên Redis
        let isBlacklisted = false;
        try {
            isBlacklisted = await checkBlacklist(token);
        } catch (redisErr) {
            console.error("Lỗi khi kiểm tra Blacklist Token trên Redis:", redisErr.message);
            // Fail-open: Bỏ qua nếu lỗi Redis
        }

        if (isBlacklisted) {
            // Xóa cookie & reject nếu token bị hủy
            if (req.originalUrl.endsWith(".html") || req.originalUrl === "/") {
                res.clearCookie("admin_token");
                return res.redirect("/login.html");
            }
            return res.status(401).json({ status: "error", message: "Token has been revoked (logged out)" });
        }

        const payload = jwt.verify(token, JWT_SECRET);
        req.admin = payload; // Lưu payload vào request
        next();
    } catch (err) {
        console.warn("JWT authentication check failed:", err.message);
        if (req.originalUrl.endsWith(".html") || req.originalUrl === "/") {
            res.clearCookie("admin_token");
            return res.redirect("/login.html");
        }
        return res.status(401).json({ status: "error", message: "Invalid or expired token" });
    }
}

module.exports = jwtAuth;

