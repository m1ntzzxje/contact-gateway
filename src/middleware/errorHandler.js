// Middleware xử lý lỗi tập trung.

function errorHandler(err, req, res, next) {
    // Log lỗi chi tiết phía server
    const method = String(req.method || '').slice(0, 10);
    const url = String(req.originalUrl || '').slice(0, 200);
    console.error("[ERROR]", method, url, err.stack || err.message);

    res.status(err.status || 500).json({
        status: "error",
        message: err.message || "Internal Server Error",
    });
}

module.exports = errorHandler;
