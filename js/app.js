import { DRILLS } from './drills.js';
import { drillView } from './drillview.js';
import { tableView } from './tableview.js';
import { homeView, leaksView, logView, sheetView } from './pages.js';
import { initSide, setCurrentCards } from './side.js';
import { sync, onLogChange, serverState, allRecords } from './log.js';

const view = document.getElementById('view');
const status = document.getElementById('status');
let leave = null;

function route() {
  if (leave) leave();
  leave = null;
  setCurrentCards([]);
  const [page, arg] = location.hash.slice(1).split('/');
  // A fresh container per screen, so old timers cannot draw over the new one.
  const root = document.createElement('div');
  view.replaceChildren(root);
  if (page === 'drill' && Object.hasOwn(DRILLS, arg)) drillView(root, arg);
  else if (page === 'table') leave = tableView(root);
  else if (page === 'leaks') leaksView(root);
  else if (page === 'log') logView(root);
  else if (page === 'sheet') sheetView(root);
  else homeView(root);
  const current = ['table', 'leaks', 'log', 'sheet'].includes(page) ? page : 'home';
  for (const a of document.querySelectorAll('nav a')) {
    if (a.getAttribute('href') === `#${current}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
}

function showStatus() {
  const waiting = allRecords().filter((r) => !r.synced).length;
  status.textContent = serverState === 'saving'
    ? (waiting ? 'Saving to the laptop log…' : 'Saved to the laptop log.')
    : serverState === 'offline' ? 'Hands are saved on this device only.' : '';
}

initSide(document.getElementById('side'), document.getElementById('side-toggle'));
window.addEventListener('hashchange', route);
onLogChange(showStatus);
route();
sync().then(showStatus);
// Retry anything unsaved, e.g. after the laptop wakes up.
setInterval(() => { if (allRecords().some((r) => !r.synced)) sync(); }, 20000);
