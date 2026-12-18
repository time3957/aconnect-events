export const companyLogo = new URL('../../assets/events/xmas/aconnect-logo.png', import.meta.url).href;

// Paths are relative to assets/events/xmas/. Keys identify rendering slots.
export const backgrounds = {
  mobile:'backgrounds/christmas-village-mobile.webp',
  desktop:'backgrounds/christmas-village-desktop.webp',
};
const decorations = {
  'ball-red':'decorations/ornament-ball-red.webp',
  bell:'decorations/ornament-bell.webp',
  'ball-blue':'decorations/ornament-ball-blue.webp',
  gift:'decorations/ornament-gift.webp',
  star:'decorations/ornament-star.webp',
  'ball-gold':'decorations/ornament-ball-gold.webp',
  'candy-cane':'decorations/ornament-candy-cane.webp',
  snowflake:'decorations/ornament-snowflake.webp',
};
export const ornaments = Object.keys(decorations);
export const catalog = {
  tree:'trees/christmas-tree.webp',
  topper:'trees/christmas-tree-star.webp',
  gifts:'gifts/christmas-gift-boxes.webp',
  snowman:'characters/christmas-snowman.webp',
  ...decorations,
};

// Keep only the bundled Admin previews warm. Uploaded artwork stays behind its API.
const previews = new Map();
export function previewImage(url) {
  if (!previews.has(url)) {
    const image = new Image();
    image.onerror = () => previews.delete(url);
    image.src = url;
    previews.set(url, image);
  }
  return previews.get(url);
}
