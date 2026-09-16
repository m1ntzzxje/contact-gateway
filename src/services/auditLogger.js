// Dịch vụ ghi nhật ký audit log và gửi cảnh báo.
const Log = require("../models/Log");
const sendTelegramMessage = require("../utils/telegram");
const logger = require("../utils/logger");

// Ghi nhận sự kiện bảo mật (audit log)
async function logEvent(req, event, status, site) {
    try {
        const logData = {
            ip: req.headers["x-test-ip"] || req.ip,
            event,
            status,
            endpoint: req.originalUrl,
            userAgent: req.headers["user-agent"],
            method: req.method,
            traceId: req.traceId,
            site: site || req.site || "unknown"
        };

        // Bỏ IPv6 prefix
        if (logData.ip?.includes("::ffff:")) {
            logData.ip = logData.ip.replace("::ffff:", "");
        }

        // Lưu DB
        const createdLog = await Log.create(logData);

        // Phát sự kiện mới qua WebSocket
        try {
            const { emitNewLog } = require("../utils/socket");
            emitNewLog(createdLog);
        } catch (socketErr) {
            console.error("Socket emit failed in auditLogger:", socketErr.message);
        }

        // Gửi cảnh báo Telegram nếu bị chặn
        if (status === "blocked") {
            sendTelegramMessage(logData, true);
        }
    } catch (err) {
        logger.error(`[AuditLogger Error]: ${err.message}`);
    }
}

module.exports = logEvent;
