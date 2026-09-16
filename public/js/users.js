let allUsers = [];

// ─── 1. KIỂM TRA BẢO MẬT PHÂN QUYỀN TRÊN CLIENT ─────────────────────────────
fetch('/auth/verify', { credentials: 'same-origin' })
    .then(r => r.json())
    .then(d => {
        if (d.authenticated) {
            if (d.role === 'superadmin') {
                // Superadmin được cấp quyền -> Hiện menu điều hướng
                const navUsers = document.getElementById('nav-users');
                if (navUsers) navUsers.style.display = 'inline-block';

                // Tải danh sách người dùng ban đầu
                fetchUsersList();
            } else {
                // Operator lẻ bị từ chối truy cập, redirect về Dashboard
                location.href = '/dashboard.html';
            }
        } else {
            location.href = '/login.html';
        }
    })
    .catch(() => { location.href = '/login.html'; });

// ─── 2. TẢI VÀ HIỂN THỊ DANH SÁCH TÀI KHOẢN ─────────────────────────────────────
async function fetchUsersList() {
    try {
        const res = await fetch('/api/admin/users', { credentials: 'same-origin' });
        const json = await res.json();

        if (res.ok && json.status === 'success') {
            allUsers = json.data;
            document.getElementById('user-count').textContent = `${allUsers.length} accounts`;
            renderUsersTable(allUsers);
            document.getElementById('last-updated').textContent = 'Updated ' + new Date().toLocaleTimeString('vi-VN');
        } else {
            console.error('Failed to fetch users:', json.message);
        }
    } catch (e) {
        console.error('Fetch users error', e);
    }
}

function renderUsersTable(users) {
    const tbody = document.getElementById('user-table-body');
    if (users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="color:var(--muted);text-align:center">No user accounts found.</td></tr>';
        return;
    }

    tbody.replaceChildren(); // clear

    users.forEach(user => {
        const date = new Date(user.createdAt);
        const dateStr = date.toLocaleDateString('vi-VN') + ' ' + date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

        const tr = document.createElement('tr');

        // Col 1 – username
        const tdUser = document.createElement('td');
        tdUser.style.cssText = 'font-weight:600;color:var(--blue)';
        tdUser.textContent = user.username;
        tr.appendChild(tdUser);

        // Col 2 – role badge (static strings only)
        const tdRole = document.createElement('td');
        const roleBadge = document.createElement('span');
        if (user.role === 'superadmin') {
            roleBadge.className = 'role-badge super';
            roleBadge.textContent = 'Super Admin';
        } else {
            roleBadge.className = 'role-badge operator';
            roleBadge.textContent = 'Operator';
        }
        tdRole.appendChild(roleBadge);
        tr.appendChild(tdRole);

        // Col 3 – assigned sites
        const tdSites = document.createElement('td');
        if (user.role === 'superadmin') {
            const s = document.createElement('span');
            s.className = 'site-capsule all';
            s.textContent = 'All Access';
            tdSites.appendChild(s);
        } else if (!user.assignedSites || user.assignedSites.length === 0) {
            const s = document.createElement('span');
            s.style.cssText = 'color:var(--red);font-size:0.75rem;';
            s.textContent = 'None assigned';
            tdSites.appendChild(s);
        } else {
            user.assignedSites.forEach(site => {
                const s = document.createElement('span');
                s.className = 'site-capsule';
                s.textContent = site;          // safe – textContent never executes HTML
                tdSites.appendChild(s);
            });
        }
        tr.appendChild(tdSites);

        // Col 4 – date
        const tdDate = document.createElement('td');
        tdDate.textContent = dateStr;
        tr.appendChild(tdDate);

        // Col 5 – action buttons
        const tdAction = document.createElement('td');
        tdAction.style.textAlign = 'right';

        const btnEdit = document.createElement('button');
        btnEdit.className = 'btn-tbl edit';
        btnEdit.textContent = '⚙ Config';
        btnEdit.addEventListener('click', () => startEdit(user._id));
        tdAction.appendChild(btnEdit);

        const btnDel = document.createElement('button');
        btnDel.className = 'btn-tbl delete';
        btnDel.textContent = '🗑 Purge';
        btnDel.addEventListener('click', () => deleteUser(user._id, user.username));
        tdAction.appendChild(btnDel);

        tr.appendChild(tdAction);
        tbody.appendChild(tr);
    });
}

// ─── 3. ĐIỀU HƯỚNG HIỂN THỊ FORM ĐỘNG THEO ROLE OPR ─────────────────────────
function toggleRoleUI() {
    const role = document.getElementById('role').value;
    const sitesGroup = document.getElementById('sites-field-group');
    if (role === 'superadmin') {
        sitesGroup.style.display = 'none';
    } else {
        sitesGroup.style.display = 'block';
    }
}

// ─── 4. BIÊN TẬP (EDIT GIAO DIỆN) ──────────────────────────────────────────
function startEdit(id) {
    const user = allUsers.find(u => u._id === id);
    if (!user) return;

    const errorDiv = document.getElementById('form-error');
    errorDiv.style.display = 'none';

    // Đẩy giá trị vào form
    document.getElementById('edit-id').value = user._id;

    const nameInput = document.getElementById('username');
    nameInput.value = user.username;
    nameInput.disabled = true; // Không được sửa username

    const passInput = document.getElementById('password');
    passInput.value = '';
    passInput.required = false; // Khi edit thì mật khẩu không bắt buộc nhập

    document.getElementById('role').value = user.role;

    // Tự động bỏ chọn hoặc chọn checkbox assignedSites
    const checkBoxes = document.getElementsByName('assignedSites');
    checkBoxes.forEach(box => {
        box.checked = user.assignedSites ? user.assignedSites.includes(box.value) : false;
    });

    toggleRoleUI();

    // Thay đổi trạng thái hiển thị Form
    document.getElementById('form-title').innerText = `⚙ Edit Operator: ${user.username}`;
    document.getElementById('btnSubmit').innerText = 'Save Changes';
    document.getElementById('btnCancel').style.display = 'block';
    document.getElementById('pass-label').innerText = 'New Password (Optional)';
    document.getElementById('pass-hint').style.display = 'block';
}

function resetForm() {
    const errorDiv = document.getElementById('form-error');
    errorDiv.style.display = 'none';

    document.getElementById('edit-id').value = '';

    const nameInput = document.getElementById('username');
    nameInput.value = '';
    nameInput.disabled = false;

    const passInput = document.getElementById('password');
    passInput.value = '';
    passInput.required = true;

    document.getElementById('role').value = 'siteadmin';

    const checkBoxes = document.getElementsByName('assignedSites');
    checkBoxes.forEach(box => box.checked = false);

    toggleRoleUI();

    document.getElementById('form-title').innerText = '⚡ Add New Operator';
    document.getElementById('btnSubmit').innerText = 'Create Account';
    document.getElementById('btnCancel').style.display = 'none';
    document.getElementById('pass-label').innerText = 'Password';
    document.getElementById('pass-hint').style.display = 'none';
}

// ─── 5. SUBMIT LƯU TÀI KHOẢN (CREATE / UPDATE) ──────────────────────────────
document.getElementById('userForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorDiv = document.getElementById('form-error');
    errorDiv.style.display = 'none';

    const editId = document.getElementById('edit-id').value;
    const isEdit = editId !== '';

    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const role = document.getElementById('role').value;

    // Lấy các site được chọn
    const checkBoxes = document.getElementsByName('assignedSites');
    const assignedSites = [];
    checkBoxes.forEach(box => {
        if (box.checked) assignedSites.push(box.value);
    });

    const payload = { role, assignedSites };
    if (!isEdit) {
        payload.username = username;
        payload.password = password;
    } else if (password && password.trim() !== '') {
        payload.password = password;
    }

    try {
        const url = isEdit ? `/api/admin/users/${editId}` : '/api/admin/users';
        const method = isEdit ? 'PUT' : 'POST';

        const res = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(payload)
        });

        const json = await res.json();

        if (res.ok && json.status === 'success') {
            resetForm();
            fetchUsersList();
        } else {
            errorDiv.innerText = json.message || 'Lỗi khi xử lý thao tác.';
            errorDiv.style.display = 'block';
        }
    } catch (err) {
        console.error("Submit user form failed:", err.message || err);
        errorDiv.innerText = 'Cannot connect to Gateway Server.';
        errorDiv.style.display = 'block';
    }
});

// ─── 6. XÓA OPERATOR (PURGE USER) ──────────────────────────────────────────
async function deleteUser(id, username) {
    if (!confirm(`Purge operator "${username}" permanently? They will immediately lose access.`)) return;

    try {
        const res = await fetch(`/api/admin/users/${id}`, {
            method: 'DELETE',
            credentials: 'same-origin'
        });
        const json = await res.json();

        if (res.ok && json.status === 'success') {
            fetchUsersList();
        } else {
            alert(json.message || 'Error deleting account.');
        }
    } catch (e) {
        console.error("Delete user failed:", e.message || e);
        alert('Network connection error.');
    }
}

// ─── 7. LOGOUT ─────────────────────────────────────────────────────────────
async function logout() {
    await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });
    location.href = '/login.html';
}

// ─── 8. SANITIZATION ───────────────────────────────────────────────────────
function escHtml(str) {
    return String(str || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
}
function escJs(str) {
    const bs = String.fromCodePoint(92);
    return String(str || '')
        .replaceAll(bs, bs + bs)
        .replaceAll("'", bs + "'");
}
