import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from './api';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
    const [state, setState] = useState({ loading: true, me: null });

    const refresh = useCallback(async () => {
        try {
            const { data } = await api.get('/me');
            setState({ loading: false, me: data });
            return data;
        } catch {
            setState({ loading: false, me: null });
            return null;
        }
    }, []);

    useEffect(() => { refresh(); }, [refresh]);

    const login = async (login, password, remember) => {
        const { data } = await api.post('/login', { login, password, remember });
        setState({ loading: false, me: data });
    };
    const logout = async () => {
        await api.post('/logout');
        window.location.href = '/login';
    };
    const setYear = async (year_id) => {
        await api.post('/year', { year_id });
        await refresh();
    };
    const can = (role) => {
        const order = ['admin', 'manager', 'operator', 'viewer'];
        return state.me && order.indexOf(state.me.user.role) <= order.indexOf(role);
    };

    return <AuthCtx.Provider value={{ ...state, refresh, login, logout, setYear, can }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
