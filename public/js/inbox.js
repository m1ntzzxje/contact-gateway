let currentSite = 'All';
let filterUnread = false;
let selectedId = null;
let allMessages = [];
let inboxStatus = 'allowed';
let inspected = false;

// Convert country code to emoji flag
function getFlagEmoji(countryCode) {
    if (!countryCode || countryCode === "UNKNOWN") return "🌐";
    if (countryCode === "LOCAL") return "💻";
    const codePoints = countryCode
        .toUpperCase()
        .split("")
        .map(char => 127397 + char.codePointAt(0));
    return String.fromCodePoint(...codePoints);
}

// Convert country code to full name using browser Intl API
function getCountryFullName(countryCode) {
    if (!countryCode || countryCode === "UNKNOWN") return "Unknown";
    if (countryCode === "LOCAL") return "Local Network";
    try {
        const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
        return regionNames.of(countryCode.toUpperCase()) || countryCode;
    } catch (err) {
        console.debug("Intl DisplayNames lookup failed for country code:", countryCode, err);
        return countryCode;
    }
}

// Parsers for dashboard log redirection/action
const urlParams = new URLSearchParams(location.search);
const filterIp = urlParams.get('ip');
const filterSite = urlParams.get('site');
const filterStatus = urlParams.get('status');
const filterTime = urlParams.get('time');

if (filterStatus === 'blocked' || filterStatus === 'allowed') {
    inboxStatus = filterStatus;
}
if (filterSite) {
    currentSite = filterSite === 'WAF_GATEWAY' ? 'All' : filterSite;
}

fetch('/auth/verify', { credentials: 'same-origin' })
    .then(r => r.json())
    .then(d => {
        if (d.authenticated) {
            if (d.role === 'superadmin') {
                const navUsers = document.getElementById('nav-users');
                if (navUsers) navUsers.style.display = 'inline-block';
            }
        } else {
            location.href = '/login.html';
        }
    })
    .catch(() => { location.href = '/login.html'; });


// ── Fetch & render list ──────────────────────────────
async function fetchMessages() {
    try {
        const params = new URLSearchParams();
        if (currentSite !== 'All') params.set('site', currentSite);
        if (filterUnread) params.set('isRead', 'false');
        params.set('status', inboxStatus);

        const res = await fetch('/messages?' + params.toString(), { credentials: 'same-origin' });
        const json = await res.json();
        
        if (json.status !== "success" || !json.data) {
            console.warn("Fetch messages not successful:", json.message);
            allMessages = [];
            // If redirecting from log, show WAF notice
            if (filterIp && !inspected) {
                inspected = true;
                showNoMessageAlert(filterIp, filterSite);
                
                // Clear filter params to prevent persistent alert
                const url = new URL(location.href);
                url.search = '';
                history.replaceState({}, '', url.toString());
            }
            return;
        }

        allMessages = json.data.messages || [];

        // Tự động ẩn các tab site mà người dùng không có quyền truy cập
        const access = json.data.accessMeta;
        if (access?.role === 'siteadmin') {
            const assigned = access.assignedSites || [];
            document.querySelectorAll('.tab-btn').forEach(btn => {
                const siteAttr = btn.dataset.site;
                if (siteAttr !== 'All') {
                    if (!assigned.includes(siteAttr)) {
                        btn.style.display = 'none';
                    }
                }
            });
        }

        const unread = json.data.unreadCount || 0;

        const badge = document.getElementById('unread-badge');
        badge.textContent = unread + ' new';
        badge.style.display = unread > 0 ? 'inline-block' : 'none';

        renderList(allMessages);
        document.getElementById('last-updated').textContent = 'Updated ' + new Date().toLocaleTimeString('vi-VN');

        // Auto inspect message from redirected log
        if (filterIp && !inspected) {
            inspected = true;
            const matched = allMessages.find(msg => {
                const ipMatches = msg.ip === filterIp;
                const siteMatches = !filterSite || filterSite === 'All' || filterSite === 'WAF_GATEWAY' || msg.site === filterSite;
                return ipMatches && siteMatches;
            });

            if (matched) {
                selectMessage(matched._id);
                setTimeout(() => {
                    const el = document.getElementById('msg-item-' + matched._id);
                    if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        el.classList.add('highlight-flash');
                        setTimeout(() => el.classList.remove('highlight-flash'), 1500);
                    }
                }, 200);
            } else {
                showNoMessageAlert(filterIp, filterSite);
            }
            // Clear filter params to prevent persistent alert
            const url = new URL(location.href);
            url.search = '';
            history.replaceState({}, '', url.toString());
        }
    } catch (e) {
        console.error('Fetch error', e);
    }
}

function getSiteClass(site) {
    if (!site) return 'site-unknown';
    const s = site.toLowerCase();
    if (s.includes('alpha')) return 'site-alpha';
    if (s.includes('beta')) return 'site-beta';
    if (s.includes('gamma')) return 'site-gamma';
    return 'site-unknown';
}

function renderList(messages) {
    const container = document.getElementById('pane-list');
    const header = container.querySelector('.pane-list-header');

    // Clear old items, keep header
    [...container.children].forEach(c => { if (c !== header) c.remove(); });

    document.getElementById('list-count').textContent = messages.length;

    if (messages.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'list-empty';
        empty.innerHTML = '<span>📭</span><span>No messages found</span>';
        container.appendChild(empty);
        return;
    }

    messages.forEach(msg => {
        const div = document.createElement('div');
        div.id = 'msg-item-' + msg._id;
        div.className = 'message-item' +
            (msg.isRead ? '' : ' unread') +
            (msg._id === selectedId ? ' selected' : '');
        div.addEventListener('click', () => selectMessage(msg._id));

        const ts = new Date(msg.timestamp);
        const dateStr = ts.toLocaleDateString('vi-VN') + ' \xb7 ' + ts.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

        if (!msg.isRead) {
            const dot = document.createElement('div');
            dot.className = 'unread-dot';
            div.appendChild(dot);
        }

        const siteTag = document.createElement('div');
        siteTag.className = `msg-site-tag ${getSiteClass(msg.site)}`;
        siteTag.textContent = msg.site || 'unknown';
        div.appendChild(siteTag);

        const senderName = document.createElement('div');
        senderName.className = 'msg-sender-name';
        senderName.textContent = msg.senderName || '';
        div.appendChild(senderName);

        const snippet = document.createElement('div');
        snippet.className = 'msg-snippet';
        snippet.textContent = msg.content || '';
        div.appendChild(snippet);

        const dateEl = document.createElement('div');
        dateEl.className = 'msg-date';
        dateEl.textContent = dateStr;
        div.appendChild(dateEl);

        container.appendChild(div);
    });
}

// ── Select & show detail ────────────────────────────
async function selectMessage(id) {
    selectedId = id;

    // Re-render list to update selected state
    renderList(allMessages);

    const msg = allMessages.find(m => m._id === id);
    if (!msg) return;

    const ts = new Date(msg.timestamp);
    const detail = document.getElementById('pane-detail');


    detail.replaceChildren();

    const header = document.createElement('div');
    header.className = 'detail-header';

    const metaRow = document.createElement('div');
    metaRow.className = 'detail-meta-row';

    const siteTag = document.createElement('span');
    siteTag.className = `detail-site-tag ${getSiteClass(msg.site)}`;
    siteTag.textContent = msg.site || 'unknown';
    metaRow.appendChild(siteTag);

    const tsSpan = document.createElement('span');
    tsSpan.className = 'detail-timestamp';
    tsSpan.textContent = ts.toLocaleString('vi-VN');
    metaRow.appendChild(tsSpan);
    header.appendChild(metaRow);

    const senderNameEl = document.createElement('div');
    senderNameEl.className = 'detail-sender-name';
    senderNameEl.textContent = msg.senderName || '';
    header.appendChild(senderNameEl);

    const senderEmailEl = document.createElement('div');
    senderEmailEl.className = 'detail-sender-email';
    senderEmailEl.textContent = msg.senderEmail || '';
    header.appendChild(senderEmailEl);
    detail.appendChild(header);

    const body = document.createElement('div');
    body.className = 'detail-body';

    const bodyLabel = document.createElement('div');
    bodyLabel.className = 'detail-body-label';
    bodyLabel.textContent = '\ud83d\udcdd Message Payload';
    body.appendChild(bodyLabel);

    const contentEl = document.createElement('div');
    contentEl.className = 'detail-content';
    contentEl.style.cssText = 'white-space:pre-wrap;word-break:break-all;';
    contentEl.textContent = msg.content || '';
    body.appendChild(contentEl);

    if (msg.blockReason) {
        const violation = document.createElement('div');
        violation.style.cssText = 'margin-top:16px;padding:12px;border-radius:8px;background:rgba(239,68,68,0.06);border:1px solid rgba(239,68,68,0.12);';
        const vLabel = document.createElement('div');
        vLabel.style.cssText = 'font-size:0.72rem;color:var(--red);text-transform:uppercase;letter-spacing:0.05em;font-weight:bold;margin-bottom:4px;';
        vLabel.textContent = '\ud83d\udee1\ufe0f WAF Violation Reason';
        const vText = document.createElement('div');
        vText.style.cssText = 'font-family:monospace;font-size:0.8rem;color:#fca5a5;line-height:1.4;';
        vText.textContent = msg.blockReason;
        violation.appendChild(vLabel);
        violation.appendChild(vText);
        body.appendChild(violation);
    }
    detail.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'detail-meta-footer';

    const metaFlex = document.createElement('div');
    metaFlex.style.cssText = 'display:flex;gap:24px;flex-wrap:wrap;';

    const ipItem = document.createElement('div');
    ipItem.className = 'meta-item';
    ipItem.textContent = 'IP Source: ';
    const ipSpan = document.createElement('span');
    ipSpan.textContent = msg.ip || 'N/A';
    ipItem.appendChild(ipSpan);
    metaFlex.appendChild(ipItem);

    const countryItem = document.createElement('div');
    countryItem.className = 'meta-item';
    countryItem.textContent = 'Country: ';
    const countrySpan = document.createElement('span');
    const flagStr = getFlagEmoji(msg.country);
    const countryName = getCountryFullName(msg.country);
    countrySpan.textContent = flagStr + ' ' + countryName;
    countryItem.appendChild(countrySpan);
    metaFlex.appendChild(countryItem);

    const statusItem = document.createElement('div');
    statusItem.className = 'meta-item';
    statusItem.textContent = 'Status: ';
    const statusSpan = document.createElement('span');
    statusSpan.style.fontWeight = '700';
    statusSpan.style.color = msg.status === 'blocked' ? 'var(--red)' : 'var(--green)';
    statusSpan.textContent = msg.status === 'blocked' ? 'BLOCKED BY WAF' : 'PASSED';
    statusItem.appendChild(statusSpan);
    metaFlex.appendChild(statusItem);

    const timeItem = document.createElement('div');
    timeItem.className = 'meta-item';
    timeItem.textContent = 'Logged at: ';
    const timeSpan = document.createElement('span');
    timeSpan.textContent = ts.toISOString();
    timeItem.appendChild(timeSpan);
    metaFlex.appendChild(timeItem);

    footer.appendChild(metaFlex);

    const btnDel = document.createElement('button');
    btnDel.className = 'btn-delete';
    btnDel.textContent = '\ud83d\uddd1 Purge Record';
    btnDel.addEventListener('click', () => deleteMessage(msg._id));
    footer.appendChild(btnDel);

    detail.appendChild(footer);

    // Mark as read
    if (!msg.isRead) {
        await fetch(`/messages/${id}/read`, { method: 'PATCH', credentials: 'same-origin' });
        msg.isRead = true;
        renderList(allMessages);
        fetchMessages(); // refresh unread badge
    }
}

function switchInboxStatus(status) {
    inboxStatus = status;
    selectedId = null;

    // Update active class on toggle tabs
    document.getElementById('toggle-allowed').classList.toggle('active', status === 'allowed');
    document.getElementById('toggle-blocked').classList.toggle('active', status === 'blocked');

    // Update inline styles dynamically to reflect premium theme colors
    const allowedBtn = document.getElementById('toggle-allowed');
    const blockedBtn = document.getElementById('toggle-blocked');

    if (status === 'allowed') {
        allowedBtn.style.background = 'rgba(88, 166, 255, 0.08)';
        allowedBtn.style.borderColor = 'rgba(88, 166, 255, 0.15)';
        allowedBtn.style.color = 'var(--blue)';

        blockedBtn.style.background = 'transparent';
        blockedBtn.style.borderColor = 'transparent';
        blockedBtn.style.color = 'var(--muted)';

        document.getElementById('btn-filter-unread').style.display = 'inline-flex';
    } else {
        allowedBtn.style.background = 'transparent';
        allowedBtn.style.borderColor = 'transparent';
        allowedBtn.style.color = 'var(--muted)';

        blockedBtn.style.background = 'rgba(239, 68, 68, 0.08)';
        blockedBtn.style.borderColor = 'rgba(239, 68, 68, 0.15)';
        blockedBtn.style.color = 'var(--red)';

        // Unread filter doesn't apply to blocked since we auto-read them
        document.getElementById('btn-filter-unread').style.display = 'none';
        if (filterUnread) {
            toggleUnreadFilter(); // reset
        }
    }

    // Reset detail panel
    const detail = document.getElementById('pane-detail');
    if (status === 'allowed') {
        detail.innerHTML = `
                <div class="detail-empty">
                    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:8px;"><path d="M22 12h-6l-2 3h-4l-2-3H2"></path><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg>
                    <p>Select a payload to inspect</p>
                    <small>Logged messages that passed all security filters</small>
                </div>`;
    } else {
        detail.innerHTML = `
                <div class="detail-empty">
                    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--red)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:8px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                    <p>Select a blocked payload to inspect</p>
                    <small>Threat indicators, SQLi / XSS payloads, honeypot traps and bots flagged by the WAF engine</small>
                </div>`;
    }

    fetchMessages();
}

// Bind to globalThis to allow direct inline onclick execution
globalThis.switchInboxStatus = switchInboxStatus;

// ── Delete ──────────────────────────────────────────
async function deleteMessage(id) {
    if (!confirm('Purge this audit record permanently?')) return;
    await fetch(`/messages/${id}`, { method: 'DELETE', credentials: 'same-origin' });
    selectedId = null;
    document.getElementById('pane-detail').innerHTML = `
            <div class="detail-empty">
                <div class="icon">📭</div>
                <p>Select a payload to inspect</p>
                <small>Logged messages that passed all security filters</small>
            </div>`;
    await fetchMessages();
}

// ── Tabs ─────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', e => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        const targetBtn = e.target.closest('.tab-btn');
        targetBtn.classList.add('active');
        currentSite = targetBtn.dataset.site;
        selectedId = null;
        fetchMessages();
    });
});

// ── Unread filter ─────────────────────────────────────
function toggleUnreadFilter() {
    filterUnread = !filterUnread;
    const btn = document.getElementById('btn-filter-unread');
    btn.classList.toggle('active-unread', filterUnread);
    btn.textContent = filterUnread ? '✓ Unread only' : 'Unread only';
    fetchMessages();
}

// ── Logout ───────────────────────────────────────────
async function logout() {
    await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });
    location.href = '/login.html';
}

// ── Sanitize ─────────────────────────────────────────
function escHtml(str) {
    return String(str || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
}

function showNoMessageAlert(ip, site) {
    const detail = document.getElementById('pane-detail');
    detail.replaceChildren();
    
    const container = document.createElement('div');
    container.className = 'detail-empty';
    container.style.cssText = 'padding: 40px 24px; text-align: center;';
    
    container.innerHTML = `
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--yellow)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:16px;">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
        <h3 style="color: var(--yellow); font-size: 1.1rem; margin-bottom: 8px;">Audit Record Not Found</h3>
        <p style="font-size: 0.85rem; color: var(--text); line-height: 1.5; max-width: 400px; margin: 0 auto 12px auto;">
            This security event from IP <strong>${escHtml(ip)}</strong> was blocked or monitored at the network proxy or routing layer (WAF).
        </p>
        <small style="display: block; font-size: 0.78rem; color: var(--muted); line-height: 1.4; max-width: 380px; margin: 0 auto;">
            Because the connection was blocked by Nginx/ModSecurity before any contact form payload could be parsed, or the attacker targeted a non-contact endpoint, no Message Audit Log entry was generated.
        </small>
        <div style="margin-top: 20px;">
            <button onclick="clearFilterParams()" style="background: rgba(255,255,255,0.06); border: 1px solid var(--border); color: var(--text); padding: 8px 16px; border-radius: 9px; cursor: pointer; font-size: 0.8rem; font-weight: 600; outline: none; border-color: rgba(255,255,255,0.1);">
                Dismiss Notice
            </button>
        </div>
    `;
    detail.appendChild(container);
}

function clearFilterParams() {
    const url = new URL(location.href);
    url.search = '';
    history.replaceState({}, '', url.toString());
    
    const detail = document.getElementById('pane-detail');
    if (inboxStatus === 'allowed') {
        detail.innerHTML = `
                <div class="detail-empty">
                    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:8px;"><path d="M22 12h-6l-2 3h-4l-2-3H2"></path><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg>
                    <p>Select a payload to inspect</p>
                    <small>Logged messages that passed all security filters</small>
                </div>`;
    } else {
        detail.innerHTML = `
                <div class="detail-empty">
                    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--red)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:8px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                    <p>Select a blocked payload to inspect</p>
                    <small>Threat indicators, SQLi / XSS payloads, honeypot traps and bots flagged by the WAF engine</small>
                </div>`;
    }
}

globalThis.clearFilterParams = clearFilterParams;

// ── Init ─────────────────────────────────────────────
if (filterSite) {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.site === filterSite);
    });
}
if (filterStatus === 'blocked') {
    document.getElementById('toggle-allowed').classList.remove('active');
    document.getElementById('toggle-blocked').classList.add('active');
    
    const allowedBtn = document.getElementById('toggle-allowed');
    const blockedBtn = document.getElementById('toggle-blocked');
    allowedBtn.style.background = 'transparent';
    allowedBtn.style.borderColor = 'transparent';
    allowedBtn.style.color = 'var(--muted)';

    blockedBtn.style.background = 'rgba(239, 68, 68, 0.08)';
    blockedBtn.style.borderColor = 'rgba(239, 68, 68, 0.15)';
    blockedBtn.style.color = 'var(--red)';
    
    document.getElementById('btn-filter-unread').style.display = 'none';
}

fetchMessages();

// Kết nối WebSockets để cập nhật tức thì (0 Polling, tối ưu tuyệt đối)
if (typeof io === "undefined") {
    // Fallback polling mỗi 15 giây nếu không tải được socket.io
    setInterval(fetchMessages, 15000);
} else {
    const socket = io();
    socket.on("connect", () => {
        console.log("⚡ [WebSocket] Inbox live link established.");
    });

    socket.on("new_message", (message) => {
        console.log("📬 [WebSocket] New message received via", message.site);
        // Refresh list tin nhắn nếu đang lọc All hoặc khớp Site của tin nhắn mới
        if (currentSite === 'All' || currentSite === message.site) {
            fetchMessages();
        }
    });
}