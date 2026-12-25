// #/welcome: shown once after someone claims their invite (not on iPhone: there the same note is on
// the first screen, before the invite is used; see iosSetup in app.js). A short note from the store
// manager, three things the app does, the "put it on your home screen" card, then one button home.
import { esc, icon } from '../ui.js';
import { openInstallSheet, isStandalone } from '../install.js';

const firstName = (name) => {
  const n = String(name || '').trim();
  if (n === 'Store manager') return 'Ziggy';
  return !n || n === 'IT' ? 'there' : n.split(/\s+/)[0];
};

const BULLETS = ['See your tasks and when they’re due', 'Mark them In progress or Done', 'Send a photo, note or voice note with questions (optional)'];

// The note and the list, shared with the iPhone first screen. first: the person's first name, plain text.
export const welcomeNote = (first) => `
  <div class="wl-hero">
    <h1 class="h1 wl-h1">Hi ${esc(first)},</h1>
    <p class="wl-msg">glad to have you on my team! Thank you for joining our new communication tool. Looking forward to working together!</p>
    <p class="wl-sign">— Ziggy</p>
  </div>
  <ul class="wl-bullets">${BULLETS.map((b) => `<li class="wl-bullet"><span class="wl-dot"></span>${esc(b)}</li>`).join('')}</ul>`;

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
        ${welcomeNote(firstName(me.name))}
        ${installCard()}
        <a class="btn btn-primary btn-big wl-go" href="${href}">${label}</a>
      </div>`;
    root.querySelector('#install')?.addEventListener('click', () => openInstallSheet());
  }
};
