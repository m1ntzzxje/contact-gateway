// Định tuyến chuyển tiếp tin nhắn dựa trên cấu hình site.
const destinations = require('../config/destinations');
const forwardViaWebhook = require('./forwarders/webhook');
const forwardViaEmail = require('./forwarders/email');
const forwardViaTelegram = require('./forwarders/telegram');
const logger = require('../utils/logger');

async function forwardMessage(siteName, payload) {
    try {
        const siteKey = siteName.toLowerCase().replace('site', '');
        const config = destinations[siteKey];

        if (!config) {
            logger.warn(`[Router] No routing configuration found for site: ${siteName}`);
            return false;
        }

        logger.info(`[Router] Routing message for ${siteName} via ${config.type}`);

        switch (config.type) {
            case 'webhook':
                return await forwardViaWebhook(config, payload);
            case 'email':
                return await forwardViaEmail(config, payload);
            case 'telegram':
                return await forwardViaTelegram(config, payload);
            default:
                logger.warn(`[Router] Unsupported route type ${config.type} for site ${siteName}`);
                return false;
        }
    } catch (error) {
        logger.error(`[Router] Error routing message: ${error.message}`);
        return false;
    }
}

module.exports = { forwardMessage };
