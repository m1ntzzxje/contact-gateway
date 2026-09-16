// Middleware phân tích điểm rủi ro và khóa IP nếu vượt ngưỡng.
const { blockIp } = require("../utils/firewallUtils");
const logEvent = require("../services/auditLogger");
const Message = require("../models/Message");

async function riskCheck(req, res, next) {
    if (req.method !== "POST") {
        return next();
    }

    if (req.riskScore >= 100) {
        const reason = `High Risk Score: ${req.riskScore}. Reasons: ${req.riskReasons.join(', ')}`;
        
        let clientIp = req.headers["x-test-ip"] || req.ip;
        if (clientIp.includes("::ffff:")) clientIp = clientIp.replace("::ffff:", "");

        await logEvent(req, "BOT DETECTED (RISK SCORE)", "blocked", req.site);
        
        // Lưu log tin nhắn bị chặn vào DB
        try {
            const { name, email, message, _client_fingerprint } = req.body || {};
            await Message.create({
                site:        req.site || "unknown",
                senderName:  name || "System Alert Block",
                senderEmail: email || "blocked@threat.intel",
                content:     message || `Automated session terminated. Reasons: ${req.riskReasons.join(', ')}`,
                ip:          clientIp,
                fingerprint: _client_fingerprint || "unknown",
                status:      "blocked",
                isRead:      true, // Đánh dấu đã đọc
                blockReason: reason
            });
            
            try {
                const { emitNewMessage } = require("../utils/socket");
                emitNewMessage({ site: req.site || "unknown" });
            } catch (sockErr) {
                console.error("Socket emit failed in riskCheck:", sockErr.message);
            }
        } catch (dbErr) {
            console.error("Error creating blocked message audit record:", dbErr.message);
        }

        // Khóa IP trong 15 phút
        await blockIp(clientIp, reason, 15);

        return res.status(403).json({
            status: "blocked",
            message: "Action restricted. Your activity matches bot-like patterns."
        });
    }

    next();
}

module.exports = riskCheck;
