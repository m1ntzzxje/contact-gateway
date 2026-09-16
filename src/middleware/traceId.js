// Middleware khởi tạo Trace ID duy nhất.
const crypto = require('node:crypto');

function traceIdMiddleware(req, res, next) {
    // Tạo mã traceId 8 ký tự
    req.traceId = crypto.randomBytes(4).toString('hex');
    req.riskScore = 0;
    req.riskReasons = [];
    next();
}

module.exports = traceIdMiddleware;
