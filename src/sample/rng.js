// Seeded random numbers: the same input always gives the same sample.
export const SAMPLE_SEED = 0x5eed;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sorts first, so the result does not depend on the order the sitemap listed things in.
export function seededShuffle(items, seed = SAMPLE_SEED) {
  const rng = mulberry32(seed);
  const list = [...items].sort();
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
