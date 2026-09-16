// Mongoose Schema lưu tin nhắn liên hệ, mã hóa AES-256-GCM các trường PII.
const mongoose = require("mongoose");
const { encrypt, decrypt } = require("../utils/encryption");

// Message Schema với mã hóa PII tự động.
const messageSchema = new mongoose.Schema({
    site: {
        type: String,
        required: true,
        default: "unknown"
    },
    // PII Fields (tự động mã hóa/giải mã)
    senderName: {
        type: String,
        required: true,
        trim: true,
        set: encrypt,
        get: decrypt
    },
    senderEmail: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        set: encrypt,
        get: decrypt
    },
    content: {
        type: String,
        required: true,
        trim: true,
        set: encrypt,
        get: decrypt
    },
    ip: {
        type: String,
        default: ""
    },
    // Browser Fingerprint
    fingerprint: {
        type: String,
        default: "unknown",
        index: true // Index vân tay
    },
    isRead: {
        type: Boolean,
        default: false
    },
    status: {
        type: String,
        enum: ["allowed", "blocked"],
        default: "allowed",
        index: true
    },
    blockReason: {
        type: String,
        default: ""
    },
    timestamp: {
        type: Date,
        default: Date.now
    }
}, {
    // Bật getters khi xuất JSON/Object để giải mã
    toJSON: { getters: true, virtuals: true },
    toObject: { getters: true, virtuals: true }
});

// Chỉ mục hỗ trợ sắp xếp và phân trang
messageSchema.index({ timestamp: -1 });
messageSchema.index({ isRead: 1 });
messageSchema.index({ site: 1 });

module.exports = mongoose.model("Message", messageSchema);
