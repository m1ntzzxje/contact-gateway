// Cấu hình kết nối Redis Client.
const Redis = require("ioredis");
const logger = require("../utils/logger");

let redisClient = null;

if (process.env.REDIS_URI) {
    redisClient = new Redis(process.env.REDIS_URI, {
        retryStrategy(times) {
            // Kết nối lại vô hạn tối đa 5 giây
            const delay = Math.min(times * 100, 5000);
            
            // Định kỳ log cảnh báo mỗi 10 lần thử
            if (times % 10 === 1) {
                logger.warn(`[Redis] Server đang ngắt kết nối. Đang thử kết nối lại lần #${times} sau ${delay}ms... (Hệ thống tự động chuyển sang chế độ dự phòng an toàn)`);
            }
            return delay;
        },
        maxRetriesPerRequest: 1
    });

    redisClient.on("connect", () => {
        logger.info("Redis connected successfully");
    });

    redisClient.on("error", (err) => {
        logger.error(`Redis connection error: ${err.message}`);
    });
}

module.exports = redisClient;
