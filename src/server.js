// Server Express chính: cấu hình WAF, middleware bảo mật, định tuyến API.
require("dotenv").config();
const express = require("express");
const http = require("node:http");
const { init: initSocket } = require("./utils/socket");
const logger = require("./utils/logger");
const path = require("node:path");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const honeypotCheck = require("./middleware/honeypot");
const validateInput = require("./middleware/validation");
const captchaAuth = require("./middleware/captchaAuth");
const riskCheck = require("./middleware/riskCheck");
const rateLimitMiddleware = require("./middleware/rateLimiter");
const apiKeyAuth = require("./middleware/apiKeyAuth");
const jwtAuth = require("./middleware/jwtAuth");
const contactRoute = require("./routes/contact");
const logsRoute = require("./routes/logs");
const statsRoute = require("./routes/stats");
const messagesRoute = require("./routes/messages");
const authRoute = require("./routes/auth");
const usersRoute = require("./routes/users");

const firewall = require("./middleware/firewall");
const decoyCheck = require("./middleware/decoy");
const errorHandler = require("./middleware/errorHandler");
const traceIdMiddleware = require("./middleware/traceId");

const connectDB = require("./config/db");
const { startSyslogReceiver } = require("./services/syslogReceiver");

const app = express();
app.set('trust proxy', true);
app.use(traceIdMiddleware);

const PORT = process.env.PORT || 5000;

connectDB();

// Firewall
app.use(firewall);
app.use(decoyCheck);

// Security Middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            ...helmet.contentSecurityPolicy.getDefaultDirectives(),
            "script-src": ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://challenges.cloudflare.com"],
            "script-src-attr": ["'unsafe-inline'"],
            "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            "font-src": ["'self'", "https://fonts.gstatic.com"],
            "img-src": ["'self'", "data:"],
            "frame-src": ["'self'", "https://challenges.cloudflare.com"]
        },
    },
}));

const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',')
    : ['http://localhost:5000'];

app.use(cors({
    origin: function (origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error("Not allowed by CORS"));
        }
    },
    credentials: true // Cho phép gửi cookie qua CORS
}));

app.use(express.json());
app.use(cookieParser()); // Đọc cookie

// Public Routes
app.use("/auth", authRoute);

// Bảo vệ Dashboard & Audit Log bằng JWT
app.use("/dashboard.html", jwtAuth);
app.use("/inbox.html", jwtAuth);
app.use("/users.html", jwtAuth);

// Static Files
app.use(express.static(path.join(__dirname, "../public")));

// Admin API Routes (JWT Auth)
app.use("/logs", jwtAuth, logsRoute);
app.use("/stats", jwtAuth, statsRoute);
app.use("/messages", jwtAuth, messagesRoute);
app.use("/api/admin/users", jwtAuth, usersRoute);

// Protected Route (full middleware stack)
app.use(
    "/api/contact",
    rateLimitMiddleware,
    apiKeyAuth,
    honeypotCheck,
    validateInput,
    captchaAuth,
    riskCheck,
    contactRoute
);

// Root redirect
app.get("/", (req, res) => {
    res.redirect("/dashboard.html");
});

// Global Error Handler
app.use(errorHandler);

// Khởi chạy HTTP Server
const server = app.listen(PORT, () => {
    logger.info(`Gateway server running on port ${PORT}`);
    logger.info(`Login:     http://localhost:${PORT}/login.html`);
    logger.info(`Dashboard: http://localhost:${PORT}/dashboard.html`);
    logger.info(`Stats API: http://localhost:${PORT}/stats`);
});

initSocket(server, allowedOrigins);

// Nhận log từ ModSecurity WAF (syslog port 5514)
startSyslogReceiver();