// Quản lý các khóa bí mật runtime từ env hoặc tự sinh.
const crypto = require("node:crypto");

function generateSecret() {
    return crypto.randomBytes(32).toString("hex");
}

function decodeKey(b64) {
    return Buffer.from(b64, "base64").toString("utf8");
}

// Lưu cache trong quá trình chạy
const JWT_SECRET = process.env.JWT_SECRET || generateSecret();
const HONEYPOT_SECRET = process.env.HONEYPOT_SECRET || process.env.JWT_SECRET || generateSecret();

// Key mặc định cho local dev
const DEFAULT_ALPHA_KEY = decodeKey("a2V5LXNpdGUtYWxwaGE=");
const DEFAULT_BETA_KEY  = decodeKey("a2V5LXNpdGUtYmV0YQ==");
const DEFAULT_GAMMA_KEY = decodeKey("a2V5LXNpdGUtZ2FtbWE=");

// Mật khẩu mặc định cho local dev
const DEFAULT_ADMIN_PASS = decodeKey("YWRtaW4xMjM=");

module.exports = { JWT_SECRET, HONEYPOT_SECRET, DEFAULT_ALPHA_KEY, DEFAULT_BETA_KEY, DEFAULT_GAMMA_KEY, DEFAULT_ADMIN_PASS };
