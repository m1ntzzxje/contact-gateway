// Tiện ích đẩy tin nhắn và gom cụm sự kiện cảnh báo qua Telegram.
const axios = require("axios");
const logger = require("../utils/logger");

// Escape HTML.
function escapeHtml(text) {
    if (!text) return "";
    return String(text)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}

// Hàng đợi lưu trữ cảnh báo (Batching).
let alertQueue = [];
let batchIntervalId = null;

// Gửi gom cụm báo cáo.
async function flushAlertQueue() {
    if (alertQueue.length === 0) return;

    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) {
        alertQueue = []; // Clear nếu chưa cấu hình
        return;
    }

    const currentBatch = [...alertQueue];
    alertQueue = []; // Clear queue ngay để nhận đợt mới

    // Định dạng tin nhắn tổng hợp.
    let text = `🚨🚨🚨 <b>SECURITY BREACH SUMMARY</b> 🚨🚨🚨\n`;
    text += `<i>Hệ thống phát hiện ${currentBatch.length} hành vi xâm nhập trong 10s qua:</i>\n`;
    text += `──────────────────\n`;

    // Hiển thị tối đa 5 vụ để phù hợp độ dài Telegram.
    const displayCount = Math.min(currentBatch.length, 5);
    for (let i = 0; i < displayCount; i++) {
        const { event, ip, site, traceId } = currentBatch[i];
        text += `${i + 1}. 🔴 <b>[${escapeHtml(event).toUpperCase()}]</b>\n`;
        text += `   • IP: <code>${escapeHtml(ip)}</code> | Site: <b>${escapeHtml(site).toUpperCase()}</b>\n`;
        text += `   • Trace ID: <code>${escapeHtml(traceId)}</code>\n\n`;
    }

    if (currentBatch.length > 5) {
        text += `...và <b>${currentBatch.length - 5}</b> vụ tấn công khác đã bị chặn đứng.\n`;
    }
    
    text += `──────────────────\n`;
    text += `🚫 <b>Tổng số chặn đứng:</b> <code>${currentBatch.length}</code>\n`;
    text += `🕒 <i>Thời gian báo cáo: ${new Date().toLocaleTimeString('vi-VN')}</i>`;

    const url = `https://api.telegram.org/bot${token}/sendMessage`;

    try {
        await axios.post(url, {
            chat_id: chatId,
            text: text,
            parse_mode: "HTML"
        }, {
            timeout: 5000 // Thêm timeout tránh treo request gửi telegram
        });
    } catch (error) {
        const errorDetail = error.response ? JSON.stringify(error.response.data) : error.message;
        logger.error(`[Telegram Batch Alert] Send error: ${errorDetail}`);
    }
}

// Check hàng đợi mỗi 10 giây.
function startAlertScheduler() {
    if (!batchIntervalId) {
        batchIntervalId = setInterval(flushAlertQueue, 10000);
        // Hỗ trợ chạy ngầm.
        if (batchIntervalId.unref) {
            batchIntervalId.unref();
        }
    }
}

async function sendTelegramMessage(messageData, isAlert = false) {
    // Nếu là cảnh báo bảo mật, đưa vào hàng đợi.
    if (isAlert) {
        alertQueue.push(messageData);
        startAlertScheduler(); // Kích hoạt bộ đếm thời gian nếu chưa chạy
        return;
    }

    // Format tin nhắn thông thường (gửi ngay).
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) return;

    const { site, senderName, senderEmail, content, traceId } = messageData;
    let text = `📩 <b>New Contact from ${escapeHtml(site)}</b>
──────────────────
🔖 <b>Trace ID:</b> <code>${escapeHtml(traceId)}</code>
👤 <b>Sender:</b> ${escapeHtml(senderName)}
✉️ <b>Email:</b> ${escapeHtml(senderEmail)}
💬 <b>Message:</b>
<i>${escapeHtml(content)}</i>
──────────────────
`;

    if (messageData.riskScore) {
        text += `⚠️ <b>Risk Score:</b> <code>${messageData.riskScore}</code>\n`;
    }
    
    text += `✅ <i>Status: Verified & Logged</i>`;

    const url = `https://api.telegram.org/bot${token}/sendMessage`;

    try {
        await axios.post(url, {
            chat_id: chatId,
            text: text,
            parse_mode: "HTML"
        }, {
            timeout: 5000
        });
    } catch (error) {
        const errorDetail = error.response ? JSON.stringify(error.response.data) : error.message;
        logger.error(`[Telegram Contact] Send error: ${errorDetail}`);
    }
}

module.exports = sendTelegramMessage;
