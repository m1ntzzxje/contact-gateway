// Chuyển tiếp tin nhắn liên hệ qua Webhook URL.
const axios = require('axios');
const logger = require('../../utils/logger');

async function forwardViaWebhook(destinationConfig, payload) {
    try {
        const url = destinationConfig.webhookUrl;
        if (!url) {
            throw new Error('Webhook URL not configured');
        }
        await axios.post(url, payload);
        logger.info(`[Webhook Forwarder] Successfully forwarded payload to ${url}`);
        return true;
    } catch (error) {
        logger.error(`[Webhook Forwarder] Failed to forward payload: ${error.message}`);
        return false;
    }
}

module.exports = forwardViaWebhook;
