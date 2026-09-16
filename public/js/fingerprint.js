/**
 * =============================================================================
 * contact-gateway — Hybrid Browser Fingerprint Module (Vanilla JS, ~2KB)
 * =============================================================================
 * Thuật toán lai kết hợp 4 tín hiệu phần cứng để tạo mã định danh thiết bị:
 *   1. Canvas 2D WebGL Rendering (GPU/Driver signature)
 *   2. Audio Context Processing (Audio chip frequency deviation)
 *   3. Hardware Metrics (CPU cores, screen, timezone, language)
 *   4. cyrb128 MurmurHash3 thu gọn để băm thành chuỗi hex 8 ký tự
 *
 * Mỗi thiết bị vật lý tạo ra Visitor ID chung cho dù đổi IP hoặc Proxy.
 * Browser Fingerprint này KHÔNG thể bị xóa bởi người dùng.
 * =============================================================================
 * Sử dụng: await window.generateDeviceFingerprint() => "4f7a2d9c"
 */

(function (global) {

    /**
     * cyrb128: MurmurHash3 thu gọn cho tốc độ băm tối đa trên 32-bit integer.
     * @param {string} str - Chuỗi đầu vào
     * @returns {string} - Chuỗi hex 8 ký tự, ví dụ: "4f7a2d9c"
     */
    function cyrb128(str) {
        let h1 = 1779033703, h2 = 3024733165, h3 = 3362453659, h4 = 50249339;
        for (let i = 0, k; i < str.length; i++) {
            k = str.charCodeAt(i);
            h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
            h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
            h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
            h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
        }
        h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
        h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
        h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
        h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
        return [(h1 ^ h2 ^ h3 ^ h4) >>> 0]
            .map(x => x.toString(16).padStart(8, "0"))
            .join("");
    }

    /**
     * Tín hiệu 1: Canvas 2D Fingerprint — Chữ ký GPU và Driver đồ họa.
     * Mỗi GPU/Driver sẽ render chữ và màu với khác biệt micro-pixel.
     */
    function getCanvasSignal() {
        try {
            const canvas = document.createElement("canvas");
            canvas.width = 220;
            canvas.height = 30;
            const ctx = canvas.getContext("2d");
            if (!ctx) return "no-canvas";

            ctx.textBaseline = "top";
            ctx.font = "14px 'Arial', 'Helvetica', sans-serif";
            ctx.fillStyle = "rgba(102, 0, 255, 0.8)";
            ctx.fillRect(0, 0, 220, 30);
            ctx.fillStyle = "#00FF88";
            ctx.fillText("GatewayFP \u{1F6E1} Hybrid", 4, 8);
            ctx.fillStyle = "rgba(255,80,0,0.6)";
            ctx.fillText("GatewayFP \u{1F6E1} Hybrid", 2, 14);

            return canvas.toDataURL();
        } catch (e) {
            return "canvas-error";
        }
    }

    /**
     * Tín hiệu 2: Audio Context Fingerprint — Chữ ký chip âm thanh.
     * Sự lệch pha của sóng tần số sau khi qua bộ lọc âm thanh mỗi máy là khác nhau.
     * @returns {Promise<string>}
     */
    function getAudioSignal() {
        return new Promise((resolve) => {
            try {
                const AudioCtx = global.AudioContext || global.webkitAudioContext;
                if (!AudioCtx) return resolve("no-audio");

                const ctx = new AudioCtx();
                const oscillator = ctx.createOscillator();
                const analyser = ctx.createAnalyser();
                const gain = ctx.createGain();
                const scriptProcessor = ctx.createScriptProcessor(4096, 1, 1);

                gain.gain.value = 0; // Tắt tiếng — hoàn toàn ẩn với người dùng

                oscillator.type = "triangle";
                oscillator.connect(analyser);
                analyser.connect(scriptProcessor);
                scriptProcessor.connect(gain);
                gain.connect(ctx.destination);
                oscillator.start(0);

                scriptProcessor.onaudioprocess = (event) => {
                    const audioData = event.inputBuffer.getChannelData(0);
                    let sum = 0;
                    for (let i = 0; i < audioData.length; i++) {
                        sum += Math.abs(audioData[i]);
                    }
                    oscillator.disconnect();
                    analyser.disconnect();
                    scriptProcessor.disconnect();
                    gain.disconnect();
                    ctx.close().catch(() => {});
                    resolve(sum.toString(36)); // Chuyển sang base-36 để nén lại
                };

                // Timeout 2 giây nếu AudioContext bị blocked (Safari policy)
                setTimeout(() => resolve("audio-timeout"), 2000);
            } catch (e) {
                resolve("audio-error");
            }
        });
    }

    /**
     * Tín hiệu 3: Hardware Metrics — Thông số phần cứng và hệ điều hành.
     */
    function getHardwareSignal() {
        const parts = [
            navigator.userAgent,
            navigator.language,
            navigator.hardwareConcurrency || "0",   // Số nhân CPU
            screen.width + "x" + screen.height + "x" + screen.colorDepth,
            Intl.DateTimeFormat().resolvedOptions().timeZone,
            navigator.platform || "unknown",
            (navigator.deviceMemory || "?") + "GB"
        ];
        return parts.join("|");
    }

    /**
     * Hàm chính: Tổng hợp tất cả tín hiệu và băm thành chuỗi Visitor ID duy nhất.
     * @returns {Promise<string>} - Chuỗi hex 8 ký tự, ví dụ "4f7a2d9c"
     */
    async function generateDeviceFingerprint() {
        const canvas  = getCanvasSignal();
        const audio   = await getAudioSignal();
        const hardware = getHardwareSignal();

        const rawData = [canvas, audio, hardware].join("###");
        return cyrb128(rawData);
    }

    // Expose ra window để các file main.js của mỗi site gọi
    global.generateDeviceFingerprint = generateDeviceFingerprint;

})(globalThis);
