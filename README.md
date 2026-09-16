# 🛡️ Contact Form Gateway & ModSecurity WAF Integration Handbook

Hệ thống **Contact Gateway** là giải pháp trung gian lớp biên bảo mật cao cấp (Security Border Gateway), chuyên biệt cho việc bảo vệ các biểu mẫu gửi thông tin liên hệ (Contact Forms) cho mô hình multi-tenant gồm 3 Site thành viên:
*   **Site Alpha** (TechNova)
*   **Site Beta** (Lumière)
*   **Site Gamma** (Azure Escapes)

Hệ thống cung cấp cơ chế bảo vệ đa lớp mạnh mẽ (ModSecurity WAF ở biên cản phá SQLi/XSS; Express Security Middleware cản phá Honeypot, CAPTCHA, Spam block; Redis Firewall cản phá DDoS/Rate Limit) đi kèm với giao diện giám sát Dashboards phân quyền sắc nét.

## 🚀 Quick Start Guide cho người mới (Cài gì, gõ gì)

### 📋 Yêu cầu phần mềm (Cần cài trước):
1. **[Git](https://git-scm.com/)**: Dùng để tải mã nguồn dự án.
2. **[Docker Desktop](https://www.docker.com/products/docker-desktop/)**: Khuyên dùng (tự động bật Nginx WAF, Node.js, MongoDB, Redis không cần cài lẻ từng cái).
3. **[Node.js (v18+)](https://nodejs.org/)**: Nếu muốn chạy/sửa code trực tiếp trên máy host.

---

### 🛠️ Các bước thực hiện (Chi tiết từng câu lệnh):

#### 🔹 **CÁCH 1: Chạy bằng Docker (Nhanh nhất - Khuyên dùng)**

1. **Mở Terminal / PowerShell / CMD và gõ lệnh tải code:**
   ```bash
   git clone https://github.com/m1ntzzxje/contact-gateway.git
   cd contact-gateway
   ```

2. **Tạo file cấu hình môi trường `.env` từ file mẫu `.env.example`:**
   - *Windows (CMD/PowerShell):*
     ```cmd
     copy .env.example .env
     ```
   - *Linux / macOS / Git Bash:*
     ```bash
     cp .env.example .env
     ```

3. **Bật toàn bộ hệ thống bằng Docker Compose:**
   ```bash
   docker-compose up --build -d
   ```

4. **Truy cập trên trình duyệt:**
   - 🔑 **Trang Đăng Nhập:** [http://localhost:5000/login.html](http://localhost:5000/login.html)
   - 📈 **Dashboard Báo Cáo:** [http://localhost:5000/dashboard.html](http://localhost:5000/dashboard.html)
   - 🛡️ **Thông tin đăng nhập mặc định:**
     - Username: `admin`
     - Password: `bce655991c0a5e9f6!`

---

#### 🔹 **CÁCH 2: Chạy trực tiếp Node.js (Khi muốn sửa code)**

1. **Clone dự án & Cài đặt thư viện:**
   ```bash
   git clone https://github.com/m1ntzzxje/contact-gateway.git
   cd contact-gateway
   npm install
   ```

2. **Tạo file `.env`:**
   ```bash
   copy .env.example .env
   ```

3. **Chạy ứng dụng Node.js:**
   ```bash
   npm run dev
   ```

---

## 🗺️ 1. Mô Hình Kiến Trúc & Luồng Dữ Liệu

Yêu cầu (Requests) đi qua hệ thống dưới hai chế độ linh hoạt:

### 🔹 PHƯƠNG ÁN A: Phát Triển Nhanh (Development Mode)
> **Khuyên dùng khi sửa code:** Ứng dụng Node.js chạy trực tiếp ở máy host qua `nodemon` (để hot-reload không cần build lại Docker). WAF được khởi động tách biệt dưới dạng Docker container kết nối ngược về port 5000 trên máy host qua cổng ảo.

```
                  ┌──────────────────────────────────────────────────────────┐
                  │                 DOCKER WINDOWS CONTAINER                 │
                  │                                                          │
[Kẻ tấn công]  ───┼───> [Port 80] ───> [Nginx ModSecurity WAF]               │
                  │                            │ (Chỉ cho phép Request Sạch) │
                  └────────────────────────────┼─────────────────────────────┘
                                               │ (Thông qua host.docker.internal)
                  ┌────────────────────────────▼─────────────────────────────┐
                  │                       MÁY HOST (LOCAL)                   │
                  │                                                          │
                  │    [Port 5000] ───> [Express.js App (nodemon dev)]       │
                  │                            │                             │
                  │                            ├───> [Redis Cache: Port 6379]│
                  │                            └───> [MongoDB DB: Port 27017]│
                  └──────────────────────────────────────────────────────────┘
```

### 🔹 PHƯƠNG ÁN B: Đóng Gói Khép Kín (Full-Stack Production Mode)
> **Mục đích:** Chạy thử nghiệm môi trường khép kín hoàn chỉnh chuẩn Staging/Production trước khi phát hành. Toàn bộ cơ sở hạ tầng (Nginx WAF, Node App, Redis, MongoDB) được đóng gói và giao tiếp cô lập trong mạng ảo Docker Network.

```
┌────────────────────────────────────────────────────────────────────────────┐
│                         DOCKER COMPOSE NETWORK                             │
│                                                                            │
│  [Port 80] ──> [WAF Container (nginx:8080)]                                │
│                     │ (Proxy chuyển tiếp nội bộ qua Docker DNS)            │
│                     ▼                                                      │
│               [Node.js App Container (app:5000)]                           │
│                     │                                                      │
│                     ├───> [Redis Cache Container (redis:6379)]             │
│                     └───> [MongoDB Container (mongodb:27017)]              │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 🔑 2. Danh Sách Tài Khoản Quản Trị & Phân Quyền (Credentials)

Hệ thống phân chia ranh giới bảo mật nghiêm ngặt cho từng Site/Operator:

| Vai Trò (Role) | Site Quản Lý | Tài Khoản (Username) | Mật Khẩu (Password) |
| :--- | :--- | :--- | :--- |
| **Super Admin** | Toàn bộ dự án (All Sites) | `admin` | `bce655991c0a5e9f6!` |
| **Operator Alpha** | Site Alpha (TechNova) | `admin_alpha` | `alpha123` |
| **Operator Beta** | Site Beta (Lumière) | `admin_beta` | `beta123` |
| **Operator Gamma** | Site Gamma (Azure Escapes)| `admin_gamma` | `gamma123` |

---

## 🧭 3. Địa Chỉ Trang Giao Diện (Dashboard & Audit Logs)

Sau khi khởi chạy hệ thống (Phương án A hoặc B), bạn có thể truy cập các địa chỉ giao diện quản trị sau bằng trình duyệt:

*   **Trang Đăng Nhập:** [http://localhost:5000/login.html](http://localhost:5000/login.html)
*   **Bảng Điều Khiển Bảo Mật:** [http://localhost:5000/dashboard.html](http://localhost:5000/dashboard.html) *(Xem thống kê tấn công, biểu đồ chặn, phân phối sự kiện bảo mật theo thời gian thực)*
*   **Hộp Nhật Ký Tin Nhắn & Threats Ledger:** [http://localhost:5000/inbox.html](http://localhost:5000/inbox.html) *(Tra cứu tin nhắn thô, xem chi tiết WAF rules vi phạm đã bị chặn của từng site)*

---

## 🚀 4. Hướng Dẫn Vận Hành Toàn Bộ Chương Trình (Step-by-Step)

#### **Bước 0: Cấu hình môi trường (.env)**
Sao chép file mẫu `.env.example` thành `.env` và điền các thông số thực tế (nếu có):
```powershell
copy .env.example .env
```

### 📦 CHẠY PHƯƠNG ÁN B (Khuyên dùng - Tiện lợi, Full Docker khép kín)

Trước khi chạy, hãy mở CMD/PowerShell tại thư mục contact-gateway và thực hiện:

#### **Bước 1: Khởi chạy cụm Container**
```powershell
docker-compose up --build -d
```
*Lưu ý: Lệnh này sẽ tự động tạo cơ sở dữ liệu MongoDB, bộ nhớ đệm Redis, biên dịch ứng dụng Node App và liên kết cổng WAF biên 80.*

#### **Bước 2: Giải phóng danh sách IP chặn lưu cache cũ (nếu có)**
```powershell
docker exec contact-gateway-app node "might needed/unblock.js"
```

#### **Bước 3: Nạp dữ liệu mô phỏng lịch sử**
Sử dụng script để vẽ trước các biểu đồ thống kê cực đẹp mắt trên dashboard:
```powershell
docker exec contact-gateway-app node "might needed/seed-mock-logs.js"
```

---

### ⚡ CHẠY PHƯƠNG ÁN A (Dành cho việc chỉnh sửa Code NodeJS)

#### **Bước 1: Cài đặt và bật ứng dụng NodeJS tại local**
```powershell
npm install
npm run dev
```

#### **Bước 2: Chạy riêng WAF ModSecurity đóng vai trò Proxy**
```powershell
docker-compose -f docker-compose-waf.yml up -d
```

---

## 🧪 5. Kiểm Thử Tự Động Với 72 Cases Kiểm Tra Toàn Diện

Tôi đã tích hợp kịch bản tự động mô phỏng toàn bộ các hành vi người dùng thật, spammer, robot tấn công và vượt rào bảo mật.

#### **Hành động 1: Cấu hình ánh xạ thư mục API đa site**
```powershell
node "might needed/extend-postman.js"
```

#### **Hành động 2: Kích hoạt Newman chạy giả lập toàn bộ cuộc tấn công**
```powershell
npx -y newman run "might needed/contact_gateway.postman_collection.json"
```

**Kịch bản kiểm thử sẽ đi qua:**
*   **1. BẢO MẬT & XÁC THỰC:** Kiểm tra chống tin nhắn ảo, chặn từ khóa Spam `crypto`, MX DNS validation cho email giả mạo, bẫy Honeypot, CAPTCHA, khóa cứng IP spam links và tấn công brute-force.
*   **2. PHÒNG THỦ BIÊN WAF & DECEPTION:** Tấn công chèn mã XSS, SQL Injection nguy hại, chọc phá Path Traversal (`../../etc/passwd`), OS Command Injection (Shellshock) qua Nginx ModSecurity cổng 80, bẫy mật mã quét mật danh mục ẩn `.env` và `/wp-admin`.
*   **3. MULTI-TENANCY AUTHORIZATION:** Trực tiếp test việc các Operator (Alpha, Beta, Gamma) đăng nhập và cố gắng trích xuất dữ liệu không thuộc quyền kiểm soát (đều nhận lỗi chặn `403 Forbidden`).

---

## 🛡️ 6. Cơ Chế Hoạt Động Của ModSecurity WAF

ModSecurity triển khai bộ quy tắc **OWASP Core Rule Set (CRS) v4** dựa trên phương pháp tích lũy điểm bất thường:
*   Mỗi gói tin bất thường sẽ được chấm điểm theo độ nguy hại.
*   Nếu tổng điểm đạt từ **`ANOMALY_INBOUND=5`** trở lên, WAF lập tức từ chối kết nối và trả về phản hồi mã lỗi `403 Forbidden`.
*   Tín hiệu syslog sẽ bắn UDP tức thời qua cổng `5514` đến gateway thu gom để ghi nhận WAF alerts vào trong Threats Ledger và bắn cảnh báo Telegram tự động.

---

## 🔍 7. Hướng Dẫn Tra Cứu Nhật Ký Chặn (Troubleshooting)

Khi xảy ra lỗi kết nối hoặc nghi ngờ chặn nhầm khách hàng thật (False Positive):
1. **Xem log trực tiếp của WAF biên:**
   `docker logs -f contact-gateway-waf-full`
2. **Khắc phục kết nối lỗi 502/504:**
   Đảm bảo cấu hình biến `BACKEND` trỏ đúng vào đích Node App và port 5000 đang trong trạng thái hoạt động bình thường.
3. **Chuyển chế độ sang Chỉ giám sát (Không chặn cứng):**
   Bạn có thể chuyển biến môi trường `EXECUTING_RULE_ENGINE=DetectionOnly` trong yaml và khởi động lại container để tiến hành thu thập mẫu phân tích hành vi trước khi chuyển chế độ `On`.
