// Tiện ích tạo và giải mã Signature Honeypot Token.
const crypto = require("node:crypto");
const { HONEYPOT_SECRET: SECRET } = require("../config/secrets");

// Danh sách các field mồi.
const POTENTIAL_FIELDS = [
    "middle_name",
    "nickname",
    "company_name",
    "fax_number",
    "telephone",
    "birth_year",
    "zip_code",
    "address_alt"
];

// Tạo token honeypot chứa timestamp và danh sách field mồi.
function generateHoneypotToken() {
    const timestamp = Math.floor(Date.now() / 1000);

    // Chọn ngẫu nhiên 2-3 field.
    const shuffled = [...POTENTIAL_FIELDS].sort(() => 0.5 - Math.random());
    const selectedFields = shuffled.slice(0, Math.random() < 0.5 ? 2 : 3);

    const fieldsStr = selectedFields.join(",");
    const payload = `${timestamp}|${fieldsStr}`;

    // Ký tên payload.
    const signature = crypto.createHmac("sha256", SECRET).update(payload).digest("hex");

    // Định dạng: payload.signature
    const token = `${Buffer.from(payload).toString("base64")}.${signature}`;

    return {
        token,
        fields: selectedFields
    };
}

// Xác thực signature token honeypot.
function verifyHoneypotToken(token) {
    if (!token?.includes(".")) return null;

    const [payloadBase64, signature] = token.split(".");
    const payload = Buffer.from(payloadBase64, "base64").toString("utf8");

    // Kiểm tra chữ ký.
    const expectedSignature = crypto.createHmac("sha256", SECRET).update(payload).digest("hex");
    if (signature !== expectedSignature) {
        return null;
    }

    const [timestampStr, fieldsStr] = payload.split("|");
    const timestamp = Number.parseInt(timestampStr, 10);
    const fields = fieldsStr ? fieldsStr.split(",") : [];

    return {
        timestamp,
        fields
    };
}

module.exports = {
    generateHoneypotToken,
    verifyHoneypotToken
};
