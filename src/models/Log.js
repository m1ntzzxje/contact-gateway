// Mongoose Schema lưu vết lịch sử sự kiện bảo mật (Audit Logs).
const mongoose = require("mongoose");

const logSchema = new mongoose.Schema({
    timestamp: {
        type: Date,
        default: Date.now
    },
    ip: String,
    event: String,
    status: String,
    endpoint: String,
    userAgent: String,
    method: String,
    traceId: String,
    site: { type: String, default: "unknown" }
});

// Tự động xóa (TTL Index) logs sau 30 ngày.
logSchema.index({ timestamp: -1 }, { expires: "30d" }); 
logSchema.index({ ip: 1 });        // Index tìm kiếm IP.
logSchema.index({ traceId: 1 });   // Index theo Trace ID.
logSchema.index({ site: 1, status: 1 }); // Index thống kê theo Site/Status.

module.exports = mongoose.model("Log", logSchema);