import { useEffect, useState } from 'react';
import { db } from '../db/db';

/** Foto/Bild für Notizen vorbereiten: auf max. 1800 px verkleinern (JPEG; PNG bleibt PNG) und in IndexedDB ablegen. */
export async function storeImage(file: File): Promise<{ blobId: number; w: number; h: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const s = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const png = file.type === 'image/png', g = c.getContext('2d')!;
  if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
  g.drawImage(bmp, 0, 0, w, h); bmp.close();
  const mime = png ? 'image/png' : 'image/jpeg';
  const data = await new Promise<Blob>(r => c.toBlob(b => r(b!), mime, 0.88));
  const blobId = (await db.blobs.add({ name: file.name || 'Bild', mime, data, createdAt: Date.now() })) as number;
  return { blobId, w, h };
}

export function useBlobUrl(blobId: number) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let u = '', dead = false;
    db.blobs.get(blobId).then(r => { if (r && !dead) { u = URL.createObjectURL(r.data); setUrl(u); } });
    return () => { dead = true; if (u) URL.revokeObjectURL(u); };
  }, [blobId]);
  return url;
}
