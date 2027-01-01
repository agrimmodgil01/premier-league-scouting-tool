const themesById = new Map(teamThemes.map(club => [club.id, club]));
const themeAssetBase = location.href.startsWith('about:srcdoc') ? 'app/static/' :
  location.hostname === 'appassets.androidplatform.net' ? './' : '../static/';

const themeImage = path => 'url("' + new URL(themeAssetBase + path, document.baseURI).href + '")';
// Old Trafford's image is supplied by the stylesheet.
const groundImage = club => !club ? '' : club.code === 1 ? 'var(--old-trafford)' :
  club.photo ? themeImage(club.photo) : 'none';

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
  root.style.setProperty('--crest-image', themeImage(club.crest));
  // Old Trafford's two existing images are supplied by the stylesheet.
  // A club without a photo keeps the default stadium.
  if (club.code !== 1 && club.photo) {
    root.style.setProperty('--stadium-image', themeImage(club.photo));
    root.style.setProperty('--splash-image', themeImage(club.splash || club.photo));
  }
}

try { applyClubTheme(localStorage.getItem('touchline-theme')); }
catch { applyClubTheme('default'); }
