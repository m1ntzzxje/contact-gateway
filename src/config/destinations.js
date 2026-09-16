// Cấu hình phân phối tin nhắn đầu ra cho từng site.
const dotenv = require('dotenv');
dotenv.config();

module.exports = {
    alpha: {
        type: process.env.ALPHA_ROUTE_TYPE || 'webhook',
        webhookUrl: process.env.ALPHA_WEBHOOK_URL
    },
    beta: {
        type: process.env.BETA_ROUTE_TYPE || 'email',
        forwardEmail: process.env.BETA_FORWARD_EMAIL,
        smtpUser: process.env.SMTP_USER,
        smtpPass: process.env.SMTP_PASS
    },
    gamma: {
        type: process.env.GAMMA_ROUTE_TYPE || 'telegram',
        chatId: process.env.GAMMA_CHAT_ID
    }
};
