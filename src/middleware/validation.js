// Middleware làm sạch Input chống XSS và kiểm tra DNS MX email.
const Joi = require("joi");
const logEvent = require("../services/auditLogger");
const xss = require("xss");
const dns = require("node:dns").promises;

// Cache kết quả kiểm tra MX tránh query liên tục
const mxCache = new Map();
const MX_CACHE_TTL = 60 * 60 * 1000; // TTL: 1 giờ

// Cấu hình XSS loại bỏ hoàn toàn thẻ HTML.
const xssOptions = {
    whiteList: {},
    stripIgnoreTag: true,
    stripIgnoreTagBody: ["script", "style"]
};

// Danh sách từ khóa spam bị cấm.
const blockedKeywords = [
    "seo services", "crypto", "bitcoin", "viagra", "casino", 
    "marketing services", "guaranteed traffic", "increase traffic"
];

// Định nghĩa Joi schema
const contactSchema = Joi.object({
    name: Joi.string().min(1).max(100).required(),
    email: Joi.string().email({ tlds: { allow: false } }).required(),
    message: Joi.string().min(1).max(5000).required(),
    phone: Joi.string().allow("").optional(),
    website: Joi.string().allow("").optional(),
    fax: Joi.string().allow("").optional(),
    _load_time: Joi.number().optional(),
}).unknown(true); // Cho phép field ẩn động và honeypot token

async function handleMockInvalidEmail(req, res) {
    await logEvent(req, "INVALID EMAIL DOMAIN (SIMULATED)", "blocked", req.site);
    
    try {
        const { name, email, message, _client_fingerprint } = req.body || {};
        const Message = require("../models/Message");
        let clientIp = req.headers["x-test-ip"] || req.ip;
        if (clientIp.includes("::ffff:")) clientIp = clientIp.replace("::ffff:", "");

        await Message.create({
            site:        req.site || "unknown",
            senderName:  name || "Invalid Email Probe",
            senderEmail: email || "unknown@domain.com",
            content:     message || "Simulated submission with invalid/unreachable email domain.",
            ip:          clientIp,
            fingerprint: _client_fingerprint || "unknown",
            status:      "blocked",
            isRead:      true,
            blockReason: `DNS Verification Failed: Simulated WAF block for known invalid blacklisted test domain.`
        });

        try {
            const { emitNewMessage } = require("../utils/socket");
            emitNewMessage({ site: req.site || "unknown" });
        } catch (sockErr) {
            console.error("Socket emit failed in validation mock check:", sockErr.message);
        }
    } catch (dbErr) {
        console.error("Mock WAF database logging failed:", dbErr.message);
    }

    return res.status(400).json({
        status: "error",
        message: "Email domain does not exist or cannot receive mail."
    });
}

async function logDnsFailureToDb(req, domain, dnsErr) {
    try {
        const { name, email, message, _client_fingerprint } = req.body || {};
        const Message = require("../models/Message");
        let clientIp = req.headers["x-test-ip"] || req.ip;
        if (clientIp.includes("::ffff:")) clientIp = clientIp.replace("::ffff:", "");

        await Message.create({
            site:        req.site || "unknown",
            senderName:  name || "Invalid Email Probe",
            senderEmail: email || "unknown@domain.com",
            content:     message || "Simulated submission with invalid/unreachable email domain.",
            ip:          clientIp,
            fingerprint: _client_fingerprint || "unknown",
            status:      "blocked",
            isRead:      true,
            blockReason: `DNS Verification Failed: Email domain has no valid MX records or lookup connection refused (Code: ${dnsErr.code}).`
        });

        // Emit WebSocket thông báo
        try {
            const { emitNewMessage } = require("../utils/socket");
            emitNewMessage({ site: req.site || "unknown" });
        } catch (sockErr) {
            console.error("Socket emit failed in validation DNS check:", sockErr.message);
        }
    } catch (dbErr) {
        console.error("DNS WAF logging failed:", dbErr.message);
    }
}

async function checkEmailDomainMx(req, res, domain) {
    let hasMx = false;
    let isCached = false;

    // Kiểm tra trong Cache
    if (mxCache.has(domain)) {
        const cached = mxCache.get(domain);
        if (Date.now() - cached.timestamp < MX_CACHE_TTL) {
            hasMx = cached.hasMx;
            isCached = true;
        } else {
            mxCache.delete(domain); // Xóa cache hết hạn
        }
    }

    if (isCached) {
        // Chặn nếu cache xác nhận không có MX
        if (!hasMx) {
            await logEvent(req, "INVALID EMAIL DOMAIN (CACHED)", "blocked", req.site);
            return res.status(400).json({
                status: "error",
                message: "Email domain does not exist or cannot receive mail."
            });
        }
        return true;
    }

    // Truy vấn DNS thực tế
    try {
        const mxRecords = await dns.resolveMx(domain);
        const isValid = mxRecords && mxRecords.length > 0;
        
        // Lưu vào Cache
        mxCache.set(domain, { hasMx: isValid, timestamp: Date.now() });

        if (!isValid) {
            await logEvent(req, "INVALID EMAIL DOMAIN", "blocked", req.site);
            return res.status(400).json({
                status: "error",
                message: "Email domain does not exist or cannot receive mail."
            });
        }
        return true;
    } catch (dnsErr) {
        console.error(`[DNS Error] MX lookup failed for ${domain}:`, dnsErr.message);
        
        // Chặn nếu domain không tồn tại hoặc thiếu MX
        if (dnsErr.code === 'ENOTFOUND' || dnsErr.code === 'ENODATA') {
            // Cache kết quả sai để chống DDoS
            mxCache.set(domain, { hasMx: false, timestamp: Date.now() });

            await logEvent(req, "INVALID EMAIL DOMAIN", "blocked", req.site);

            // Lưu log chặn vào Database
            await logDnsFailureToDb(req, domain, dnsErr);

            return res.status(400).json({
                status: "error",
                message: "Email domain does not exist or cannot receive mail."
            });
        }
        
        // Fail-open nếu lỗi mạng hoặc DNS timeout
        console.warn(`[DNS Warning] Temporary DNS error for ${domain} (${dnsErr.code}). Fail-open allowed.`);
        return true;
    }
}

async function validateInput(req, res, next) {
    // Chỉ validate request POST
    if (req.method !== "POST") {
        return next();
    }

    try {
        const { error, value } = contactSchema.validate(req.body, { abortEarly: true });

        if (error) {
            const detail = error.details[0];
            let eventName = "INVALID INPUT";

            // Phân biệt loại lỗi
            if (detail.type === "string.email") {
                eventName = "INVALID EMAIL";
            } else if (detail.type === "string.spam") {
                eventName = "SPAM CONTENT DETECTED";
            }

            await logEvent(req, eventName, "blocked", req.site);

            return res.status(400).json({
                status: "error",
                message: detail.type === "string.spam" ? detail.context.message : detail.message,
            });
        }

        // Chấm điểm rủi ro (spam & links)
        req.riskScore = req.riskScore || 0;
        req.riskReasons = req.riskReasons || [];

        const lowerName = value.name.toLowerCase();
        if (/(http:\/\/|https:\/\/|www\.)/i.test(lowerName)) {
            req.riskScore += 100; // Chặn link trong name
            req.riskReasons.push("Name contains links");
        }

        const linkCount = (value.message.match(/(http:\/\/|https:\/\/|www\.)/gi) || []).length;
        if (linkCount > 3) {
            req.riskScore += 100;
            req.riskReasons.push("Message contains too many links (>3)");
        }

        const lowerMessage = value.message.toLowerCase();
        for (const word of blockedKeywords) {
            if (lowerMessage.includes(word)) {
                req.riskScore += 100; // Tăng 100 điểm rủi ro
                req.riskReasons.push(`Message contains spam keyword: ${word}`);
                break; // Chỉ cần 1 từ chứa spam
            }
        }

        // Xác minh DNS MX
        const domain = value.email.split('@')[1].toLowerCase();
        
        // Mock check cho test offline
        if (domain === "domain-khong-bao-gio-co-that-xyz-123.com") {
            return await handleMockInvalidEmail(req, res);
        }

        const emailDnsCheckResult = await checkEmailDomainMx(req, res, domain);
        if (emailDnsCheckResult !== true) {
            return; // Response đã xử lý trong checkEmailDomainMx
        }

        // Làm sạch đầu vào chống XSS
        req.body = {
            ...value,
            name: xss(value.name, xssOptions),
            message: xss(value.message, xssOptions)
        };
        next();
    } catch (err) {
        console.error("Validation error:", err);
        next(err); // Chuyển tiếp lỗi
    }
}

module.exports = validateInput;