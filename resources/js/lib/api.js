import axios from 'axios';

const api = axios.create({
    baseURL: '/api',
    withCredentials: true,
    withXSRFToken: true,
    headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
});

api.interceptors.response.use(
    (r) => r,
    (err) => {
        const s = err.response?.status;
        if (s === 419) window.location.reload(); // session/CSRF expired
        if (s === 401 && !/^\/(login|verify)/.test(window.location.pathname)) window.location.href = '/login';
        return Promise.reject(err);
    },
);

/** Turns a Laravel error response into {message, fields}. */
export function errorOf(err) {
    const d = err.response?.data || {};
    return { message: d.message || err.message || 'Something went wrong', fields: d.errors || {} };
}

export default api;
