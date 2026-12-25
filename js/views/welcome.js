// #/welcome: shown once after someone claims their invite.
import { esc, deptPill, icon } from '../ui.js';
import { openInstallSheet, isStandalone } from '../install.js';

const BULLETS = {
  dept_manager: ['See every department\'s tasks', 'Mark yours In progress or Done', 'Add a photo, note or voice note'],
  leader: ['Add and assign tasks', 'Text people and share a department\'s list', 'Add updates to any task'],
  admin: ['Add and assign tasks', 'Text people and share a department\'s list', 'Add updates to any task', 'Invite and remove people']
};

const firstName = (name) => {
  const n = String(name || '').trim();
  if (n === 'Store manager') return 'Ziggy';
  return !n || n === 'IT' ? 'there' : n.split(/\s+/)[0];
};

function intro(role, dept) {
  if (role === 'dept_manager') return `Your store manager added you as the ${deptPill(dept)} department manager. Your tasks will show up here.`;
  if (role === 'leader') return 'Your store manager added you as an assistant store leader.';
  return 'You\'re an admin: you can add tasks, invite people and manage the team.';
}

const installCard = () => (isStandalone ? '' : `
  <div class="card wl-install">
    <div class="wl-title">Put it on your home screen</div>
    <p class="lead wl-small">It opens like any other app, no app store needed.</p>
    <button class="btn btn-outline btn-big" id="install">${icon('M12 4v12M6 10l6 6 6-6M5 20h14', 18)}Install app</button>
  </div>`);

export default {
  render(root, { store, role, me }) {
    const bullets = (BULLETS[role] || BULLETS.leader).map((b) => `<li class="wl-bullet"><span class="wl-dot"></span>${esc(b)}</li>`).join('');
    const dept = store.dept(me.department_id);
    const [href, label] = role === 'dept_manager' ? ['#/my', 'See my tasks'] : ['#/board', 'Go to the board'];
    root.innerHTML = `
      <div class="screen pad wl">
        <div class="brand"><span class="brand-mark">✓</span>Store Tasks</div>
        <div class="wl-hero">
          <h1 class="h1 wl-h1">Hi ${esc(firstName(me.name))},<br>you're in.</h1>
          <p class="lead">${intro(role, dept)}</p>
        </div>
        ${installCard()}
        <div class="wl-list">
          <div class="label">What you can do</div>
          <ul class="wl-bullets">${bullets}</ul>
        </div>
        <a class="btn btn-primary btn-big wl-go" href="${href}">${label}</a>
        <p class="muted wl-note">This invite link worked once and is now tied to this phone.</p>
      </div>`;
    root.querySelector('#install')?.addEventListener('click', () => openInstallSheet());
  }
};
