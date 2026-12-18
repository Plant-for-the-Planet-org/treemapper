// Left menu for the guide. One list for all pages; the current section is marked as you scroll.
const pages = [
  { href: 'index.html', title: 'Overview', items: [
    ['who-we-design-for', 'Who we design for'],
    ['principles', 'Principles'],
    ['photos', 'Photos'],
    ['for-agents-and-developers', 'For agents and developers']
  ] },
  { href: 'foundations.html', title: 'Color and type', items: [
    ['color', 'Color'],
    ['type', 'Type'],
    ['space-radius-and-size', 'Space, radius and size']
  ] },
  { href: 'components.html', title: 'Components', items: [
    ['button', 'Button'],
    ['status-pill', 'Status pill'],
    ['text-input', 'Text input'],
    ['intervention-card', 'Intervention card'],
    ['map-and-its-controls', 'Map and its controls'],
    ['select', 'Select'],
    ['choices', 'Checkbox, radio, switch'],
    ['tabs-and-segments', 'Tabs and segments'],
    ['dialog-and-sheet', 'Dialog and sheet'],
    ['toast', 'Toast'],
    ['empty-and-offline', 'Empty and offline'],
    ['species-picker', 'Species picker'],
    ['photo-tile', 'Photo capture'],
    ['stat-card', 'Stat card'],
    ['icons', 'Icons']
  ] },
  { href: 'screens.html', title: 'Screens', items: [
    ['map-home', 'Map home'],
    ['interventions', 'Interventions'],
    ['add-tree', 'Add a tree']
  ] }
]

const here = location.pathname.split('/').pop() || 'index.html'
const side = document.querySelector('.side')
side.innerHTML = pages.map((p) => {
  const current = p.href === here
  const links = p.items.map(([id, label]) =>
    `<li><a href="${current ? '' : p.href}#${id}" data-id="${current ? id : ''}">${label}</a></li>`).join('')
  return `<div class="side-group"><a class="side-page${current ? ' current' : ''}" href="${p.href}"${current ? ' aria-current="page"' : ''}>${p.title}</a><ul>${links}</ul></div>`
}).join('') + '<div class="side-files"><a href="../DESIGN.md">DESIGN.md</a><a href="../tokens/tokens.json">tokens.json</a></div>'

// Mark the section in view.
const links = [...side.querySelectorAll('a[data-id]:not([data-id=""])')]
const mark = (id) => links.forEach((a) => a.classList.toggle('active', a.dataset.id === id))
const sections = links.map((a) => document.getElementById(a.dataset.id)).filter(Boolean)
const onScroll = () => {
  let id = sections[0] && sections[0].id
  for (const s of sections) if (s.getBoundingClientRect().top < 140) id = s.id
  if (innerHeight + scrollY >= document.body.scrollHeight - 4 && sections.length) id = sections[sections.length - 1].id
  mark(id)
}
addEventListener('scroll', onScroll, { passive: true })
onScroll()
