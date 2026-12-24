// Run: node --test tests/post-maker.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(rel, requireMap = {}) {
  const src = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
  const mod = { exports: {} };
  const req = (name) => requireMap[name] ?? require(name);
  new Function('module', 'exports', 'require', ts.transpileModule(src, { compilerOptions: { module: 'commonjs', target: 'es2022' } }).outputText)(mod, mod.exports, req);
  return mod.exports;
}
const types = load('lib/post-maker/types.ts');
const risk = load('lib/post-maker/risk.ts', { './types': types });
const render = load('lib/post-maker/render.ts', { './types': types });
const prompts = load('prompts/post-maker.ts', { '@/lib/post-maker/risk': risk, '@/lib/post-maker/types': types });
const levels = (text, cat, banned) => risk.checkText('พาดหัว', text, cat, banned).map((i) => i.level);
const blocked = (text, cat) => levels(text, cat).includes('block');

test('kids perfume: infant wording is blocked', () => {
  for (const t of ['อ่อนโยนแม้ทารก', 'สำหรับเด็กแรกเกิด', 'หอมละมุนสไตล์เบบี้', 'Baby cologne', 'ใช้ได้ตั้งแต่ 1 ขวบ', 'เด็กอายุ ๖ เดือนก็ใช้ได้', 'เด็ก 6 เดือนขึ้นไป', 'อายุ 0-3 ปี', 'ห้ามพลาด ทารกก็ใช้ได้', 'ทา\u200bรก'])
    assert.ok(blocked(t, 'kids_perfume'), t);
});
test('kids perfume: 2+ and safety notices pass', () => {
  for (const t of ['สำหรับเด็ก 2 ปีขึ้นไป', 'เด็กอายุ 12 ปี', 'ห้ามใช้กับทารก', 'ไม่เหมาะสำหรับเด็กแรกเกิด', 'หอมติดตัวทั้งวัน', 'เด็กวัย 24 เดือนขึ้นไป', 'เก็บได้ 1 ปีหลังเปิด'])
    assert.deepEqual(levels(t, 'kids_perfume'), [], t);
});
test('teeth whitening: instant / permanent / guaranteed is blocked', () => {
  for (const t of ['ฟันขาวทันที', 'ขาวขึ้นใน 3 วัน', 'ขาวใน 1 ครั้ง', 'ใช้ครั้งเดียว ฟันขาว', 'ขาวถาวร', 'ขาวตลอดไป', 'การันตีผล', 'รับประกันความขาว', 'เห็นผลทันที', 'เห็นผลตั้งแต่ครั้งแรก', 'ไม่ต้องรอ ขาวทันที', 'Instant white'])
    assert.ok(blocked(t, 'teeth_whitening'), t);
  assert.ok(blocked('ฟันขาวทันที', 'other'), 'wrong category does not bypass the rule');
});
test('teeth whitening: honest wording passes', () => {
  for (const t of ['ยิ้มมั่นใจขึ้นทุกวัน', 'ผลลัพธ์ขึ้นกับแต่ละคน', 'ไม่การันตีผล', 'ไม่ได้ขาวทันที', 'ทักแชทสั่งซื้อทันที'])
    assert.ok(!blocked(t, 'teeth_whitening'), t);
});
test('brand card banned words become warnings', () => {
  assert.deepEqual(risk.bannedTerms('ห้ามพูดว่า "หอมที่สุด"\n- เกรดพรีเมียม, x'), ['หอมที่สุด', 'เกรดพรีเมียม']);
  assert.ok(levels('กลิ่นเกรดพรีเมียม', 'other', 'เกรดพรีเมียม').includes('warn'));
});

const brand = { name: 'A', logo_path: null, contact: 'LINE @a' };
const doc = (p = {}) => ({ ...types.emptyDoc(brand), headline: 'พาดหัว', ...p });
test('approval needs a confirmed price and a real, consented review', () => {
  assert.deepEqual(risk.missingForApproval(doc(), 'promo'), []);
  assert.equal(risk.missingForApproval(doc({ price: '199 บาท' }), 'promo').length, 1);
  assert.equal(risk.missingForApproval(doc({ headline: 'ลด 50%' }), 'knowledge').length, 1);
  assert.equal(risk.missingForApproval(doc({ price: '199 บาท', price_confirmed: true }), 'promo').length, 0);
  assert.equal(risk.missingForApproval(doc(), 'review').length, 3);
});
test('a copy drops price and promo', () => {
  const d = types.duplicateDoc(doc({ price: '199', promo: '1 แถม 1', price_confirmed: true }));
  assert.deepEqual([d.price, d.promo, d.price_confirmed, d.headline], ['', '', false, 'พาดหัว']);
});
test('AI headline filter rejects numbers, offers and claims nobody typed', () => {
  const ok = (h, typed, cat = 'other') => risk.safeHeadline(h, typed, cat, null);
  assert.ok(ok('หอมสดชื่นทั้งวัน', ''));
  assert.ok(!ok('ลูกค้ากว่า 10,000 คนเลือกเรา', ''));
  assert.ok(!ok('ซื้อวันนี้แถมฟรี', ''));
  assert.ok(ok('เริ่มต้น 199 บาท', 'ราคา 199 บาท'));
  assert.ok(!ok('เริ่มต้น 99 บาท', 'ราคา 199 บาท'));
  assert.ok(ok('หอมสำหรับเด็ก 2 ปีขึ้นไป', '', 'kids_perfume'));
  assert.ok(!ok('ฟันขาวทันที', '', 'teeth_whitening'));
});
test('old prices in the Brand Card never reach the AI', () => {
  const p = prompts.buildHeadlinePrompt({ name: 'A', business: 'น้ำหอม ราคา 259 บาท', usp: 'ลด 30% วันนี้', offer: 'โปรลับ 111', examples: 'โพสต์เก่า 222', notes: '333' }, doc(), 'promo', 'other');
  assert.doesNotMatch(p.user, /259|30%|111|222|333/);
});
test('files and fonts are validated', () => {
  const u = '11111111-1111-4111-8111-111111111111';
  const c = '22222222-2222-4222-8222-222222222222';
  assert.equal(types.pathClientId(`${u}/${c}/${u}.png`), c);
  assert.equal(types.pathClientId(`${u}/../${u}.png`), null);
  assert.ok(types.docSchema.safeParse(doc()).success);
  assert.ok(!types.docSchema.safeParse(doc({ brand: { ...doc().brand, font: 'toString' } })).success);
});

test('Thai wrapping keeps every mark on its consonant and every character', () => {
  const text = 'ผู้ใหญ่ที่นี่ชื่นชอบน้ำหอมกลิ่นดอกไม้ที่หอมนุ่มละมุนติดทนนานตลอดวันจริงๆ';
  for (const width of [3, 7, 12, 20]) {
    const lines = render.wrapText((s) => render.graphemes(s).length, text, width);
    assert.equal(lines.join(''), text);
    for (const l of lines) assert.doesNotMatch(l, /^[\u0e31\u0e33-\u0e3a\u0e47-\u0e4e]/);
    if (width > 3) for (const l of lines) assert.ok(render.graphemes(l).length <= width, l);
  }
});
test('photos are scaled by one factor only', () => {
  for (const fit of ['cover', 'contain'])
    for (const [w, h] of [[4000, 1000], [600, 2400]]) {
      const r = render.placeImage(w, h, { x: 0, y: 0, w: 1080, h: 520 }, { x: 0.2, y: 0.9, zoom: 1.4 }, fit);
      assert.ok(Math.abs(r.w / r.h - w / h) < 1e-9);
    }
});
test('text colors reach the target contrast on any brand color', () => {
  for (const c of ['#ffff00', '#808080', '#c8785c', '#0000ff', '#ffffff', '#000000'])
    for (const bg of ['#ffffff', '#fbf6ee', '#777777']) {
      if (bg !== '#777777') assert.ok(render.contrast(render.readable(c, bg, 7), bg) >= 7, `${c} on ${bg}`);
      const f = render.strongFill(c, 7);
      assert.ok(Math.max(render.contrast('#ffffff', f), render.contrast('#1a1410', f)) >= 7, `fill ${c}`);
    }
});

test('internal notes in a brand name never reach the picture', () => {
  assert.equal(types.displayName('Aura Nail (ชื่อที่ใช้ในงานออกแบบ: Aura Nail Studio; ชื่อทางการรอยืนยัน)'), 'Aura Nail');
  assert.equal(types.displayName('ZANA (Thailand)'), 'ZANA (Thailand)');
  assert.equal(types.emptyDoc({ name: 'Aura (รอยืนยัน)' }).brand.name, 'Aura');
});
test('posts saved before design styles still load, without a style', () => {
  const { look, ...old } = doc();
  assert.equal(look, 'poster');
  assert.equal(types.docSchema.parse(old).look, undefined);
});
test('balanced headline keeps the text and the number of lines', () => {
  const m = (s) => render.graphemes(s).length;
  const text = 'ชอบเล็บแต่งพร็อพ? ที่นี่มีงานปั้นด้วย';
  const a = render.wrapText(m, text, 24);
  const b = render.balanceText(m, text, 24);
  assert.equal(b.length, a.length);
  assert.equal(b.join('').replace(/ /g, ''), text.replace(/ /g, ''));
});

const bj = load('lib/post-maker/brand-json.ts', { './types': types });
test('Brand Card file: a round trip keeps every field', () => {
  const c = { name: 'ร้านก.', business: 'ทำเล็บ', offer: 'โปร 1', brand_primary: '#112233', brand_font: 'Sarabun', contact: 'LINE @a' };
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  const item = bj.toFileItem(c, logo);
  assert.deepEqual(bj.parseBrandFile('\ufeff' + bj.buildBrandFile([item])), [item]);
  assert.deepEqual(bj.filledCard(item), { business: 'ทำเล็บ', offer: 'โปร 1' });
});
test('Brand Card file: wrong or tampered files are refused', () => {
  const item = bj.toFileItem({ name: 'A' }, null);
  const raw = (o) => JSON.stringify({ type: 'zana-brand-cards', version: 1, brands: [o] });
  assert.throws(() => bj.parseBrandFile('{'), /JSON/);
  assert.throws(() => bj.parseBrandFile('null'), /ไม่ใช่ Brand Card/);
  assert.throws(() => bj.parseBrandFile('{"name":"A"}'), /ไม่ใช่ Brand Card/);
  assert.throws(() => bj.parseBrandFile(raw({ ...item, name: ' ' })), /ลำดับที่ 1/);
  assert.throws(() => bj.parseBrandFile(raw({ ...item, logo: 'data:image/svg+xml;base64,AAAA' })), /logo/);
  assert.throws(() => bj.parseBrandFile(raw({ ...item, kit: { ...item.kit, primary: 'red' } })), /primary/);
});

// ---- carousel ----
const u1 = '11111111-1111-4111-8111-111111111111';
const c1 = '22222222-2222-4222-8222-222222222222';
const set = (heads, p = {}) => doc({ headline: '', ...p, carousel: { ...types.emptyCarousel(heads.length), slides: heads.map((headline) => ({ ...types.emptySlide(), headline })) } });
test('carousel: saved shape, page limits and page files', () => {
  assert.equal(types.emptyCarousel().slides.length, 8);
  const d = set(['ก', 'ข', 'ค']);
  d.carousel.slides[1].image_path = `${u1}/${c1}/${u1}.png`;
  assert.deepEqual(types.docSchema.parse(d).carousel, d.carousel);
  assert.deepEqual(types.docFiles(d), [`${u1}/${c1}/${u1}.png`]);
  assert.ok(!types.docSchema.safeParse(set(['ก', 'ข'])).success);
  assert.ok(!types.docSchema.safeParse(set(Array(11).fill('ก'))).success);
});
test('carousel: price, promo and CTA are drawn on the last page only', () => {
  const d = set(['ก', 'ข', 'ค'], { price: '199 บาท', promo: 'โปร', cta: 'ทักแชท', look: 'classic' });
  const pages = [0, 1, 2].map((i) => types.slideDoc(d, i));
  assert.deepEqual(pages.map((p) => p.price + p.promo + p.cta), ['', '', '199 บาทโปรทักแชท']);
  assert.deepEqual(pages.map((p) => p.headline), ['ก', 'ข', 'ค']);
  assert.equal(pages[0].look, 'poster');
});
test('carousel: every page is checked before approval', () => {
  assert.deepEqual(risk.missingForApproval(set(['ก', 'ข', 'ค']), 'knowledge'), []);
  assert.match(risk.missingForApproval(set(['ก', '', '']), 'knowledge')[0], /หน้า 2, 3/);
  assert.equal(risk.missingForApproval(set(['ก', 'ลด 50%', 'ค']), 'knowledge').length, 1);
  const bad = set(['ก', 'ข', 'ค']);
  bad.carousel.slides[1].points = ['อ่อนโยนแม้ทารก'];
  const hit = risk.checkRisk(bad, 'knowledge', 'kids_perfume').find((i) => i.level === 'block');
  assert.match(hit.field, /หน้า 2/);
  const split = set(['ฟันขาวขึ้น', 'ภายใน 3 วัน', 'ทัก']);
  assert.ok(risk.checkRisk(split, 'knowledge', 'teeth_whitening').length > 0, 'claim split over two pages');
});
test('carousel draft: page count is fixed and unsafe lines are emptied', () => {
  const s = (headline, points = []) => ({ headline, sub: '', points });
  const read = (slides, n) => prompts.readDraft(JSON.stringify({ slides, cta: 'ทัก' }), n).slides.map((x) => x.headline);
  assert.deepEqual(read([s('ปก'), s('จบ')], 4), ['ปก', '', '', 'จบ']);
  assert.deepEqual(read([s('ปก'), s('1'), s('2'), s('3'), s('จบ')], 3), ['ปก', '1', 'จบ']);
  assert.equal(prompts.readDraft('nope', 3), null);
  assert.equal(prompts.readDraft('{"slides":"x"}', 3), null);
  const d = prompts.readDraft(JSON.stringify({ slides: [s('หอมนาน 12 ชั่วโมง'), s('ฉีดที่ปกเสื้อ', ['อ่อนโยนแม้ทารก', 'ไม่ฉุน']), { headline: 5, points: 'x' }], cta: 'รับส่วนลด' }), 3);
  const r = prompts.cleanDraft(d, 'วิธีฉีดน้ำหอม', 'kids_perfume', null);
  assert.deepEqual(r.draft, { slides: [s(''), s('ฉีดที่ปกเสื้อ', ['ไม่ฉุน']), s('')], cta: '' });
  assert.equal(r.dropped.length, 3);
});
test('carousel prompt never carries old prices from the Brand Card', () => {
  const p = prompts.buildCarouselPrompt({ name: 'A', usp: 'ลด 30% วันนี้', offer: 'โปรลับ 111', notes: '333' }, { category: 'teeth_whitening', pages: 8, topic: 'ดูแลฟัน', facts: '' });
  assert.doesNotMatch(p.user, /30%|111|333/);
  assert.match(p.system, /8 หน้า/);
  assert.match(p.system, /ห้ามสื่อว่าขาวทันที/);
});
