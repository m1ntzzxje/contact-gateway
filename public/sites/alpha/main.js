const GATEWAY_URL = '/api/contact';
const siteIdentifier = atob('a2V5LXNpdGUtYWxwaGE=');

// Ghi lại thời điểm load trang (đơn vị Giây)
const _page_load_time = Math.floor(Date.now() / 1000);

let honeypotToken = '';
let dynamicFields = [];

// Hàm fetch setup honeypot từ gateway
async function setupHoneypot() {
  try {
    const res = await fetch(`${GATEWAY_URL}/setup`, {
      method: 'GET',
      headers: { 'x-api-key': siteIdentifier }
    });
    if (res.ok) {
      const data = await res.json();
      honeypotToken = data.token;
      dynamicFields = data.fields;

      const hpFieldContainer = document.querySelector('.hp-field');
      if (hpFieldContainer) {
        const oldDynamic = hpFieldContainer.querySelectorAll('.dynamic-hp');
        oldDynamic.forEach(el => el.remove());

        dynamicFields.forEach(field => {
          const label = document.createElement('label');
          label.setAttribute('for', `hp-${field}`);
          label.className = 'dynamic-hp';
          label.textContent = field.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());

          const input = document.createElement('input');
          input.type = 'text';
          input.id = `hp-${field}`;
          input.name = field;
          input.className = 'dynamic-hp';
          input.setAttribute('tabindex', '-1');
          input.setAttribute('autocomplete', 'off');

          hpFieldContainer.appendChild(label);
          hpFieldContainer.appendChild(input);
        });
      }
    }
  } catch (err) {
    console.warn('[Honeypot Setup Warning] Failed to fetch dynamic honeypot, using legacy fallback.', err);
  }
}

// Chạy thiết lập khi load DOM
document.addEventListener('DOMContentLoaded', setupHoneypot);

document.getElementById('contactForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('submitBtn');
  const msg = document.getElementById('status-msg');
  btn.disabled = true;
  btn.textContent = 'Sending...';
  msg.style.display = 'none';

  // ─── Sinh vân tay trình duyệt trước khi gửi ──────────────────────
  let deviceFingerprint = 'no-fp';
  if (typeof generateDeviceFingerprint === 'function') {
    try {
      deviceFingerprint = await generateDeviceFingerprint();
    } catch (fpErr) {
      console.warn('[Fingerprint] Failed to generate:', fpErr);
    }
  }

  // Xây dựng payload
  const payload = {
    name: document.getElementById('name').value,
    email: document.getElementById('email').value,
    message: document.getElementById('message').value,
    phone: document.getElementById('phone').value,
    website: document.getElementById('website').value,
    fax: document.getElementById('fax').value,
    _load_time: _page_load_time,
    _client_fingerprint: deviceFingerprint,           // ← Vân tay trình duyệt
    'cf-turnstile-response': document.querySelector('[name="cf-turnstile-response"]')?.value
  };

  // Đính kèm Token và Dynamic Fields nếu có
  if (honeypotToken) {
    payload._honeypot_token = honeypotToken;
    dynamicFields.forEach(field => {
      payload[field] = document.getElementById(`hp-${field}`)?.value || '';
    });
  }

  try {
    const res = await fetch(GATEWAY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': siteIdentifier
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok && data.status === 'success') {
      msg.className = 'success';
      msg.textContent = "✅ Message sent! We'll be in touch soon.";
      document.getElementById('contactForm').reset();
      setupHoneypot();
    } else {
      msg.className = 'error';
      msg.textContent = '⛔ ' + (data.message || 'Request blocked by security gateway.');
    }
  } catch (err) {
    console.warn('[Submission Error]', err);
    msg.className = 'error';
    msg.textContent = '❌ Cannot connect to gateway. Is the server running?';
  }

  msg.style.display = 'block';
  btn.disabled = false;
  btn.textContent = 'Send Message →';
});
