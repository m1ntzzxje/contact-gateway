// Honeypot chặn các IP truy cập đường dẫn nhạy cảm.
const { blockIp } = require("../utils/firewallUtils");
const logger = require("../utils/logger");
const logEvent = require("../services/auditLogger");

const decoyPaths = new Set([
    '/.env',
    '/wp-admin',
    '/admin',
    '/backup.zip',
    '/credentials.json',
    '/config.php',
    '/phpinfo.php'
]);

// Chặn IP ngay lập tức nếu truy cập decoy check
async function decoyCheck(req, res, next) {
    const path = req.path;

    if (decoyPaths.has(path)) {
        let clientIp = req.headers["x-test-ip"] || req.ip;
        if (clientIp.includes("::ffff:")) clientIp = clientIp.replace("::ffff:", "");

        logger.warn(`[Honeypot Endpoint] IP ${clientIp} triggered decoy path: ${path}`);

        // Log sự kiện bảo mật
        await logEvent(req, "HONEYPOT_TRIGGER", "blocked", "SYSTEM");

        // Khóa IP trong 15 phút
        await blockIp(clientIp, "Bot scanning for vulnerabilities", 15);

        return res.status(403).json({
            status: "blocked",
            message: "Action restricted. Suspicious activity detected."
        });
    }
    next();
}

module.exports = decoyCheck;
