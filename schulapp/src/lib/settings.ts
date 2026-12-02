import { create } from 'zustand';
const get = () => localStorage.getItem('hefter') !== '0';
export const useSettings = create<{ hefter: boolean; toggleHefter: () => void }>((set, g) => ({
  hefter: get(),
  toggleHefter: () => { const v = !g().hefter; localStorage.setItem('hefter', v ? '1' : '0'); set({ hefter: v }); },
}));
