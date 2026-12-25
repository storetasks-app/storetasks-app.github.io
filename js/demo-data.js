// Sample data for demo mode (?demo=admin|leader|dept_manager). Nothing here touches the database.
// Names are placeholders, not the store's staff.

const DEPTS = [
  ['Front end', '#E9E4FA'], ['Produce', '#E3F1DA'], ['Grocery', '#D7F0EC'], ['GM', '#E4E9F2'], ['Deli', '#FBE3D9'], ['Bakery', '#F8EBCF'],
  ['Cheese', '#FFF4C2'], ['Pickup', '#DCEBFA'], ['Meat', '#F9DADD'], ['Seafood', '#D3EEF5'], ['Chinese kitchen', '#FCE5C8'],
  ['Pharmacy', '#E2F2E9'], ['Floral', '#F8DFF0'], ['Dairy', '#EEF3FB'], ['Frozen', '#DDF3F8'], ['Overnight', '#E6E3EE']
];
const MGRS = ['Avery', 'Blake', 'Casey', 'Devon', 'Ellis', 'Finley', 'Gray', 'Harper', 'Indigo', 'Jules', 'Kai', 'Logan', 'Morgan', 'Noel', 'Oakley', 'Parker'];

export function demoData(roleParam) {
  const role = ['admin', 'leader', 'dept_manager'].includes(roleParam) ? roleParam : 'admin';
  const departments = DEPTS.map(([name, color], i) => ({ id: i + 1, name, color, sort: i + 1 }));
  const people = [
    { id: 'p-admin', name: 'Store manager', role: 'admin', department_id: null, active: true },
    { id: 'p-it', name: 'IT', role: 'admin', department_id: null, active: true },
    { id: 'p-l1', name: 'Riley', role: 'leader', department_id: null, active: true },
    { id: 'p-l2', name: 'Sam', role: 'leader', department_id: null, active: true },
    ...MGRS.map((name, i) => ({ id: 'p-m' + i, name, role: 'dept_manager', department_id: i + 1, active: true }))
  ];
  const me = people.find((p) => p.role === role && p.id !== 'p-it');
  const mgr = (deptName) => people.find((p) => p.department_id === departments.find((d) => d.name === deptName).id);
  const at = (dayOffset, hour, min = 0) => { const d = new Date(); d.setDate(d.getDate() + dayOffset); d.setHours(hour, min, 0, 0); return d.toISOString(); };
  const T = [
    ['Rotate bananas', 'Produce', 0, 11, 'doing'], ['Order extra citrus', 'Produce', 0, 17, 'todo'], ['Build berry display', 'Produce', 2, 10, 'doing'],
    ['Cull wilted greens', 'Produce', 0, 9, 'done'], ['Restock bags', 'Front end', 0, 16, 'todo'], ['Pull dented cans', 'Grocery', 1, 14, 'todo'],
    ['Soup end-cap', 'Grocery', 2, 10, 'doing'], ['Reset seasonal aisle', 'GM', 3, 9, 'todo'], ['Clean slicer', 'Deli', 0, 18, 'doing'],
    ['Extra rolls for weekend', 'Bakery', 3, 7, 'todo'], ['Holiday cheese platters', 'Cheese', 1, 11, 'todo'], ['Stage morning orders', 'Pickup', 0, 7, 'done'],
    ['Check meat case temps', 'Meat', 0, 8, 'todo'], ['Restock ice bed', 'Seafood', 0, 14, 'doing'], ['Flu shot signs', 'Pharmacy', 2, 9, 'todo'],
    ['Poinsettia display', 'Floral', 0, 15, 'todo'], ['Dairy cooler reset', 'Dairy', 3, 6, 'todo'], ['Clean freezer doors', 'Frozen', 1, 6, 'todo'],
    ['Break down pallets', 'Overnight', 0, 23, 'todo']
  ];
  const tasks = T.map(([title, d, day, hour, status], i) => {
    const owner = mgr(d);
    return {
      id: 't' + i, title, department_id: owner.department_id, owner_id: owner.id, status, due_at: at(day, hour),
      ask_text: i === 2 ? "Use the strawberries and blueberries from today's truck. Sale signs are in the office." : null,
      created_by: 'p-l1', created_at: at(-1, 16), done_at: status === 'done' ? at(0, 9, 12) : null, done_by: status === 'done' ? owner.id : null, deleted_at: null
    };
  });
  tasks.push({ id: 't-lead', title: 'Review weekend schedule', department_id: null, owner_id: 'p-l1', status: 'todo', due_at: at(0, 15), ask_text: null, created_by: 'p-admin', created_at: at(-1, 9), deleted_at: null });
  tasks.push({ id: 't-del', title: 'Move holiday candy to aisle 9', department_id: 3, owner_id: mgr('Grocery').id, status: 'todo', due_at: at(1, 12), created_by: 'p-admin', created_at: at(-3, 9), deleted_at: at(-2, 10) });
  const updates = [
    { id: 'u1', task_id: 't2', author_id: mgr('Produce').id, kind: 'note', body: 'Short on blueberries. Used raspberries instead. Is that ok?', created_at: at(0, 9, 5), is_ask: false },
    { id: 'u2', task_id: 't2', author_id: 'p-l1', kind: 'note', body: 'Yes, that works.', created_at: at(0, 9, 20), is_ask: false }
  ];
  // Inbox samples: updates from department managers, counted back from now so "Today" is never in the future.
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const up = (id, t, kind, min, extra = {}) => ({ id, task_id: t, author_id: tasks.find((x) => x.id === t).owner_id, kind, created_at: ago(min), is_ask: false, ...extra });
  updates.push(
    up('u3', 't6', 'photo', 12, { body: 'End-cap is up. Signs going on after lunch.', media_path: 'demo/endcap.jpg', thumb_path: 'demo/endcap_t.jpg' }),
    up('u4', 't8', 'voice', 55, { media_path: 'demo/slicer.webm', duration_s: 24 }),
    up('u5', 't0', 'note', 140, { body: 'Rotated. Two cases too ripe, marked down.' }),
    up('u6', 't13', 'note', 60 * 20, { body: 'Ice machine is slow. Used the backup bin for now.' }),
    up('u7', 't15', 'photo', 60 * 26, { body: 'Front table done. Moving the rest to the entrance tomorrow.', media_path: 'demo/poinsettia.jpg', thumb_path: 'demo/poinsettia_t.jpg' }),
    up('u8', 't10', 'voice', 60 * 29, { media_path: 'demo/cheese.webm', duration_s: 41 }),
    up('u9', 't18', 'note', 60 * 70, { body: 'Half done. Truck came late, finishing tonight.' })
  );
  updates.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const reads = ['u1', 'u5', 'u7', 'u8', 'u9']; // already opened in the demo
  return { me: { person: me, role }, people, departments, tasks, updates, reads };
}
