// URL state: #/<page>/<arg>?s=<base64url(JSON)>. Works on GitHub Pages without server routing.

export function b64encode(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64decode(s) {
  try {
    let t = s.replace(/-/g, '+').replace(/_/g, '/');
    while (t.length % 4) t += '=';
    const bin = atob(t);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

export function parseHash(hash) {
  const h = (hash || '').replace(/^#/, '');
  const [path, qs = ''] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  const params = new URLSearchParams(qs);
  const s = params.get('s');
  return { page: parts[0] || 'search', arg: parts[1] ? decodeURIComponent(parts[1]) : null, state: s ? b64decode(s) : null };
}

export function buildHash(page, arg, state) {
  let h = '#/' + page;
  if (arg) h += '/' + encodeURIComponent(arg);
  if (state && Object.keys(state).length) h += '?s=' + b64encode(state);
  return h;
}
