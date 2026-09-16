const mongoose = require("mongoose");
const redisClient = require("../src/config/redis");
const Blacklist = require("../src/models/Blacklist");

async function unblock() {
    try {
        await mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/contact_gateway");
        
        // 1. Tìm các IP đang bị chặn để thông báo cho người dùng
        const blockedEntries = await Blacklist.find({});
        if (blockedEntries.length > 0) {
            console.log("Danh sách các IP đang bị chặn trong DB:", blockedEntries.map(e => `${e.ip} (Lý do: ${e.reason})`));
        } else {
            console.log("Không tìm thấy IP nào bị chặn trong MongoDB.");
        }

        // 2. Xóa TẤT CẢ các IP bị chặn trong MongoDB
        const resDb = await Blacklist.deleteMany({});
        console.log(`Đã xóa thành công toàn bộ các mục chặn trong DB: ${resDb.deletedCount}`);

        // 3. Xóa các khóa liên quan trong Redis theo mẫu khóa (Pattern)
        if (redisClient) {
            await new Promise((resolve) => {
                if (redisClient.status === "ready") return resolve();
                redisClient.on("ready", resolve);
                setTimeout(resolve, 2000);
            });
            
            if (redisClient.status === "ready") {
                const blacklistKeys = await redisClient.keys("blacklist:*");
                const rateLimitKeys = await redisClient.keys("rl_*");
                const allKeys = [...blacklistKeys, ...rateLimitKeys];
                
                if (allKeys.length > 0) {
                    await redisClient.del(allKeys);
                    console.log(`Đã xóa thành công ${allKeys.length} khóa cấu hình chặn/rate-limit trong Redis.`);
                } else {
                    console.log("Không có khóa block/rate-limit nào tồn tại trên Redis.");
                }
            } else {
                console.log("Redis server đang offline. Đã bỏ qua bước xóa khóa trên Redis.");
            }
        }
    } catch (err) {
        console.error("Lỗi khi chạy unblock:", err);
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
}

unblock();
