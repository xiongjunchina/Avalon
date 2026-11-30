// Direct game entrance: when visiting portal root, immediately forward to the unified game SPA
const url = new URL(location.href);
if (url.pathname === '/') {
  location.replace('/avalon/' + url.search + url.hash);
}
