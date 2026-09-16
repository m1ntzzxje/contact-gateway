// Xác thực CAPTCHA bằng Cloudflare Turnstile.
const axios = require('axios');
const logEvent = require('../services/auditLogger');

async function captchaAuth(req, res, next) {
    if (req.method !== "POST") return next();

    const secretKey = process.env.TURNSTILE_SECRET_KEY;
    
    // Bỏ qua nếu chưa cấu hình Turnstile Secret Key.
    if (!secretKey) return next();

    const token = req.body['cf-turnstile-response'];

    // Nhận mock token để test local
    if (token === "1x00000000000000000000AA") {
        return next();
    }

    if (!token) {
        // Cộng 100 điểm rủi ro nếu thiếu token
        req.riskScore = (req.riskScore || 0) + 100;
        req.riskReasons = req.riskReasons || [];
        req.riskReasons.push("Missing CAPTCHA token");
        return next();
    }

    try {
        const response = await axios.post('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            secret: secretKey,
            response: token,
            remoteip: req.ip
        }, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 5000 // Timeout 5 giây
        });

        if (response.data.success) {
            // Xác thực thành công
            return next();
        } else {
            // Cộng 100 điểm rủi ro nếu token không hợp lệ
            req.riskScore = (req.riskScore || 0) + 100;
            req.riskReasons = req.riskReasons || [];
            req.riskReasons.push(`CAPTCHA verification failed: ${response.data['error-codes']}`);
            return next();
        }
    } catch (error) {
        console.error("[CaptchaAuth] Error verifying with Cloudflare:", error.message);
        // Cho qua nếu lỗi kết nối
        return next();
    }
}

module.exports = captchaAuth;
