const CHART_DEFAULTS = {
    color: '#f4f4f7',
    plugins: { legend: { labels: { color: '#f4f4f7', font: { family: 'Outfit', size: 11 } } } },
    scales: {
        x: { ticks: { color: '#8e9cae' }, grid: { color: 'rgba(255,255,255,0.04)' } },
        y: { ticks: { color: '#8e9cae' }, grid: { color: 'rgba(255,255,255,0.04)' } }
    }
};

// --- Init charts ---
const ctxDonut = document.getElementById('chartDonut').getContext('2d');
const ctxAttacks = document.getElementById('chartAttacks').getContext('2d');
const ctxSites = document.getElementById('chartSites').getContext('2d');

const donutChart = new Chart(ctxDonut, {
    type: 'doughnut',
    data: {
        labels: ['Allowed', 'Blocked'],
        datasets: [{
            data: [0, 0],
            backgroundColor: ['rgba(16, 185, 129, 0.85)', 'rgba(239, 68, 68, 0.85)'],
            borderWidth: 0,
            borderRadius: 6,
            spacing: 2
        }]
    },
    options: {
        cutout: '72%',
        plugins: {
            legend: { position: 'bottom', labels: { color: '#f4f4f7', font: { family: 'Outfit', size: 12 } } }
        }
    }
});

const attackChart = new Chart(ctxAttacks, {
    type: 'bar',
    data: {
        labels: [],
        datasets: [{ label: 'Count', data: [], backgroundColor: 'rgba(168, 85, 247, 0.85)', borderRadius: 6 }]
    },
    options: {
        indexAxis: 'y',
        plugins: { legend: { display: false } },
        scales: {
            x: { ticks: { color: '#8e9cae' }, grid: { color: 'rgba(255,255,255,0.04)' } },
            y: { ticks: { color: '#8e9cae', font: { family: 'Outfit', size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)' } }
        }
    }
});

const siteChart = new Chart(ctxSites, {
    type: 'bar',
    data: {
        labels: [],
        datasets: [{ label: 'Requests', data: [], backgroundColor: 'rgba(59, 130, 246, 0.85)', borderRadius: 6 }]
    },
    options: {
        plugins: { legend: { display: false } },
        scales: {
            x: { ticks: { color: '#8e9cae' }, grid: { color: 'rgba(255,255,255,0.04)' } },
            y: { ticks: { color: '#8e9cae' }, grid: { color: 'rgba(255,255,255,0.04)' } }
        }
    }
});

let currentSite = 'All';

// --- Fetch & Render ---
async function fetchStats(site = 'All') {
    try {
        const res = await fetch('/stats?site=' + site);
        const json = await res.json();
        const d = json.data;

        // Stat cards
        document.getElementById('stat-total').textContent = d.totalRequests;
        document.getElementById('stat-allowed').textContent = d.totalAllowed;
        document.getElementById('stat-blocked').textContent = d.totalBlocked;
        document.getElementById('stat-rate').textContent = d.blockRate;

        // Donut
        donutChart.data.datasets[0].data = [d.totalAllowed, d.totalBlocked];
        donutChart.update();

        // Attack types
        attackChart.data.labels = d.topAttackTypes.map(a => a._id);
        attackChart.data.datasets[0].data = d.topAttackTypes.map(a => a.count);
        attackChart.update();

        // Sites
        siteChart.data.labels = d.requestsBySite.map(s => s._id || 'unknown');
        siteChart.data.datasets[0].data = d.requestsBySite.map(s => s.count);
        siteChart.update();

        document.getElementById('last-updated').textContent =
            'Last updated: ' + new Date().toLocaleTimeString('vi-VN');
    } catch (e) {
        console.error('Stats fetch failed', e);
    }
}

let allLogs = [];

async function fetchLogs(site = 'All') {
    try {
        const res = await fetch('/logs?site=' + site);
        const json = await res.json();
        allLogs = json.data || [];
        renderFilteredLogs();
    } catch (e) {
        console.error('Logs fetch failed', e);
    }
}

function escapeHtml(str) {
    return String(str || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#x27;')
        .replaceAll('/', '&#x2F;');
}

function renderFilteredLogs() {
    const searchQuery = document.getElementById('log-search').value.toLowerCase().trim();
    const statusQuery = document.getElementById('status-filter').value;
    const tbody = document.getElementById('log-table-body');

    const filtered = allLogs.filter(log => {
        const matchesStatus = statusQuery === 'all' || log.status === statusQuery;
        const matchesSearch = !searchQuery ||
            log.ip?.toLowerCase().includes(searchQuery) ||
            log.event?.toLowerCase().includes(searchQuery) ||
            log.endpoint?.toLowerCase().includes(searchQuery) ||
            log.site?.toLowerCase().includes(searchQuery);
        return matchesStatus && matchesSearch;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="color:var(--muted);text-align:center;padding:24px;">No matching security events found</td></tr>';
        return;
    }

    tbody.replaceChildren();

    filtered.forEach(log => {
        const d = new Date(log.timestamp);
        const t = d.toLocaleTimeString('vi-VN') + ' - ' + d.toLocaleDateString('vi-VN');

        const tr = document.createElement('tr');
        tr.className = 'clickable-row';
        tr.title = 'Click to inspect in Message Audit Log';
        tr.addEventListener('click', () => {
            const params = new URLSearchParams();
            if (log.ip) params.set('ip', log.ip);
            if (log.site) params.set('site', log.site);
            if (log.status) params.set('status', log.status);
            if (log.timestamp) params.set('time', log.timestamp);
            location.href = `/inbox.html?${params.toString()}`;
        });

        // Col 1 – Time
        const tdTime = document.createElement('td');
        tdTime.textContent = t;
        tr.appendChild(tdTime);

        // Col 2 – Event
        const tdEvent = document.createElement('td');
        tdEvent.style.fontWeight = '500';
        tdEvent.textContent = log.event || '—';
        tr.appendChild(tdEvent);

        // Col 3 – Status badge (static labels only)
        const tdStatus = document.createElement('td');
        const badge = document.createElement('span');
        badge.className = log.status === 'allowed' ? 'badge allowed' : 'badge blocked';
        badge.textContent = log.status === 'allowed' ? 'allowed' : 'blocked';
        tdStatus.appendChild(badge);
        tr.appendChild(tdStatus);

        // Col 4 – IP
        const tdIp = document.createElement('td');
        tdIp.style.fontFamily = 'monospace';
        tdIp.textContent = log.ip || '—';
        tr.appendChild(tdIp);

        // Col 5 – Site
        const tdSite = document.createElement('td');
        tdSite.style.cssText = 'color:var(--blue);font-weight:500;';
        tdSite.textContent = log.site || 'unknown';
        tr.appendChild(tdSite);

        // Col 6 – Endpoint
        const tdEndpoint = document.createElement('td');
        tdEndpoint.style.cssText = 'font-family:monospace;font-size:0.8rem;color:var(--muted);';
        tdEndpoint.textContent = log.endpoint || '—';
        tr.appendChild(tdEndpoint);

        tbody.appendChild(tr);
    });
}

function refreshAll() {
    fetchStats(currentSite);
    fetchLogs(currentSite);
}

// Attach real-time filter listeners
document.getElementById('log-search').addEventListener('input', renderFilteredLogs);
document.getElementById('status-filter').addEventListener('change', renderFilteredLogs);

// Xử lý sự kiện click tab
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        const targetBtn = e.target.closest('.tab-btn');
        targetBtn.classList.add('active');
        currentSite = targetBtn.dataset.site;
        refreshAll();
    });
});

// Kiểm tra auth khi load trang
fetch('/auth/verify', { credentials: 'same-origin' })
    .then(r => r.json())
    .then(d => {
        if (d.authenticated) {
            if (d.role === 'superadmin') {
                const navUsers = document.getElementById('nav-users');
                if (navUsers) navUsers.style.display = 'inline-block';
            }
            if (d.role === 'siteadmin') {

                // Ẩn panel Connected Sites dành riêng cho tài khoản Operator
                const connPanel = document.getElementById('connected-sites-panel');
                if (connPanel) connPanel.style.display = 'none';

                const assigned = d.assignedSites || [];
                document.querySelectorAll('.tab-btn').forEach(btn => {
                    const siteAttr = btn.dataset.site;
                    if (siteAttr !== 'All') {
                        if (!assigned.includes(siteAttr)) {
                            btn.style.display = 'none';
                        }
                    }
                });
            }
        } else {
            location.href = '/login.html';
        }
    })
    .catch(() => { location.href = '/login.html'; });


async function logout() {
    await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });
    location.href = '/login.html';
}

refreshAll();

// Kết nối WebSockets để cập nhật tức thì (0 Polling, tối ưu tuyệt đối)
if (typeof io === "undefined") {
    // Fallback polling chậm nếu không tải được socket.io
    console.warn("⚠️ [WebSocket] Link unavailable, fallback to API Polling (10s)");
    setInterval(refreshAll, 10000);
} else {
    const socket = io();
    socket.on("connect", () => {
        console.log("⚡ [WebSocket] Connected to protection gateway server.");
    });

    socket.on("new_log", (log) => {
        console.log("🛡️ [WebSocket] New event received:", log.event);
        // Refresh stats và logs nếu đúng phân vùng hiển thị
        if (currentSite === 'All' || currentSite === log.site) {
            refreshAll();
        }
    });
}