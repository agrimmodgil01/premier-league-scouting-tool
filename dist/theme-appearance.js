const themesById = new Map(teamThemes.map(club => [club.id, club]));
const themeAssetBase = location.href.startsWith('about:srcdoc') ? 'app/static/' :
  location.hostname === 'appassets.androidplatform.net' ? './' : '../static/';

function applyClubTheme(id) {
  const root = document.documentElement;
  const club = themesById.get(id);
  root.dataset.theme = club?.id || 'default';
  root.toggleAttribute('data-club-theme', Boolean(club));
  for (const property of ['--accent', '--club-secondary', '--stadium-image', '--splash-image', '--crest-image']) {
    root.style.removeProperty(property);
  }
  if (!club) return;
  root.style.setProperty('--accent', club.accent);
  root.style.setProperty('--club-secondary', club.secondary);
  // Old Trafford's two existing images are supplied by the stylesheet.
  if (club.code !== 1) {
    const image = path => 'url("' + new URL(themeAssetBase + path, document.baseURI).href + '")';
    root.style.setProperty('--stadium-image', image(club.photo));
    root.style.setProperty('--splash-image', image(club.splash || club.photo));
    root.style.setProperty('--crest-image', image(club.crest));
  }
}

try { applyClubTheme(localStorage.getItem('touchline-theme')); }
catch { applyClubTheme('default'); }
