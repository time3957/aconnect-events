import { companyLogo, backgrounds, catalog, previewImage } from './assets.js';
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
  for(const key of ['logo','mobile','tree','topper'])if(scene?.[key])artwork[key]=mediaUrl(scene[key]);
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

export async function souvenir(release, base, share = false, settings = {}) {
  const title=settings.heroTitle || document.querySelector('#xmas-heading em')?.textContent || '';
  const subtitle=settings.heroSubtitleEn || document.querySelector('#xmas-heading span')?.textContent || '';
  // A shareable copy always respects public avatar restrictions, even for an owner.
  const publicPhoto = release.visibility === 'PUBLIC' && release.hasCustomAvatar &&
    (!release.isMine || release.avatarModerationStatus === 'APPROVED');
  const nickname = release.visibility === 'ANONYMOUS' ? 'ผู้ร่วมเทศกาล' : release.nickname;
  const family = getComputedStyle(document.body).fontFamily;
  const [bg, tree, topper, ornament, avatar, brand] = await Promise.all([
    load(artwork.mobile || new URL(backgrounds.mobile, folder),new URL(backgrounds.mobile,folder)), load(artwork.tree || new URL(catalog.tree, folder),new URL(catalog.tree,folder)),
    load(artwork.topper || new URL(catalog.topper, folder),new URL(catalog.topper,folder)), load(release.type==='FIREWORK'?new URL(catalog.star,folder):decorationUrl(release.templateId),gold),
    load(avatarUrl({...release, hasCustomAvatar:publicPhoto}, base)).catch(() => load(mascot)), load(artwork.logo || companyLogo,companyLogo),
    document.fonts.load('40px ' + family, release.wishText),
    document.fonts.load('bold 50px ' + family, nickname + title + subtitle),
  ]);
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  function fit(image, x, y, w, h, cover = false) {
    const ratio = (cover ? Math.max : Math.min)(w / image.width, h / image.height);
    const dw = image.width * ratio, dh = image.height * ratio;
    ctx.drawImage(image, x - dw/2, y - dh/2, dw, dh);
  }
  fit(bg,540,960,1080,1920,true);
  ctx.textAlign = 'center';
  ctx.shadowColor = '#06132c';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#fff3cc';
  ctx.font = 'bold 78px ' + family;
  ctx.fillText(title,540,138,960);
  ctx.font = 'bold 48px ' + family;
  ctx.fillText(subtitle,540,218,930);
  fit(tree,540,655,910,740);
  fit(topper,540,309,152,152);
  fit(ornament,540,685,330,330);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#061b35ed';
  ctx.strokeStyle = '#eac481';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(66,982,948,822,60);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(540,982,102,0,2*Math.PI);
  ctx.fillStyle = '#fff6e2';
  ctx.fill();
  ctx.stroke();
  ctx.clip();
  fit(avatar,540,982,204,204);
  ctx.restore();
  ctx.fillStyle = '#ffda91';
  ctx.fillText(nickname,540,1164,844);
  let lines, size = 50;
  do {
    ctx.font = size + 'px ' + family;
    lines = wrapped(ctx,release.wishText,840);
    if (lines.length * size * 1.55 <= 530) break;
    size -= 1;
  } while (size > 1);
  ctx.fillStyle = '#fff';
  lines.forEach((line,i) => ctx.fillText(line,540,1490 + (i-(lines.length-1)/2)*size*1.55,840));
  ctx.fillStyle = "#fff6e2";
  ctx.beginPath();
  ctx.roundRect(486,1810,108,108,32);
  ctx.fill();
  fit(brand,540,1864,100,100);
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
