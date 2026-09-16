// API tiếp nhận tin nhắn từ Client.
const express = require("express");
const router = express.Router();
const Message = require("../models/Message");
const logEvent = require("../services/auditLogger");
const { forwardMessage } = require("../services/router");
const logger = require("../utils/logger");
const xss = require("xss");
const { generateHoneypotToken } = require("../utils/honeypotUtils");

// GET /api/contact/setup
router.get("/setup", (req, res) => {
    const setup = generateHoneypotToken();
    res.json(setup);
});

// POST /api/contact
router.post("/", async (req, res) => {
    const { name, email, message, _client_fingerprint } = req.body;

    const clientIp = xss(req.headers["x-test-ip"] || req.ip);

    // Lưu nội dung tin nhắn vào MongoDB
    const newMessage = await Message.create({
        site: req.site,
        senderName: name,
        senderEmail: email,
        content: message,
        ip: clientIp,
        fingerprint: _client_fingerprint || "unknown"
    });

    // Phát tín hiệu WebSocket cho admin UI
    try {
        const { emitNewMessage } = require("../utils/socket");
        emitNewMessage(newMessage);
    } catch (socketErr) {
        console.error("Lỗi emit WebSocket:", socketErr.message);
    }

    // Chuyển tiếp tin nhắn chạy ngầm
    forwardMessage(req.site, {
        site: req.site,
        senderName: xss(name),
        senderEmail: xss(email),
        content: xss(message),
        traceId: req.traceId,
        ip: clientIp
    });

    // Log sự kiện bảo mật (chỉ metadata)
    await logEvent(req, "MESSAGE_RECEIVED", "allowed", req.site);

    logger.info(`[${req.traceId}] [${req.site}] New message from ${name} <${email}>`);

    res.json({
        status: "success",
        message: "Message received"
    });
});

module.exports = router;