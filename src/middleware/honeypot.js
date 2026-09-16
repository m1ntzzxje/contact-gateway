// Middleware phát hiện bot bằng trường ẩn (Honeypot & Legacy).
const logEvent = require("../services/auditLogger");
const logger = require("../utils/logger");
const { verifyHoneypotToken } = require("../utils/honeypotUtils");

function addRiskScore(req, reason, score) {
    req.riskScore = (req.riskScore || 0) + score;
    req.riskReasons = req.riskReasons || [];
    req.riskReasons.push(reason);
}

function checkTokenHoneypot(req, token, now) {
    const verified = verifyHoneypotToken(token);
    if (verified) {
        const { timestamp, fields } = verified;
        // Kiểm tra tốc độ gửi form
        const diff = now - timestamp;
        if (diff < 3) {
            addRiskScore(req, "Bot detected via velocity check (too fast)", 100);
        }

        // Kiểm tra các field động
        for (const field of fields) {
            const val = String(req.body[field] ?? '');
            if (val.trim() !== '') {
                addRiskScore(req, `Bot detected via dynamic hidden field: ${field}`, 100);
            }
        }
    } else {
        addRiskScore(req, "Invalid honeypot token", 100);
    }
}

function checkLegacyHoneypot(req, now) {
    const { phone, website, fax, _load_time } = req.body;

    const pStr = String(phone ?? '');
    const wStr = String(website ?? '');
    const fStr = String(fax ?? '');

    // Kiểm tra field ẩn cố định
    if (
        pStr.trim() !== '' ||
        wStr.trim() !== '' ||
        fStr.trim() !== ''
    ) {
        addRiskScore(req, 'Bot detected via hidden fields', 100);
    }

    // Kiểm tra tốc độ gửi form
    const loadTimeParsed = Number.parseInt(_load_time, 10);
    const diff = now - loadTimeParsed;
    if (Number.isNaN(loadTimeParsed) || diff < 3) {
        addRiskScore(req, "Bot detected via velocity check (too fast)", 100);
    }
}

async function honeypotCheck(req, res, next) {
    // Chỉ check POST request
    if (req.method !== "POST") {
        return next();
    }

    try {
        const { _honeypot_token } = req.body;
        const now = Math.floor(Date.now() / 1000);

        // Xác thực Honeypot động
        if (_honeypot_token) {
            checkTokenHoneypot(req, _honeypot_token, now);
            logger.debug(`Honeypot Check (Token) completed. Score: ${req.riskScore}`);
            return next();
        }

        // Honeypot tĩnh (Legacy)
        logger.debug(`Honeypot Check (Legacy) - Server Time: ${now}, Client Time: ${_honeypot_token ? undefined : req.body._load_time}`);
        checkLegacyHoneypot(req, now);

        next();

    } catch (err) {
        logger.error(`Honeypot error: ${err.message}`);
        next(err);
    }
}

module.exports = honeypotCheck;