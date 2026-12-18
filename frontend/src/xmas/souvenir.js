import { companyLogo, catalog, previewImage } from './assets.js';
import { ornamentKey } from './scene.js';

const folder = new URL('../../assets/events/xmas/', import.meta.url);
const mascot = new URL('avatars/aconnii.webp', folder).href;
const builtins = { avatar_star:catalog.star, avatar_cat:null };
const cat = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path fill="#fcb84b" d="M9 54V5L37 24Q50 21 63 24L91 5V54A41 39 0 1 1 9 54"/>
  <g fill="#46332c"><circle cx="32" cy="50" r="5"/><circle cx="68" cy="50" r="5"/><path d="M42 60H58L50 68Z"/></g>
  <path stroke="#46332c" stroke-width="3" fill="none" d="M35 69Q42 77 50 68Q58 77 65 69"/></svg>`);
let avatars = new Map();
export function setAvatarCatalog(rows) {
  avatars = new Map(rows.map(a => [a.id, a.imageUrl]));
}
export function avatarUrl(release, base) {
  if (release.hasCustomAvatar && release.id) {
    return base + '/api/avatars/' + encodeURIComponent(release.id) + '/256?eventId=xmas-2027';
  }
  const id = release.defaultAvatarId;
  const url = avatars.get(id);
  if (url?.startsWith('/api/catalog-avatars/')) return base + url;
  if (id === 'avatar_cat') return cat;
  return builtins[id] ? new URL(builtins[id], folder).href : mascot;
}

let artwork={};
export function setSceneArtwork(scene,mediaUrl){
  artwork={};
  for(const item of scene?.ornaments||[])artwork[item.id]=mediaUrl(item.asset);
  if(scene?.logo)artwork.logo=mediaUrl(scene.logo);
}
export function decorationUrl(id) {
  if(Object.hasOwn(artwork,id))return artwork[id];
  return new URL(catalog[ornamentKey(id)] || catalog.star, folder).href;
}

export function adminThumbnail(src) {
  if (!src.startsWith(folder.href)) return src;
  return previewImage(new URL('preview/'+src.slice(folder.href.length),folder).href).src;
}

const gold=new URL(catalog['ball-gold'],folder).href;
export function fallbackImage(image,ornament=false){
  const fallback=ornament?gold:mascot;
  if(image.src!==fallback)image.src=fallback;
}
async function load(src,fallback) {
  const image = new Image();
  image.src = src;
  try{await image.decode();}
  catch(error){
    if(!fallback || image.src===String(fallback))throw error;
    return load(fallback);
  }
  return image;
}

function wrapped(ctx, text, width) {
  const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('th', { granularity:'grapheme' });
  const words = segmenter && new Intl.Segmenter('th', { granularity:'word' });
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    const append = token => {
      if (line && ctx.measureText(line + token).width > width) {
        lines.push(line.trimEnd());
        line = '';
      }
      if (line || token.trim()) line += token;
    };
    for (const part of words ? words.segment(paragraph) : paragraph) {
      const token = part.segment ?? part;
      if (segmenter && ctx.measureText(token).width > width) {
        for (const unit of segmenter.segment(token)) append(unit.segment);
      } else append(token);
    }
    lines.push(line);
  }
  return lines;
}

// The static server uses the encoded pathname. This ASCII alias points to the Thai original.
const cardBackground = new URL('cards/christmas-village.png', folder);

// Measure visible artwork, including uploads with asymmetric transparent margins.
function visibleArtwork(image) {
  const probe = document.createElement('canvas');
  probe.width = image.naturalWidth;
  probe.height = image.naturalHeight;
  const { width, height } = probe;
  const ctx = probe.getContext('2d');
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!pixels[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return { source:probe, bounds:right < 0 ? [0, 0, width, height] : [left, top, right-left+1, bottom-top+1] };
}

function drawWish(ctx, text, family, center, y, width, height) {
  for (let size = 48; size >= 24; size--) {
    ctx.font = size + 'px ' + family;
    const lines = wrapped(ctx, text, width);
    const metrics = lines.map(line => ctx.measureText(line));
    const above = Math.max(size * .8, ...metrics.map(m => m.actualBoundingBoxAscent));
    const below = Math.max(size * .2, ...metrics.map(m => m.actualBoundingBoxDescent));
    const step = Math.max(size * 1.45, above + below + size * .15);
    const block = above + below + (lines.length-1) * step;
    if (block > height || metrics.some(m => m.width > width)) continue;
    ctx.fillStyle = '#FFF4DF';
    lines.forEach((line, i) => ctx.fillText(line, center, y - block/2 + above + i*step));
    return;
  }
  throw new Error('คำอวยพรเกินพื้นที่การ์ด กรุณาลดจำนวนบรรทัดหรือความยาวข้อความ');
}

export async function souvenir(release, base, share = false, settings = {}) {
  const title = settings.heroTitle || document.querySelector('#xmas-heading em')?.textContent || 'Merry Christmas';
  const subtitle = settings.heroSubtitleEn || document.querySelector('#xmas-heading span')?.textContent ||
    ('& HAPPY NEW YEAR ' + (settings.eventYear || '')).trim();
  // A shareable copy always respects public avatar restrictions, even for an owner.
  const publicPhoto = release.visibility === 'PUBLIC' && release.hasCustomAvatar &&
    (!release.isMine || release.avatarModerationStatus === 'APPROVED');
  const rawName = String(release.nickname ?? '').trim();
  const nickname = release.visibility === 'ANONYMOUS' || /^(?:-+|null|undefined)$/i.test(rawName) ? '' : rawName;
  const family = '"Noto Sans Thai", ' + getComputedStyle(document.body).fontFamily;
  const heading = 'italic bold 84px Georgia, "Times New Roman", serif';
  const secondary = 'bold 32px Arial, sans-serif';
  const captionFont = 'italic 28px Georgia, serif';
  const [bg, ornament, avatar, brand] = await Promise.all([
    load(cardBackground),
    load(release.type==='FIREWORK' ? new URL(catalog.star,folder) : decorationUrl(release.templateId), gold),
    load(avatarUrl({...release, hasCustomAvatar:publicPhoto}, base), mascot),
    load(artwork.logo || companyLogo, companyLogo),
    document.fonts.load('48px ' + family, release.wishText),
    document.fonts.load('bold 36px ' + family, nickname),
    document.fonts.load(heading, title),
    document.fonts.load(secondary, subtitle),
    document.fonts.load(captionFont, 'With warm wishes'),
  ]);
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = canvas.width * 5/4;
  const ctx = canvas.getContext('2d');
  // Reference units for typography and image boxes, fractional anchors for the artwork.
  const w = 1080, h = w * 5/4, center = w/2;
  ctx.scale(canvas.width/w, canvas.height/h);
  ctx.imageSmoothingQuality = 'high';
  function contain(image, x, y, width, height) {
    const { source, bounds } = visibleArtwork(image);
    const scale = Math.min(width/bounds[2], height/bounds[3]);
    const dw = bounds[2]*scale, dh = bounds[3]*scale;
    ctx.drawImage(source, ...bounds, x-dw/2, y-dh/2, dw, dh);
  }
  const scale = Math.max(w/bg.width, h/bg.height);
  ctx.drawImage(bg, center-bg.width*scale/2, (h-bg.height*scale)/2, bg.width*scale, bg.height*scale);
  ctx.textAlign = 'center';
  ctx.shadowColor = '#06132c';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#fff2cd';
  ctx.font = heading;
  ctx.fillText(title, center, h*.092, w*.61);
  ctx.font = secondary;
  ctx.fillStyle = '#ffda91';
  ctx.letterSpacing = '3px';
  ctx.fillText(subtitle, center, h*.131, w*.63);
  ctx.letterSpacing = '0px';
  contain(ornament, center, h*.38, 220, 240);
  ctx.shadowBlur = 0;
  drawWish(ctx, release.wishText, family, center, h*.69, w*.76, h*.206);

  ctx.font = 'bold 36px ' + family;
  const nameWidth = Math.min(520, ctx.measureText(nickname).width);
  const caption = 'With warm wishes';
  ctx.font = captionFont;
  const labelWidth = nickname ? Math.max(nameWidth, ctx.measureText(caption).width) : 0;
  const x = center - (nickname ? labelWidth + 24 : 0)/2, y = h*.847;
  ctx.beginPath();
  ctx.arc(x, y, 54, 0, 2*Math.PI);
  ctx.fillStyle = '#fff4df';
  ctx.fill();
  ctx.strokeStyle = '#edc57e';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  contain(avatar, x, y, 106, 106);
  ctx.restore();
  if (nickname) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffda91';
    ctx.fillText(caption, x+78, y-10);
    ctx.font = 'bold 36px ' + family;
    ctx.fillStyle = '#fff4df';
    ctx.fillText(nickname, x+78, y+34, 520);
  }
  ctx.shadowColor = '#c9eaff';
  ctx.shadowBlur = 8;
  contain(brand, center, h*.924, 96, 84);
  const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
  if (!blob) throw new Error('สร้างรูปภาพไม่สำเร็จ');
  const name = settings.eventYear ? 'Christmas-'+settings.eventYear+'.png' : 'Christmas.png';
  if (share && navigator.share && navigator.canShare) {
    const files = [new File([blob], name, {type:blob.type})];
    if (navigator.canShare({files})) {
      try { return await navigator.share({files}); }
      catch (error) { if (error.name === 'AbortError') return; }
    }
  }
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(blob);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href),60000);
}
