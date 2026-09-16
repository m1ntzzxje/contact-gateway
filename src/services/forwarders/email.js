// Chuyển tiếp tin nhắn liên hệ qua Email.
const nodemailer = require('nodemailer');
const logger = require('../../utils/logger');

function escapeHtml(str) {
    return String(str || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#x27;')
        .replaceAll('/', '&#x2F;');
}

async function forwardViaEmail(destinationConfig, payload) {
    try {
        const { forwardEmail, smtpUser, smtpPass } = destinationConfig;

        if (!forwardEmail || !smtpUser || !smtpPass) {
            throw new Error('Email forwarding configuration missing');
        }

        const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: {
                user: smtpUser,
                pass: smtpPass
            }
        });

        const htmlTemplate = `
            <h2>New Contact Gateway Message</h2>
            <p><strong>Site:</strong> ${escapeHtml(payload.site)}</p>
            <p><strong>Sender Name:</strong> ${escapeHtml(payload.senderName || payload.name)}</p>
            <p><strong>Sender Email:</strong> ${escapeHtml(payload.senderEmail || payload.email)}</p>
            <h3>Message:</h3>
            <p>${escapeHtml(payload.content || payload.message)}</p>
        `;

        const mailOptions = {
            from: smtpUser,
            to: forwardEmail,
            subject: `New Message from ${payload.site}`,
            html: htmlTemplate
        };

        await transporter.sendMail(mailOptions);
        logger.info(`[Email Forwarder] Successfully forwarded message to ${forwardEmail}`);
        return true;
    } catch (error) {
        logger.error(`[Email Forwarder] Failed to forward message: ${error.message}`);
        return false;
    }
}

module.exports = forwardViaEmail;
