// #/welcome: shown once after someone claims their invite. A short note from the store manager,
// the "put it on your home screen" card, then one button to the person's home screen.
import { esc, icon } from '../ui.js';
import { openInstallSheet, isStandalone } from '../install.js';

const firstName = (name) => {
  const n = String(name || '').trim();
  if (n === 'Store manager') return 'Ziggy';
  return !n || n === 'IT' ? 'there' : n.split(/\s+/)[0];
};

const installCard = () => (isStandalone ? '' : `
  <div class="card wl-install">
    <div class="wl-title">Put it on your home screen</div>
    <p class="lead wl-small">It opens like any other app, no app store needed.</p>
    <button class="btn btn-outline btn-big" id="install">${icon('M12 4v12M6 10l6 6 6-6M5 20h14', 18)}Install app</button>
  </div>`);

export default {
  render(root, { role, me }) {
    // Same place app.js treats as home: My tasks for department managers, Inbox for everyone else.
    const [href, label] = role === 'dept_manager' ? ['#/my', 'See my tasks'] : ['#/inbox', 'Go to Inbox'];
    root.innerHTML = `
      <div class="screen pad wl">
        <div class="brand"><span class="brand-mark">✓</span>Store Tasks</div>
        <div class="wl-hero">
          <h1 class="h1 wl-h1">Hi ${esc(firstName(me.name))},</h1>
          <p class="wl-msg">glad to have you on my team! Thank you for joining our new communication tool. Looking forward to working together!</p>
          <p class="wl-sign">— Ziggy</p>
        </div>
        ${installCard()}
        <a class="btn btn-primary btn-big wl-go" href="${href}">${label}</a>
      </div>`;
    root.querySelector('#install')?.addEventListener('click', () => openInstallSheet());
  }
};
