// Quản lý kết nối Socket.io real-time tới Admin Dashboard.
const socketIo = require("socket.io");
const logger = require("./logger");

let io = null;

// Khởi tạo socket.io server
function init(server, allowedOrigins) {
    if (io) return io;

    io = socketIo(server, {
        cors: {
            origin: allowedOrigins,
            credentials: true
        }
    });

    io.on("connection", (socket) => {
        logger.info(`[SocketClient] New connection from Admin, socketId: ${socket.id}`);

        socket.on("disconnect", () => {
            logger.info(`[SocketClient] Disconnected socketId: ${socket.id}`);
        });
    });

    return io;
}

// Lấy socket.io instance hiện tại.
function getIo() {
    return io;
}

// Đầy log bảo mật mới.
function emitNewLog(logData) {
    if (io) {
        io.emit("new_log", {
            ...logData
        });
    }
}

// Khai báo có tin nhắn mới.
function emitNewMessage(messageData) {
    if (io) {
        io.emit("new_message", {
            ...messageData
        });
    }
}

module.exports = {
    init,
    getIo,
    emitNewLog,
    emitNewMessage
};
