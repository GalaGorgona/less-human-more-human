import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Evidence images (screenshots and thumbnails) go to a folder inside the report folder. There is a limit,
// so a big site cannot fill the disk: past it, nothing more is saved and the path is null.
export const SHOT_CAP = 60;
export const THUMB_CAP = 150;

export function createShots({ dir, cap = SHOT_CAP, thumbCap = THUMB_CAP } = {}) {
  const state = { shots: 0, thumbs: 0, skippedShots: 0, seenThumbs: new Map() };
  const write = async (sub, name, buffer) => {
    if (!dir) return null;
    await mkdir(path.join(dir, sub), { recursive: true });
    await writeFile(path.join(dir, sub, name), buffer);
    return `${sub}/${name}`;
  };
  return {
    state,
    get enabled() { return !!dir; },
    // Returns the relative path, or null when there is no folder or the limit was reached.
    async save(name, buffer) {
      if (!dir) return null;
      if (state.shots >= cap) { state.skippedShots++; return null; }
      state.shots++;
      return write('screenshots', name, buffer);
    },
    // Thumbnails are shared between pages: the same image is saved once.
    async thumb(key, name, buffer) {
      if (state.seenThumbs.has(key)) return state.seenThumbs.get(key);
      if (!dir || state.thumbs >= thumbCap) return null;
      state.thumbs++;
      const rel = await write('images', name, buffer);
      state.seenThumbs.set(key, rel);
      return rel;
    },
    hasThumb: (key) => state.seenThumbs.has(key),
    thumbRoom: () => !!dir && state.thumbs < thumbCap,
  };
}

export const slug = (url) => new URL(url).pathname.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40) || 'home';

// Compares two PNG images of the same size in a blank page (no image library needed). A pixel counts as changed
// when any colour channel differs by more than `tolerance`. Returns { changed, total } or null if the sizes differ.
export async function diffPng(helper, a, b, tolerance = 24) {
  return helper.evaluate(async ([x, y, tol]) => {
    const load = async (b64) => { const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode(); return img; };
    const [ia, ib] = await Promise.all([load(x), load(y)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return null;
    const data = (img) => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, c.width, c.height).data;
    };
    const da = data(ia);
    const db = data(ib);
    let changed = 0;
    for (let i = 0; i < da.length; i += 4) {
      if (Math.abs(da[i] - db[i]) > tol || Math.abs(da[i + 1] - db[i + 1]) > tol || Math.abs(da[i + 2] - db[i + 2]) > tol) changed++;
    }
    return { changed, total: da.length / 4 };
  }, [a.toString('base64'), b.toString('base64'), tolerance]);
}
