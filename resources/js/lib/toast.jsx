import { createContext, useCallback, useContext, useState } from 'react';

const ToastCtx = createContext(() => {});

export function ToastProvider({ children }) {
    const [items, setItems] = useState([]);
    const toast = useCallback((text, type = 'success') => {
        const id = Math.random();
        setItems((x) => [...x, { id, text, type }]);
        setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), type === 'error' ? 6000 : 3000);
    }, []);
    return (
        <ToastCtx.Provider value={toast}>
            {children}
            <div className="no-print fixed right-4 bottom-4 z-50 flex flex-col gap-2">
                {items.map((t) => (
                    <div key={t.id} className={`rounded-md px-4 py-2.5 text-sm text-white shadow-lg ${t.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'}`}>
                        {t.text}
                    </div>
                ))}
            </div>
        </ToastCtx.Provider>
    );
}

export const useToast = () => useContext(ToastCtx);
