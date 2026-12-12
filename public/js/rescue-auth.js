// Login gate for every rescue page. Shows a login box until an authorised rescue user is signed in.
import * as cloud from './cloud.js';

export async function requireRescue() {
  const existing = await cloud.currentRescueUser();
  if (existing) return existing;

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <form class="card login-box">
        <h2>Rescue team login</h2>
        <label>Email <input id="lEmail" type="email" required autocomplete="username" /></label>
        <label>Password <input id="lPass" type="password" required autocomplete="current-password" /></label>
        <button class="primary" type="submit">Sign in</button>
        <p id="lMsg" class="msg"></p>
        <p class="muted"><a href="/">Back to victim page</a></p>
      </form>`;
    document.body.appendChild(overlay);
    overlay.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = overlay.querySelector('#lMsg');
      msg.textContent = 'Signing in...';
      try {
        const user = await cloud.loginRescue(overlay.querySelector('#lEmail').value, overlay.querySelector('#lPass').value);
        overlay.remove();
        resolve(user);
      } catch (err) {
        msg.textContent = err.code === 'auth/invalid-credential' ? 'Wrong email or password.' : err.message;
      }
    });
  });
}

export function wireLogout() {
  const btn = document.getElementById('logoutBtn');
  if (btn) btn.addEventListener('click', async () => { await cloud.logout(); location.reload(); });
}
