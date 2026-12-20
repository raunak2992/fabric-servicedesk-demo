import { useEffect, useState } from 'react';

export type Route =
  | { page: 'desk' } | { page: 'queue' } | { page: 'new' } | { page: 'ticket'; id: string }
  | { page: 'insights' } | { page: 'team' } | { page: 'about' };

/** Hash routes keep deep links working inside the Fabric portal frame and on the protected host. */
export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  const [first, second] = h.split('/');
  switch (first) {
    case 'queue': return { page: 'queue' };
    case 'new': return { page: 'new' };
    case 'ticket': return second ? { page: 'ticket', id: decodeURIComponent(second) } : { page: 'queue' };
    case 'insights': return { page: 'insights' };
    case 'team': return { page: 'team' };
    case 'about': return { page: 'about' };
    default: return { page: 'desk' };
  }
}

export function href(route: Route): string {
  return route.page === 'ticket' ? `#/ticket/${encodeURIComponent(route.id)}` : `#/${route.page}`;
}

export function go(route: Route) { window.location.hash = href(route); }

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => { setRoute(parseHash(window.location.hash)); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
