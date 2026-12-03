(function (root) {
  'use strict';

  function wrapSvg(paths, viewBox, cls) {
    return (
      '<svg class="svg-icon ' +
      (cls || '') +
      '" viewBox="' +
      (viewBox || '0 0 24 24') +
      '" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      paths +
      '</svg>'
    );
  }

  const LOCATION_PATHS = {
    // 0: Porto — anchor
    0: '<circle cx="12" cy="5" r="2"/><line x1="12" y1="7" x2="12" y2="21"/><line x1="8" y1="10" x2="16" y2="10"/><path d="M5 14a7 7 0 0 0 14 0"/><polyline points="4 15 5 14 7 15"/><polyline points="20 15 19 14 17 15"/>',
    // 1: Praça — fountain / plaza arch
    1: '<path d="M4 20h16"/><path d="M7 20v-4h10v4"/><path d="M12 16V9"/><path d="M12 9c-2-3-5-2.5-5 0"/><path d="M12 9c2-3 5-2.5 5 0"/><circle cx="12" cy="5.5" r="1"/>',
    // 2: Farol — lighthouse & beam
    2: '<polygon points="9 20 10.5 9 13.5 9 15 20"/><rect x="10" y="6" width="4" height="3" rx="0.5"/><path d="M12 4v2"/><line x1="6" y1="20" x2="18" y2="20"/><line x1="16" y1="7" x2="21" y2="5"/><line x1="16" y1="8.5" x2="21" y2="10"/><line x1="8" y1="7" x2="3" y2="5"/>',
    // 3: Mercado — market awning
    3: '<path d="M3 9l2-4h14l2 4"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 11v9h14v-9"/><line x1="9" y1="20" x2="9" y2="14"/><line x1="15" y1="20" x2="15" y2="14"/>',
    // 4: Prefeitura — civic dome & columns
    4: '<line x1="3" y1="20" x2="21" y2="20"/><line x1="6" y1="20" x2="6" y2="12"/><line x1="10" y1="20" x2="10" y2="12"/><line x1="14" y1="20" x2="14" y2="12"/><line x1="18" y1="20" x2="18" y2="12"/><path d="M4 12h16"/><path d="M7 12a5 5 0 0 1 10 0"/><line x1="12" y1="7" x2="12" y2="4"/>',
    // 5: Mansão — wrought iron gate & gable
    5: '<path d="M3 20h18"/><path d="M5 20V9l7-5 7 5v11"/><path d="M9 20v-6a3 3 0 0 1 6 0v6"/><line x1="12" y1="11" x2="12" y2="20"/>',
    // 6: Beco — noir streetlamp
    6: '<path d="M6 20h6"/><path d="M9 20V6a3 3 0 0 1 3-3h3"/><polygon points="13 7 17 7 16 11 14 11"/><line x1="15" y1="3" x2="15" y2="7"/><line x1="12" y1="13" x2="11" y2="15"/><line x1="18" y1="13" x2="19" y2="15"/>',
    // 7: Hospital — crisp medical cross building
    7: '<rect x="5" y="4" width="14" height="16" rx="1.5"/><line x1="12" y1="8" x2="12" y2="14"/><line x1="9" y1="11" x2="15" y2="11"/><line x1="9" y1="20" x2="9" y2="17"/><line x1="15" y1="20" x2="15" y2="17"/>',
    // 8: Estação — express train arch
    8: '<rect x="6" y="4" width="12" height="13" rx="2"/><line x1="6" y1="11" x2="18" y2="11"/><circle cx="9.5" cy="14" r="1"/><circle cx="14.5" cy="14" r="1"/><line x1="8" y1="17" x2="6" y2="21"/><line x1="16" y1="17" x2="18" y2="21"/>'
  };

  const UI_PATHS = {
    search: '<circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16" y2="16"/>',
    mask: '<path d="M4 8c4-2 12-2 16 0v4c0 4-3.5 7-8 7s-8-3-8-7V8z"/><path d="M7.5 11.5h3"/><path d="M13.5 11.5h3"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    ship: LOCATION_PATHS[0],
    train: LOCATION_PATHS[8],
    soundOn: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
    soundOff: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>',
    guide: '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.7.5 1.2 1.3 1.3 2.1h4.4c.1-.8.6-1.6 1.3-2.1A6 6 0 0 0 12 3z"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5v-13z"/><line x1="8" y1="7" x2="16" y2="7"/><line x1="8" y1="11" x2="14" y2="11"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a4.5 4.5 0 0 1 5 4.5"/>',
    user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="11 18 5 12 11 6"/>',
    pin: '<path d="M12 17v5"/><path d="M7 4h10l-1.5 6 2 3H6.5l2-3L7 4z"/>',
    stamp: '<path d="M5 20h14"/><path d="M6 16h12v2H6z"/><path d="M10 16v-3a2 2 0 1 1 4 0v3"/><circle cx="12" cy="6" r="2.5"/>',
    handcuffs: '<circle cx="7.5" cy="14.5" r="3.5"/><circle cx="16.5" cy="14.5" r="3.5"/><path d="M9.5 11.5L12 7l2.5 4.5"/>',
    star: '<polygon points="12 3 14.8 8.8 21 9.6 16.5 14 17.6 20.2 12 17.2 6.4 20.2 7.5 14 3 9.6 9.2 8.8 12 3"/>',
    undo: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    sparkles: '<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/>'
  };

  function location(cellId) {
    return wrapSvg(LOCATION_PATHS[cellId] || LOCATION_PATHS[4], '0 0 24 24', 'svg-loc');
  }

  function ui(name) {
    return wrapSvg(UI_PATHS[name] || UI_PATHS.search, '0 0 24 24', 'svg-ui');
  }

  function suspectAvatar(suspect) {
    const fill = (suspect && suspect.color) || '#6b7585';
    return (
      '<svg class="svg-avatar" viewBox="0 0 32 32" aria-hidden="true">' +
      '<circle cx="16" cy="16" r="15" fill="' + fill + '" fill-opacity="0.22" stroke="' + fill + '" stroke-width="1.5"/>' +
      '<path d="M8 26c1.2-4.2 4.3-6 8-6s6.8 1.8 8 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '<circle cx="16" cy="13.5" r="3.6" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
      '<path d="M10.5 10.5h11M12.5 10.5l1.2-3.5h4.6l1.2 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>'
    );
  }

  const InfiltradoIcons = {
    location: location,
    ui: ui,
    suspectAvatar: suspectAvatar
  };

  root.InfiltradoIcons = InfiltradoIcons;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = InfiltradoIcons;
  }
})(typeof window !== 'undefined' ? window : globalThis);
