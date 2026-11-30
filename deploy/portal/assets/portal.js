// Direct game entrance: legacy /avalon routes redirect cleanly to root /
const url = new URL(location.href);
if (url.pathname === '/avalon' || url.pathname === '/avalon/') {
  location.replace('/' + url.search + url.hash);
} else if (url.pathname.startsWith('/avalon/')) {
  location.replace(url.pathname.replace(/^\/avalon/, '') + url.search + url.hash);
}

