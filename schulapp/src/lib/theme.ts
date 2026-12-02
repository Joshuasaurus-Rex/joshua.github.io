import { create } from 'zustand';
type Mode = 'dark' | 'light';
const initial = (): Mode => (localStorage.getItem('theme') as Mode) ?? 'dark';
export const useTheme = create<{ mode: Mode; toggle: () => void }>((set, get) => ({
  mode: initial(),
  toggle: () => { const m = get().mode === 'dark' ? 'light' : 'dark'; localStorage.setItem('theme', m); apply(m); set({ mode: m }); },
}));
export const apply = (m: Mode) => document.documentElement.classList.toggle('dark', m === 'dark');
apply(initial());
