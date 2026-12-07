import type { TextBox, TextFont } from '../db/schema';

export const FONTS: [TextFont, string, string][] = [
  ['sans', 'Standard', 'Arial, Helvetica, sans-serif'],
  ['serif', 'Serif', 'Georgia, "Times New Roman", serif'],
  ['mono', 'Schreibmaschine', '"Courier New", Courier, monospace'],
  ['hand', 'Handschrift', '"Segoe Print", "Bradley Hand", "Marker Felt", "Comic Sans MS", cursive'],
];
export const fontFamily = (f?: TextFont) => (FONTS.find(x => x[0] === (f ?? 'sans')) ?? FONTS[0])[2];
export const LINE_HEIGHTS = [1, 1.2, 1.4, 1.6, 2, 2.5];
export type TextDef = Pick<TextBox, 'size' | 'color' | 'font' | 'lh' | 'bold' | 'italic'>;
export const loadTextDef = (fallbackColor: string): TextDef => {
  try { return { size: 34, color: fallbackColor, font: 'sans', lh: 1.4, bold: false, italic: false, ...JSON.parse(localStorage.getItem('textDef') ?? '{}') }; }
  catch { return { size: 34, color: fallbackColor, font: 'sans', lh: 1.4, bold: false, italic: false }; }
};
export const saveTextDef = (d: Partial<TextDef>) => localStorage.setItem('textDef', JSON.stringify({ ...JSON.parse(localStorage.getItem('textDef') ?? '{}'), ...d }));
/** Canvas-/CSS-Schriftangabe */
export const fontCss = (t: Pick<TextBox, 'size' | 'font' | 'bold' | 'italic'>) => `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${t.size}px ${fontFamily(t.font)}`;
