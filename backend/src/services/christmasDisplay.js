const defaults = Object.freeze({
  eventYear: '2027',
  heroTitle: 'Merry Christmas',
  heroSubtitleEn: '& HAPPY NEW YEAR {year}',
  heroSubtitleTh: 'สุขสันต์วันคริสต์มาสและสวัสดีปีใหม่ {year}',
  pageTitle: 'Christmas & New Year {year} | Events',
});
const limits = { eventYear:4, heroTitle:60, heroSubtitleEn:100, heroSubtitleTh:160, pageTitle:160 };
const title = 'Christmas & New Year {year}';
const newYearWish = 'สวัสดีปีใหม่ {year} ขอให้สมหวังทุกประการ';

function interpolate(text, year) {
  return typeof text === 'string' ? text.replaceAll('{year}', year) : text;
}

// Only recognize the exact original seed strings, never years in custom text.
function legacy(text, template) {
  return text === interpolate(template, defaults.eventYear) ? template : text;
}
function templates(festival) {
  const s = festival.settings || {};
  const display = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const raw = typeof s[key] === 'string' ? s[key].trim() : '';
    display[key] = raw && (key !== 'eventYear' || /^[0-9]{4}$/.test(raw)) ? raw : fallback;
  }
  return display;
}
function label(festival) {
  return interpolate(legacy(festival.title, title) || title, templates(festival).eventYear);
}
function preset(row) {
  return row.id === 'new_year' ? legacy(row.wishText, newYearWish) : row.wishText;
}
module.exports = { defaults, limits, title, newYearWish, templates, interpolate, legacy, label, preset };
