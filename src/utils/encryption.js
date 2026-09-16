// Tiện ích mã hóa/giải mã AES-256-GCM bảo vệ PII.
const crypto = require("node:crypto");

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;      // 96-bit IV chuẩn cho GCM
const TAG_LENGTH = 16;     // 128-bit Authentication Tag

// Lấy Encryption Key từ env hoặc tự sinh ngẫu nhiên.
function getEncryptionKey() {
    const keyHex = process.env.DB_ENCRYPTION_KEY;
    if (keyHex?.length === 64) {
        return Buffer.from(keyHex, "hex");
    }
    // Chỉ dùng ngẫu nhiên khi phát triển.
    if (!globalThis._warnedEncryptionKey) {
        console.warn("[Encryption] WARNING: DB_ENCRYPTION_KEY chưa được cấu hình trong .env. Đang dùng key ngẫu nhiên — DỮ LIỆU SẼ KHÔNG THỂ GIẢI MÃ SAU KHI RESTART!");
        globalThis._warnedEncryptionKey = true;
    }
    if (!globalThis._randomEncryptionKey) {
        globalThis._randomEncryptionKey = crypto.randomBytes(32);
    }
    return globalThis._randomEncryptionKey;
}

// Mã hóa plaintext sang dạng "ivHex:authTagHex:ciphertextHex".
function encrypt(text) {
    if (!text || typeof text !== "string") return text;
    const key = getEncryptionKey();
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    
    let encrypted = cipher.update(text, "utf8", "hex");
    encrypted += cipher.final("hex");
    const authTag = cipher.getAuthTag().toString("hex");
    
    return `${iv.toString("hex")}:${authTag}:${encrypted}`;
}

// Giải mã chuỗi.
function decrypt(ciphertext) {
    if (!ciphertext || typeof ciphertext !== "string") return ciphertext;
    // Check định dạng mã hóa.
    if ((ciphertext.match(/:/g) || []).length < 2) return ciphertext;
    
    try {
        const key = getEncryptionKey();
        const [ivHex, authTagHex, encryptedHex] = ciphertext.split(":");
        
        const iv = Buffer.from(ivHex, "hex");
        const authTag = Buffer.from(authTagHex, "hex");
        
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
        decipher.setAuthTag(authTag);
        
        let decrypted = decipher.update(encryptedHex, "hex", "utf8");
        decrypted += decipher.final("utf8");
        
        return decrypted;
    } catch (err) {
        // Lỗi giải mã -> Trả về placeholder.
        console.warn("[Encryption] Decryption failed:", err.message);
        return "[Protected: Decryption Failed]";
    }
}

module.exports = { encrypt, decrypt };
