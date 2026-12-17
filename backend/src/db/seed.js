const crypto = require('crypto');
const config = require('../config');
const { db } = require('./database');

function hashSecret(plain, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(String(plain), salt, 10000, 64, 'sha512').toString('hex');
  return { salt, hash };
}

function verifySecret(plain, salt, expectedHash) {
  if (!plain || !salt || !expectedHash) return false;
  const computed = crypto.pbkdf2Sync(String(plain), salt, 10000, 64, 'sha512').toString('hex');
  const expected = Buffer.from(expectedHash, 'hex');
  const actual = Buffer.from(computed, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function shouldSeedPrimaryAdmin(existingAdmins, bootstrapPassword) {
  return Boolean(bootstrapPassword) && !existingAdmins.some((admin) => !admin.testRunId);
}

const DEFAULT_TEMPLATES = [
  // 7 Krathong Templates (including Company Mascot Special)
  {
    id: 'krathong_company_mascot',
    type: 'KRATHONG',
    name: 'กระทงน้อง Aconnii (เอ-คอน-นิ)',
    nameEn: 'Aconnii Mascot Special Krathong',
    description: 'กระทงรุ่นพิเศษประดับตุ๊กตามาสคอตประจำองค์กรสุดน่ารัก พร้อมกลีบบัวเรืองแสงและเทียนมงคล',
    sortOrder: 0,
    isActive: true,
    asset: {
      baseStyle: 'mascot_special',
      baseColor: '#1d4ed8',
      rimColor: '#ef4444',
      petalCount: 14,
    },
    customizationOptions: {
      flowerColors: ['#fbbf24', '#ef4444', '#60a5fa', '#ffffff', '#f472b6'],
      ornamentTypes: ['mascot_topper', 'marigold_garland', 'jasmine_crown', 'starlight_gems'],
      candleColors: ['#fde047', '#fb923c', '#60a5fa'],
    },
  },
  {
    id: 'krathong_banana_classic',
    type: 'KRATHONG',
    name: 'กระทงใบตองกลีบบัวโบราณ',
    nameEn: 'Classic Banana Leaf Lotus',
    description: 'กระทงใบตองพับกลีบบัวประณีต ประดับดอกดาวเรืองและธูปเทียนหอมมงคล',
    sortOrder: 1,
    isActive: true,
    asset: {
      baseStyle: 'banana_leaf_lotus',
      baseColor: '#1f6f43',
      rimColor: '#2ea362',
      petalCount: 12,
    },
    customizationOptions: {
      flowerColors: ['#f59e0b', '#f472b6', '#ffffff', '#a855f7', '#ef4444'],
      ornamentTypes: ['mascot_topper', 'marigold_garland', 'jasmine_crown', 'gold_chada', 'swan_prow'],
      candleColors: ['#fb923c', '#fde047', '#f472b6', '#60a5fa'],
    },
  },
  {
    id: 'krathong_pink_lotus',
    type: 'KRATHONG',
    name: 'กระทงบัวหลวงสีชมพูทิพย์',
    nameEn: 'Celestial Pink Lotus',
    description: 'กระทงกลีบบัวหลวงสีชมพูอ่อน เรืองแสงนวลตาบนผืนน้ำยามค่ำคืน',
    sortOrder: 2,
    isActive: true,
    asset: {
      baseStyle: 'blooming_lotus',
      baseColor: '#db2777',
      rimColor: '#f9a8d4',
      petalCount: 16,
    },
    customizationOptions: {
      flowerColors: ['#f472b6', '#ffffff', '#fbbf24', '#c084fc'],
      ornamentTypes: ['jasmine_crown', 'pearl_ring', 'gold_chada', 'lotus_bud'],
      candleColors: ['#fde047', '#fb923c', '#f472b6'],
    },
  },
  {
    id: 'krathong_royal_gold',
    type: 'KRATHONG',
    name: 'กระทงสุพรรณหงส์ทองคำ',
    nameEn: 'Golden Royal Kinnaree',
    description: 'กระทงทรงเครื่องลายไทยสีทองอร่าม ส่องประกายระยิบระยับดั่งงานศิลป์ราชสำนัก',
    sortOrder: 3,
    isActive: true,
    asset: {
      baseStyle: 'royal_gold_boat',
      baseColor: '#b45309',
      rimColor: '#fbbf24',
      petalCount: 14,
    },
    customizationOptions: {
      flowerColors: ['#fbbf24', '#ffffff', '#ef4444', '#f472b6'],
      ornamentTypes: ['swan_prow', 'gold_chada', 'marigold_garland', 'naga_crest'],
      candleColors: ['#fde047', '#fb923c', '#ffffff'],
    },
  },
  {
    id: 'krathong_coconut_shell',
    type: 'KRATHONG',
    name: 'กระทงกะลามะพร้าวสายรักษ์โลก',
    nameEn: 'Eco Coconut Shell',
    description: 'กระทงกะลาขัดเงาแกะสลักลายดาว ประดับดอกกล้วยไม้ป่าและเทียนขี้ผึ้งแท้',
    sortOrder: 4,
    isActive: true,
    asset: {
      baseStyle: 'coconut_bowl',
      baseColor: '#78350f',
      rimColor: '#d97706',
      petalCount: 8,
    },
    customizationOptions: {
      flowerColors: ['#a855f7', '#fbbf24', '#ffffff', '#f472b6'],
      ornamentTypes: ['orchid_spray', 'jasmine_crown', 'marigold_garland'],
      candleColors: ['#fb923c', '#fde047', '#34d399'],
    },
  },
  {
    id: 'krathong_crystal_moon',
    type: 'KRATHONG',
    name: 'กระทงแก้วจันทราเวทมนตร์',
    nameEn: 'Moonlight Crystal Lotus',
    description: 'กระทงกลีบแก้วใสสะท้อนแสงจันทร์วันเพ็ญ เปล่งประกายสีฟ้าม่วงแฟนตาซี',
    sortOrder: 5,
    isActive: true,
    asset: {
      baseStyle: 'crystal_lotus',
      baseColor: '#4338ca',
      rimColor: '#818cf8',
      petalCount: 16,
    },
    customizationOptions: {
      flowerColors: ['#60a5fa', '#c084fc', '#ffffff', '#f472b6'],
      ornamentTypes: ['starlight_gems', 'pearl_ring', 'jasmine_crown'],
      candleColors: ['#60a5fa', '#fde047', '#c084fc', '#fb923c'],
    },
  },
  {
    id: 'krathong_bread_carp',
    type: 'KRATHONG',
    name: 'กระทงขนมปังปลาตะเพียนมงคล',
    nameEn: 'Lucky Carp Bread Krathong',
    description: 'กระทงขนมปังอบหอมปั้นลายเกล็ดปลาตะเพียนและดอกไม้มงคล เป็นมิตรต่อสายน้ำ',
    sortOrder: 6,
    isActive: true,
    asset: {
      baseStyle: 'bread_carp',
      baseColor: '#d97706',
      rimColor: '#fcd34d',
      petalCount: 10,
    },
    customizationOptions: {
      flowerColors: ['#fbbf24', '#f472b6', '#ef4444', '#ffffff'],
      ornamentTypes: ['carp_charm', 'marigold_garland', 'jasmine_crown'],
      candleColors: ['#fb923c', '#fde047'],
    },
  },

  // 6 Lantern Templates (including Company Mascot Special)
  {
    id: 'lantern_company_mascot',
    type: 'LANTERN',
    name: 'โคมลอยน้อง Aconnii (เอ-คอน-นิ) ส่งสุข',
    nameEn: 'Aconnii Mascot Sky Lantern',
    description: 'โคมลอยรุ่นพิเศษสกรีนลายมาสคอตประจำองค์กร ส่องแสงแห่งรอยยิ้มและความสามัคคีขึ้นสู่ท้องฟ้า',
    sortOrder: 0,
    isActive: true,
    asset: {
      shape: 'balloon_round',
      defaultBodyColor: '#2563eb',
      defaultLightColor: '#fef08a',
    },
    customizationOptions: {
      shapes: ['balloon_round', 'cylinder_tall', 'diamond_lanna', 'lotus_lantern'],
      bodyColors: ['#2563eb', '#ef4444', '#f59e0b', '#ec4899', '#7c3aed'],
      innerLightColors: ['#fef08a', '#ffffff', '#fb923c'],
      patterns: ['company_mascot', 'lanna_floral', 'constellation', 'thai_kanok'],
    },
  },
  {
    id: 'lantern_yipeng_classic',
    type: 'LANTERN',
    name: 'โคมยี่เป็งล้านนาคลาสสิก',
    nameEn: 'Classic Lanna Yi Peng',
    description: 'โคมกระดาษสาทรงกระบอกสูงแบบล้านนาดั้งเดิม ส่องแสงสีทองอบอุ่นสู่ฟากฟ้า',
    sortOrder: 1,
    isActive: true,
    asset: {
      shape: 'cylinder_tall',
      defaultBodyColor: '#f59e0b',
      defaultLightColor: '#fef08a',
    },
    customizationOptions: {
      shapes: ['cylinder_tall', 'balloon_round', 'diamond_lanna', 'lotus_lantern'],
      bodyColors: ['#f59e0b', '#fb923c', '#f472b6', '#fef3c7', '#a855f7'],
      innerLightColors: ['#fef08a', '#fb923c', '#fbcfe8', '#ffffff'],
      patterns: ['lanna_floral', 'full_moon_crane', 'thai_kanok', 'constellation', 'minimal_gold'],
    },
  },
  {
    id: 'lantern_celestial_lotus',
    type: 'LANTERN',
    name: 'โคมบัวสวรรค์ชมพูพาสเทล',
    nameEn: 'Celestial Pink Lotus Lantern',
    description: 'โคมลอยทรงกลีบบัวสีชมพูละมุน ประดับลวดลายดอกไม้สวรรค์และพู่ห้อยสีทอง',
    sortOrder: 2,
    isActive: true,
    asset: {
      shape: 'lotus_lantern',
      defaultBodyColor: '#ec4899',
      defaultLightColor: '#fce7f3',
    },
    customizationOptions: {
      shapes: ['lotus_lantern', 'balloon_round', 'cylinder_tall'],
      bodyColors: ['#ec4899', '#f472b6', '#c084fc', '#fb923c', '#fde047'],
      innerLightColors: ['#fef08a', '#fce7f3', '#fb923c'],
      patterns: ['lanna_floral', 'thai_kanok', 'minimal_gold', 'constellation'],
    },
  },
  {
    id: 'lantern_diamond_royal',
    type: 'LANTERN',
    name: 'โคมผัดล้านนาทรงเพชรทองคำ',
    nameEn: 'Royal Diamond Lanna Lantern',
    description: 'โคมทรงเหลี่ยมเพชรประดับฉลุลายคำล้านนา ส่องประกายโดดเด่นกลางหมู่ดาว',
    sortOrder: 3,
    isActive: true,
    asset: {
      shape: 'diamond_lanna',
      defaultBodyColor: '#d97706',
      defaultLightColor: '#fde047',
    },
    customizationOptions: {
      shapes: ['diamond_lanna', 'cylinder_tall', 'octagon_pavilion'],
      bodyColors: ['#d97706', '#b45309', '#ef4444', '#7c3aed', '#f59e0b'],
      innerLightColors: ['#fde047', '#fb923c', '#ffffff'],
      patterns: ['thai_kanok', 'lanna_floral', 'full_moon_crane', 'minimal_gold'],
    },
  },
  {
    id: 'lantern_starlight_nebula',
    type: 'LANTERN',
    name: 'โคมดาราจักรราตรีสีม่วงคราม',
    nameEn: 'Starlight Nebula Lantern',
    description: 'โคมทรงบอลลูนโค้งมนไล่เฉดสีม่วงครามและทอง สลักลายกลุ่มดาวแห่งความหวัง',
    sortOrder: 4,
    isActive: true,
    asset: {
      shape: 'balloon_round',
      defaultBodyColor: '#7c3aed',
      defaultLightColor: '#fde047',
    },
    customizationOptions: {
      shapes: ['balloon_round', 'cylinder_tall', 'diamond_lanna'],
      bodyColors: ['#7c3aed', '#4f46e5', '#db2777', '#f59e0b'],
      innerLightColors: ['#fde047', '#c4b5fd', '#fb923c', '#ffffff'],
      patterns: ['constellation', 'full_moon_crane', 'lanna_floral', 'minimal_gold'],
    },
  },
  {
    id: 'lantern_octagon_Auspicious',
    type: 'LANTERN',
    name: 'โคมแปดเหลี่ยมมงคลแปดทิศ',
    nameEn: 'Auspicious Octagon Lantern',
    description: 'โคมทรงมณฑปแปดเหลี่ยม สื่อถึงความเจริญรุ่งเรืองและความร่มเย็นเป็นสุขทั้งแปดทิศ',
    sortOrder: 5,
    isActive: true,
    asset: {
      shape: 'octagon_pavilion',
      defaultBodyColor: '#ea580c',
      defaultLightColor: '#fef08a',
    },
    customizationOptions: {
      shapes: ['octagon_pavilion', 'cylinder_tall', 'diamond_lanna'],
      bodyColors: ['#ea580c', '#f59e0b', '#dc2626', '#db2777'],
      innerLightColors: ['#fef08a', '#fb923c', '#ffffff'],
      patterns: ['thai_kanok', 'full_moon_crane', 'lanna_floral', 'minimal_gold'],
    },
  },
];

async function ensureSeedData() {
  // 1. Seed Festival if none exists
  const existingFestivals = await db.findAll('festivals');
  let festival = existingFestivals.find(item => item.id === 'fest_loy_krathong_v1');
  if (!festival && existingFestivals.length) throw new Error('EVENT_CONFIG_NOT_FOUND');
  if (!festival) {
    const rawEventCode = config.initialEventCode || '';
    const codeCreds = rawEventCode ? hashSecret(rawEventCode.trim().toUpperCase()) : { salt: '', hash: '' };
    const created = await db.insert(
      'festivals',
      {
        id: 'fest_loy_krathong_v1',
        title: 'Loy Krathong Online — Aconnect คืนแห่งคำอธิษฐาน',
        subtitle: 'เทศกาลลอยกระทงและปล่อยโคมลอยออนไลน์ภายในองค์กร',
        startAt: '2026-11-01T00:00:00.000Z',
        endAt: '2026-12-31T23:59:59.000Z',
        status: 'OPEN',
        settings: {
          requireEventCode: Boolean(rawEventCode),
          eventCodeSalt: codeCreds.salt,
          eventCodeHash: codeCreds.hash,
          maxReleasesPerTypePerGuest: 1, // Default: 1 Krathong + 1 Lantern per guest
          maxSceneObjectsDesktop: 32,    // Target 20-40 on Desktop
          maxSceneObjectsMobile: 16,     // Target reduced on Mobile
          animationDurationSec: 90,      // Default 90s animation cycle
          myReleasePrioritySec: 90,      // Critical requirement: keep owner's release in scene >= 90s
          dataRetentionDays: config.defaultRetentionDays,
          autoApproveAvatar: false,      // Default: unapproved photos show Default Avatar publicly until approved by Admin
          privacyNoticeText:
            'ข้อมูลใช้ในกิจกรรมภายในบริษัทและเก็บตามกำหนด รูปจริงเผยแพร่เมื่อยินยอมและผู้ดูแลอนุมัติเท่านั้น',
        },
      },
      true
    );
    festival = created.doc;
  }

  // 2. Seed Templates if empty
  const existingTemplates = new Set((await db.findAll('templates')).map((tpl) => tpl.id));
  for (const tpl of DEFAULT_TEMPLATES) {
    if (!existingTemplates.has(tpl.id)) await db.insert('templates', { ...tpl, festivalId: festival.id });
  }

  // 3. Seed Admin Account if empty (using env variable or generated initial password logged on startup)
  const existingAdmins = await db.findAll('admins');
  const initialPassword = config.adminInitialPassword || process.env.ADMIN_BOOT_KEY;
  if (shouldSeedPrimaryAdmin(existingAdmins, initialPassword)) {
    const { salt, hash } = hashSecret(initialPassword);
    await db.insert(
      'admins',
      {
        id: 'admin_primary',
        username: config.adminUsername,
        passwordSalt: salt,
        passwordHash: hash,
        role: 'SUPER_ADMIN',
      },
      true
    );
  }

  return { festival };
}

module.exports = {
  ensureSeedData,
  hashSecret,
  verifySecret,
  shouldSeedPrimaryAdmin,
  DEFAULT_TEMPLATES,
};
