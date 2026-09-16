// Mongoose Schema đại diện cho tài khoản quản trị Admin & Operator.
const mongoose = require("mongoose");

// Schema Admin hỗ trợ phân quyền Multi-Tenancy.
const adminSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    password: {
        type: String,
        required: true
    },
    // Phân quyền Multi-Tenancy
    role: {
        type: String,
        enum: ["superadmin", "siteadmin"],
        default: "superadmin" // Mặc định là superadmin
    },
    assignedSites: {
        type: [String], // Các site được phân quyền (role siteadmin)
        default: []
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("Admin", adminSchema);
