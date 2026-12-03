/* Lightweight API client with JWT persistence */
const API = (() => {
  const KEY = 'dh.token';
  let token = localStorage.getItem(KEY) || null;
  const setToken = (t) => {
    token = t;
    t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY);
  };

  async function request(path, { method = 'GET', body, form } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(`/api${path}`, { method, headers, body: payload });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
    if (!res.ok) {
      if (res.status === 401) setToken(null);
      throw new Error((data && data.error) || `Request failed (${res.status})`);
    }
    return data;
  }

  return {
    setToken,
    get token() { return token; },
    get: (p) => request(p),
    post: (p, b) => request(p, { method: 'POST', body: b }),
    put: (p, b) => request(p, { method: 'PUT', body: b }),
    patch: (p, b) => request(p, { method: 'PATCH', body: b }),
    del: (p) => request(p, { method: 'DELETE' }),
    upload: (formData) => request('/uploads', { method: 'POST', form: formData })
  };
})();
