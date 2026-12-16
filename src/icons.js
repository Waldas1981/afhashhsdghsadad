const paths = {
  download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
  upload: '<path d="M12 16V4m0 0 4 4m-4-4L8 8"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2.7 6.5M3 11V5m0 6h6"/>',
  replace: '<path d="M4 7h14m0 0-3-3m3 3-3 3M20 17H6m0 0 3 3m-3-3 3-3"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-5 3 3 3-4 5 6"/>',
  music: '<path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  sparkles: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3ZM19 3v4m-2-2h4M5 17v4m-2-2h4"/>',
  wand: '<path d="m4 20 11-11 3 3L7 23m6-16 3 3M5 3v4M3 5h4m12 9v4m-2-2h4M16 3v4m-2-2h4"/>',
  expand: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>',
  fit: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M8 8h8v8H8z"/>',
  split: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 3v18M8 9l-2 3 2 3m8-6 2 3-2 3"/>',
  play: '<path d="m8 5 11 7-11 7V5Z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  timeline: '<path d="M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4m-8 3v4"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16m10-16v16M3 8h4m-4 8h4m10-8h4m-4 8h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  vignette: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>',
  letterbox: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 8h18M3 16h18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
};

export function icon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ''}</svg>`;
}

export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((node) => { node.innerHTML = icon(node.dataset.icon); });
}
