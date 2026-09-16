// Chuyển tiếp tin nhắn liên hệ qua Telegram.
const axios = require('axios');
const logger = require('../../utils/logger');

function escapeHtml(text) {
    if (!text) return "";
    return String(text)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}

async function forwardViaTelegram(destinationConfig, payload) {
    try {
        const chatId = destinationConfig.chatId;
        const token = process.env.TELEGRAM_BOT_TOKEN;

        if (!chatId || !token) {
            throw new Error('Telegram forwarding configuration missing');
        }

        const { site, senderName, senderEmail, content, name, email, message, traceId } = payload;
        
        const text = `📩 <b>New Contact from ${escapeHtml(site)}</b>
            ──────────────────
            🔖 <b>Trace ID:</b> <code>${escapeHtml(traceId)}</code>
            👤 <b>Sender:</b> ${escapeHtml(senderName || name)}
            ✉️ <b>Email:</b> ${escapeHtml(senderEmail || email)}
            💬 <b>Message:</b>
            <i>${escapeHtml(content || message)}</i>
            ──────────────────
            ✅ <i>Status: Verified & Forwarded</i>`;

        const url = `https://api.telegram.org/bot${token}/sendMessage`;

        await axios.post(url, {
            chat_id: chatId,
            text: text,
            parse_mode: "HTML"
        });

        logger.info(`[Telegram Forwarder] Successfully forwarded message to chat ${chatId}`);
        return true;
    } catch (error) {
        const errorDetail = error.response ? JSON.stringify(error.response.data) : error.message;
        logger.error(`[Telegram Forwarder] Failed to forward message: ${errorDetail}`);
        return false;
    }
}

module.exports = forwardViaTelegram;
