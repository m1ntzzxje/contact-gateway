// Mongoose Schema đại diện cho các website khách hàng.
const mongoose = require("mongoose");

const siteSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    apiKey: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("Site", siteSchema);
