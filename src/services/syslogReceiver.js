// Lắng nghe log qua UDP socket từ Nginx ModSecurity WAF.
const dgram = require("node:dgram");
const Log = require("../models/Log");
const logger = require("../utils/logger");
const sendTelegramMessage = require("../utils/telegram");
const geoip = require("geoip-lite");

// Chuyển mã quốc gia thành Emoji cờ
function getFlagEmoji(countryCode) {
    if (!countryCode || countryCode === "UNKNOWN") return "🌐";
    if (countryCode === "LOCAL") return "💻";
    const codePoints = countryCode
        .toUpperCase()
        .split("")
        .map(char => 127397 + char.codePointAt(0));
    return String.fromCodePoint(...codePoints);
}

// Cấu hình cổng Syslog
const SYSLOG_PORT = Number.parseInt(process.env.SYSLOG_PORT || "5514", 10);

// Regex phân tích Nginx Combined Access Log (Tránh ReDoS bằng cách trích xuất chuỗi request rồi tách thủ công)
const NGINX_ACCESS_REGEX = /nginx_access:\s*(\S+) (\S+) (\S+) \[([^\]]+)\] "([^"]*)" (\d{3}) (\d+|-)/;

// Regex phân tích Nginx Error Log của ModSecurity
const MODSEC_IP_REGEX = /\[client\s+([^[\]\s]+)\]/;
const MODSEC_MSG_REGEX = /\[msg\s+"([^"]+)"\]/;
const MODSEC_ID_REGEX = /\[id\s+"([^"]+)"\]/;
const MODSEC_FILE_REGEX = /\[file\s+"([^"]+)"\]/;

function detectAttackType(file) {
    if (!file) return "WAF Threat Blocked";
    const upper = file.toUpperCase();
    if (upper.includes("XSS")) return "WAF: XSS Script Attack";
    if (upper.includes("SQLI")) return "WAF: SQL Injection Attack";
    if (upper.includes("LFI") || upper.includes("PATH-TRAVERSAL")) return "WAF: Path Traversal Attack";
    if (upper.includes("PROTOCOL")) return "WAF: Protocol Violation";
    if (upper.includes("SCANNER") || upper.includes("BOT")) return "WAF: Scanner/Bot Detected";
    return "WAF Alert Blocked";
}

async function handleNginxAccessLog(rawMessage) {
    if (!rawMessage.includes("nginx_access:")) {
        return;
    }
    const match = rawMessage.match(NGINX_ACCESS_REGEX);
    if (match) {
        const ip = match[1];
        const requestLine = match[5] || "";
        const requestParts = requestLine.split(" ");
        const method = requestParts[0] || "";
        const endpoint = requestParts[1] || "";
        const statusStr = match[6];
        const status = Number.parseInt(statusStr, 10);

        // Chỉ ghi log request bị Block
        if (status === 403 || status === 406) {
            // Xác định website đích
            let site = "WAF_GATEWAY";
            if (endpoint.includes("alpha")) site = "SiteAlpha";
            else if (endpoint.includes("beta")) site = "SiteBeta";
            else if (endpoint.includes("gamma")) site = "SiteGamma";

            // Tạo log sơ bộ
            const newLog = await Log.create({
                ip: ip.replace("::ffff:", ""),
                event: "WAF: HTTP Blocked Request",
                status: "blocked",
                endpoint: endpoint,
                method: method,
                site: site,
                userAgent: "ModSecurity WAF Proxy",
                timestamp: new Date()
            });

            // Phát tín hiệu WebSocket
            try {
                const { emitNewLog } = require("../utils/socket");
                emitNewLog(newLog);
            } catch (socketErr) {
                console.error("Socket emit failed in syslog access logging:", socketErr.message);
            }

            logger.warn(`[WAF Log Receiver] Logged HTTP ${status} from IP ${ip} to ${endpoint}`);
        }
    }
}

function getOriginString(clientIp) {
    const geo = geoip.lookup(clientIp);
    const country = geo ? geo.country : "LOCAL";
    const flag = getFlagEmoji(country);
    return country === "LOCAL" ? "Local Network" : `${flag} ${country}`;
}

async function syncWafAlertLog(clientIp, fullDetails) {
    // Enrich log trong phạm vi 5 giây.
    const timeWindow = new Date(Date.now() - 5000);
    const recentLog = await Log.findOne({
        ip: clientIp,
        status: "blocked",
        timestamp: { $gte: timeWindow }
    }).sort({ timestamp: -1 });

    if (recentLog) {
        recentLog.event = fullDetails;
        await recentLog.save();

        // Phát log chi viết qua WebSocket
        try {
            const { emitNewLog } = require("../utils/socket");
            emitNewLog(recentLog);
        } catch (socketErr) {
            console.error("Socket emit failed in syslog error logging (enrich):", socketErr.message);
        }

        logger.warn(`[WAF Log Sync] Enriched recent log for ${clientIp} -> ${fullDetails}`);

        // Cảnh báo Telegram
        sendTelegramMessage({
            event: fullDetails,
            ip: clientIp,
            site: recentLog.site || "WAF_GATEWAY",
            traceId: recentLog.traceId || "WAF_BLOCK"
        }, true);
    } else {
        // Fallback nếu không khớp access log
        const orphanLog = await Log.create({
            ip: clientIp,
            event: fullDetails,
            status: "blocked",
            endpoint: "/api/contact",
            method: "POST",
            site: "WAF_GATEWAY",
            userAgent: "ModSecurity WAF Proxy",
            timestamp: new Date()
        });

        // Phát log mồ côi qua WebSocket
        try {
            const { emitNewLog } = require("../utils/socket");
            emitNewLog(orphanLog);
        } catch (socketErr) {
            console.error("Socket emit failed in syslog error logging (orphan):", socketErr.message);
        }

        logger.warn(`[WAF Log Sync] Logged orphan WAF alert for ${clientIp} -> ${fullDetails}`);

        // Cảnh báo Telegram
        sendTelegramMessage({
            event: fullDetails,
            ip: clientIp,
            site: "WAF_GATEWAY",
            traceId: orphanLog.traceId || "WAF_BLOCK"
        }, true);
    }
}

async function handleNginxErrorLog(rawMessage) {
    if (!rawMessage.includes("nginx_error:") || !rawMessage.includes("ModSecurity: Access denied")) {
        return;
    }
    // Trích xuất metadata cuộc tấn công
    const clientIpMatch = rawMessage.match(MODSEC_IP_REGEX);
    const msgMatch = rawMessage.match(MODSEC_MSG_REGEX);
    const idMatch = rawMessage.match(MODSEC_ID_REGEX);
    const fileMatch = rawMessage.match(MODSEC_FILE_REGEX);

    if (clientIpMatch) {
         const clientIp = clientIpMatch[1].replace("::ffff:", "");
         const ruleId = idMatch ? idMatch[1] : "unknown";
         const attackMsg = msgMatch ? msgMatch[1] : "Access denied by ModSecurity CRS";
         const filePath = fileMatch ? fileMatch[1] : "";
         const threatName = detectAttackType(filePath);

         const locationStr = getOriginString(clientIp);
         const fullDetails = `${threatName} (Rule ${ruleId}: ${attackMsg}) [Origin: ${locationStr}]`;

         await syncWafAlertLog(clientIp, fullDetails);
    }
}

function startSyslogReceiver() {
    const server = dgram.createSocket("udp4");

    server.on("listening", () => {
        const address = server.address();
        logger.info(`Syslog server listening on UDP port ${address.port} for WAF logs`);
    });

    server.on("message", async (msg, rinfo) => {
        try {
            const rawMessage = msg.toString();
            
            // Xử lý access log
            await handleNginxAccessLog(rawMessage);
            
            // Xử lý error log
            await handleNginxErrorLog(rawMessage);
        } catch (err) {
            console.error("[Syslog Receiver Error] Failed to process WAF log packet:", err.message);
        }
    });

    server.on("error", (err) => {
        logger.error(`Syslog UDP socket error: ${err.stack}`);
        server.close();
    });

    server.bind(SYSLOG_PORT);
}

module.exports = { startSyslogReceiver };
