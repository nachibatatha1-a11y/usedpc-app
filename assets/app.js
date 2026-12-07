/* Used PC Store — เว็บแอป (HTML + CSS + JS + Supabase) */
const db = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY);

/* ───────── ตัวช่วย ───────── */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const baht = n => Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2 }) + ' บาท';
const when = d => new Date(d).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
const imgUrl = f => db.storage.from(CONFIG.BUCKET).getPublicUrl(f).data.publicUrl;
const byOrder = (a, b) => a.sort_order - b.sort_order || a.id - b.id;
const ok = async q => { const { data, error } = await q; if (error) throw error; return data; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const STATUS = { available: 'ว่าง', reserved: 'จองแล้ว', sold: 'ขายแล้ว' };
const RES_STATUS = { active: 'รอรับของ / ชำระเงิน', completed: 'เสร็จสิ้น', expired: 'หมดอายุ (หลุดจอง)', cancelled: 'ยกเลิก' };
const view = $('#view');

const Cart = {
  ids()    { try { return JSON.parse(localStorage.getItem('cart') || '[]'); } catch { return []; } },
  has(id)  { return this.ids().includes(id); },
  save(a)  {
    localStorage.setItem('cart', JSON.stringify(a));
    const el = $('#cartCount');
    if (el.textContent != a.length) { el.textContent = a.length; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  },
  add(id)    { if (!this.has(id)) this.save([...this.ids(), id]); },
  remove(id) { this.save(this.ids().filter(x => x !== id)); },
  clear()    { this.save([]); },
};
$('#cartCount').textContent = Cart.ids().length;

function toast(msg) {
  const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: msg });
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 2300);
}

/* รูปบินเข้าตะกร้า */
function fly(img) {
  const cart = $('#cartBtn');
  if (!img || REDUCED) return;
  const a = img.getBoundingClientRect(), b = cart.getBoundingClientRect();
  const clone = img.cloneNode();
  Object.assign(clone.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px',
    zIndex: 300, borderRadius: '16px', objectFit: 'cover', pointerEvents: 'none' });
  document.body.append(clone);
  clone.animate([{ transform: 'none', opacity: 1 },
    { transform: `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(.06)`, opacity: .4 }],
    { duration: 750, easing: 'cubic-bezier(.5,0,.2,1)' }).onfinish = () => clone.remove();
}

/* ดอกไม้ไฟเมื่อจองสำเร็จ */
function burst() {
  if (REDUCED) return;
  const c = Object.assign(document.createElement('canvas'), { width: innerWidth, height: innerHeight });
  Object.assign(c.style, { position: 'fixed', inset: 0, zIndex: 400, pointerEvents: 'none' });
  document.body.append(c);
  const g = c.getContext('2d'), colors = ['#ffc857', '#7c5cff', '#27e0e6', '#ffffff'];
  const bits = Array.from({ length: 150 }, () => ({ x: innerWidth / 2, y: innerHeight * .32, vx: (Math.random() - .5) * 17, vy: -4 - Math.random() * 14,
    s: 5 + Math.random() * 5, r: Math.random() * 6, c: colors[Math.random() * 4 | 0] }));
  let frame = 0;
  (function step() {
    g.clearRect(0, 0, c.width, c.height);
    for (const p of bits) {
      p.vy += .36; p.x += p.vx; p.y += p.vy; p.r += .2;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .6); g.restore();
    }
    ++frame < 140 ? requestAnimationFrame(step) : c.remove();
  })();
}

/* ───────── ข้อมูลหน้าร้าน ───────── */
let pcs = [], term = '', filter = 'all', sortBy = 'new', fresh = null;

async function loadPcs() {
  try { await db.rpc('release_expired'); } catch {}            // คืนสถานะใบจองที่หมดอายุ
  const rows = await ok(db.from('pc_items').select('*, pc_images(id, filename, sort_order)').neq('status', 'sold'));
  pcs = rows.map(p => ({ ...p, price: Number(p.price), pics: p.pc_images.sort(byOrder).map(i => imgUrl(i.filename)) }));
}

function visible() {
  const list = pcs.filter(p => (filter === 'all' || p.status === 'available') && `${p.name} ${p.description || ''}`.toLowerCase().includes(term.toLowerCase()));
  const ready = (a, b) => (a.status === b.status ? 0 : a.status === 'available' ? -1 : 1);
  if (sortBy === 'low') return list.sort((a, b) => a.price - b.price);
  if (sortBy === 'high') return list.sort((a, b) => b.price - a.price);
  return list.sort((a, b) => ready(a, b) || b.id - a.id);
}

function cardHTML(p, i) {
  const reserved = p.status === 'reserved', inCart = Cart.has(p.id), pics = p.pics;
  const action = reserved ? '<button class="ghost" disabled>จองแล้ว</button>'
    : inCart ? '<button class="ghost" data-do="cart">ดูตะกร้า</button>'
    : `<button class="cta" data-do="add" data-id="${p.id}">ใส่ตะกร้า</button>`;
  return `<article class="card${reserved ? ' reserved' : ''}" style="--i:${i}">
    <div class="img${pics[0] ? '' : ' empty'}">
      ${pics[0] ? `<img id="main-${p.id}" src="${esc(pics[0])}" alt="${esc(p.name)}" loading="lazy" data-do="open" data-id="${p.id}">` : ''}
      <span class="chip ${p.status}">${inCart ? 'อยู่ในตะกร้า' : STATUS[p.status]}</span>
      ${pics.length > 1 ? `<span class="count">${pics.length} รูป</span>` : ''}
    </div>
    ${pics.length > 1 ? `<div class="thumbs">${pics.map((u, k) => `<img class="${k ? '' : 'on'}" src="${esc(u)}" alt="" data-do="thumb" data-id="${p.id}">`).join('')}</div>` : ''}
    <div class="body"><h3>${esc(p.name)}</h3><p class="desc">${esc(p.description).replace(/\n/g, '<br>')}</p>
      <div class="buy"><div class="price">${p.price.toLocaleString('th-TH')}<small> บาท</small></div>${action}</div></div></article>`;
}

function renderGrid(first = false) {
  const grid = $('#grid');
  if (!grid) return;
  const list = visible(), free = pcs.filter(p => p.status === 'available').length;
  grid.classList.toggle('first', first);
  grid.innerHTML = list.length ? list.map(cardHTML).join('') : '<p class="empty">ไม่พบเครื่องที่ตรงกับคำค้น ลองคำอื่น หรือกด "ทั้งหมด"</p>';
  $('#live').textContent = `ว่าง ${free} เครื่อง · จองแล้ว ${pcs.length - free} เครื่อง` + (term ? ` · พบ ${list.length} รายการ` : '');
}

/* พิมพ์ข้อความเหมือนเครื่องกำลังบูต */
async function boot() {
  const out = $('#boot');
  const free = pcs.filter(p => p.status === 'available');
  const lines = ['> scanning inventory…', `> พบ ${free.length} เครื่องพร้อมจอง`,
    ...free.slice(0, 3).map(p => `> ${p.name}  ${p.price.toLocaleString('th-TH')} บาท  READY`),
    `> รับของ/จ่ายเงิน: ${CONFIG.PICKUP_PLACE}`, `> ถือสิทธิ์จอง ${CONFIG.HOLD_DAYS} วัน`];
  for (const line of lines) {
    for (const ch of line) { if (!out.isConnected) return; out.textContent += ch; await sleep(REDUCED ? 0 : 20); }
    out.textContent += '\n'; await sleep(REDUCED ? 0 : 140);
  }
}

async function shopView() {
  term = ''; filter = 'all';
  view.innerHTML = `
  <section class="hero">
    <div><h1><b>เครื่องมือสอง</b><b>ที่พร้อมทำงานต่อ</b></h1>
      <p>ทุกเครื่องผ่านการใช้งานจริงในองค์กร เลือก จอง แล้วมารับที่${esc(CONFIG.PICKUP_PLACE)} ไม่ต้องจ่ายเงินออนไลน์</p>
      <button class="cta" data-do="scrollShop">ดูเครื่องทั้งหมด</button></div>
    <div class="term"><div class="term-bar"><span class="led"></span>inventory.sys</div><pre id="boot"></pre></div>
  </section>
  <main id="shop">
    <div class="toolbar">
      <label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
        <input id="q" type="search" placeholder="ค้นหารหัสหรือสเปก เช่น AATRL, i5, SSD  (กด / เพื่อค้นหา)" autocomplete="off"></label>
      <div class="pills"><button class="pill on" data-do="pill" data-f="all">ทั้งหมด</button><button class="pill" data-do="pill" data-f="available">ว่างเท่านั้น</button></div>
      <select id="sort" aria-label="เรียงลำดับ"><option value="new">ว่างก่อน / ใหม่สุด</option><option value="low">ราคาต่ำ → สูง</option><option value="high">ราคาสูง → ต่ำ</option></select>
    </div>
    <p id="live" class="empty" style="padding:0 0 16px"></p>
    <div class="grid" id="grid">${'<div class="skeleton"></div>'.repeat(6)}</div>
  </main>`;
  try { await loadPcs(); } catch (err) { $('#grid').innerHTML = `<div class="alert">โหลดข้อมูลไม่สำเร็จ: ${esc(err.message)}</div>`; return; }
  renderGrid(true);
  boot();
}

/* ───────── ตะกร้า (ลิ้นชักด้านขวา) ───────── */
async function openDrawer() {
  $('#drawer').classList.add('open'); $('#scrim').classList.add('open');
  $('#drawer').innerHTML = '<p class="empty">กำลังโหลด...</p>';
  try { await loadPcs(); } catch {}
  renderDrawer();
}
function closeDrawer() { $('#drawer').classList.remove('open'); $('#scrim').classList.remove('open'); }

function renderDrawer(msg = '', saved = {}) {
  const items = pcs.filter(p => Cart.has(p.id) && p.status === 'available');
  Cart.save(items.map(p => p.id));                              // เอาเครื่องที่ไม่ว่างแล้วออก
  const total = items.reduce((s, p) => s + p.price, 0);
  $('#drawer').innerHTML = `<div class="dh"><h2>ตะกร้าของคุณ</h2><button class="x" data-do="close" aria-label="ปิด">&times;</button></div>` +
    (items.length ? `
    ${items.map(p => `<div class="line"><img src="${esc(p.pics[0] || '')}" alt=""><div><b>${esc(p.name)}</b><small>${baht(p.price)}</small></div>
      <button class="link" data-do="remove" data-id="${p.id}">เอาออก</button></div>`).join('')}
    <div class="total"><span>รวม</span><b>${baht(total)}</b></div>
    ${msg ? `<div class="alert">${esc(msg)}</div><br>` : ''}
    <form id="resForm" class="stack"><label>ชื่อ<input name="first" required maxlength="100"></label>
      <label>นามสกุล<input name="last" required maxlength="100"></label><label>แผนก<input name="dept" required maxlength="100"></label>
      <p class="note">หลังกดยืนยัน ระบบจะออกใบจอง กรุณามารับของและชำระเงินที่ <b>${esc(CONFIG.PICKUP_PLACE)}</b> ภายใน <b>${CONFIG.HOLD_DAYS} วัน</b> มิฉะนั้นสิทธิ์การจองจะหลุด</p>
      <button class="cta wide">ยืนยันการจอง</button></form>`
    : '<p class="empty">ตะกร้ายังว่าง เลือกเครื่องที่ชอบได้เลย</p>');
  const form = $('#resForm');
  if (form) for (const k in saved) form.elements[k].value = saved[k];
}

async function submitReservation(form) {
  const f = Object.fromEntries(new FormData(form));
  form.querySelector('button').disabled = true;
  const { data: code, error } = await db.rpc('create_reservation', { p_first: f.first, p_last: f.last, p_dept: f.dept, p_pc_ids: Cart.ids() });
  if (error) { try { await loadPcs(); } catch {} renderDrawer(error.message, f); renderGrid(); return; }
  Cart.clear(); closeDrawer(); sessionStorage.setItem('justBooked', '1');
  location.hash = '#/slip/' + encodeURIComponent(code);
}

/* ───────── ใบจอง ───────── */
async function slipView(code) {
  view.innerHTML = '<main><div class="ticket"><div class="skeleton" style="height:420px"></div></div></main>';
  const { data: r } = await db.rpc('get_reservation', { p_code: code });
  if (!r) { view.innerHTML = '<main><div class="alert" style="margin-top:40px">ไม่พบใบจองนี้ กรุณาตรวจสอบรหัสอีกครั้ง</div></main>'; return; }
  const name = `${r.first_name} ${r.last_name}`, total = r.items.reduce((s, p) => s + Number(p.price), 0);
  view.innerHTML = `<main><article class="ticket">
    <h2>ใบจองคอมพิวเตอร์มือสอง</h2><div class="tcode">${esc(r.code)}</div>
    <div class="meta"><span>ผู้จอง <b>${esc(name)}</b></span><span>แผนก <b>${esc(r.department)}</b></span>
      <span>วันที่จอง <b>${when(r.created_at)}</b></span><span>สถานะ <b>${RES_STATUS[r.status]}</b></span></div>
    ${r.status === 'active' ? `<div class="left">เหลือเวลาถือสิทธิ์<br><strong id="left"></strong><div class="meter"><i id="meter"></i></div></div>` : ''}
    <table><tr><th>#</th><th>รายการ</th><th>ราคา</th></tr>
      ${r.items.map((p, i) => `<tr><td>${i + 1}</td><td>รหัส ${esc(r.code)} ของ ${esc(name)} จอง PC: <b>${esc(p.name)}</b></td><td>${baht(p.price)}</td></tr>`).join('')}
      <tr><td colspan="2"><b>รวม</b></td><td><b>${baht(total)}</b></td></tr></table>
    <p class="note" style="margin:22px 0">กรุณามารับของและชำระเงินที่ <b>${esc(CONFIG.PICKUP_PLACE)}</b> ภายใน ${CONFIG.HOLD_DAYS} วัน (ภายใน ${when(r.expires_at)})
      หากเกินกำหนด ระบบจะยกเลิกการจองและเครื่องจะกลับมาเปิดขาย</p>
    <div class="row noprint"><button class="cta" onclick="print()">พิมพ์ใบจอง</button><a class="ghost" href="#/" style="text-decoration:none;color:inherit">เลือกเครื่องเพิ่ม</a></div>
  </article></main>`;
  if (sessionStorage.getItem('justBooked')) { sessionStorage.removeItem('justBooked'); burst(); }
  if (r.status === 'active') countdown(new Date(r.created_at), new Date(r.expires_at));
}

function countdown(start, end) {
  const pad = n => String(n).padStart(2, '0');
  const tick = () => {
    const el = $('#left'); if (!el) return false;
    const ms = end - Date.now();
    if (ms <= 0) { el.textContent = 'หมดเวลาแล้ว'; return false; }
    const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
    el.textContent = `${d} วัน ${pad(h)}:${pad(m)}:${pad(s)}`;
    $('#meter').style.width = Math.max(0, ms / (end - start) * 100) + '%';
    return true;
  };
  if (tick()) { const t = setInterval(() => { if (!tick()) clearInterval(t); }, 1000); }
}

/* ───────── หลังบ้าน (#/admin) ───────── */
let adminPcs = [], editing = null;

async function adminView() {
  view.innerHTML = `<main class="narrow">
    <section id="login" hidden><h1 style="margin-top:50px">เข้าสู่ระบบหลังบ้าน</h1><div id="loginMsg"></div>
      <form id="loginForm" class="panel stack" style="max-width:460px"><label>อีเมล<input type="email" name="email" required></label>
        <label>รหัสผ่าน<input type="password" name="password" required></label><button class="cta">เข้าสู่ระบบ</button></form></section>
    <section id="panel" hidden>
      <div class="tabs"><button class="pill on" data-do="tab" data-tab="pcs">เครื่องทั้งหมด</button><button class="pill" data-do="tab" data-tab="res">ใบจอง</button>
        <button class="pill" data-do="logout">ออกจากระบบ</button></div>
      <div id="tab-pcs"><p><button class="cta" data-do="new">+ เพิ่มเครื่อง</button></p><div id="editor" hidden></div><div id="pcList" class="panel"></div></div>
      <div id="tab-res" class="panel" hidden></div>
    </section></main>`;
  adminGate();
}

async function adminGate(msg = '') {
  const { data: { session } } = await db.auth.getSession();
  let admin = false;
  if (session) {
    admin = (await db.rpc('is_admin')).data === true;
    if (!admin) { await db.auth.signOut(); msg = 'บัญชีนี้ไม่มีสิทธิ์แอดมิน'; }
  }
  $('#login').hidden = admin; $('#panel').hidden = !admin;
  $('#loginMsg').innerHTML = msg ? `<div class="alert">${esc(msg)}</div><br>` : '';
  if (admin) { loadAdminPcs(); loadAdminRes(); }
}

async function loadAdminPcs() {
  try { adminPcs = await ok(db.from('pc_items').select('*, pc_images(id, filename, sort_order)').order('id', { ascending: false })); }
  catch (err) { $('#pcList').innerHTML = `<div class="alert">${esc(err.message)}</div>`; return; }
  $('#pcList').innerHTML = '<table><tr><th>รูป</th><th>ชื่อเครื่อง</th><th>ราคา</th><th>สถานะ</th><th></th></tr>' +
    adminPcs.map(p => { const c = p.pc_images.sort(byOrder)[0];
      return `<tr><td>${c ? `<img class="thumb" src="${esc(imgUrl(c.filename))}" alt="">` : ''}</td><td>${esc(p.name)}</td><td>${baht(p.price)}</td><td>${STATUS[p.status]}</td>
        <td><button class="pill" data-do="edit" data-id="${p.id}">แก้ไข</button>${p.status === 'available' ? ` <button class="link" data-do="del" data-id="${p.id}">ลบ</button>` : ''}</td></tr>`; }).join('') + '</table>';
}

function openEditor(p = null) {
  editing = p;
  const ed = $('#editor'); ed.hidden = false;
  ed.innerHTML = `<form id="pcForm" class="panel stack"><h2>${p ? 'แก้ไขเครื่อง' : 'เพิ่มเครื่อง'}</h2><div id="editMsg"></div>
    <label>ชื่อเครื่อง (เช่น AATRL-0012)<input name="pc_name" required maxlength="100" value="${esc(p?.name)}"></label>
    <label>รายละเอียด / สเปก<textarea name="pc_desc" rows="6">${esc(p?.description)}</textarea></label>
    <label>ราคา (บาท)<input type="number" step="0.01" min="0" name="pc_price" required value="${esc(p?.price)}"></label>
    ${p?.pc_images.length ? `<div>รูปปัจจุบัน (รูปแรกคือรูปปก — ติ๊กเพื่อลบ)<div class="gallery">${p.pc_images.sort(byOrder).map(i =>
      `<label><img src="${esc(imgUrl(i.filename))}" alt=""><span><input type="checkbox" name="rm" value="${i.id}"> ลบ</span></label>`).join('')}</div></div>` : ''}
    <label>เพิ่มรูปภาพ (เลือกได้หลายไฟล์)<input type="file" id="files" accept="image/*" multiple></label>
    <div class="row"><button class="cta" id="saveBtn">บันทึก</button><button type="button" class="ghost" data-do="cancel">ยกเลิก</button></div></form>`;
  ed.scrollIntoView({ behavior: 'smooth' });
}

/* ย่อรูปก่อนอัปโหลด (ด้านยาวสุด 1600px) ช่วยให้บันทึกเร็ว */
async function shrinkFiles(input) {
  const btn = $('#saveBtn'); btn.disabled = true;
  const out = new DataTransfer();
  for (const file of input.files) {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    out.items.add(new File([await new Promise(r => c.toBlob(r, 'image/jpeg', .85))], 'p.jpg', { type: 'image/jpeg' }));
  }
  input.files = out.files; btn.disabled = false;
}

async function savePc(form) {
  const f = form.elements, btn = $('#saveBtn');
  btn.disabled = true; btn.textContent = 'กำลังบันทึก...';
  try {
    const row = { name: f.pc_name.value.trim(), description: f.pc_desc.value, price: +f.pc_price.value };
    let id = editing?.id;
    if (id) await ok(db.from('pc_items').update(row).eq('id', id));
    else id = (await ok(db.from('pc_items').insert(row).select('id').single())).id;

    const names = [];
    for (const file of $('#files').files) {
      const name = crypto.randomUUID().replaceAll('-', '').slice(0, 16) + '.jpg';
      await ok(db.storage.from(CONFIG.BUCKET).upload(name, file, { contentType: 'image/jpeg' }));
      names.push(name);
    }
    if (names.length) await ok(db.from('pc_images').insert(names.map(filename => ({ pc_id: id, filename }))));

    const rm = [...form.querySelectorAll('[name=rm]:checked')].map(c => c.value);
    if (rm.length) {
      const gone = await ok(db.from('pc_images').delete().in('id', rm).select('filename'));
      await db.storage.from(CONFIG.BUCKET).remove(gone.map(r => r.filename));
    }
    $('#editor').hidden = true; toast('บันทึกแล้ว'); loadAdminPcs();
  } catch (err) {
    $('#editMsg').innerHTML = `<div class="alert">${esc(err.message)}</div>`;
    btn.disabled = false; btn.textContent = 'บันทึก';
  }
}

async function loadAdminRes() {
  let rows;
  try { rows = await ok(db.from('reservations').select('*, reservation_items(pc_items(name))').order('id', { ascending: false })); }
  catch (err) { $('#tab-res').innerHTML = `<div class="alert">${esc(err.message)}</div>`; return; }
  $('#tab-res').innerHTML = '<table><tr><th>รหัส</th><th>ผู้จอง</th><th>เครื่อง</th><th>หมดอายุ</th><th>สถานะ</th><th></th></tr>' + rows.map(r =>
    `<tr><td><a href="#/slip/${encodeURIComponent(r.code)}">${esc(r.code)}</a></td><td>${esc(r.first_name + ' ' + r.last_name)} (${esc(r.department)})</td>
     <td>${esc(r.reservation_items.map(i => i.pc_items.name).join(', '))}</td><td>${when(r.expires_at)}</td><td>${RES_STATUS[r.status]}</td>
     <td>${r.status === 'active' ? `<button class="cta" style="padding:8px 14px" data-do="act" data-act="complete" data-id="${r.id}">รับของ/ชำระแล้ว</button>
       <button class="link" data-do="act" data-act="cancel" data-id="${r.id}">ยกเลิก</button>` : ''}</td></tr>`).join('') + '</table>';
}

/* ───────── ดูรูปเต็มขนาด ───────── */
const box = $('#lightbox'), boxImg = $('img', box);
let boxList = [], boxPos = 0;
function showBox(i) { boxPos = (i + boxList.length) % boxList.length; boxImg.src = boxList[boxPos]; box.classList.add('open'); box.classList.toggle('single', boxList.length < 2); }

/* ───────── ปุ่มและแบบฟอร์มทั้งหมด (ใช้ data-do) ───────── */
const actions = {
  add(t) {
    const pc = pcs.find(p => p.id == t.dataset.id);
    fly($('#main-' + pc.id)); Cart.add(pc.id); renderGrid(); toast(`เพิ่ม ${pc.name} ลงตะกร้าแล้ว`);
  },
  remove(t) { Cart.remove(+t.dataset.id); renderDrawer(); renderGrid(); },
  cart: openDrawer, close: closeDrawer,
  scrollShop: () => $('#shop').scrollIntoView({ behavior: 'smooth' }),
  thumb(t) { $('#main-' + t.dataset.id).src = t.src; [...t.parentElement.children].forEach(i => i.classList.toggle('on', i === t)); },
  open(t) { boxList = pcs.find(p => p.id == t.dataset.id).pics; showBox(Math.max(0, boxList.indexOf(t.src))); },
  boxClose: () => box.classList.remove('open'), boxPrev: () => showBox(boxPos - 1), boxNext: () => showBox(boxPos + 1),
  pill(t) { filter = t.dataset.f; document.querySelectorAll('.pill[data-f]').forEach(x => x.classList.toggle('on', x === t)); renderGrid(); },
  tab(t) {
    document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === t));
    $('#tab-pcs').hidden = t.dataset.tab !== 'pcs'; $('#tab-res').hidden = t.dataset.tab !== 'res';
  },
  new: () => openEditor(), cancel: () => { $('#editor').hidden = true; },
  edit(t) { openEditor(adminPcs.find(p => p.id == t.dataset.id)); },
  async del(t) {
    const p = adminPcs.find(x => x.id == t.dataset.id);
    if (!confirm(`ลบ ${p.name} ?`)) return;
    const { error } = await db.from('pc_items').delete().eq('id', p.id);
    if (error) return alert('ลบไม่ได้ (อาจเคยมีใบจองอ้างอิงอยู่)');
    await db.storage.from(CONFIG.BUCKET).remove(p.pc_images.map(i => i.filename)); loadAdminPcs();
  },
  async act(t) {
    const { error } = await db.rpc('close_reservation', { p_id: +t.dataset.id, p_action: t.dataset.act });
    if (error) alert(error.message);
    loadAdminRes(); loadAdminPcs();
  },
  async logout() { await db.auth.signOut(); adminGate(); },
};
document.addEventListener('click', e => { const t = e.target.closest('[data-do]'); if (t) actions[t.dataset.do]?.(t, e); });

const forms = {
  resForm: submitReservation, pcForm: savePc,
  async loginForm(form) {
    const { error } = await db.auth.signInWithPassword(Object.fromEntries(new FormData(form)));
    adminGate(error ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : '');
  },
};
document.addEventListener('submit', e => { const h = forms[e.target.id]; if (h) { e.preventDefault(); h(e.target); } });
document.addEventListener('input', e => { if (e.target.id === 'q') { term = e.target.value.trim(); renderGrid(); } });
document.addEventListener('change', e => {
  if (e.target.id === 'sort') { sortBy = e.target.value; renderGrid(); }
  if (e.target.id === 'files') shrinkFiles(e.target);
});
document.addEventListener('pointermove', e => {                    // แสงสปอตไลต์ตามเมาส์บนการ์ด
  const card = e.target.closest?.('.card'); if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty('--mx', e.clientX - r.left + 'px'); card.style.setProperty('--my', e.clientY - r.top + 'px');
});
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (e.key === '/' && !typing && $('#q')) { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Escape') { closeDrawer(); box.classList.remove('open'); }
  if (box.classList.contains('open')) { if (e.key === 'ArrowLeft') showBox(boxPos - 1); if (e.key === 'ArrowRight') showBox(boxPos + 1); }
});

/* ───────── เริ่มทำงาน ───────── */
function route() {
  const [, name = '', arg = ''] = location.hash.split('/');
  closeDrawer(); box.classList.remove('open'); scrollTo(0, 0);
  ({ '': shopView, slip: slipView, admin: adminView }[name] || shopView)(decodeURIComponent(arg));
}
addEventListener('hashchange', route);
route();
