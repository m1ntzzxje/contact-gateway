// Mongoose Schema lưu danh sách đen IP bị chặn.
const mongoose = require("mongoose");

const BlacklistSchema = new mongoose.Schema({
    ip: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    reason: {
        type: String,
        default: "Suspicious activity"
    },
    blockedAt: {
        type: Date,
        default: Date.now
    },
    expiresAt: {
        type: Date,
        required: true,
        index: { expires: 0 } // Tự động xoá record khi đến hạn.
    }
});

module.exports = mongoose.model("Blacklist", BlacklistSchema);
