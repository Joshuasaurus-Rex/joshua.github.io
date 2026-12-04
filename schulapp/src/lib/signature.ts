/** Gespeicherte Unterschrift (PNG mit transparentem Hintergrund) – nur auf diesem Gerät. */
const K = 'azubi.sig';
export const getSig = (): string => localStorage.getItem(K) ?? '';
export const setSig = (d: string) => (d ? localStorage.setItem(K, d) : localStorage.removeItem(K));
export const sigBytes = (dataUrl: string): Uint8Array => Uint8Array.from(atob(dataUrl.split(',')[1]), c => c.charCodeAt(0));
/** Breite/Höhe eines PNG aus dem Header */
export const pngSize = (b: Uint8Array) => { const v = new DataView(b.buffer, b.byteOffset); return { w: v.getUint32(16), h: v.getUint32(20) }; };
