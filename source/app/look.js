// Appearance: one global look plus an optional look per page. A page's own settings win over the global ones.
const LOOK_DEFAULTS = { theme: 'auto', accent: '', size: 'default', density: 'default', radius: 'default', font: 'default' };
const PAGE_NAMES = { anna: 'Anna', today: 'Calendar', tasks: 'Tasks', track: 'Track', notes: 'Notes', mail: 'Mail', money: 'Money', settings: 'Settings' };
const LOOK_OPTIONS = {
  theme: ['Theme', [['auto', 'System'], ['light', 'Light'], ['dark', 'Dark']]],
  size: ['Text size', [['small', 'Small'], ['default', 'Default'], ['large', 'Large']]],
  density: ['Spacing', [['compact', 'Compact'], ['default', 'Default'], ['roomy', 'Roomy']]],
  radius: ['Corners', [['sharp', 'Sharp'], ['default', 'Default'], ['round', 'Round']]],
  font: ['Font', [['default', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']]]
};
const ACCENTS = [['', 'Default'], ['#1a9a9a', 'Teal'], ['#2fa866', 'Green'], ['#e07b1a', 'Orange'], ['#e0457b', 'Rose'], ['#8b5cf6', 'Violet'], ['#64748b', 'Slate']];
const PAGE_EXTRAS = {
  today: [['zoom', 'Timeline height', 'seg', [['small', 'Compact'], ['default', 'Default'], ['tall', 'Tall']], 'default']],
  tasks: [['showDesc', 'Show descriptions', 'bool', true], ['showDuration', 'Show duration', 'bool', false]],
  notes: [['cardSize', 'Card size', 'seg', [['small', 'Small'], ['default', 'Medium'], ['large', 'Large']], 'default']],
  mail: [['snippets', 'Show message previews', 'bool', true]],
  money: [['tiles', 'Show summary tiles', 'bool', true], ['categories', 'Show category breakdown', 'bool', true]]
};

const lookFor = page => ({ ...LOOK_DEFAULTS, ...S.look.global, ...(S.look.pages[page] || {}) });
const X = (page, key, def) => { const v = (S.look.extras[page] || {})[key]; return v === undefined ? def : v; };

function applyLook(page) {
  const L = lookFor(page), r = document.documentElement;
  if (L.theme === 'auto') r.removeAttribute('data-gro'); else r.setAttribute('data-gro', L.theme);
  if (L.accent) r.style.setProperty('--accent', L.accent); else r.style.removeProperty('--accent');
  r.dataset.groSize = L.size; r.dataset.groDensity = L.density; r.dataset.groRadius = L.radius; r.dataset.groFont = L.font;
}
