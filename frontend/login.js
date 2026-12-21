const password = document.getElementById('password');
const toggle = document.getElementById('toggle-password');
toggle.addEventListener('click', () => {
  const show = password.type === 'password';
  password.type = show ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(show));
  toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});
document.getElementById('login-form').addEventListener('submit', event => {
  event.preventDefault();
  event.currentTarget.reset();
  window.location.assign('/campus');
});
