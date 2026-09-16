const form = document.getElementById('loginForm');
    const alert = document.getElementById('alert-error');
    const alertMsg = document.getElementById('alert-msg');
    const btn = document.getElementById('loginBtn');
    const btnText = document.getElementById('btn-text');

    // Nếu đã đăng nhập thì redirect
    fetch('/auth/verify')
        .then(r => r.json())
        .then(d => { if (d.authenticated) location.href = '/dashboard.html'; })
        .catch(() => {});

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        alert.classList.remove('show');
        btn.disabled = true;
        btnText.innerHTML = '<div class="spinner"></div>';

        try {
            const res = await fetch('/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                    username: document.getElementById('username').value,
                    password: document.getElementById('password').value
                })
            });
            const data = await res.json();

            if (res.ok && data.status === 'success') {
                btnText.textContent = '✅ Thành công!';
                setTimeout(() => { location.href = '/dashboard.html'; }, 600);
            } else {
                alertMsg.textContent = data.message || 'Sai tên đăng nhập hoặc mật khẩu.';
                alert.classList.add('show');
                btn.disabled = false;
                btnText.textContent = 'Đăng nhập';
            }
        } catch (err) {
            console.error('Login failed:', err);
            alertMsg.textContent = 'Không thể kết nối đến server.';
            alert.classList.add('show');
            btn.disabled = false;
            btnText.textContent = 'Đăng nhập';
        }
    });