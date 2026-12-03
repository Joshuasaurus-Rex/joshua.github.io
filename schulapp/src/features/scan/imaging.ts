export type Pt = { x: number; y: number };
export type Quad = [Pt, Pt, Pt, Pt]; // links-oben, rechts-oben, rechts-unten, links-unten (in Bildpixeln)
export type Filter = 'original' | 'doc' | 'gray' | 'bw';
export const MAX_SRC = 2600;

const make = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;

/** Bild/Video-Frame auf maximale Größe begrenzt in ein Canvas übernehmen (EXIF-Drehung berücksichtigt). */
export function limit(src: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const s = Math.min(1, MAX_SRC / Math.max(w, h)), c = make(Math.round(w * s), Math.round(h * s));
  ctx2d(c).drawImage(src, 0, 0, c.width, c.height); return c;
}
export async function fromBlob(b: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(b, { imageOrientation: 'from-image' });
  const c = limit(bmp, bmp.width, bmp.height); bmp.close(); return c;
}
export function rotate90(c: HTMLCanvasElement): HTMLCanvasElement {
  const o = make(c.height, c.width), g = ctx2d(o); g.translate(o.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); return o;
}

export const insetQuad = (c: { width: number; height: number }, m = 0.05): Quad => {
  const x0 = c.width * m, x1 = c.width * (1 - m), y0 = c.height * m, y1 = c.height * (1 - m);
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
};

/** Grobe Blatterkennung: hellen Bereich (Otsu) als Rechteck. Wird vom Nutzer per Eckpunkten nachjustiert. */
export function detectCorners(c: HTMLCanvasElement): Quad {
  const sw = 160, sh = Math.max(1, Math.round(c.height * sw / c.width));
  const t = make(sw, sh), g = ctx2d(t); g.drawImage(c, 0, 0, sw, sh);
  const d = g.getImageData(0, 0, sw, sh).data, lum = new Uint8Array(sw * sh), hist = new Array<number>(256).fill(0);
  for (let i = 0; i < lum.length; i++) { lum[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0; hist[lum[i]]++; }
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let wB = 0, sB = 0, best = 0, thr = 128; const total = lum.length;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break; sB += i * hist[i];
    const v = wB * wF * (sB / wB - (sum - sB) / wF) ** 2; if (v > best) { best = v; thr = i; }
  }
  // Äußerste Eckpunkte der (erodierten) hellen Fläche = Blattecken, auch bei schräg liegendem Blatt
  const br = (x: number, y: number) => lum[y * sw + x] > thr;
  let tl = [0, 0], tr = [0, 0], rb = [0, 0], bl = [0, 0], mTL = Infinity, mBR = -Infinity, mTR = -Infinity, mBL = Infinity, n = 0;
  for (let y = 1; y < sh - 1; y++) for (let x = 1; x < sw - 1; x++) {
    if (!(br(x, y) && br(x - 1, y) && br(x + 1, y) && br(x, y - 1) && br(x, y + 1))) continue;
    n++; const sm = x + y, df = x - y;
    if (sm < mTL) { mTL = sm; tl = [x, y]; } if (sm > mBR) { mBR = sm; rb = [x, y]; }
    if (df > mTR) { mTR = df; tr = [x, y]; } if (df < mBL) { mBL = df; bl = [x, y]; }
  }
  const pts = [tl, tr, rb, bl];
  const area = Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % 4]; return a + (p[0] * q[1] - q[0] * p[1]); }, 0)) / 2 / (sw * sh);
  if (n < 50 || area < 0.25 || area > 0.93) return insetQuad(c);
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4, k = c.width / sw;
  const out = pts.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1, push = 1.5; // 1,5 Messpunkte nach außen (Erosion ausgleichen)
    return { x: Math.min(c.width, Math.max(0, (x + ((x - cx) / d) * push) * k)), y: Math.min(c.height, Math.max(0, (y + ((y - cy) / d) * push) * k)) }; });
  return out as Quad;
}

/** Homographie (8 Parameter) aus 4 Punktpaaren per Gauß-Elimination. */
function homography(from: number[][], to: number[][]): number[] {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((row, i) => row[8] / row[i]);
}

/** Perspektivisch entzerren: Viereck → gerades Rechteck. */
export function warp(src: HTMLCanvasElement, q: Quad, maxSide: number): HTMLCanvasElement {
  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const s = Math.min(1, maxSide / Math.max(w, h)); w = Math.max(2, Math.round(w * s)); h = Math.max(2, Math.round(h * s));
  const [a, b, c, d, e, f, gg, hh] = homography([[0, 0], [w, 0], [w, h], [0, h]], q.map(p => [p.x, p.y]));
  const sd = ctx2d(src).getImageData(0, 0, src.width, src.height).data, sw = src.width, sh = src.height;
  const out = make(w, h), og = ctx2d(out), od = og.createImageData(w, h), o = od.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const den = gg * x + hh * y + 1;
    const sx = Math.min(sw - 1.001, Math.max(0, (a * x + b * y + c) / den)), sy = Math.min(sh - 1.001, Math.max(0, (d * x + e * y + f) / den));
    const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, oi = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) o[oi + k] = sd[i00 + k] * (1 - fx) * (1 - fy) + sd[i10 + k] * fx * (1 - fy) + sd[i01 + k] * (1 - fx) * fy + sd[i11 + k] * fx * fy;
    o[oi + 3] = 255;
  }
  og.putImageData(od, 0, 0); return out;
}

/** Scan-Filter: Hintergrund/Schatten herausrechnen, Kontrast anheben. */
export function applyFilter(c: HTMLCanvasElement, f: Filter): HTMLCanvasElement {
  if (f === 'original') return c;
  const w = c.width, h = c.height, g = ctx2d(c), img = g.getImageData(0, 0, w, h), d = img.data;
  // Hintergrund = Block-Maximum je Kanal (Text ist dünner als der Block → Papierfarbe/Schatten), dann weich hochskaliert
  const B = Math.max(12, Math.round(Math.max(w, h) / 90)), sw = Math.ceil(w / B), sh = Math.ceil(h / B);
  const small = make(sw, sh), sg = ctx2d(small), sdat = sg.createImageData(sw, sh);
  for (let by = 0; by < sh; by++) for (let bx = 0; bx < sw; bx++) {
    let r = 0, gr = 0, bl = 0;
    for (let y = by * B; y < Math.min(h, by * B + B); y++) for (let x = bx * B; x < Math.min(w, bx * B + B); x++) {
      const i = (y * w + x) * 4; if (d[i] > r) r = d[i]; if (d[i + 1] > gr) gr = d[i + 1]; if (d[i + 2] > bl) bl = d[i + 2];
    }
    const o = (by * sw + bx) * 4; sdat.data[o] = r; sdat.data[o + 1] = gr; sdat.data[o + 2] = bl; sdat.data[o + 3] = 255;
  }
  sg.putImageData(sdat, 0, 0);
  const bgc = make(w, h), bg = ctx2d(bgc); bg.imageSmoothingQuality = 'high'; bg.drawImage(small, 0, 0, w, h);
  const b = bg.getImageData(0, 0, w, h).data;
  // Schwarzpunkt höher + Gamma: Schrift wird satt dunkel, Papier bleibt weiß (statt blass und grau)
  const lv = (v: number) => 255 * Math.pow(Math.max(0, Math.min(1, (v - 85) / 120)), 1.7);
  for (let i = 0; i < d.length; i += 4) {
    let r = (d[i] * 255) / Math.max(60, b[i]), gr = (d[i + 1] * 255) / Math.max(60, b[i + 1]), bl = (d[i + 2] * 255) / Math.max(60, b[i + 2]); // Weißabgleich + Schatten raus
    if (f !== 'doc') r = gr = bl = r * 0.299 + gr * 0.587 + bl * 0.114;
    r = lv(r); gr = lv(gr); bl = lv(bl);
    if (f === 'bw') r = gr = bl = r < 150 ? 0 : 255;
    d[i] = r; d[i + 1] = gr; d[i + 2] = bl;
  }
  g.putImageData(img, 0, 0); return c;
}

export const toJpeg = (c: HTMLCanvasElement, q = 0.85) => new Promise<Blob>(res => c.toBlob(b => res(b!), 'image/jpeg', q));
