// Cấu hình ghi log với Winston.
const winston = require("winston");
const path = require("node:path");

const logger = winston.createLogger({
    level: "info",
    format: winston.format.combine(
        winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
        winston.format.json()
    ),
    transports: [
        // Ghi log lỗi.
        new winston.transports.File({ 
            filename: path.join(__dirname, "../../logs/error.log"), 
            level: "error" 
        }),
        // Ghi combined log.
        new winston.transports.File({ 
            filename: path.join(__dirname, "../../logs/combined.log") 
        }),
    ],
});

// Console log có màu sắc cho môi trường dev.
if (process.env.NODE_ENV !== "production") {
    logger.add(new winston.transports.Console({
        format: winston.format.combine(
            winston.format.colorize(),
            winston.format.printf(({ timestamp, level, message }) => {
                const ts = typeof timestamp === "string" ? timestamp : JSON.stringify(timestamp);
                const msg = typeof message === "string" ? message : JSON.stringify(message);
                return `${ts} [${level}]: ${msg}`;
            })
        ),
    }));
}

module.exports = logger;
