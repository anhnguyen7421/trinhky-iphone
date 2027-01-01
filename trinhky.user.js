// ==UserScript==
// @name         Trình ký Cần Thơ
// @description  Thêm nút Thiết lập vào trang quản lý văn bản. Mã xác thực và nút Trình ký do người dùng tự làm.
// @version      1.4.2
// @match        https://vanban.cantho.gov.vn/*
// @match        https://login.cantho.gov.vn/*
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.xmlHttpRequest
// @updateURL    https://raw.githubusercontent.com/anhnguyen7421/trinhky-iphone/main/trinhky.meta.js
// @downloadURL  https://raw.githubusercontent.com/anhnguyen7421/trinhky-iphone/main/trinhky.user.js
// @inject-into  content
// @run-at       document-start
// @noframes
// ==/UserScript==
(() => {
'use strict';
if (window.top !== window || window.__trinhky) return;
window.__trinhky = true;
try {
function bridge(window) {
  const { document, location, HTMLTextAreaElement, HTMLSelectElement, HTMLInputElement, Event, File, DataTransfer, Node } = window;
  const norm = s => (s || '').normalize('NFC').replace(/[\s\u00a0]+/g, ' ').trim();
  const key = s => norm(s).replace(/\(\s*\*\s*\)/g, '').replace(/[:*]/g, '').trim().toLowerCase();
  const LABELS = ['trích yếu','loại văn bản','độ khẩn','lĩnh vực','đơn vị soạn thảo','hình thức','hạn xử lý','độ mật',
    'người ký','lãnh đạo','hình thức sao','ngày tạo','có văn bản giấy','ký nháy','tệp ký số','tệp khác','văn bản liên quan'];
  const visible = e => !!(e && e.getClientRects().length);
  const after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  function labels() {
    const found = [];
    for (const e of document.querySelectorAll('label,td,th,div,span,b,strong,p')) {
      if (e.textContent.length > 60) continue;
      const k = key(e.textContent);
      if (!LABELS.includes(k) || !visible(e) || e.closest('select,option,ul,a,button')) continue;
      if ([...e.children].some(c => key(c.textContent) === k)) continue; // lấy phần tử trong cùng
      found.push({ k, e });
    }
    return found;
  }
  // Ô nhập đầu tiên nằm sau nhãn và trước nhãn kế tiếp.
  function control(name, sel) {
    const ls = labels();
    for (let i = 0; i < ls.length; i++) {
      if (ls[i].k !== name) continue;
      const next = ls[i + 1] && ls[i + 1].e;
      for (const c of document.querySelectorAll(sel))
        if (after(ls[i].e, c) && (!next || after(c, next)) && !c.disabled) return c;
    }
    return null;
  }
  const button = text => [...document.querySelectorAll('button,a,input[type=button],input[type=submit]')]
    .find(b => visible(b) && !b.disabled && key(b.value || b.textContent) === text);
  const menu = () => [...document.querySelectorAll('a')].find(a => /^văn bản đi trung tâm(\s*[([]?\s*\d+\s*\+?\s*[)\]]?)?$/.test(key(a.textContent)));
  const fire = (e, ...ev) => ev.forEach(t => e.dispatchEvent(new Event(t, { bubbles: true })));
  function setValue(e, v) {
    const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : e.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, v);
  }
  const FIELDS = { loai: 'loại văn bản', nguoiKy: 'người ký', lanhDao: 'lãnh đạo' };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const tk = {
    state() {
      if (location.host === 'login.cantho.gov.vn') return document.querySelector('input[type=password]') ? 'login' : 'other';
      if (location.host !== 'vanban.cantho.gov.vn') return 'other';
      if (control('trích yếu', 'textarea')) return 'form';
      return menu() ? 'main' : 'other';
    },
    fillLogin(user, pass) {
      if (location.protocol !== 'https:' || location.host !== 'login.cantho.gov.vn') return 'sai trang';
      const p = document.querySelector('input[type=password]');
      if (!p) return 'không thấy ô mật khẩu';
      const texts = [...document.querySelectorAll('input')].filter(i => /^(text|email|)$/.test(i.getAttribute('type') || '') && visible(i));
      const u = texts.filter(i => after(i, p)).pop();
      const code = texts.find(i => after(p, i));
      if (u && !u.value) { setValue(u, user); fire(u, 'input', 'change'); }
      if (!p.value) { setValue(p, pass); fire(p, 'input', 'change'); }
      if (code) { code.inputMode = 'numeric'; code.autocomplete = 'off'; code.scrollIntoView({ block: 'center' }); }
      return 'ok';
    },
    // Thông tin đang gõ ở trang đăng nhập, để lưu cho lần sau khi người dùng chọn lưu.
    typed() {
      if (location.protocol !== 'https:' || location.host !== 'login.cantho.gov.vn') return null;
      const p = document.querySelector('input[type=password]');
      const u = p && [...document.querySelectorAll('input')].filter(i => /^(text|email|)$/.test(i.getAttribute('type') || '') && visible(i) && after(i, p)).pop();
      return u && u.value.trim() && p.value ? { user: u.value.trim(), password: p.value } : null;
    },
    // Đặt sẵn con trỏ vào ô mã; người dùng gõ đủ 5 số thì bấm Đăng nhập giúp.
    readyCode() {
      const p = document.querySelector('input[type=password]');
      const code = p && [...document.querySelectorAll('input')].find(i => /^(text|tel|number|)$/.test(i.getAttribute('type') || '') && visible(i) && after(p, i));
      if (!code) return 'không thấy ô mã';
      if (p.value) code.focus();
      let sent = false;
      code.addEventListener('input', e => {
        if (sent || !e.isTrusted || !p.value || !/^\d{5}$/.test(code.value.trim())) return;
        const b = button('đăng nhập'); if (b) { sent = true; setTimeout(() => b.click(), 150); }
      });
      return 'ok';
    },
    hasMenu() { return !!menu(); },
    openForm() { const a = menu(); if (!a) return 'không thấy mục "Văn bản đi trung tâm"'; a.click(); return 'ok'; },
    readForm() {
      const r = { missing: [] };
      if (!control('trích yếu', 'textarea')) r.missing.push('Trích yếu');
      for (const [k, name] of Object.entries(FIELDS)) {
        const s = control(name, 'select');
        if (!s) { r.missing.push(name); continue; }
        r[k] = { selected: s.value, options: [...s.options].filter(o => norm(o.text) && !o.disabled).map(o => ({ value: o.value, text: norm(o.text) })) };
      }
      return JSON.stringify(r);
    },
    async fill(d) {
      const t = control('trích yếu', 'textarea');
      if (!t) return 'không thấy ô Trích yếu';
      const setSummary = () => { setValue(t, d.trichYeu); fire(t, 'input', 'change', 'blur'); };
      setSummary();
      for (const [k, name] of Object.entries(FIELDS)) {
        const s = control(name, 'select');
        if (!s) return 'không thấy ô ' + name;
        if (s.value === d[k]) continue;
        setValue(s, d[k]); fire(s, 'input', 'change');
        fire(s, 'chosen:updated');
        await sleep(600); // trang có thể tải lại ô khác sau khi đổi
      }
      return tk.verify(d);
    },
    verify(d) {
      const t = control('trích yếu', 'textarea');
      if (!t || norm(t.value) !== norm(d.trichYeu)) return 'Trích yếu trên trang không khớp';
      for (const [k, name] of Object.entries(FIELDS)) {
        const s = control(name, 'select');
        if (!s || s.value !== d[k]) return 'Ô ' + name + ' trên trang không khớp';
      }
      return 'ok';
    },
    async attach(label, name, b64, mime) {
      const input = control(label, 'input[type=file]');
      if (!input) return 'không thấy ô tải tệp ở mục ' + label;
      const text = () => norm(document.body.innerText);
      const count = s => text().split(s).length - 1;
      const done = name + ' (Người gửi'; // trang ghi thêm người gửi khi đã nhận xong tệp
      const before = count(name), doneBefore = count(done);
      const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name, { type: mime });
      const dt = new DataTransfer(); dt.items.add(f);
      input.files = dt.files;
      fire(input, 'input', 'change');
      let seen = 0;
      for (let i = 0; i < 900; i++) { // chờ tối đa 3 phút
        await sleep(200);
        if (count(done) > doneBefore) { await sleep(300); return 'ok'; }
        seen = count(name) > before ? seen + 1 : 0;
        if (seen > 25) return 'ok';
      }
      return 'chưa xác nhận được tệp ' + name + ' đã tải lên';
    },
    // Mô tả cấu trúc ô nhập để sửa app khi trang đổi giao diện; không chứa giá trị đã nhập.
    diag() {
      const d = e => e ? e.tagName + '#' + e.id + '[name=' + (e.getAttribute('name') || '') + '].' + e.className : null;
      return JSON.stringify({ path: location.host + location.pathname, state: tk.state(), labels: labels().map(l => l.k), menu: !!menu(),
        fields: Object.fromEntries(Object.entries(FIELDS).map(([k, n]) => [k, [d(control(n, 'select')), d(control(n, 'input'))]])),
        files: [...document.querySelectorAll('input[type=file]')].map(d), kySo: d(control('tệp ký số', 'input[type=file]')),
        submit: d(button('trình ký')), frames: document.querySelectorAll('iframe').length }, null, 1);
    }
  };
  return tk;
}
let LIBS = null, FONTS = null, libWait = null;
const LIB_URL = 'https://raw.githubusercontent.com/anhnguyen7421/trinhky-iphone/main/trinhky-lib-db3006fa1e.js', LIB_SHA = 'db3006fa1e2dca9fba4b5d242322692a40073ab5f2619918441856758bc4f5c6';
function libs() { if (!LIBS) throw new Error('chưa tải xong phần chuyển PDF'); return LIBS; }
async function getLib(how) {
  if (how === 0) { const c = await caches.open('trinhky'), r = await c.match(LIB_URL); return r ? r.arrayBuffer() : null; } // bản đã lưu trong máy
  if (how < 3) { const r = await fetch(LIB_URL, { cache: how === 1 ? 'default' : 'reload', credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }
  return new Promise((ok, no) => GM.xmlHttpRequest({ method: 'GET', url: LIB_URL, onload: r => ok(new TextEncoder().encode(String(r.responseText || '')).buffer), onerror: no, ontimeout: no }));
}
async function keepLib(b) {
  const c = await caches.open('trinhky'); for (const k of await c.keys()) if (k.url !== LIB_URL) await c.delete(k);
  await c.put(LIB_URL, new Response(b));
}
// Chỉ chạy khi nội dung tải về đúng từng byte với bản đã ghi mã kiểm tra ở trên.
function needLibs() {
  if (LIBS) return Promise.resolve();
  return libWait ||= (async () => {
    for (let i = 0; i < 4; i++) {
      try {
        const b = await getLib(i); if (!b) continue; const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
        if (h !== LIB_SHA) continue;
        LIBS = new Function(new TextDecoder().decode(b))(); FONTS = LIBS.fonts; if (i) keepLib(b).catch(() => {}); return;
      } catch (e) {}
    }
    libWait = null; throw new Error('chưa tải được phần chuyển PDF, kiểm tra mạng rồi thử lại');
  })();
}
const docxInfo = (() => {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const TYPES = ['NGHỊ QUYẾT','QUYẾT ĐỊNH','CHỈ THỊ','QUY CHẾ','QUY ĐỊNH','THÔNG CÁO','THÔNG BÁO','HƯỚNG DẪN',
    'CHƯƠNG TRÌNH','KẾ HOẠCH','PHƯƠNG ÁN','ĐỀ ÁN','DỰ ÁN','BÁO CÁO','BIÊN BẢN','TỜ TRÌNH','HỢP ĐỒNG','CÔNG ĐIỆN',
    'BẢN GHI NHỚ','BẢN THỎA THUẬN','GIẤY ỦY QUYỀN','GIẤY MỜI','GIẤY GIỚI THIỆU','GIẤY NGHỈ PHÉP','PHIẾU GỬI',
    'PHIẾU CHUYỂN','PHIẾU BÁO','THƯ CÔNG'];
  const norm = s => (s || '').normalize('NFC').replace(/[\s\u00a0]+/g, ' ').trim();
  const kids = (n, name) => n ? [...n.childNodes].filter(c => c.namespaceURI === W && c.localName === name) : [];
  const attr = (n, a) => n ? n.getAttributeNS(W, a) : null;

  function styleAlign(xml) {
    const map = {};
    if (!xml) return () => null;
    for (const s of xml.getElementsByTagNameNS(W, 'style')) {
      map[attr(s, 'styleId')] = {
        jc: attr(kids(kids(s, 'pPr')[0], 'jc')[0], 'val'), base: attr(kids(s, 'basedOn')[0], 'val') };
    }
    return id => { for (let i = 0; id && map[id] && i < 12; i++) { if (map[id].jc) return map[id].jc; id = map[id].base; } return null; };
  }

  function textOf(p) {
    let t = '';
    (function walk(n) {
      for (const c of n.childNodes) {
        if (c.nodeType !== 1) continue;
        const k = c.localName;
        // bỏ hộp vẽ, chữ đã xoá (track changes) và đoạn văn lồng nhau
        if (k === 'del' || k === 'pict' || k === 'drawing' || k === 'AlternateContent' || k === 'p') continue;
        if (k === 't') t += c.textContent;
        else if (k === 'br' || k === 'cr') t += '\n';
        else if (k === 'tab') { if (n.localName === 'r') t += ' '; }
        else walk(c);
      }
    })(p);
    return t;
  }

  function lines(doc, align) {
    const out = [];
    for (const p of doc.getElementsByTagNameNS(W, 'p')) {
      const pPr = kids(p, 'pPr')[0];
      const jc = attr(kids(pPr, 'jc')[0], 'val') || align(attr(kids(pPr, 'pStyle')[0], 'val'));
      let cell = p.parentNode;
      while (cell && cell.localName !== 'tc' && cell.localName !== 'body') cell = cell.parentNode;
      for (const part of textOf(p).split('\n')) out.push({ text: norm(part), center: jc === 'center', cell });
    }
    return out;
  }

  const isRule = s => /^[\s\-–—_=*.…]+$/.test(s);
  const stop = s => /^(kính gửi|căn cứ|thực hiện|xét|theo|điều\s*\d|[ivx]+\.|\d+[.)])(\s|:|$)/i.test(s);

  function findSummary(ls) {
    // 1) Văn bản có tên loại: dòng tên loại, rồi các dòng căn giữa ngay dưới.
    for (let i = 0; i < ls.length; i++) {
      const up = ls[i].text.toUpperCase().replace(/[:.]$/, '');
      const type = TYPES.find(t => up === t || (up.startsWith(t + ' ') && ls[i].center && up.length < 250 && ls[i].text.startsWith(t)));
      if (!type) continue;
      const got = [];
      const rest = norm(ls[i].text.slice(type.length)).replace(/^[:.]/, '').trim();
      if (rest) got.push(rest);
      for (let j = i + 1; j < ls.length && got.length < 8; j++) {
        const l = ls[j];
        if (!l.text) { if (got.length) break; continue; }
        if (isRule(l.text) || !l.center || l.cell !== ls[i].cell) break;
        if (got.length && stop(l.text)) break;
        if (!got.length && /^kính gửi/i.test(l.text)) break;
        got.push(l.text);
      }
      if (got.length) return { type, summary: norm(got.join(' ')) };
    }
    // 2) Công văn: "V/v ..." dưới số ký hiệu.
    for (let i = 0; i < ls.length; i++) {
      const m = ls[i].text.match(/^(?:V\/v|Về việc)\s*:?\s*(.*)$/i);
      if (!m) continue;
      const got = m[1] ? [m[1]] : [];
      for (let j = i + 1; j < ls.length && got.length < 8; j++) {
        const l = ls[j];
        if (!l.text || isRule(l.text) || l.cell !== ls[i].cell || stop(l.text) || l.center !== ls[i].center) break;
        got.push(l.text);
      }
      if (got.length) return { type: 'CÔNG VĂN', summary: 'V/v ' + norm(got.join(' ')) };
    }
    return { type: '', summary: '' };
  }

  return async bytes => {
    const zip = await libs().JSZip.loadAsync(bytes);
    const read = async n => { const f = zip.file(n); return f ? new DOMParser().parseFromString(await f.async('string'), 'text/xml') : null; };
    const doc = await read('word/document.xml');
    return doc ? findSummary(lines(doc, styleAlign(await read('word/styles.xml')))) : { type: '', summary: '' };
  };
})();
// ---------- Word -> PDF ngay trong Safari ----------
// Chữ được vẽ lại đúng vị trí mà Safari dàn, bằng phông Liberation Serif (cùng bề rộng chữ với Times New Roman).
const wordToPdf = (() => {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', XML = 'http://www.w3.org/XML/1998/namespace';
  const kids = (n, name) => n ? [...n.childNodes].filter(c => c.nodeType === 1 && c.localName === name) : [];
  const kid = (n, name) => kids(n, name)[0];
  const val = (n, a = 'val') => n ? n.getAttributeNS(W, a) ?? n.getAttribute('w:' + a) : null;
  const all = (n, name) => [...n.getElementsByTagNameNS(W, name)];
  const any = (n, name) => [...n.getElementsByTagName('*')].filter(e => e.localName === name);
  const el = (doc, name, attrs = {}) => { const e = doc.createElementNS(W, 'w:' + name); for (const k in attrs) e.setAttributeNS(W, 'w:' + k, attrs[k]); return e; };
  const BREAK = '\uE004', PAGE = '\uE000', PAGES = '\uE001', TAB = '\uE003', PARA = 0xF0000, LINE = 0xE100, CHAR = 0xF1000;
  // Safari làm tròn bề rộng chữ và chiều cao dòng theo điểm ảnh: dàn ở kích thước lớn gấp K lần rồi thu lại khi ghi PDF.
  const K = 20, PT = 96 / 72 * K;

  // ----- Sửa XML trước khi dàn trang -----
  function prepare(doc, ctx, isHeader) {
    shapes(doc, ctx);
    // Bảng không ghi lề ô thì theo kiểu bảng mặc định; không có nữa thì 0,19cm như Word.
    for (const t of all(doc, 'tbl')) {
      let pr = kid(t, 'tblPr'); if (!pr) { pr = el(doc, 'tblPr'); t.prepend(pr); } if (kid(pr, 'tblCellMar')) continue;
      let m = null, id = val(kid(pr, 'tblStyle')) || ctx.defaultTable;
      for (let i = 0; id && ctx.styles[id] && !m && i < 12; i++) { m = kid(kid(ctx.styles[id], 'tblPr'), 'tblCellMar'); id = val(kid(ctx.styles[id], 'basedOn')); }
      if (m) m = doc.importNode(m, true); else { m = el(doc, 'tblCellMar'); for (const k of ['left', 'right']) m.append(el(doc, k, { w: '108', type: 'dxa' })); }
      pr.append(m);
    }
    floats(doc, ctx);
    if (isHeader) fields(doc);
    spacing(doc); charSpacing(doc, ctx);
    // Đoạn không ghi kiểu thì dùng kiểu mặc định (thường là Normal).
    if (ctx.defaultStyle) for (const p of all(doc, 'p')) { let pr = kid(p, 'pPr'); if (!pr) { pr = el(doc, 'pPr'); p.prepend(pr); } if (!kid(pr, 'pStyle')) pr.prepend(el(doc, 'pStyle', { val: ctx.defaultStyle })); }
    if (!isHeader) { contextual(doc, ctx); numbering(doc, ctx); }
    tabs(doc, ctx);
    // Đoạn trống vẫn cao một dòng, theo cỡ chữ của dấu xuống đoạn.
    for (const p of all(doc, 'p')) {
      const isLine = e => e.localName === 't' && /^[\uE100-\uE8FF]$/.test(e.textContent);
      if ([...p.getElementsByTagName('*')].some(e => /^(t|br|drawing|pict|object|sym)$/.test(e.localName) && !isLine(e))) continue;
      const run = el(doc, 'r'), mark = kid(kid(p, 'pPr'), 'rPr'), t = el(doc, 't'); t.textContent = '\u200b';
      if (mark) { const c = doc.importNode(mark, true); [...c.children].filter(x => /^(ins|del|rPrChange)$/.test(x.localName)).forEach(x => x.remove()); run.append(c); } run.append(t); p.append(run);
    }
  }
  // Word tính giãn dòng theo chiều cao phông (1,149 lần cỡ chữ Times), CSS thì theo cỡ chữ.
  function spacing(doc) {
    for (const s of all(doc, 'spacing')) {
      const l = val(s, 'line'), r = val(s, 'lineRule');
      if (l && (!r || r === 'auto')) s.setAttributeNS(W, 'w:line', Math.round(l * 1.149));
    }
  }
  // Bảng đặt nổi (kéo thả tự do): đổi về bảng thường, giữ vị trí ngang và độ lệch dọc.
  function floats(doc, ctx) {
    for (const t of all(doc, 'tbl')) {
      const pr = kid(t, 'tblPr'), f = kid(pr, 'tblpPr'); if (!f) { ctx.tops.push(null); continue; }
      let n = t, sec = null; while (n && !sec) { n = n.nextElementSibling; if (n) sec = n.localName === 'sectPr' ? n : kid(kid(n, 'pPr'), 'sectPr'); }
      const mar = kid(sec, 'pgMar'), L = +val(mar, 'left') || 0, top = Math.abs(+val(mar, 'top') || 0), H = val(f, 'horzAnchor') || 'text', V = val(f, 'vertAnchor') || 'text', xs = val(f, 'tblpXSpec'), x = +val(f, 'tblpX') || 0, y = +val(f, 'tblpY') || 0;
      if (/center|right|outside/.test(xs || '')) { kids(pr, 'jc').forEach(e => e.remove()); pr.append(el(doc, 'jc', { val: xs === 'center' ? 'center' : 'right' })); }
      else { kids(pr, 'jc').forEach(e => e.remove()); kids(pr, 'tblInd').forEach(e => e.remove()); pr.append(el(doc, 'tblInd', { w: String(Math.round((xs ? 0 : x) - (H === 'page' ? L : 0)) + (ctx.old ? 108 : 0)), type: 'dxa' })); }
      // Theo lề hoặc theo trang thì chỉ dời được khi bảng đứng đầu văn bản.
      const first = !t.previousElementSibling && t.parentNode.localName === 'body';
      ctx.tops.push(val(f, 'tblpYSpec') ? null : V === 'text' ? y / 20 : first ? (V === 'page' ? y - top : y) / 20 : null); f.remove();
    }
  }
  // Độ co giãn chữ (Font > Advanced > Spacing, Scale): thư viện dàn trang bỏ qua, nên gắn ký hiệu rồi tự đặt sau.
  function charSpacing(doc, ctx) {
    const look = (id, k) => { for (let i = 0; id && ctx.styles[id] && i < 12; i++) { const r = kid(kid(ctx.styles[id], 'rPr'), k); if (r) return r; id = val(kid(ctx.styles[id], 'basedOn')); } return null; };
    for (const r of all(doc, 'r')) {
      const t = kid(r, 't'); if (!t || !r.textContent.trim()) continue;
      let p = r.parentNode; while (p && p.localName !== 'p') p = p.parentNode;
      const pr = kid(r, 'rPr'), get = k => +val(kid(pr, k) || look(val(kid(pr, 'rStyle')), k) || look(val(kid(kid(p, 'pPr'), 'pStyle')) || ctx.defaultStyle, k) || ctx.defaults && kid(ctx.defaults, k)) || 0;
      const s = get('spacing') / 20, w = get('w') || 100; if (!s && w === 100) continue;
      const key = s + '|' + w; let i = ctx.chars.indexOf(key); if (i < 0) i = ctx.chars.push(key) - 1;
      t.textContent = String.fromCodePoint(CHAR + i) + t.textContent;
    }
  }
  function layChars(box, ctx) {
    const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), todo = [];
    for (let n; (n = w.nextNode());) { const c = n.data.codePointAt(0); if (c >= CHAR && c < CHAR + ctx.chars.length) todo.push([n, c - CHAR]); }
    for (const [n, i] of todo) {
      n.data = n.data.slice(2); if (ctx.chars[i].startsWith('jc')) { const e = document.createElement('span'), g = document.createRange(); g.selectNodeContents(n); const w = g.getBoundingClientRect().width * ctx.chars[i].slice(3); n.before(e); e.append(n); e.style.marginLeft = -w + 'px'; continue; }
      const e = n.parentElement, [s, sc] = ctx.chars[i].split('|').map(Number); let ls = s;
      if (sc !== 100) { const c = getComputedStyle(e), F = FONTS[(parseInt(c.fontWeight) >= 600 ? 1 : 0) + (c.fontStyle !== 'normal' ? 2 : 0)].c, t = [...e.textContent]; ls += (sc / 100 - 1) * t.reduce((a, ch) => a + (F[ch.codePointAt(0)] || F[63])[1], 0) / Math.max(1, t.length) / 1000 * parseFloat(c.fontSize) / PT; }
      e.style.letterSpacing = ls * K + 'pt';
    }
  }
  const styleProp = (ctx, id, get) => { for (let i = 0; id && ctx.styles[id] && i < 12; i++) { const r = get(kid(ctx.styles[id], 'pPr')); if (r) return r; id = val(kid(ctx.styles[id], 'basedOn')); } return null; };
  function contextual(doc, ctx) {
    const ps = all(doc, 'p'), sid = p => val(kid(kid(p, 'pPr'), 'pStyle')) || ctx.defaultStyle;
    const on = p => { const g = x => kid(x, 'contextualSpacing'), c = g(kid(p, 'pPr')) || styleProp(ctx, sid(p), g); return c && !/^(0|false|off)$/.test(val(c) || ''); };
    const zero = (p, k) => { let pr = kid(p, 'pPr'); if (!pr) { pr = el(doc, 'pPr'); p.prepend(pr); } let s = kid(pr, 'spacing'); if (!s) { s = el(doc, 'spacing'); pr.append(s); } s.setAttributeNS(W, 'w:' + k, '0'); };
    for (const p of ps) {
      if (!on(p)) continue;
      const next = p.nextElementSibling, prev = p.previousElementSibling;
      if (next?.localName === 'p' && sid(next) === sid(p)) zero(p, 'after');
      if (prev?.localName === 'p' && sid(prev) === sid(p)) zero(p, 'before');
    }
  }
  // Số trang: thay kết quả lưu sẵn bằng ký hiệu, điền số thật sau khi chia trang.
  function fields(doc) {
    const mark = code => /\bNUMPAGES\b/.test(code) ? PAGES : /\bPAGE\b/.test(code) ? PAGE : null;
    const text = (r, t) => { all(r, 't').forEach(x => x.remove()); const e = el(doc, 't'); e.textContent = t; r.append(e); };
    for (const f of all(doc, 'fldSimple')) { const m = mark(val(f, 'instr') || ''); if (!m) continue; const r = all(f, 'r')[0]; if (r) { all(f, 'r').slice(1).forEach(x => x.remove()); text(r, m); f.replaceWith(r); } }
    for (const p of all(doc, 'p')) {
      let run = null, code = '', stage = 0, first = null;
      for (const r of all(p, 'r')) {
        const c = kid(r, 'fldChar'), t = val(c, 'fldCharType');
        if (t === 'begin') { stage = 1; code = ''; first = null; run = r; continue; }
        if (stage && kid(r, 'instrText')) { code += kid(r, 'instrText').textContent; continue; }
        if (t === 'separate') { stage = 2; continue; }
        if (t === 'end') { const m = mark(code); if (m) { const h = first || run; if (!first) kids(h, 'fldChar').forEach(x => x.remove()); text(h, m); } stage = 0; continue; }
        if (stage === 2) { if (!first) first = r; else if (mark(code)) text(r, ''); }
      }
    }
  }
  // Đường kẻ (dưới quốc hiệu, tên cơ quan, trích yếu) được tách riêng để vẽ lại; hình khác thì cảnh báo.
  function shapes(doc, ctx) {
    const emu = 12700;
    const len = s => { const m = /^(-?[\d.]+)(pt|in|cm|mm|px)?$/.exec((s || '').trim()); return m ? m[1] * ({ pt: 1, in: 72, cm: 28.3465, mm: 2.83465, px: .75 }[m[2]] || (m[2] ? 1 : .75)) : 0; };
    const put = (node, l) => {
      const r = el(doc, 'r'), pr = el(doc, 'rPr'), t = el(doc, 't');
      pr.append(el(doc, 'sz', { val: '2' })); t.textContent = String.fromCharCode(LINE + ctx.lines.length); ctx.lines.push(l); r.append(pr, t);
      const host = node.parentNode; // w:r
      host.before(r); node.remove();
    };
    for (const node of [...any(doc, 'AlternateContent'), ...any(doc, 'drawing'), ...any(doc, 'pict')]) {
      if (!node.isConnected && !doc.contains(node)) continue;
      if (node.parentNode?.localName !== 'r') continue;
      const src = node.localName === 'AlternateContent' ? kid(node, 'Choice') || node : node;
      const geom = any(src, 'prstGeom')[0], anchor = any(src, 'anchor')[0] || any(src, 'inline')[0];
      if (anchor && geom && /^(line|straightConnector1)$/.test(geom.getAttribute('prst'))) {
        const ext = any(anchor, 'extent')[0], ln = any(src, 'ln')[0], H = kid(anchor, 'positionH'), V = kid(anchor, 'positionV'), x = any(src, 'xfrm')[0];
        put(node, { x: +(kid(H, 'posOffset')?.textContent || 0) / emu, y: +(kid(V, 'posOffset')?.textContent || 0) / emu, align: kid(H, 'align')?.textContent, relH: H?.getAttribute('relativeFrom'), relV: V?.getAttribute('relativeFrom'),
          w: ext.getAttribute('cx') / emu, h: ext.getAttribute('cy') / emu, flip: x?.getAttribute('flipV') === '1' || x?.getAttribute('flipH') === '1', t: (ln?.getAttribute('w') || 9525) / emu });
        continue;
      }
      const vml = any(src, 'line')[0] || any(src, 'shape').find(s => /_t32\b/.test(s.getAttribute('type') || ''));
      if (vml && !any(src, 'blip').length) {
        const st = Object.fromEntries((vml.getAttribute('style') || '').split(';').map(p => p.split(':').map(s => s.trim())).filter(p => p[1] !== undefined));
        const from = (vml.getAttribute('from') || '').split(',').map(len), to = (vml.getAttribute('to') || '').split(',').map(len);
        const l = vml.localName === 'line' && to.length === 2 ? { x: from[0], y: from[1], w: to[0] - from[0], h: to[1] - from[1] } : { x: len(st['margin-left']), y: len(st['margin-top']), w: len(st.width), h: len(st.height) };
        put(node, { ...l, align: st['mso-position-horizontal'], relH: st['mso-position-horizontal-relative'], relV: st['mso-position-vertical-relative'], t: len(vml.getAttribute('strokeweight')) || .75 });
        continue;
      }
      if (any(src, 'blip').length || any(src, 'imagedata').length) { if (node.localName === 'AlternateContent') ctx.warn.add('có hình vẽ ghép'); continue; }
      ctx.warn.add('có hình vẽ hoặc khung chữ không chuyển được');
    }
  }
  // Tab: thay bằng ký hiệu, đặt bề rộng sau khi dàn trang.
  function tabs(doc, ctx) {
    for (const t of all(doc, 'tab')) {
      if (t.parentNode.localName !== 'r') continue;
      const p = (() => { let n = t; while (n && n.localName !== 'p') n = n.parentNode; return n; })(); if (!p) { t.remove(); continue; }
      if (p.__tk == null) {
        const pr = kid(p, 'pPr'), stops = {}, chain = [kid(pr, 'tabs')];
        for (let i = 0, id = val(kid(pr, 'pStyle')); id && ctx.styles[id] && i < 12; i++) { chain.push(kid(kid(ctx.styles[id], 'pPr'), 'tabs')); id = val(kid(ctx.styles[id], 'basedOn')); }
        for (const c of chain.reverse()) for (const x of kids(c, 'tab')) { const pos = +val(x, 'pos') / 20; if (val(x) === 'clear') delete stops[pos]; else stops[pos] = val(x); }
        const g = k => { const f = x => { const i = kid(x, 'ind'); return i && val(i, k) != null ? { v: +val(i, k) } : null; }; return (f(pr) || styleProp(ctx, val(kid(pr, 'pStyle')), f))?.v || 0; };
        const left = (g('left') || g('start')) / 20; if (g('hanging') > 0) stops[left] ||= 'left';
        p.__tk = ctx.tabs.push({ stops: Object.entries(stops).map(([k, v]) => [+k, v]).sort((a, b) => a[0] - b[0]), left }) - 1;
      }
      const e = el(doc, 't'); e.textContent = TAB + String.fromCodePoint(PARA + p.__tk); t.replaceWith(e);
    }
  }
  // Gọi sau khi dàn: mỗi tab rộng tới điểm dừng kế tiếp.
  function layTabs(box, ctx) {
    for (const p of box.querySelectorAll('p')) {
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), found = [];
      for (let n; (n = w.nextNode());) { let i; while ((i = n.data.indexOf(TAB)) >= 0) {
        const info = ctx.tabs[n.data.codePointAt(i + 1) - PARA], rest = n.splitText(i), after = rest.splitText(3), s = document.createElement('span');
        s.style.cssText = 'display:inline-block;width:0;text-indent:0'; s.textContent = '\u200b'; rest.replaceWith(s); found.push([s, info]); w.currentNode = after; n = after; } }
      if (!found.length) continue;
      const pr = p.getBoundingClientRect(), x0 = pr.left + parseFloat(getComputedStyle(p).paddingLeft);
      found.forEach(([s, info], k) => {
        // điểm dừng tính từ lề văn bản, không tính từ thụt lề của đoạn
        const origin = x0 - info.left * PT, at = (s.getBoundingClientRect().left - origin) / PT;
        const stop = info.stops.find(([v]) => v > at + .5) || [(Math.floor((at + .5) / ctx.defTab) + 1) * ctx.defTab, 'left'];
        let width = stop[0] - at;
        if (stop[1] === 'center' || stop[1] === 'right') {
          const r = document.createRange(); r.setStartAfter(s); if (found[k + 1]) r.setEndBefore(found[k + 1][0]); else r.setEndAfter(p.lastChild);
          const t = r.getBoundingClientRect().width / PT; width = Math.max(0, width - (stop[1] === 'center' ? t / 2 : t));
        }
        s.style.width = width * PT + 'px';
      });
    }
  }
  // Số thứ tự tự động: tính ra chữ thật.
  const roman = n => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
  const letter = n => String.fromCharCode(97 + (n - 1) % 26).repeat(Math.ceil(n / 26));
  const fmt = (n, f) => f === 'lowerRoman' ? roman(n) : f === 'upperRoman' ? roman(n).toUpperCase() : f === 'lowerLetter' ? letter(n) : f === 'upperLetter' ? letter(n).toUpperCase() : f === 'decimalZero' ? String(n).padStart(2, '0') : f === 'none' ? '' : String(n);
  function numbering(doc, ctx) {
    if (!ctx.num) return;
    const abs = {}, nums = {}, count = {};
    for (const a of kids(ctx.num, 'abstractNum')) abs[val(a, 'abstractNumId')] = Object.fromEntries(kids(a, 'lvl').map(l => [val(l, 'ilvl'), l]));
    for (const n of kids(ctx.num, 'num')) {
      const id = val(kid(n, 'abstractNumId')), lv = { ...abs[id] }, start = {};
      for (const o of kids(n, 'lvlOverride')) { const i = val(o, 'ilvl'); if (kid(o, 'lvl')) lv[i] = kid(o, 'lvl'); if (kid(o, 'startOverride')) start[i] = +val(kid(o, 'startOverride')); }
      nums[val(n, 'numId')] = { id, lv, start, used: false };
    }
    for (const p of all(doc, 'p')) {
      let pr = kid(p, 'pPr'); const sid = val(kid(pr, 'pStyle')) || ctx.defaultStyle, own = kid(pr, 'numPr'), np = own || styleProp(ctx, sid, x => kid(x, 'numPr'));
      if (!np) continue;
      const numId = val(kid(np, 'numId')) ?? val(kid(styleProp(ctx, sid, x => kid(x, 'numPr')), 'numId')), n = nums[numId], i = +(val(kid(np, 'ilvl')) || 0), lvl = n?.lv[i];
      if (!pr) { pr = el(doc, 'pPr'); p.prepend(pr); }
      own?.remove(); const off = el(doc, 'numPr'); off.append(el(doc, 'ilvl', { val: '0' }), el(doc, 'numId', { val: '0' })); pr.append(off);
      if (!lvl) continue;
      const c = count[n.id] ||= {};
      if (!n.used) { n.used = true; for (const k in n.start) c[k] = n.start[k] - 1; }
      const st = k => +(val(kid(n.lv[k], 'start')) || 1);
      c[i] = (c[i] ?? st(i) - 1) + 1;
      for (let k = i + 1; k < 9; k++) delete c[k];
      const f = val(kid(lvl, 'numFmt')) || 'decimal';
      let t = val(kid(lvl, 'lvlText')) || '';
      if (f === 'bullet') t = /^[\uF000-\uF0FF]$/.test(t) ? ({ 0xF0B7: '•', 0xF0A7: '■', 0xF02D: '-', 0xF0D8: '→', 0xF0FC: '-' }[t.charCodeAt(0)] || '•') : t === 'o' ? '○' : t;
      else t = t.replace(/%(\d)/g, (_, d) => fmt(c[d - 1] ?? st(d - 1), val(kid(n.lv[d - 1], 'numFmt')) || 'decimal'));
      const ind = kid(kid(lvl, 'pPr'), 'ind'), mine = kid(pr, 'ind');
      if (ind) { if (!mine) pr.append(doc.importNode(ind, true)); else for (const a of [...ind.attributes]) { const k = a.localName; if (val(mine, k) == null && !(k === 'hanging' && val(mine, 'firstLine') != null) && !(k === 'firstLine' && val(mine, 'hanging') != null)) mine.setAttributeNS(W, 'w:' + k, a.value); } }
      const now = kid(pr, 'ind');
      const suff = val(kid(lvl, 'suff')) || 'tab';
      const run = el(doc, 'r'), rp = el(doc, 'rPr'), tx = el(doc, 't'), seen = new Set();
      for (const s of [kid(lvl, 'rPr'), kid(pr, 'rPr')]) for (const x of s ? [...s.children] : []) if (!seen.has(x.localName) && x.localName !== 'rFonts') { seen.add(x.localName); rp.append(doc.importNode(x, true)); }
      tx.setAttributeNS(XML, 'xml:space', 'preserve'); const jc = val(kid(lvl, 'lvlJc')); let mk = ''; if (t && /^(right|end|center)$/.test(jc)) { const key = 'jc|' + (jc === 'center' ? .5 : 1); let i = ctx.chars.indexOf(key); if (i < 0) i = ctx.chars.push(key) - 1; mk = String.fromCodePoint(CHAR + i); }
      tx.textContent = mk + t + (suff === 'space' ? ' ' : ''); run.append(rp, tx);
      if (t && suff === 'tab') {
        run.append(el(doc, 'tab'));
        const lt = kid(kid(lvl, 'pPr'), 'tabs'); if (lt && !kid(pr, 'tabs')) pr.append(doc.importNode(lt, true));
      }
      if (t) pr.after(run);
    }
  }

  // ----- Chia trang -----
  const textIn = (a, b) => { const r = document.createRange(); r.setStart(a, 0); r.setEndBefore(b); return r.toString().replace(/[\s\u200b]/g, ''); };
  const words = e => e.textContent.replace(/[\s\u200b]/g, '');
  // Các dòng của một đoạn, tính theo vị trí thật.
  function rowsOf(p) {
    const all = document.createRange(), rows = []; all.selectNodeContents(p);
    for (const r of [...all.getClientRects()].filter(r => r.height > 3 * K).sort((x, y) => x.bottom - y.bottom)) {
      const last = rows[rows.length - 1];
      if (last && r.top < last.bottom - 3 * K) { last.top = Math.min(last.top, r.top); last.bottom = Math.max(last.bottom, r.bottom); } else rows.push({ top: r.top, bottom: r.bottom });
    }
    return rows;
  }
  function tailOf(p, node, offset) { // chuyển phần từ (node, offset) tới hết đoạn sang đoạn mới
    const cut = document.createRange(); cut.setStart(node, offset); cut.setEnd(p, p.childNodes.length);
    const p2 = p.cloneNode(false); p2.appendChild(cut.extractContents());
    if (getComputedStyle(p).textAlign === 'justify') p.style.textAlignLast = 'justify';
    p2.style.textIndent = '0'; p2.style.marginTop = p2.style.paddingTop = '0'; p.style.marginBottom = p.style.paddingBottom = '0';
    return p2;
  }
  function splitParagraph(p, limit) {
    const rows = rowsOf(p); let keep = rows.findIndex(r => r.bottom > limit + .5 * K); if (keep < 0) return null;
    if (rows.length - keep === 1) keep--; // như Word: mỗi trang còn ít nhất 2 dòng của đoạn
    if (keep < 2) return null;
    limit = rows[keep - 1].bottom + K;
    const tw = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), rg = document.createRange();
    for (let n; (n = tw.nextNode());) {
      if (!n.length) continue;
      rg.selectNodeContents(n); if (rg.getBoundingClientRect().bottom <= limit) continue;
      let lo = 0, hi = n.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1; rg.setStart(n, mid); rg.setEnd(n, mid + 1);
        const rs = rg.getClientRects(), b = rs.length ? rs[rs.length - 1].bottom : 0; if (b > limit) hi = mid; else lo = mid + 1;
      }
      while (lo > 0 && lo < n.length && !/\s/.test(n.data[lo - 1])) lo--;
      return tailOf(p, n, lo);
    }
    return null;
  }
  const bottomOf = e => e.getBoundingClientRect().bottom - (e.tagName === 'P' ? parseFloat(getComputedStyle(e).paddingBottom) : 0);
  function splitRow(row, limit) {
    if (row.dataset.cant || [...row.cells].some(c => c.rowSpan > 1)) return null;
    const r2 = row.cloneNode(false); r2.style.height = ''; let kept = false, moved = false; const undo = [];
    for (const td of row.cells) {
      const cs = getComputedStyle(td), lim = limit - parseFloat(cs.paddingBottom), c2 = td.cloneNode(false), list = [...td.children];
      td.style.verticalAlign = c2.style.verticalAlign = 'top'; r2.append(c2);
      const k = list.findIndex(x => bottomOf(x) > lim + K);
      if (k !== 0 && words(td)) kept = true;
      if (k < 0) { undo.push([td, c2]); continue; }
      const p2 = list[k].tagName === 'P' ? splitParagraph(list[k], lim) : null;
      if (p2) { kept = moved = true; c2.append(p2); }
      for (const x of list.slice(p2 ? k + 1 : k)) { c2.append(x); if (words(x)) moved = true; }
      undo.push([td, c2]);
    }
    if (kept && moved) { for (const [td, c2] of undo) for (const c of [td, c2]) if (!c.children.length) c.append(document.createElement('p')); return r2; }
    for (const [td, c2] of undo) td.append(...c2.childNodes); // không tách được: trả lại như cũ
    return null;
  }
  // Ô gộp dọc đi qua chỗ cắt: phần sau cần một ô trống nối tiếp.
  function carrySpans(rows, at, first, cut = 0) { // cut = 1: chính hàng này bị tách đôi
    const busy = []; // busy[hàng][cột] = ô
    rows.forEach((tr, i) => { busy[i] ||= []; let c = 0; for (const td of tr.cells) { while (busy[i][c]) c++; for (let y = 0; y < td.rowSpan; y++) for (let x = 0; x < td.colSpan; x++) (busy[i + y] ||= [])[c + x] = { td, i, c }; c += td.colSpan; } });
    const add = []; for (const o of busy[at] || []) if (o && o.i < at && !add.some(a => a.td === o.td)) add.push(o);
    const first0 = [...first.cells];
    for (const o of add) {
      const e = o.td.cloneNode(false); e.rowSpan = o.i + o.td.rowSpan - at; o.td.rowSpan = at - o.i + cut; e.append(document.createElement('p'));
      const src = [...rows[at].cells], col = td => busy[at].findIndex(b => b && b.td === src[td]), ok = first0.findIndex((_, i) => col(i) > o.c), next = ok < 0 ? null : first0[ok]; first.insertBefore(e, next || null);
    }
  }
  function splitTable(t, limit, isFirst) {
    const rows = [...t.rows]; let h = 0; while (h < rows.length - 1 && rows[h].dataset.head) h++;
    let r = rows.findIndex(x => x.getBoundingClientRect().bottom > limit + K); if (r < 0) return null;
    let tail = r >= h ? splitRow(rows[r], limit) : null;
    if (!tail && r <= h) { if (!isFirst) return null; r = h + 1; } // không để riêng dòng tiêu đề ở cuối trang
    const from = tail ? r + 1 : r; if (!tail && from >= rows.length) return null;
    if (tail) carrySpans(rows, r, tail, 1); else carrySpans(rows, from, rows[from]);
    const t2 = t.cloneNode(false), cg = t.querySelector('colgroup'), tb = document.createElement('tbody'); if (cg) t2.append(cg.cloneNode(true)); t2.append(tb);
    for (const x of rows.slice(0, h)) tb.append(x.cloneNode(true));
    if (tail) tb.append(tail); tb.append(...rows.slice(from)); return t2;
  }
  function squeeze(art, upto, avail) { // Word xếp vừa trang này: thu giãn dòng rất nhẹ cho khớp
    const list = [...art.querySelectorAll('p')].filter(p => !p.closest('td') || p.closest('article') === art), top = art.getBoundingClientRect().top;
    for (let i = 0; i < 4; i++) {
      const need = upto() - top; if (need <= avail + .5 * K) return;
      const f = Math.max(.93, avail / need - .002);
      for (const p of list) { const c = getComputedStyle(p), lh = parseFloat(c.lineHeight) || parseFloat(c.fontSize) * 1.149; p.style.lineHeight = lh * f + 'px'; for (const k of ['marginTop', 'marginBottom', 'paddingTop', 'paddingBottom']) p.style[k] = parseFloat(c[k]) * f + 'px'; }
    }
  }
  // Khoảng trống lớn chỉ hợp lý khi khối ngay sau (đoạn kèm bảng chữ ký) thật sự không vừa.
  const blocks = (p, gap) => { const n = p.nextElementSibling; return n?.tagName === 'TABLE' && n.rows.length < 4 && n.getBoundingClientRect().bottom - p.getBoundingClientRect().top > gap; };
  function paginate(root) {
    let splits = 0, stale = false;
    for (let i = 0, s; (s = root.querySelectorAll('section.docx')[i]) && i < 500; i++) {
      const cs = getComputedStyle(s), pageH = parseFloat(cs.minHeight) || 1122.5 * K, art = s.querySelector('article'); s.dataset.h = pageH; if (!art) continue;
      const foot = s.querySelector('footer'), limit = s.getBoundingClientRect().top + pageH - parseFloat(cs.paddingBottom) - (foot ? Math.max(0, foot.getBoundingClientRect().height + parseFloat(getComputedStyle(foot).marginBottom || 0)) : 0);
      const artTop = art.getBoundingClientRect().top, avail = limit - artTop;
      let moved = null;
      // 1) Theo đúng chỗ Word đã ngắt trang, nếu dấu còn khớp với nội dung.
      while (!stale && !moved) {
        const m = art.querySelector('[data-pb]'); if (!m) break;
        const p = m.closest('p'); if (m.closest('table') || !p || !textIn(art, m)) { m.remove(); continue; }
        const whole = !textIn(p, m);
        const at = () => { if (whole) { const q = p.previousElementSibling; return q ? bottomOf(q) : p.getBoundingClientRect().top; } const r = document.createRange(); r.setStartAfter(m); r.setEndAfter(p.lastChild); const q = [...r.getClientRects()].find(x => x.width > 1); return q ? q.top : p.getBoundingClientRect().bottom; };
        const y = at();
        if (y - limit > avail * .07 || (limit - y > avail * .2 && !blocks(p, limit - y))) { stale = true; break; }
        if (y > limit + .5 * K) squeeze(art, at, avail);
        const top = [...art.children].find(c => c.contains(p)); let rest = [];
        for (let n = top.nextSibling; n; n = n.nextSibling) rest.push(n);
        if (whole) { m.remove(); rest.unshift(top); } else { const o = m.parentNode, k = [...o.childNodes].indexOf(m); m.remove(); rest.unshift(tailOf(p, o, k)); }
        moved = rest;
      }
      // 2) Không có dấu: ngắt khi hết chỗ.
      if (!moved) {
        const list = [...art.children], k = list.findIndex(c => bottomOf(c) > limit + K && (words(c) || c.querySelector('img')));
        if (k < 0) { continue; }
        const c = list[k], part = c.tagName === 'TABLE' ? splitTable(c, limit, k === 0) : c.tagName === 'P' ? splitParagraph(c, limit) : null;
        moved = part ? [part, ...list.slice(k + 1)] : list.slice(Math.max(k, 1)); if (!moved.length) continue; splits++;
      }
      const next = s.cloneNode(true), nart = next.querySelector('article'); nart.textContent = ''; nart.append(...moved); s.after(next);
    }
    return { splits, stale };
  }


  // ----- Vẽ PDF -----
  const hex = (n, w = 4) => n.toString(16).padStart(w, '0');
  const N = x => (Math.round(x * 1000) / 1000).toString();
  const rgb = c => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).map(Number); return p[3] === 0 ? null : p.slice(0, 3).map(v => N(v / 255)).join(' '); };

  let fontsOn = null;
  const useFonts = () => fontsOn ||= (async () => {
    try {
      for (const [k, F] of FONTS.entries()) { const f = new FontFace('TrinhKySerif', Uint8Array.from(atob(F.f), c => c.charCodeAt(0)).buffer, { weight: k & 1 ? '700' : '400', style: k > 1 ? 'italic' : 'normal' }); await f.load(); document.fonts.add(f); }
      return true;
    } catch (e) { return false; }
  })();
  return async function (bytes, plain) {
    const { PDF, JSZip, docx } = libs(), { PDFDocument, PDFName, PDFHexString } = PDF;
    const zip = await JSZip.loadAsync(bytes), parse = s => new DOMParser().parseFromString(s, 'text/xml');
    const read = async n => zip.file(n) ? parse(await zip.file(n).async('string')) : null, save = (n, d) => zip.file(n, new XMLSerializer().serializeToString(d));
    const doc = await read('word/document.xml'); if (!doc) throw new Error('File không phải .docx hợp lệ');
    const sty = await read('word/styles.xml'), num = await read('word/numbering.xml');
    const set = await read('word/settings.xml');
    const ctx = { lines: [], tabs: [], chars: [], tops: [], defaults: sty && kid(kid(all(sty, 'docDefaults')[0], 'rPrDefault'), 'rPr'), defTab: (+val(set && all(set, 'defaultTabStop')[0]) || 720) / 20, warn: new Set(), styles: {}, num: num?.documentElement };
    if (sty) for (const s of all(sty, 'style')) { ctx.styles[val(s, 'styleId')] = s; if (val(s, 'type') === 'paragraph' && val(s, 'default') === '1') ctx.defaultStyle = val(s, 'styleId'); if (val(s, 'type') === 'table' && val(s, 'default') === '1') ctx.defaultTable = val(s, 'styleId'); }
    if (any(doc, 'del').length || any(doc, 'ins').length) ctx.warn.add('còn dấu vết chỉnh sửa (Track Changes)');
    // Chữ tô màu (bút dạ quang): báo cho người dùng, và bỏ khỏi PDF nếu họ chọn.
    let marked = false;
    for (const d of [doc, sty]) if (d) for (const h of [...all(d, 'highlight'), ...all(d, 'shd').filter(x => x.parentNode.localName === 'rPr')]) {
      const v = h.localName === 'highlight' ? val(h) : val(h, 'fill'); if (!v || /^(none|auto|ffffff|white)$/i.test(v)) continue;
      if (d === doc) marked = true; if (plain) h.remove();
    }
    const mode = set && all(set, 'compatSetting').find(c => val(c, 'name') === 'compatibilityMode'), oldTables = !(mode && +val(mode) >= 15);
    const shift = all(doc, 'tbl').map(t => { let n = t.parentNode; while (n && n.localName !== 'tc') n = n.parentNode; return !n && !/center|right|end/.test(val(kid(kid(t, 'tblPr'), 'jc')) || ''); });
    const saved = all(doc, 'lastRenderedPageBreak').length > 0;
    for (const b of all(doc, 'lastRenderedPageBreak')) { const t = el(doc, 't'); t.textContent = BREAK; b.replaceWith(t); }
    const on = x => x && !/^(0|false|off)$/.test(val(x) || ''), trs = all(doc, 'tr').map(t => ({ head: on(kid(kid(t, 'trPr'), 'tblHeader')), cant: on(kid(kid(t, 'trPr'), 'cantSplit')) }));
    const jcs = all(doc, 'tbl').map(t => val(kid(kid(t, 'tblPr'), 'jc')));
    // Trang đầu không đánh số (titlePg): bỏ đầu trang của trang 1 sau khi dàn.
    let bare = false;
    for (const q of all(doc, 'sectPr')) { const t = kid(q, 'titlePg'); if (!t || /^(0|false)$/.test(val(t) || '')) continue; if (q === all(doc, 'sectPr')[0]) bare = true; t.remove(); kids(q, 'headerReference').concat(kids(q, 'footerReference')).filter(x => val(x, 'type') === 'first').forEach(x => x.remove()); }
    ctx.old = oldTables; prepare(doc, ctx, false); const tops = ctx.tops; save('word/document.xml', doc);
    for (const n of Object.keys(zip.files)) if (/^word\/(header|footer)\d*\.xml$/.test(n)) { const h = await read(n); prepare(h, ctx, true); save(n, h); }
    if (sty) { spacing(sty); all(sty, 'numPr').forEach(x => x.remove()); save('word/styles.xml', sty); }

    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;z-index:-1;visibility:hidden';
    const sh = host.attachShadow({ mode: 'open' }), box = document.createElement('div'), base = document.createElement('style');
    base.textContent = `:host{all:initial}div.w{position:absolute;left:0;top:0;width:${3000 * K}px;font-size:${10 * K}pt;font-family:"Times New Roman","Liberation Serif",serif;color:#000;-webkit-text-size-adjust:none;text-size-adjust:none;line-height:1.149;font-kerning:none;font-variant-ligatures:none}section.docx{margin:0!important;box-shadow:none!important}article table,article tr,article td{text-align:left!important}td{padding:0;box-sizing:border-box}sub,sup{font-size:.65em!important;line-height:0!important}sub{vertical-align:-.12em}sup{vertical-align:.38em}`;
    box.className = 'w'; sh.append(base, box); document.body.append(host);
    try {
      const st = document.createElement('div'); box.before(st);
      await docx.renderAsync(await zip.generateAsync({ type: 'uint8array' }), box, st, { inWrapper: false, ignoreLastRenderedPageBreak: true, ignoreFonts: true, useBase64URL: true, experimental: false, renderComments: false });
      const grow = s => s.split(/(url\([^)]*\))/).map((x, i) => i % 2 ? x : x.replace(/(-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)(pt|px|cm|mm|in)\b/g, (_, v, u) => v * K + u)).join('');
      for (const s of sh.querySelectorAll('style')) if (s !== base) s.textContent = grow(s.textContent);
      for (const e of box.querySelectorAll('[style]')) if (!e.closest('svg')) e.style.cssText = grow(e.style.cssText);
      // Tài liệu kiểu cũ cộng dồn khoảng cách đoạn (chuyển lề thành đệm); kiểu mới gộp lại giống CSS.
      if (set && all(set, 'doNotUseHTMLParagraphAutoSpacing').length) for (const p of box.querySelectorAll('p')) { const c = getComputedStyle(p); if (c.borderTopStyle === 'none' && c.borderBottomStyle === 'none') { const a = c.marginTop, b = c.marginBottom; p.style.marginTop = p.style.marginBottom = '0'; p.style.paddingTop = a; p.style.paddingBottom = b; } }
      // Bảng tự động: tổng bề rộng bằng đúng các cột ghi trong file, không để trình duyệt nới ra.
      for (const t of box.querySelectorAll('table')) { if (t.style.width && t.style.width !== 'auto') continue; const w = [...t.querySelectorAll(':scope > colgroup > col')].map(c => parseFloat(c.style.width)); if (w.length && w.every(x => x > 0) && /pt$/.test(t.querySelector(':scope > colgroup > col').style.width)) t.style.width = w.reduce((a, b) => a + b, 0) + 'pt'; }
      // Word đời trước 2013 đẩy bảng sang trái đúng bằng lề trong của ô.
      if (oldTables) { const ts = [...box.querySelectorAll('article table')]; if (ts.length === shift.length) ts.forEach((t, i) => { if (!shift[i]) return; const c = t.querySelector('td'); if (c) t.style.marginLeft = parseFloat(getComputedStyle(t).marginLeft) - parseFloat(getComputedStyle(c).paddingLeft) + 'px'; }); }
      await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => 0)));
      // Canh giữa bảng không được làm chữ trong ô bị canh giữa theo.
      const dt = [...box.querySelectorAll('article table')]; if (dt.length === jcs.length) dt.forEach((t, i) => { if (jcs[i] === 'center') t.style.marginLeft = t.style.marginRight = 'auto'; else if (/right|end/.test(jcs[i] || '')) { t.style.marginLeft = 'auto'; t.style.marginRight = '0'; } });
      if (dt.length === tops.length) dt.forEach((t, i) => { if (tops[i]) t.style.marginTop = tops[i] * K + 'pt'; });
      const dr = [...box.querySelectorAll('article tr')]; if (dr.length === trs.length) dr.forEach((t, i) => { if (trs[i].head) t.dataset.head = '1'; if (trs[i].cant) t.dataset.cant = '1'; });
      for (const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); w.nextNode();) { const n = w.currentNode, k = n.data.indexOf(BREAK); if (k < 0) continue; const a = n.splitText(k), b = a.splitText(1), m = document.createElement('span'); m.dataset.pb = '1'; a.replaceWith(m); w.currentNode = b; if (b.data.includes(BREAK)) b.data = b.data.split(BREAK).join(''); }
      // Dàn bằng đúng phông sẽ ghi vào PDF, để chữ không bị xô lệch so với lúc đo.
      for (const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); w.nextNode();) { const e = w.currentNode.parentElement, fam = w.currentNode.data.trim() && !e.closest('style') && getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, '').trim(); if (fam && !/times|liberation serif|^serif$|symbol|wingdings/i.test(fam)) ctx.warn.add('dùng phông ' + fam + ', đã thay bằng Times New Roman'); }
      if (await useFonts()) { const f = document.createElement('style'); f.textContent = 'div.w,div.w *{font-family:TrinhKySerif,"Times New Roman","Liberation Serif",serif!important;font-synthesis:none}'; sh.append(f); }
      // Word tính chiều cao dòng theo chữ có trong dòng, không theo cỡ chữ mặc định của đoạn.
      for (const p of box.querySelectorAll('p')) {
        if (!p.style.minHeight) p.style.minHeight = '0';
        const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), es = new Set(); let plainText = false;
        while (w.nextNode()) { const e = w.currentNode.parentElement; if (e === p) { if (w.currentNode.data) plainText = true; } else if (w.currentNode.data && !(w.currentNode.data.charCodeAt(0) >= LINE && w.currentNode.data.charCodeAt(0) < LINE + ctx.lines.length)) es.add(e); }
        if (plainText || !es.size) continue;
        const sz = [...es].map(e => [e, parseFloat(getComputedStyle(e).fontSize)]), max = Math.max(...sz.map(x => x[1]));
        if (Math.abs(max - parseFloat(getComputedStyle(p).fontSize)) < .1 * K) continue;
        for (const e of p.querySelectorAll('span')) { const v = getComputedStyle(e).fontSize; e.dataset.fs = v; } for (const e of p.querySelectorAll('span')) e.style.fontSize = e.dataset.fs;
        p.style.fontSize = max + 'px';
      }
      layChars(box, ctx);
      layTabs(box, ctx);
      const pg = paginate(box); if (pg.splits && (pg.stale || !saved)) ctx.warn.add('app tự tính chỗ ngắt trang, có thể khác Word');
      const secs = [...box.querySelectorAll('section.docx')]; if (!secs.length) throw new Error('File Word không có nội dung');
      if (bare) for (const h of secs[0].querySelectorAll('header,footer')) h.style.display = 'none';
      secs.forEach((s, i) => { const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (/[\uE000\uE001]/.test(n.data)) n.data = n.data.replace(/\uE000/g, i + 1).replace(/\uE001/g, secs.length); });

      // Chỗ ký: cùng hàng với "Nơi nhận", bên phải.
      let sign = null;
      secs.forEach((q, i) => { const p = [...q.querySelectorAll('p')].find(p => /^\s*Nơi nhận/i.test(p.textContent.normalize('NFC'))); if (p && !sign) { const R = q.getBoundingClientRect(), b = p.getBoundingClientRect(); sign = { page: i, x: .6, y: (b.top - R.top) / (+q.dataset.h || R.height) + .05 }; } });
      const pdf = await PDFDocument.create(), cx = pdf.context, used = {};
      const fontRef = k => {
        if (used[k]) return used[k].ref;
        const F = FONTS[k], raw = Uint8Array.from(atob(F.f), c => c.charCodeAt(0)), name = PDFName.of('ABCDEF+' + F.n), g = Object.entries(F.c).map(([u, [id, w]]) => [id, w, +u]).sort((a, b) => a[0] - b[0]);
        const file = cx.register(cx.flateStream(raw, { Length1: raw.length }));
        const desc = cx.register(cx.obj({ Type: 'FontDescriptor', FontName: name, Flags: 4 | (k > 1 ? 64 : 0), FontBBox: [-200, -300, 1300, 1000], ItalicAngle: k > 1 ? -16 : 0, Ascent: 891, Descent: -216, CapHeight: 660, StemV: k % 2 ? 140 : 80, FontFile2: file }));
        const cid = cx.register(cx.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: name, CIDSystemInfo: { Registry: PDFHexString.of('41646f6265'), Ordering: PDFHexString.of('4964656e74697479'), Supplement: 0 }, FontDescriptor: desc, DW: 500, W: g.flatMap(([id, w]) => [id, [w]]), CIDToGIDMap: 'Identity' }));
        let map = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n';
        for (let i = 0; i < g.length; i += 100) { const q = g.slice(i, i + 100); map += `${q.length} beginbfchar\n${q.map(([id, , u]) => `<${hex(id)}> <${hex(u)}>`).join('\n')}\nendbfchar\n`; }
        const tu = cx.register(cx.flateStream(map + 'endcmap CMapName currentdict /CMap defineresource pop end end'));
        used[k] = { ref: cx.register(cx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: name, Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: tu })) };
        return used[k].ref;
      };

      for (const s of secs) {
        const R = s.getBoundingClientRect(), pw = R.width / PT, ph = (+s.dataset.h || R.height) / PT, page = pdf.addPage([pw, ph]);
        const X = x => (x - R.left) / PT, Y = y => ph - (y - R.top) / PT, out = [], fonts = new Set();
        const fill = (x0, y0, x1, y1, c) => { if (c && x1 > x0 && y1 > y0) out.push(`${c} rg ${N(X(x0))} ${N(Y(y1))} ${N((x1 - x0) / PT)} ${N((y1 - y0) / PT)} re f`); };
        // nền và viền
        for (const e of s.querySelectorAll('table,td,th,p,span')) {
          const c = getComputedStyle(e), bg = rgb(c.backgroundColor), b = ['Top', 'Right', 'Bottom', 'Left'].map(k => c[`border${k}Style`] === 'none' || c[`border${k}Style`] === 'hidden' ? 0 : parseFloat(c[`border${k}Width`]));
          if (!bg && !b.some(Boolean)) continue;
          const r = e.getBoundingClientRect(); for (const q of e.tagName === 'SPAN' ? e.getClientRects() : [r]) { const box = e.tagName === 'SPAN' && e.closest('p'), edge = box ? box.getBoundingClientRect().right - parseFloat(getComputedStyle(box).paddingRight) : Infinity; fill(q.left, q.top, Math.min(q.right, Math.max(edge, q.left)), q.bottom, bg); }
          const w = b.map(v => v && Math.max(v, .6 * K));
          const col = /^T[DH]$/.test(e.tagName) && getComputedStyle(e.closest('table')).borderCollapse === 'collapse'; if (e.tagName === 'TABLE' && c.borderCollapse === 'collapse') continue;
          const o = v => col ? v / 2 : 0; // viền gộp nằm giữa hai ô
          if (w[0]) fill(r.left - o(w[3]), r.top - o(w[0]), r.right + o(w[1]), r.top + w[0] - o(w[0]), rgb(c.borderTopColor)); if (w[2]) fill(r.left - o(w[3]), r.bottom - w[2] + o(w[2]), r.right + o(w[1]), r.bottom + o(w[2]), rgb(c.borderBottomColor));
          if (w[3]) fill(r.left - o(w[3]), r.top, r.left + w[3] - o(w[3]), r.bottom, rgb(c.borderLeftColor)); if (w[1]) fill(r.right - w[1] + o(w[1]), r.top, r.right + o(w[1]), r.bottom, rgb(c.borderRightColor));
        }
        // ảnh
        for (const i of s.querySelectorAll('img')) {
          const r = i.getBoundingClientRect(); if (!i.naturalWidth || !r.width) { ctx.warn.add('có ảnh không đọc được'); continue; }
          const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0);
          page.drawImage(await pdf.embedPng(c.toDataURL('image/png')), { x: X(r.left), y: Y(r.bottom), width: r.width / PT, height: r.height / PT });
        }
        // chữ
        const tw = document.createTreeWalker(s, NodeFilter.SHOW_TEXT), rg = document.createRange();
        const art = s.querySelector('article') || s, sc = getComputedStyle(s);
        for (let n; (n = tw.nextNode());) {
          const e = n.parentElement; if (!n.data || e.closest('style,svg')) continue;
          const code = n.data.charCodeAt(0);
          if (code >= LINE && code < LINE + ctx.lines.length) { // đường kẻ
            const l = ctx.lines[code - LINE], p = e.closest('p').getBoundingClientRect(), cell = e.closest('td'), q = cell || art, cr = q.getBoundingClientRect(), cs = getComputedStyle(q);
            const left = l.relH === 'page' ? R.left : cr.left + (cell ? parseFloat(cs.paddingLeft) : 0), width = l.relH === 'page' ? R.width : cr.width - (cell ? parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) : 0);
            const top = l.relV === 'page' ? R.top : l.relV === 'margin' ? R.top + parseFloat(sc.paddingTop) : p.top;
            const x = l.align === 'center' ? left + (width - l.w * PT) / 2 : l.align === 'right' ? left + width - l.w * PT : left + l.x * PT, y = top + l.y * PT;
            const [ya, yb] = l.flip ? [y + l.h * PT, y] : [y, y + l.h * PT];
            out.push(`0 0 0 RG ${N(l.t)} w ${N(X(x))} ${N(Y(ya))} m ${N(X(x + l.w * PT))} ${N(Y(yb))} l S`); continue;
          }
          const c = getComputedStyle(e); if (c.display === 'none') continue;
          const k = (parseInt(c.fontWeight) >= 600 ? 1 : 0) + (c.fontStyle !== 'normal' ? 2 : 0), F = FONTS[k].c, size = parseFloat(c.fontSize), col = rgb(c.color) || '0 0 0', upper = c.textTransform === 'uppercase';
          const draw = (from, to, rect) => {
            let t = n.data.slice(from, to).normalize('NFC'); if (upper) t = t.toUpperCase();
            t = [...t].filter(ch => !/[\u00ad\u200b-\u200f\u2060\ufeff]/.test(ch)); if (!t.length) return;
            let ids = '', w = 0;
            for (const ch of t) { let g = F[ch.codePointAt(0)]; if (!g) { ctx.warn.add(`ký tự “${ch}” không có trong phông`); g = F[63]; } ids += hex(g[0]); w += g[1]; }
            const fs = size / PT, tc = (rect.width / PT - w * fs / 1000) / t.length, asc = rect.top + rect.height * .891 / 1.107;
            fonts.add(k); out.push(`BT /F${k} ${N(fs)} Tf ${N(tc)} Tc ${col} rg ${N(X(rect.left))} ${N(Y(asc))} Td <${ids}> Tj ET`);
          };
          const rects = (a, b) => { rg.setStart(n, a); rg.setEnd(n, b); return [...rg.getClientRects()].filter(r => r.width > .01); };
          // Vẽ cả dòng một lần: chỉ lấy điểm đầu và cuối dòng, nên khoảng cách giữa các từ luôn đều.
          const ls = parseFloat(c.letterSpacing) / PT || 0, groups = []; let g0 = null;
          for (const m of n.data.matchAll(/[^\s]+/g)) {
            const a = m.index, b = a + m[0].length, q = rects(a, b); if (!q.length) continue;
            if (q.length === 1) {
              if (g0 && Math.abs(g0.top - q[0].top) < 3 * K && q[0].left >= g0.right - K && !/[\t\n]/.test(n.data.slice(g0.b, a))) { g0.b = b; g0.right = q[0].right; } else groups.push(g0 = { a, b, left: q[0].left, right: q[0].right, top: q[0].top, height: q[0].height });
              continue;
            }
            g0 = null;
            for (let i = a; i < b;) { let j = i + 1; while (j < b && /[\u0300-\u036f]/.test(n.data[j])) j++; const z = rects(i, j)[0]; if (z) draw(i, j, z); i = j; }
          }
          for (const g of groups) {
            let t = n.data.slice(g.a, g.b).normalize('NFC'); if (upper) t = t.toUpperCase();
            const fs = size / PT, out2 = []; let w = 0, sp = 0, cnt = 0, run = '';
            for (const ch of t) {
              if (/[\u00ad\u200b-\u200f\u2060\ufeff]/.test(ch)) continue;
              const blank = /\s/.test(ch); let q = F[blank ? 32 : ch.codePointAt(0)]; if (!q) { ctx.warn.add(`ký tự “${ch}” không có trong phông`); q = F[63]; }
              run += hex(q[0]); w += q[1]; cnt++; if (blank) { sp++; out2.push(run); run = ''; }
            }
            out2.push(run); if (!cnt) continue;
            const extra = sp ? (((g.right - g.left) / PT - w * fs / 1000 - ls * cnt) / sp) * 1000 / fs : 0;
            fonts.add(k); out.push(`BT /F${k} ${N(fs)} Tf ${N(ls)} Tc ${col} rg ${N(X(g.left))} ${N(Y(g.top + g.height * .891 / 1.107))} Td [${out2.map((h, i) => `<${h}>${i < out2.length - 1 ? ' ' + N(-extra) : ''}`).join(' ')}] TJ ET`);
          }
          // gạch chân, gạch ngang
          for (let u = e; u && u.tagName !== 'P' && u !== s; u = u.parentElement) {
            const d = getComputedStyle(u).textDecorationLine; if (!/underline|line-through/.test(d)) continue;
            for (const r of rects(0, n.length)) { const bl = r.top + r.height * .891 / 1.107, th = Math.max(size * .049, .6 * K), y = /underline/.test(d) ? bl + size * .11 : bl - size * .26; fill(r.left, y, r.right, y + th, col); }
            break;
          }
        }
        for (const k of fonts) page.node.setFontDictionary(PDFName.of('F' + k), fontRef(k));
        page.node.addContentStream(cx.register(cx.flateStream('q\n' + out.join('\n') + '\nQ')));
      }
      return { bytes: await pdf.save(), pages: secs.length, sign, marked, warn: [...ctx.warn] };
    } finally { host.remove(); }
  };
})();
// ---------- Đọc Word 97-2003 (.doc): dựng lại thành .docx trong bộ nhớ để dùng chung phần chuyển PDF ----------
const docToDocx = (() => {
  // Kho OLE2 (Compound File)
  function openOle(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), ss = 1 << v.getUint16(30, true), ms = 1 << v.getUint16(32, true), at = s => (s + 1) * ss, END = 0xFFFFFFFA;
    const dif = []; for (let i = 0; i < 109; i++) dif.push(v.getUint32(76 + i * 4, true));
    for (let s = v.getUint32(68, true), n = 0; s < END && n < 5000; n++) { const k = ss / 4 - 1; for (let i = 0; i < k; i++) dif.push(v.getUint32(at(s) + i * 4, true)); s = v.getUint32(at(s) + k * 4, true); }
    const fat = []; for (const s of dif) if (s < END && at(s) + ss <= b.length) for (let i = 0; i < ss / 4; i++) fat.push(v.getUint32(at(s) + i * 4, true));
    const chain = (s, t) => { const r = []; const seen = new Set(); while (s < END && s < t.length && !seen.has(s)) { seen.add(s); r.push(s); s = t[s]; } return r; };
    const big = s => { const c = chain(s, fat), o = new Uint8Array(c.length * ss); c.forEach((x, i) => o.set(b.subarray(at(x), at(x) + ss), i * ss)); return o; };
    const dir = big(v.getUint32(48, true)), dv = new DataView(dir.buffer), ent = {}; let root = null;
    for (let o = 0; o + 128 <= dir.length; o += 128) {
      const n = dv.getUint16(o + 64, true); if (!n) continue;
      let name = ''; for (let i = 0; i < n / 2 - 1; i++) name += String.fromCharCode(dv.getUint16(o + i * 2, true));
      const e = { start: dv.getUint32(o + 116, true), size: dv.getUint32(o + 120, true) }; if (dir[o + 66] === 5) root = e; else if (dir[o + 66] === 2 && !(name in ent)) ent[name] = e;
    }
    const cut = v.getUint32(56, true), mf = big(v.getUint32(60, true)), mv = new DataView(mf.buffer), mfat = []; for (let i = 0; i + 4 <= mf.length; i += 4) mfat.push(mv.getUint32(i, true));
    const mini = root ? big(root.start) : new Uint8Array(0);
    return name => {
      const e = ent[name]; if (!e) return null; if (e.size >= cut) return big(e.start).subarray(0, e.size);
      const c = chain(e.start, mfat), o = new Uint8Array(c.length * ms); c.forEach((x, i) => o.set(mini.subarray(x * ms, x * ms + ms), i * ms)); return o.subarray(0, e.size);
    };
  }
  const dv = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '');
  const ICO = ['auto', '000000', '0000FF', '00FFFF', '00FF00', 'FF00FF', 'FF0000', 'FFFF00', 'FFFFFF', '00008B', '008B8B', '006400', '8B008B', '8B0000', '808000', 'A9A9A9', 'D3D3D3'];
  const HL = ['', 'black', 'blue', 'cyan', 'green', 'magenta', 'red', 'yellow', 'white', 'darkBlue', 'darkCyan', 'darkGreen', 'darkMagenta', 'darkRed', 'darkYellow', 'darkGray', 'lightGray'];
  const cv = (d, o) => d.getUint8(o + 3) === 0xFF ? null : [0, 1, 2].map(i => d.getUint8(o + i).toString(16).padStart(2, '0')).join('');

  function* sprms(g) {
    const d = dv(g);
    for (let o = 0; o + 2 < g.length + 0;) {
      const op = d.getUint16(o, true); o += 2; const k = op >> 13; let n = [1, 1, 2, 4, 2, 2, 0, 3][k];
      if (k === 6) { if (op === 0xD608) { if (o + 2 > g.length) return; n = d.getUint16(o, true) - 1; o += 2; } else if (op === 0xC615 && g[o] === 255) { const del = g[o + 1], add = g[o + 2 + del * 4]; n = 2 + del * 4 + add * 3; o += 1; n -= 0; } else { n = g[o]; o += 1; } }
      if (n < 0 || o + n > g.length) return;
      yield [op, d, o, n, g]; o += n;
    }
  }

  return async function (bytes) {
    const ole = openOle(bytes), W = ole('WordDocument'); if (!W) throw new Error('file .doc không hợp lệ');
    const w = dv(W); if (w.getUint16(0, true) !== 0xA5EC || w.getUint16(2, true) < 0xC1) throw new Error('file .doc quá cũ (trước Word 97)');
    const fl = w.getUint16(10, true); if (fl & 0x100) throw new Error('file có đặt mật khẩu');
    const T = ole(fl & 0x200 ? '1Table' : '0Table'), t = dv(T), Data = ole('Data') || new Uint8Array(0), D = dv(Data), warn = new Set();
    const fc = i => { const o = 154 + i * 8; return [w.getUint32(o, true), w.getUint32(o + 4, true)]; };
    const plc = (i, size, dd = t) => { const [o, l] = fc(i); if (!l) return null; const n = (l - 4) / (4 + size) | 0, cp = [], at = []; for (let k = 0; k <= n; k++) cp.push(dd.getUint32(o + k * 4, true)); for (let k = 0; k < n; k++) at.push(o + (n + 1) * 4 + k * size); return { n, cp, at }; };
    const ccp = [0x4C, 0x50, 0x54].map(o => w.getInt32(o, true));

    // Bảng mảnh: nối văn bản, nhớ vị trí byte của từng ký tự
    const pieces = [], prcs = []; { let [o, l] = fc(33); const end = o + l; while (o < end) { if (T[o] === 1) { const n = t.getUint16(o + 1, true); prcs.push(T.subarray(o + 3, o + 3 + n)); o += 3 + n; } else if (T[o] === 2) { const n = (t.getUint32(o + 1, true) - 4) / 12, b = o + 5; for (let i = 0; i < n; i++) { const p = b + (n + 1) * 4 + i * 8, f = t.getUint32(p + 2, true), prm = t.getUint16(p + 6, true); pieces.push({ a: t.getUint32(b + i * 4, true), z: t.getUint32(b + i * 4 + 4, true), one: !!(f & 0x40000000), fc: f & 0x40000000 ? (f & 0x3FFFFFFF) / 2 : f & 0x3FFFFFFF, prm }); } break; } else break; } }
    if (!pieces.length) throw new Error('không tìm thấy nội dung trong file .doc');
    const total = pieces[pieces.length - 1].z, text = new Uint16Array(total), fcOf = new Uint32Array(total), prmOf = new Uint16Array(total);
    for (const p of pieces) for (let c = p.a; c < p.z; c++) { const f = p.fc + (c - p.a) * (p.one ? 1 : 2); if (f + 1 >= W.length + 1) break; fcOf[c] = f; prmOf[c] = p.prm; text[c] = p.one ? (W[f] >= 128 && W[f] < 160 ? CP1252.charCodeAt(W[f] - 128) : W[f]) : w.getUint16(f, true); }

    // Các trang định dạng (FKP)
    const fkps = (i, para) => {
      const p = plc(i, 4), runs = []; if (!p) return runs;
      for (let k = 0; k < p.n; k++) {
        const base = (t.getUint32(p.at[k], true) & 0x3FFFFF) * 512, n = W[base + 511]; if (base + 512 > W.length) continue;
        for (let j = 0; j < n; j++) {
          const a = w.getUint32(base + j * 4, true), z = w.getUint32(base + j * 4 + 4, true), off = W[base + (n + 1) * 4 + j * (para ? 13 : 1)] * 2; let g = null, istd = 0;
          if (off) { let o = base + off, cb = W[o]; if (para) { let size; if (cb) { size = 2 * cb - 1; o += 1; } else { size = 2 * W[o + 1]; o += 2; } istd = w.getUint16(o, true); g = W.subarray(o + 2, o + size); } else g = W.subarray(o + 1, o + 1 + cb); }
          runs.push({ a, z, g, istd });
        }
      }
      return runs.sort((x, y) => x.a - y.a);
    };
    const chpx = fkps(12, false), papx = fkps(13, true);
    const find = (r, f) => { let lo = 0, hi = r.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (f < r[m].a) hi = m - 1; else if (f >= r[m].z) lo = m + 1; else return r[m]; } return null; };
    const extra = prm => prm & 1 ? prcs[prm >> 1] : null;

    // Phông
    const fonts = []; { const [o, l] = fc(15); if (l) { let p = o + 4; const n = t.getUint16(o, true); for (let i = 0; i < n && p < o + l; i++) { const cb = T[p] + 1; let s = ''; for (let q = p + 40; q + 1 < p + cb; q += 2) { const c = t.getUint16(q, true); if (!c) break; s += String.fromCharCode(c); } fonts.push(s); p += cb; } } }

    // Kiểu (style)
    const styles = []; let ftcDef = 0, defChp = null, defPap = null;
    { const [o, l] = fc(1); if (l) { const cbs = t.getUint16(o, true), n = t.getUint16(o + 2, true), base = t.getUint16(o + 4, true); ftcDef = cbs >= 14 ? t.getUint16(o + 14, true) : 0; let p = o + 2 + cbs;
      if (cbs > 24) try { const lsd = t.getUint16(o + 22, true), end = o + 2 + cbs; let q = o + 24 + 4 * t.getUint16(o + 8, true); if (lsd !== 4) q = end; if (q + 2 <= end) { const a = t.getUint16(q, true); if (q + 2 + a <= end) { defChp = T.subarray(q + 2, q + 2 + a); q += 2 + a; if (q + 2 <= end) { const b = t.getUint16(q, true); if (q + 2 + b <= end) defPap = T.subarray(q + 2, q + 2 + b); } } } } catch (e) {}
      for (let i = 0; i < n && p + 2 <= o + l; i++) { const cb = t.getUint16(p, true); p += 2; if (!cb) { styles.push(null); continue; } const s = { kind: t.getUint16(p + 2, true) & 15, base: t.getUint16(p + 2, true) >> 4, upx: [] }, c = t.getUint16(p + 4, true) & 15; let q = p + base; q += 2 + t.getUint16(q, true) * 2 + 2; if ((q - p) & 1) q++; for (let k = 0; k < c && q + 2 <= p + cb; k++) { const u = t.getUint16(q, true); s.upx.push(T.subarray(q + 2, q + 2 + u)); q += 2 + u; if ((q - p) & 1) q++; } styles.push(s); p += cb; } } }

    const chp0 = () => ({ hps: 20, ftc: ftcDef });
    const TOG = { 0x0835: 'b', 0x0836: 'i', 0x0837: 'strike', 0x083A: 'sm', 0x083B: 'caps', 0x083C: 'hide' };
    function charProps(c, g, sty) {
      for (const [op, d, o] of sprms(g)) {
        const k = TOG[op]; if (k) { const x = d.getUint8(o); c[k] = x === 0x80 ? !!sty?.[k] : x === 0x81 ? !sty?.[k] : !!x; continue; }
        switch (op) {
          case 0x2A3E: c.u = d.getUint8(o); break; case 0x4A43: c.hps = d.getUint16(o, true); break; case 0x2A48: c.iss = d.getUint8(o); break;
          case 0x8840: c.sp = d.getInt16(o, true); break; case 0x4852: c.w = d.getUint16(o, true); break; case 0x2A42: c.col = ICO[d.getUint8(o)]; break; case 0x6870: c.col = cv(d, o) || 'auto'; break;
          case 0x2A0C: c.hl = d.getUint8(o); break; case 0x4A4F: c.ftc = d.getUint16(o, true); break; case 0x0855: c.spec = !!d.getUint8(o); break;
          case 0x6A03: c.pic = d.getUint32(o, true); break; case 0x4845: c.pos = d.getInt16(o, true); break; case 0x0800: c.del = !!d.getUint8(o); break; case 0x0801: c.ins = !!d.getUint8(o); break; case 0x6A09: c.sym = [d.getUint16(o, true), d.getUint16(o + 2, true)]; break;
        }
      }
      return c;
    }
    function paraProps(p, g) {
      for (const [op, d, o, n, G] of sprms(g)) switch (op) {
        case 0x2403: case 0x2461: p.jc = d.getUint8(o); break; case 0x840F: case 0x845E: p.left = d.getInt16(o, true); break; case 0x840E: case 0x845D: p.right = d.getInt16(o, true); break; case 0x8411: case 0x8460: p.first = d.getInt16(o, true); break;
        case 0x6412: p.line = [d.getInt16(o, true), d.getInt16(o + 2, true)]; break; case 0xA413: p.before = d.getUint16(o, true); break; case 0xA414: p.after = d.getUint16(o, true); break;
        case 0x2416: p.tab = !!d.getUint8(o); break; case 0x2417: p.ttp = !!d.getUint8(o); break; case 0x6649: p.itap = d.getInt32(o, true); break; case 0x244B: p.inCell = true; break; case 0x244C: p.inTtp = true; break;
        case 0x2406: p.next = !!d.getUint8(o); break; case 0x2407: p.pbb = !!d.getUint8(o); break; case 0x260A: p.lvl = d.getUint8(o); break; case 0x460B: p.lfo = d.getInt16(o, true); break; case 0x246D: p.ctx = !!d.getUint8(o); break;
        case 0xC60D: case 0xC615: { p.tabs = { ...p.tabs }; let q = o; const del = G[q++]; for (let i = 0; i < del; i++) delete p.tabs[d.getInt16(q + i * 2, true)]; q += del * (op === 0xC615 ? 4 : 2); const add = G[q++]; for (let i = 0; i < add; i++) p.tabs[d.getInt16(q + i * 2, true)] = G[q + add * 2 + i] & 7; break; }
        case 0x6645: case 0x6646: { const f = d.getUint32(o, true); if (f + 2 <= Data.length) { const cb = D.getUint16(f, true), h = Data.subarray(f + 2, f + 2 + cb); paraProps(p, h); (p.huge ||= []).push(h); } break; }
      }
      return p;
    }
    const sCache = {};
    function styleOf(i) { // gộp chuỗi kế thừa
      if (sCache[i]) return sCache[i]; const s = styles[i], r = sCache[i] = { pap: {}, chp: chp0() }; if (defChp) charProps(r.chp, defChp); if (defPap) paraProps(r.pap, defPap); if (!s) return r;
      const b = s.base !== 0xFFF && s.base !== i ? styleOf(s.base) : null; if (b) { r.pap = { ...b.pap }; r.chp = { ...b.chp }; }
      if (s.kind === 1) { if (s.upx[0]?.length > 2) paraProps(r.pap, s.upx[0].subarray(2)); if (s.upx[1]) charProps(r.chp, s.upx[1], b?.chp); } else if (s.kind === 2 && s.upx[0]) charProps(r.chp, s.upx[0], b?.chp);
      return r;
    }

    // Danh sách đánh số
    const lists = {}, lfos = [];
    { const [o, l] = fc(73); if (l) {
      const n = t.getUint16(o, true); let q = o + l; const heads = []; for (let i = 0; i < n; i++) heads.push([t.getInt32(o + 2 + i * 28, true), T[o + 2 + i * 28 + 26] & 1]);
      const lvl = () => { const a = T[q + 24], b = T[q + 25], r = { start: t.getInt32(q, true), nfc: T[q + 4], jc: T[q + 5] & 3, follow: T[q + 15] }; r.pap = T.subarray(q + 28, q + 28 + b); r.chp = T.subarray(q + 28 + b, q + 28 + b + a); q += 28 + a + b; const c = t.getUint16(q, true); r.text = ''; for (let i = 0; i < c; i++) { const x = t.getUint16(q + 2 + i * 2, true); r.text += x < 9 ? '%' + (x + 1) : String.fromCharCode(x); } q += 2 + c * 2; return r; };
      try { for (const [id, simple] of heads) { lists[id] = []; for (let i = 0; i < (simple ? 1 : 9); i++) lists[id].push(lvl()); } } catch (e) { warn.add('đánh số tự động có thể sai'); }
      const [fo, fl2] = fc(74); if (fl2) { const m = t.getUint32(fo, true); q = fo + 4 + m * 16; try { for (let i = 0; i < m; i++) { const x = { id: t.getInt32(fo + 4 + i * 16, true), over: {} }, c = T[fo + 4 + i * 16 + 12]; lfos.push(x); q += 4; for (let k = 0; k < c; k++) { const st = t.getInt32(q, true), f = t.getUint32(q + 4, true); q += 8; if (f & 32) x.over[f & 15] = { lvl: lvl() }; else if (f & 16) x.over[f & 15] = { start: st }; } } } catch (e) {} }
    } }

    // Hình vẽ: tra loại hình theo mã
    const shapes = {}; { const [o, l] = fc(50); if (l) { const walk = (a, z, cur) => { while (a + 8 <= z) { const v = t.getUint16(a, true), ty = t.getUint16(a + 2, true), n = t.getUint32(a + 4, true), b = a + 8, e = Math.min(z, b + n); if (ty === 0xF004) { const s = {}; walk(b, e, s); if (s.id) shapes[s.id] = s; } else if (ty === 0xF00A && cur) { cur.type = v >> 4; cur.id = t.getUint32(b, true); cur.flip = t.getUint32(b + 4, true) & 0xC0; } else if ((ty === 0xF00B || ty === 0xF122) && cur) { for (let i = 0; i < v >> 4 && b + i * 6 + 6 <= e; i++) { const id = t.getUint16(b + i * 6, true) & 0x3FFF, x = t.getUint32(b + i * 6 + 2, true); if (id === 0x1CB) cur.lw = x; if (id === 0x38F) cur.ah = x; if (id === 0x390) cur.rh = x; if (id === 0x392) cur.rv = x; } } else if ((v & 15) === 15) walk(b, e, cur); a = b + n; } }; 
      let a = o; const z = o + l; if (a + 8 <= z) { const n = t.getUint32(a + 4, true); walk(a, a + 8 + n); a += 8 + n; } while (a + 9 <= z) { a += 1; const n = t.getUint32(a + 4, true); walk(a, Math.min(z, a + 8 + n)); a += 8 + n; } } }
    const spa = [40, 41].map(i => { const p = plc(i, 26), r = {}; if (p) for (let k = 0; k < p.n; k++) { const o = p.at[k], f = t.getUint16(o + 20, true); r[p.cp[k]] = { id: t.getUint32(o, true), x: t.getInt32(o + 4, true), y: t.getInt32(o + 8, true), x2: t.getInt32(o + 12, true), y2: t.getInt32(o + 16, true), bx: f >> 1 & 3, by: f >> 3 & 3 }; } return r; });
    const media = [];
    function picture(f) {
      if (f + 68 > Data.length) return ''; const end = Math.min(Data.length, f + D.getUint32(f, true)), sx = D.getUint16(f + 0x20, true) || 1000, sy = D.getUint16(f + 0x22, true) || 1000, cx = D.getInt16(f + 0x1C, true) * sx / 1000 * 635 | 0, cy = D.getInt16(f + 0x1E, true) * sy / 1000 * 635 | 0; let hit = null;
      const walk = (a, z) => { while (a + 8 <= z && !hit) { const v = D.getUint16(a, true), ty = D.getUint16(a + 2, true), n = D.getUint32(a + 4, true), b = a + 8; if (ty === 0xF01D || ty === 0xF01E || ty === 0xF02A) { const two = [0x46B, 0x6E3, 0x6E1].includes(v >> 4); hit = { ext: ty === 0xF01E ? 'png' : 'jpeg', d: Data.subarray(b + (two ? 33 : 17), b + n) }; } else if (ty === 0xF007) walk(b + 36 + D.getUint8(b + 33), Math.min(z, b + n)); else if ((v & 15) === 15) walk(b, Math.min(z, b + n)); a = b + n; } };
      walk(f + D.getUint16(f + 4, true) + (D.getInt16(f + 6, true) === 0x66 ? 1 + Data[f + D.getUint16(f + 4, true)] : 0), end);
      if (!hit || cx <= 0 || cy <= 0) { warn.add('có hình không chuyển được'); return ''; }
      media.push(hit); const k = media.length;
      return `<w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${k}" name="p${k}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${k}" name="p${k}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIm${k}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
    }
    function drawn(cp, hdr) {
      const s = spa[hdr ? 1 : 0][cp]; if (!s) return ''; const h = shapes[s.id] || {}, pt = x => (x / 20).toFixed(2) + 'pt';
      if (h.type !== 20 && h.type !== 32) { warn.add('có hình vẽ hoặc khung chữ không chuyển được'); return ''; }
      const rh = h.rh != null ? ['margin', 'page', 'text', 'char'][h.rh] : ['margin', 'page', 'text'][s.bx], rv = h.rv != null ? ['margin', 'page', 'text', 'line'][h.rv] : ['margin', 'page', 'text'][s.by], al = ['', 'left', 'center', 'right'][h.ah || 0];
      return `<w:pict><v:shape type="#_x0000_t32" strokeweight="${((h.lw ?? 9525) / 12700).toFixed(2)}pt" style="position:absolute;margin-left:${pt(s.x)};margin-top:${pt(s.y)};width:${pt(s.x2 - s.x)};height:${pt(s.y2 - s.y)}${al ? ';mso-position-horizontal:' + al : ''};mso-position-horizontal-relative:${rh};mso-position-vertical-relative:${rv}"/></w:pict>`;
    }

    // ----- Xuất XML -----
    const on = (k, v) => v ? `<w:${k}/>` : '';
    const rPr = c => { const f = fonts[c.ftc] || 'Times New Roman'; return `<w:rPr><w:rFonts w:ascii="${esc(f)}" w:hAnsi="${esc(f)}" w:cs="${esc(f)}"/>${on('b', c.b)}${on('i', c.i)}${on('caps', c.caps)}${on('smallCaps', c.sm)}${on('strike', c.strike)}${c.col && c.col !== 'auto' ? `<w:color w:val="${c.col}"/>` : ''}${c.sp ? `<w:spacing w:val="${c.sp}"/>` : ''}${c.w && c.w !== 100 ? `<w:w w:val="${c.w}"/>` : ''}<w:sz w:val="${c.hps || 20}"/>${c.hl && HL[c.hl] ? `<w:highlight w:val="${HL[c.hl]}"/>` : ''}${c.u ? '<w:u w:val="single"/>' : ''}${c.iss ? `<w:vertAlign w:val="${c.iss === 1 ? 'superscript' : 'subscript'}"/>` : ''}</w:rPr>`; };
    function pPr(p, more = '') {
      const tabs = Object.entries(p.tabs || {}), num = p.lfo > 0 && p.lfo <= lfos.length && lists[lfos[p.lfo - 1].id], f = p.first || 0;
      return `<w:pPr>${on('keepNext', p.next)}${on('pageBreakBefore', p.pbb)}${num ? `<w:numPr><w:ilvl w:val="${Math.min(p.lvl || 0, 8)}"/><w:numId w:val="${p.lfo}"/></w:numPr>` : ''}${tabs.length ? '<w:tabs>' + tabs.map(([k, v]) => `<w:tab w:val="${['left', 'center', 'right', 'decimal'][v] || 'left'}" w:pos="${k}"/>`).join('') + '</w:tabs>' : ''}<w:spacing w:before="${p.before || 0}" w:after="${p.after || 0}"${p.line ? p.line[1] ? ` w:line="${p.line[0]}" w:lineRule="auto"` : p.line[0] < 0 ? ` w:line="${-p.line[0]}" w:lineRule="exact"` : p.line[0] ? ` w:line="${p.line[0]}" w:lineRule="atLeast"` : '' : ''}/><w:ind w:left="${p.left || 0}" w:right="${p.right || 0}" ${f < 0 ? `w:hanging="${-f}"` : `w:firstLine="${f}"`}/>${on('contextualSpacing', p.ctx)}<w:jc w:val="${['left', 'center', 'right', 'both', 'both', 'both'][p.jc || 0] || 'both'}"/>${more}</w:pPr>`;
    }
    const levelOf = p => { const x = p.lfo > 0 && lfos[p.lfo - 1]; if (!x) return null; const i = Math.min(p.lvl || 0, 8); return x.over[i]?.lvl || lists[x.id]?.[i] || null; };
    function paraAt(a, z) { // thuộc tính đoạn [a, z): z-1 là dấu kết đoạn
      const r = find(papx, fcOf[z - 1]) || { istd: 0, g: null }, s = styleOf(r.istd), direct = [r.g, extra(prmOf[z - 1])].filter(Boolean), probe = { ...s.pap }; direct.forEach(g => paraProps(probe, g));
      const p = { ...s.pap }, l = levelOf(probe); if (l) paraProps(p, l.pap); direct.forEach(g => paraProps(p, g)); p.g = direct; p.sty = s; return p;
    }
    const chars = (cp, sty) => { const r = find(chpx, fcOf[cp]), c = { ...sty.chp }; let b = sty.chp; if (r?.g) { for (const [op, d, o] of sprms(r.g)) if (op === 0x4A30) { const q = styles[d.getUint16(o, true)]; if (q?.kind === 2) { const chain = []; for (let x = q, n = 0; x && n < 10; x = x.base !== 0xFFF ? styles[x.base] : null, n++) if (x.kind === 2 && x.upx[0]) chain.unshift(x.upx[0]); chain.forEach(g => charProps(c, g, sty.chp)); b = { ...c }; } } charProps(c, r.g, b); } const e = extra(prmOf[cp]); if (e) charProps(c, e, b); return [c, r]; };
    let fieldWarn = false;
    function runs(a, z, p, base, hdr) {
      let out = '', i = a; const field = [];
      while (i < z) {
        const [c, r] = chars(i, p.sty); let j = i + 1; while (j < z && r && fcOf[j] >= r.a && fcOf[j] < r.z && fcOf[j] === fcOf[j - 1] + (fcOf[j] - fcOf[j - 1]) && prmOf[j] === prmOf[i]) j++; if (!r) j = z;
        if (c.ins || c.del) warn.add('còn dấu vết chỉnh sửa (Track Changes)');
        let body = '', buf = ''; const flush = () => { if (buf) body += `<w:t xml:space="preserve">${esc(buf)}</w:t>`; buf = ''; }, hidden = () => c.hide || c.del || field.some(f => !f.show);
        for (; i < j; i++) {
          const ch = text[i];
          if (ch === 0x13) { flush(); field.push({ code: '', show: false }); continue; }
          if (ch === 0x14) { const f = field[field.length - 1]; if (f) { f.show = true; f.page = /\b(PAGE|NUMPAGES)\b/.exec(f.code)?.[1]; if (hdr && f.page) { flush(); body += `</w:r><w:r>${rPr(c)}<w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> ${f.page} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r>${rPr(c)}<w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/>`; f.show = false; } } continue; }
          if (ch === 0x15) { const f = field.pop(); if (f && hdr && !f.page && /\bPAGE\b/.test(f.code)) { flush(); body += `</w:r><w:r>${rPr(c)}<w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/>`; } continue; }
          const f = field[field.length - 1]; if (f && !f.show && f.page == null) { f.code += String.fromCharCode(ch); continue; } if (hidden()) continue;
          if (ch === 9) { flush(); body += '<w:tab/>'; } else if (ch === 11) { flush(); body += '<w:br/>'; } else if (ch === 12) { flush(); body += '<w:br w:type="page"/>'; } else if (ch === 14) { flush(); body += '<w:br/>'; }
          else if (c.spec && ch === 1) { flush(); if (c.pic != null) body += picture(c.pic); } else if (c.spec && ch === 8) { flush(); body += drawn(i - base, hdr); } else if (c.sym && c.spec && ch === 0x28) { const x = c.sym[1] & 0xFF; buf += { 0xB7: '•', 0xA7: '■', 0xD8: '→', 0xFC: '-', 0xA8: '□', 0x6F: '□', 0xFE: '■' }[x] || '•'; }
          else if (ch === 30) buf += '-'; else if (ch === 31 || ch < 32 || ch === 0xFFFF) continue; else buf += String.fromCharCode(ch);
        }
        flush(); if (body) out += `<w:r>${rPr(c)}${body}</w:r>`;
      }
      return out;
    }
    const sized = r => { if (r?.g) for (const [op] of sprms(r.g)) if (op === 0x4A43) return true; return false; };
    function mark(z, p, a) {
      const [c, r] = chars(z - 1, p.sty);
      if (levelOf(p) && (!sized(r) || c.hps === 20) && a < z - 1) { let k = a; while (k < z - 1 && text[k] <= 32) k++; if (k < z - 1) { const f = chars(k, p.sty)[0]; c.hps = f.hps; c.ftc = f.ftc; } }
      return rPr(c);
    }

    // Dòng bảng
    const edge = (d, o, neu) => { const ty = d.getUint8(o + (neu ? 5 : 1)), sz = d.getUint8(o + (neu ? 4 : 0)); if (d.getUint32(o, true) === 0xFFFFFFFF) return null; return ty && ty !== 255 ? { ty, sz: sz || 4, col: neu ? cv(d, o) || 'auto' : ICO[d.getUint8(o + 2)] || 'auto' } : { ty: 0 }; };
    function rowProps(p) {
      const r = { x: [0], tc: [], gap: 108, tb: null, jc: 0 }, set = (i, k, v) => { if (r.tc[i]) r.tc[i][k] = v; };
      for (const g of [...p.g, ...(p.huge || [])]) for (const [op, d, o, n, G] of sprms(g)) switch (op) {
        case 0xD608: { const m = G[o]; r.x = []; for (let i = 0; i <= m; i++) r.x.push(d.getInt16(o + 1 + i * 2, true)); r.tc = []; const q = o + 1 + (m + 1) * 2; for (let i = 0; i < m; i++) { const c = q + i * 20, has = c + 20 <= o + n, f = has ? d.getUint16(c, true) : 0; r.tc.push({ hm: f & 2, hf: f & 1, vm: f & 32, vr: f & 64, va: f >> 7 & 3, b: has ? [0, 1, 2, 3].map(k => edge(d, c + 4 + k * 4, false)) : [null, null, null, null] }); } break; }
        case 0x9602: r.gap = d.getInt16(o, true); break; case 0x5400: case 0x548A: r.jc = d.getUint16(o, true); break; case 0x9407: r.h = d.getInt16(o, true); break; case 0x3403: case 0x3466: r.cant = !!d.getUint8(o); break; case 0x3404: r.head = !!d.getUint8(o); break; case 0x360D: r.pc = d.getUint8(o); break; case 0x940E: r.ax = d.getInt16(o, true); break; case 0x940F: r.ay = d.getInt16(o, true); break;
        case 0xD605: r.tb = [0, 1, 2, 3, 4, 5].map(k => edge(d, o + k * 4, false)); break; case 0xD613: r.tb = [0, 1, 2, 3, 4, 5].map(k => edge(d, o + k * 8, true)); break;
        case 0xD612: for (let i = 0; i * 10 + 10 <= n; i++) { const pat = d.getUint16(o + i * 10 + 8, true), col = cv(d, o + i * 10 + (pat === 1 ? 0 : 4)); if (col) set(i, 'sh', col); } break;
        case 0xD609: for (let i = 0; i * 2 + 2 <= n; i++) { const x = d.getUint16(o + i * 2, true), col = ICO[x >> 5 & 31]; if (x && col && col !== 'auto' && !r.tc[i]?.sh) set(i, 'sh', col); } break;
        case 0xD620: case 0xD62F: { const e = edge(d, o + 3, op === 0xD62F); for (let i = G[o]; i < G[o + 1]; i++) for (let k = 0; k < 4; k++) if (G[o + 2] & 1 << k && r.tc[i]) r.tc[i].b[k] = e; break; }
        case 0xD62B: set(G[o], 'vm', G[o + 1] & 1); set(G[o], 'vr', G[o + 1] & 2); break; case 0xD62C: for (let i = G[o]; i < G[o + 1]; i++) set(i, 'va', G[o + 2]); break;
        case 0xD634: if (G[o + 3] === 3 && G[o + 2] & 2) r.gap = d.getUint16(o + 4, true); break;
      }
      return r;
    }
    const brd = (k, e) => e && e.ty ? `<w:${k} w:val="${e.ty === 3 ? 'double' : e.ty === 6 ? 'dotted' : e.ty === 7 ? 'dashed' : 'single'}" w:sz="${e.sz}" w:space="0" w:color="${e.col}"/>` : `<w:${k} w:val="nil"/>`;
    function floating(f) {
      if (f.pc == null || (f.ax == null && f.ay == null)) return '';
      const H = ['text', 'margin', 'page'][f.pc >> 6 & 3] || 'text', V = ['margin', 'page', 'text'][f.pc >> 4 & 3] || 'text', x = f.ax ?? 0, y = f.ay ?? 0;
      const xs = { 0: 'left', '-4': 'center', '-8': 'right' }[x], ys = { '-4': 'top', '-8': 'center', '-12': 'bottom' }[y];
      return `<w:tblpPr w:horzAnchor="${H}" w:vertAnchor="${V}" ${xs ? `w:tblpXSpec="${xs}"` : `w:tblpX="${x > 0 ? x - 1 : x}"`} ${ys ? `w:tblpYSpec="${ys}"` : `w:tblpY="${y > 0 ? y - 1 : y}"`}/>`;
    }
    function table(rows) {
      const all = [...new Set(rows.flatMap(r => r.p.x))].sort((a, b) => a - b), xs = []; for (const x of all) if (!xs.length || x - xs[xs.length - 1] > 20) xs.push(x); const at = x => { let b = 0; xs.forEach((y, i) => { if (Math.abs(y - x) < Math.abs(xs[b] - x)) b = i; }); return b; };
      const f = rows[0].p; let s = `<w:tbl><w:tblPr>${floating(f)}<w:tblW w:w="${xs[xs.length - 1] - xs[0]}" w:type="dxa"/>${f.jc ? `<w:jc w:val="${f.jc === 1 ? 'center' : 'right'}"/>` : ''}<w:tblInd w:w="${xs[0] + f.gap}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="${f.gap}" w:type="dxa"/><w:right w:w="${f.gap}" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${xs.slice(1).map((x, i) => `<w:gridCol w:w="${x - xs[i]}"/>`).join('')}</w:tblGrid>`;
      rows.forEach((r, ri) => {
        r.p.tc.forEach((c, i) => { if (i && c.hm && !c.hf && /<w:t[ >]/.test(r.cells[i] || '')) { c.hm = 0; for (let j = i - 1; j >= 0; j--) if (r.p.tc[j].hf) { if (!r.p.tc[j + 1].hm) r.p.tc[j].hf = 0; break; } } });
        const p = r.p, before = at(p.x[0]); s += `<w:tr><w:trPr>${before ? `<w:gridBefore w:val="${before}"/>` : ''}${p.h ? `<w:trHeight w:val="${Math.abs(p.h)}"${p.h < 0 ? ' w:hRule="exact"' : ''}/>` : ''}${on('cantSplit', p.cant)}${on('tblHeader', p.head)}</w:trPr>`;
        for (let i = 0; i < p.tc.length; i++) {
          const c = p.tc[i]; if (c.hm && !c.hf && i) continue; let j = i + 1, body = r.cells[i] || ''; if (c.hf) while (j < p.tc.length && p.tc[j].hm && !p.tc[j].hf) body += r.cells[j++] || '';
          const a = at(p.x[i]), z = at(p.x[j]), last = j >= p.tc.length, tb = p.tb || [], pick = (k, d) => c.b[k] && (c.b[k].ty || !p.tb) ? c.b[k] : d || c.b[k];
          const b = [pick(0, ri ? tb[4] : tb[0]), pick(1, i ? tb[5] : tb[1]), pick(2, ri < rows.length - 1 ? tb[4] : tb[2]), last && p.tc[j - 1].b[3]?.ty ? p.tc[j - 1].b[3] : pick(3, last ? tb[3] : tb[5])];
          s += `<w:tc><w:tcPr><w:tcW w:w="${p.x[j] - p.x[i]}" w:type="dxa"/>${z - a > 1 ? `<w:gridSpan w:val="${z - a}"/>` : ''}${c.vm || c.vr ? `<w:vMerge${c.vr ? ' w:val="restart"' : ''}/>` : ''}<w:tcBorders>${brd('top', b[0])}${brd('left', b[1])}${brd('bottom', b[2])}${brd('right', b[3])}</w:tcBorders>${c.sh ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.sh}"/>` : ''}<w:vAlign w:val="${['top', 'center', 'bottom'][c.va] || 'top'}"/></w:tcPr>${body || '<w:p/>'}</w:tc>`;
        }
        s += '</w:tr>';
      });
      return s + '</w:tbl>';
    }
    // Duyệt một đoạn văn bản [a, z), ends: vị trí dấu ngắt phần -> sectPr
    function story(a, z, base, ends, hdr) {
      let out = '', s = a; const lv = []; // lv[k]: bảng đang mở ở cấp k + 1
      const down = n => { while (lv.length > n) { const l = lv.pop(), x = l.rows.length ? table(l.rows) + (lv.length ? '' : '') : l.cells.join('') + l.cell; if (lv.length) lv[lv.length - 1].cell += x; else out += x; } };
      for (let i = a; i < z; i++) {
        const ch = text[i], sect = ends && ends[i]; if (ch !== 13 && ch !== 7 && !sect && i !== z - 1) continue;
        const tail = ch === 13 || ch === 7 || (ch === 12 && sect), p = paraAt(s, i + 1), deep = p.tab || p.ttp || p.inTtp ? Math.max(1, p.itap || 1) : 0;
        down(deep); while (lv.length < deep) lv.push({ rows: [], cells: [], cell: '' });
        const l = lv[deep - 1];
        if (l && ((p.ttp && ch === 7) || p.inTtp)) { const r = rowProps(p); if (r.tc.length) l.rows.push({ p: r, cells: l.cells }); else l.cell = l.cells.join(''); l.cells = []; if (r.tc.length) l.cell = ''; s = i + 1; continue; }
        const x = `<w:p>${pPr(p, mark(i + 1, p, s) + (sect || ''))}${runs(s, tail ? i : i + 1, p, base, hdr)}</w:p>`;
        if (l) { l.cell += x; if (ch === 7 || p.inCell) { l.cells.push(l.cell); l.cell = ''; } } else out += x;
        s = i + 1;
      }
      down(0); return out;
    }

    // Phần (section), đầu trang, chân trang
    const hd = plc(11, 0), hb = ccp[0] + ccp[1], hdrs = [], ends = {}; let final = '', titleAny = false; const sed = plc(6, 12), prev = {};
    const hstory = (k, tag) => { if (!hd || k + 1 >= hd.cp.length) return null; const a = hb + hd.cp[k], z = hb + hd.cp[k + 1]; if (z - a < 1) return null; const x = story(a, Math.max(a + 1, z - 1), hb, null, true); hdrs.push({ tag, x }); return hdrs.length; };
    for (let k = 0; k < (sed ? sed.n : 1); k++) {
      const q = { w: 12240, h: 15840, l: 1800, r: 1800, t: 1440, b: 1440, ht: 720, hb: 720, bkc: 2 }, f = sed ? t.getUint32(sed.at[k] + 2, true) : 0xFFFFFFFF;
      if (f !== 0xFFFFFFFF && f + 2 < W.length) for (const [op, d, o] of sprms(W.subarray(f + 2, f + 2 + w.getUint16(f, true)))) { const u = () => d.getUint16(o, true); switch (op) { case 0xB01F: q.w = u(); break; case 0xB020: q.h = u(); break; case 0xB021: q.l = u(); break; case 0xB022: q.r = u(); break; case 0x9023: q.t = Math.abs(d.getInt16(o, true)); break; case 0x9024: q.b = Math.abs(d.getInt16(o, true)); break; case 0xB017: q.ht = u(); break; case 0xB018: q.hb = u(); break; case 0x3009: q.bkc = d.getUint8(o); break; case 0x300A: q.title = !!d.getUint8(o); break; case 0x500B: if (u() > 0) warn.add('có phần chia cột'); break; } }
      let refs = ''; for (const [off, tag, type] of [[1, 'header', 'default'], [3, 'footer', 'default'], [4, 'header', 'first'], [5, 'footer', 'first']]) { const id = hstory(6 + k * 6 + off, tag) || prev[off]; if (id) { prev[off] = id; if (type !== 'first' || q.title) refs += `<w:${tag}Reference w:type="${type}" r:id="rHd${id}"/>`; } }
      const x = `<w:sectPr>${refs}<w:type w:val="${q.bkc ? 'nextPage' : 'continuous'}"/><w:pgSz w:w="${q.w}" w:h="${q.h}"${q.w > q.h ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${q.t}" w:right="${q.r}" w:bottom="${q.b}" w:left="${q.l}" w:header="${q.ht}" w:footer="${q.hb}" w:gutter="0"/>${on('titlePg', q.title)}</w:sectPr>`;
      if (!sed || k === sed.n - 1) final = x; else ends[sed.cp[k + 1] - 1] = x;
    }
    const body = story(0, ccp[0], 0, ends, false);

    const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml"', H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const NFC = { 0: 'decimal', 1: 'upperRoman', 2: 'lowerRoman', 3: 'upperLetter', 4: 'lowerLetter', 22: 'decimalZero', 23: 'bullet', 255: 'none' };
    const lvlXml = (l, i) => { const c = charProps({}, l.chp), bullet = l.nfc === 23; return `<w:lvl w:ilvl="${i}"><w:start w:val="${l.start}"/><w:numFmt w:val="${NFC[l.nfc] || 'decimal'}"/><w:suff w:val="${['tab', 'space', 'nothing'][l.follow] || 'tab'}"/><w:lvlText w:val="${esc(l.text)}"/><w:lvlJc w:val="${['left', 'center', 'right'][l.jc] || 'left'}"/><w:rPr>${c.b != null ? `<w:b w:val="${c.b ? 1 : 0}"/>` : ''}${c.i != null ? `<w:i w:val="${c.i ? 1 : 0}"/>` : ''}${c.hps ? `<w:sz w:val="${c.hps}"/>` : ''}${c.u != null ? `<w:u w:val="${c.u ? 'single' : 'none'}"/>` : ''}</w:rPr></w:lvl>`; };
    const ids = Object.keys(lists), numXml = `${H}<w:numbering ${ns}>${ids.map((id, n) => `<w:abstractNum w:abstractNumId="${n}">${lists[id].map(lvlXml).join('')}</w:abstractNum>`).join('')}${lfos.map((x, i) => ids.includes(String(x.id)) ? `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${ids.indexOf(String(x.id))}"/>${Object.entries(x.over).map(([k, v]) => `<w:lvlOverride w:ilvl="${k}">${v.lvl ? lvlXml(v.lvl, k) : `<w:startOverride w:val="${v.start}"/>`}</w:lvlOverride>`).join('')}</w:num>` : '').join('')}</w:numbering>`;
    const zip = new (libs().JSZip)(), R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/', rel = l => `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l}</Relationships>`, one = (id, ty, tg) => `<Relationship Id="${id}" Type="${R}${ty}" Target="${tg}"/>`, CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
    const pics = media.map((m, i) => one('rIm' + (i + 1), 'image', `media/p${i + 1}.${m.ext}`)).join('');
    zip.file('[Content_Types].xml', `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${CT}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${CT}styles+xml"/><Override PartName="/word/settings.xml" ContentType="${CT}settings+xml"/><Override PartName="/word/numbering.xml" ContentType="${CT}numbering+xml"/>${hdrs.map((h, i) => `<Override PartName="/word/${h.tag}${i + 1}.xml" ContentType="${CT}${h.tag}+xml"/>`).join('')}</Types>`);
    zip.file('_rels/.rels', rel(one('rId1', 'officeDocument', 'word/document.xml')));
    zip.file('word/_rels/document.xml.rels', rel(one('rS', 'styles', 'styles.xml') + one('rT', 'settings', 'settings.xml') + one('rN', 'numbering', 'numbering.xml') + hdrs.map((h, i) => one('rHd' + (i + 1), h.tag, `${h.tag}${i + 1}.xml`)).join('') + pics));
    zip.file('word/document.xml', `${H}<w:document ${ns}><w:body>${body}${final}</w:body></w:document>`);
    zip.file('word/styles.xml', `${H}<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="20"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
    zip.file('word/settings.xml', `${H}<w:settings ${ns}><w:defaultTabStop w:val="720"/></w:settings>`); zip.file('word/numbering.xml', numXml);
    hdrs.forEach((h, i) => { zip.file(`word/${h.tag}${i + 1}.xml`, `${H}<w:${h.tag === 'header' ? 'hdr' : 'ftr'} ${ns}>${h.x || '<w:p/>'}</w:${h.tag === 'header' ? 'hdr' : 'ftr'}>`); if (pics) zip.file(`word/_rels/${h.tag}${i + 1}.xml.rels`, rel(pics)); });
    media.forEach((m, i) => zip.file(`word/media/p${i + 1}.${m.ext}`, m.d));
    return { bytes: await zip.generateAsync({ type: 'uint8array' }), warn: [...warn] };
  };
})();

const sleep = ms => new Promise(r => setTimeout(r, ms));
const HOME = 'https://vanban.cantho.gov.vn/qlvbdh_hgi/main';

// ---------- Trang đăng nhập: gõ đủ 5 số thì bấm Đăng nhập giúp ----------
if (location.host === 'login.cantho.gov.vn') {
  const t = bridge(window);
  const go = () => { if (t.state() !== 'login') return setTimeout(go, 500); t.readyCode(); };
  go();
  return;
}

// ---------- Tìm biểu mẫu trong trang và các khung con ----------
function findForm(win = window) {
  try {
    const t = bridge(win);
    if (t.state() === 'form') return t;
    for (let i = 0; i < win.frames.length; i++) { const f = findForm(win.frames[i]); if (f) return f; }
  } catch (e) {} // khung khác địa chỉ: bỏ qua
  return null;
}
// Tìm mục menu "Văn bản đi trung tâm" ở trang chính và các khung con.
function findMenu(win = window) {
  try {
    const t = bridge(win);
    if (t.hasMenu()) return t;
    for (let i = 0; i < win.frames.length; i++) { const f = findMenu(win.frames[i]); if (f) return f; }
  } catch (e) {}
  return null;
}
function menuHints(win = window, out = new Set()) {
  try {
    for (const a of win.document.querySelectorAll('a,button')) { const t = (a.textContent || a.title || '').replace(/\s+/g, ' ').trim(); if (t && t.length < 50 && /tạo văn bản|trung tâm|văn bản đi|soạn|dự thảo/i.test(t.normalize('NFC'))) out.add(t); }
    for (let i = 0; i < win.frames.length; i++) menuHints(win.frames[i], out);
  } catch (e) {}
  return [...out].slice(0, 12);
}
const started = Date.now();
const check = r => { if (r !== 'ok') throw new Error(r || 'Trang không phản hồi'); };

// ---------- Giao diện ----------
const host = document.createElement('div');
const root = host.attachShadow({ mode: 'open' });
root.innerHTML = `<style>*{box-sizing:border-box}[hidden]{display:none!important}
:host{all:initial}
.root{font:1em/1.45 -apple-system,system-ui,sans-serif;color:#1c2733;-webkit-text-size-adjust:none;text-size-adjust:none}
button,input,select,textarea{font:inherit;color:inherit}
button{min-height:2.75em;padding:.4em .9em;border:.07em solid #b9c4d0;border-radius:.6em;background:#fff}
button:disabled{opacity:.45}
.red{background:#c8202f;border-color:#c8202f;color:#fff;font-weight:600}
#fab{position:fixed;right:1em;bottom:calc(1.5em + env(safe-area-inset-bottom));z-index:2147483000;border-radius:2em;padding:.6em 1.2em;box-shadow:0 .2em .8em #0005}
#panel{position:fixed;inset:0;z-index:2147483001;background:#f3f5f8;display:flex;flex-direction:column}
header{display:flex;align-items:center;justify-content:space-between;background:#20426b;color:#fff;padding:calc(.5em + env(safe-area-inset-top)) 1em .5em;font-weight:600}
header button{background:none;border-color:#ffffff66;color:#fff}
#body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:.8em;display:flex;flex-direction:column;gap:.8em}
#body>*{flex:none}
.box{background:#fff;border-radius:.8em;padding:.9em;display:flex;flex-direction:column;gap:.5em}
.row{display:flex;align-items:center;justify-content:space-between;gap:.6em}h2{font-size:1em;margin:0}
.hint{color:#5d6b7a;font-size:.88em;margin:0}
.file{display:flex;align-items:center;background:#eef4fb;border-radius:.5em;padding:.1em .2em .1em .7em;overflow-wrap:anywhere}.file span{flex:1;min-width:0}.file button{border:0;background:none;font-size:1.2em}
label{display:block;font-weight:600}label>textarea,label>select{display:block;width:100%;margin-top:.3em;font-weight:400;padding:.6em;border:.07em solid #b9c4d0;border-radius:.5em;background:#fff}
.check{display:flex;gap:.6em;align-items:center;font-weight:400}.check input{width:1.3em;height:1.3em}
#sigs{display:flex;gap:.5em;overflow-x:auto}#sigs>div{position:relative;flex:none}#sigs img{height:2.6em;max-width:8em;object-fit:contain;display:block}#sigs .del{display:block;min-height:0;border:0;background:none;color:#b01321;font-size:.85em;margin:auto}
#pages{display:flex;flex-direction:column;gap:.8em}
.page{position:relative;background:#fff;box-shadow:0 .1em .4em #0004;width:100%}.page>img{display:block;width:100%;height:100%}.page p{position:absolute;inset:40% 1em auto;text-align:center;color:#5d6b7a}
.sig{position:absolute;outline:.12em dashed #2f74c0;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}.sig img{width:100%;height:100%;display:block;pointer-events:none}
.sig i{position:absolute;right:-1.3em;bottom:-1.3em;width:2.6em;height:2.6em;touch-action:none}.sig i:after{content:"";position:absolute;inset:.7em;border-radius:50%;background:#2f74c0;border:.15em solid #fff}
footer{background:#fff;border-top:.07em solid #d9e0e7;padding:.7em .9em calc(.7em + env(safe-area-inset-bottom))}footer button{width:100%;font-size:1.1em}
#msg{margin:0 0 .5em;white-space:pre-wrap}#msg:empty{display:none}.err{color:#b01321}
#lock{position:fixed;inset:0;z-index:2147483003;display:grid;place-items:center;background:#14263db3;touch-action:none}
.card{background:#fff;border-radius:1em;padding:1.6em;width:min(20em,88%);display:flex;flex-direction:column;align-items:center;gap:.7em;text-align:center;overflow-wrap:anywhere}
.spin{width:2.6em;height:2.6em;border:.3em solid #c9d6e4;border-top-color:#20426b;border-radius:50%;animation:s .8s linear infinite}@keyframes s{to{transform:rotate(1turn)}}
#bar{width:100%;height:.5em;border-radius:.3em;background:#e2e8ef;overflow:hidden}#bar b{display:block;height:100%;width:0;background:#c8202f;transition:width .3s}
#toast{position:fixed;left:1em;right:1em;bottom:calc(5.5em + env(safe-area-inset-bottom));z-index:2147483002;background:#17613a;color:#fff;border-radius:.8em;padding:.9em}
.open{display:block;text-align:center;padding:.8em;background:#fff;border:.07em solid #b9c4d0;border-radius:.6em;color:#1f62ad;text-decoration:none;font-weight:600}
#news{position:fixed;left:.7em;right:.7em;top:calc(.7em + env(safe-area-inset-top));z-index:2147483000;display:flex;gap:.6em;align-items:center;background:#fff7dd;border:.07em solid #e0c56a;border-radius:.8em;padding:.6em .8em;box-shadow:0 .2em .8em #0003}#news span{flex:1}#news button{border:0;background:none;font-size:1.3em}
header small{font-weight:400;opacity:.7;font-size:.8em}

#newsGo{background:#b3261e;color:#fff;text-decoration:none;font-weight:600;border-radius:.6em;padding:.5em .8em;white-space:nowrap}
</style><div class="root">
<div id="news" role="status" hidden><span id="newsText"></span><a id="newsGo" target="_blank" rel="noreferrer">Cập nhật</a><button id="newsClose" aria-label="Đóng thông báo">×</button></div><button id="fab" class="red" hidden></button><div id="toast" role="status" hidden></div>
<div id="panel" hidden><header><span>Trình ký <small>1.4.2</small></span><button id="close">Đóng</button></header><div id="body">
  <div class="box"><div class="row"><h2>1. Tệp ký số</h2><button id="pickMain">Chọn file Word</button></div>
    <p class="hint">Chọn file .docx hoặc .doc, app tự chuyển sang PDF. Cần đúng tuyệt đối thì chọn PDF xuất từ app Word. Không thấy file mới: bấm Duyệt → Tải về.</p><p id="warn" class="err" hidden></p><label class="check" id="plainWrap" hidden><input type="checkbox" id="plain"><span>File có chữ tô màu. Bỏ màu tô trong PDF</span></label><div id="main"></div></div>
  <div class="box"><div class="row"><h2>2. Tệp khác</h2><button id="pickExtra">+ Thêm file</button></div>
    <p class="hint">File Word gốc được thêm sẵn. Bấm + để kèm thêm file.</p><div id="extras"></div></div>
  <div class="box"><label>Trích yếu<textarea id="summary" rows="3"></textarea></label>
    <label class="check" id="typeWrap" hidden><input type="checkbox" id="withType"><span id="typeText"></span></label>
    <label>Loại văn bản<select id="loai"></select></label><label>Người ký<select id="nguoiKy"></select></label><label>Lãnh đạo<select id="lanhDao"></select></label></div>
  <div class="box" id="sigBox" hidden><div class="row"><h2>Chữ ký (nếu cần)</h2><button id="addSig">+ Thêm ảnh</button></div>
    <div id="sigs"></div><p class="hint">Chạm vào chữ ký để chèn, kéo để dời, kéo chấm xanh để phóng to hoặc thu nhỏ.</p><button id="clearSig" hidden>Bỏ chữ ký</button></div>
  <div id="pages"></div>
</div><footer><p id="msg" role="status"></p><button id="go" class="red" disabled>Thiết lập</button></footer></div>
<div id="lock" role="alertdialog" hidden><div class="card"><div class="spin"></div><strong id="lockTitle"></strong><span id="lockText"></span><div id="bar"><b></b></div><span class="hint">Vui lòng chờ, đừng chuyển sang app khác</span></div></div>
<input type="file" id="inMain" hidden><input type="file" id="inExtra" multiple hidden><input type="file" id="inSig" accept="image/*" hidden></div>`;
const $ = id => root.getElementById(id);
const FIELDS = ['loai', 'nguoiKy', 'lanhDao'];
const MAX = 130 * 1024 * 1024;
let main = null, extras = [], info = { type: '', summary: '' }, sig = null, done = false, busy = false, sizes = [], urls = [], saved = [], ready = false, since = 0, listKey = '';

// Trang web không dành cho điện thoại hay bị thu nhỏ: phóng chữ cho vừa tay.
function scale() { root.querySelector('.root').style.fontSize = 16 * (screen.width < 700 ? Math.max(1, innerWidth / screen.width) : 1) + 'px'; }
addEventListener('resize', scale);

const say = (t, err) => { $('msg').textContent = t || ''; $('msg').className = err ? 'err' : ''; };
function lock(title, text, pct) {
  $('lock').hidden = !title; if (!title) return;
  $('lockTitle').textContent = title; $('lockText').textContent = text || ''; $('bar').hidden = pct == null; $('bar').firstChild.style.width = (pct || 0) + '%';
}
function toast(t) { $('toast').textContent = t || ''; $('toast').hidden = !t; }
function refresh() { $('go').disabled = busy || done || !main || !ready || !$('summary').value.trim() || FIELDS.some(k => !$(k).value); }
function chip(name, remove) {
  const d = document.createElement('div'), s = document.createElement('span'), b = document.createElement('button');
  d.className = 'file'; s.textContent = name; b.textContent = '×'; b.setAttribute('aria-label', 'Bỏ ' + name); b.onclick = remove; d.append(s, b); return d;
}
function showFiles() {
  $('main').replaceChildren(...(main ? [chip(main.name + (main.from ? ` (tự chuyển từ file ${main.from} đã chọn)` : ''), () => { main = null; $('warn').hidden = $('plainWrap').hidden = true; extras = extras.filter(x => !x.auto); sig = null; $('pages').replaceChildren(); $('sigBox').hidden = true; showFiles(); })] : []));
  $('extras').replaceChildren(...extras.map(f => chip(f.name, () => { extras = extras.filter(x => x !== f); showFiles(); })));
  refresh();
}
const typeName = () => info.type ? info.type[0] + info.type.slice(1).toLowerCase() : '';
function guessType() { const o = info.type && [...$('loai').options].find(x => x.text.toLowerCase() === info.type.toLowerCase()); if (o) $('loai').value = o.value; }

// Trang nạp danh sách dần dần: khi có thêm lựa chọn thì cập nhật, giữ nguyên ô người dùng đã chọn.
const touchedBy = new Set(), keyOf = f => JSON.stringify(FIELDS.map(k => f[k] && [f[k].selected, f[k].options.map(o => o.value)]));
function loadForm(form) {
  const f = JSON.parse(form.readForm());
  if (f.missing.length) { const slow = Date.now() - since > 15000; return say(slow ? 'Không nhận ra ô: ' + f.missing.join(', ') : 'Đang lấy danh sách từ trang…', slow); }
  if (/^(Không nhận ra ô|Đang lấy danh sách|Biểu mẫu trên trang)/.test($('msg').textContent)) say('');
  listKey = keyOf(f);
  for (const k of FIELDS) {
    const mine = touchedBy.has(k) && f[k].options.some(o => o.value === $(k).value) ? $(k).value : null;
    $(k).replaceChildren(new Option('Chọn…', ''), ...f[k].options.map(o => new Option(o.text, o.value)));
    $(k).value = f[k].options.some(o => o.value === f[k].selected) ? f[k].selected : '';
    if (mine) $(k).value = mine;
  }
  if (!touchedBy.has('loai')) guessType(); ready = true; refresh();
}

// ---------- Nút nổi ----------
async function openPanel() {
  const form = findForm(); if (!form) return;
  since = Date.now(); toast(''); needLibs().catch(() => {}); $('panel').hidden = false; $('fab').hidden = true; scale();
  if (!ready) { await sleep(600); loadForm(findForm() || form); }
}
const store = { get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} } };
const restart = () => { store.set('tkAuto', '1'); store.set('tkTry', null); location.href = HOME; };
// Mở biểu mẫu: chờ trang tải xong mới bấm, bấm không ăn thì bấm lại, vẫn không được thì tải lại trang một lần.
let opening = false;
async function until(sec, test) { for (const end = Date.now() + sec * 1000; Date.now() < end;) { const r = test(); if (r) return r; await sleep(200); } return null; }
async function openDoc(waitFirst) {
  if (opening || busy || done) return;
  opening = true; toast(''); lock('Đang mở biểu mẫu', 'Chờ trang tải xong…');
  let form = findForm();
  try {
    if (!form && waitFirst) form = await until(8, findForm); // trang vừa chuyển sau cú bấm trước
    if (!form) await until(12, () => document.readyState === 'complete' || findForm());
    for (let n = 0; n < 3 && !(form = form || findForm()); n++) {
      if (!await until(12, () => findForm() || findMenu())) break;
      await sleep(n ? 800 : 300); if ((form = findForm())) break;
      // Theo dõi trang có phản ứng không, để không mở trùng hai biểu mẫu.
      let added = 0; const seen = new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(x => { if (x.nodeType === 1 && x !== host) added += 1 + x.getElementsByTagName('*').length; })));
      seen.observe(document.documentElement, { childList: true, subtree: true });
      lock('Đang mở biểu mẫu', n ? 'Trang chưa phản hồi, đang thử lại…' : 'Vui lòng chờ…');
      store.set('tkAuto', '2'); findMenu()?.openForm();
      form = await until(5, () => findForm() || (added > 3 && 'chờ')); seen.disconnect();
      if (form === 'chờ') { lock('Đang mở biểu mẫu', 'Mạng hơi chậm, biểu mẫu đang tải…'); form = await until(30, findForm); if (!form) break; }
    }
  } catch (e) {}
  opening = false;
  if (form) { store.set('tkAuto', null); store.set('tkTry', null); lock(); return openPanel(); }
  if (!store.get('tkTry')) { store.set('tkTry', '1'); store.set('tkAuto', '1'); lock('Đang mở biểu mẫu', 'Đang tải lại trang…'); if (location.href.split(/[?#]/)[0] === HOME) location.reload(); else location.href = HOME; return; }
  store.set('tkTry', null); store.set('tkAuto', null); lock();
  toast(findMenu() ? 'Chưa mở được biểu mẫu. Kiểm tra mạng rồi bấm lại nút đỏ.' : `Trang chưa có mục “Văn bản đi trung tâm”, nên chưa mở được biểu mẫu. Tải lại trang hoặc đăng nhập lại rồi thử lần nữa. Mục gần giống đang có: ${menuHints().join('; ') || 'không có'}. (bản ${VERSION})`); setTimeout(() => toast(''), findMenu() ? 8000 : 40000);
}
$('fab').onclick = () => {
  if (done) { if (confirm('Mở biểu mẫu mới? Văn bản đang mở nếu chưa bấm Trình ký sẽ bị bỏ.')) restart(); return; }
  store.set('tkTry', null); openDoc();
};
$('close').onclick = () => { $('panel').hidden = true; };
setInterval(() => {
  mount();
  if (busy || opening) return;
  const form = findForm(), menu = !form && findMenu(), open = !$('panel').hidden;
  if (!form && ready && !done) { ready = false; refresh(); if (open) say('Biểu mẫu trên trang đã đóng. Bấm Đóng rồi mở lại.', true); }
  if (form && open && !ready && !done) loadForm(form); // danh sách chưa tải kịp: thử lại
  if (form && open && ready && !done) { try { if (keyOf(JSON.parse(form.readForm())) !== listKey) loadForm(form); } catch (e) {} }
  $('fab').hidden = open; // luôn hiện, dù menu chưa tải xong
  $('fab').textContent = done ? 'Làm văn bản khác' : form ? 'Thiết lập' : 'Tạo văn bản trình ký';
  const auto = !done && !open && (form || menu || Date.now() - started > 4000) && store.get('tkAuto');
  if (auto) openDoc(auto === '2');
}, 700);

// ---------- Chọn file ----------
$('pickMain').onclick = () => $('inMain').click();
$('pickExtra').onclick = () => $('inExtra').click();
$('addSig').onclick = () => $('inSig').click();
$('inMain').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  say('');
  // Nhận loại theo nội dung, vì file tải từ app khác có khi sai hoặc thiếu đuôi.
  const head = new Uint8Array(await f.slice(0, 1024).arrayBuffer()), sig4 = [...head.slice(0, 4)].map(x => x.toString(16).padStart(2, '0')).join('');
  const isPdf = String.fromCharCode(...head).includes('%PDF-'), word = !isPdf && /^(504b0304|d0cf11e0)$/.test(sig4);
  const old = sig4 === 'd0cf11e0'; // .doc đời cũ
  if (!word && !isPdf) return say('File này không phải Word hoặc PDF.', true);
  if (f.size > MAX) return say('File lớn hơn 130MB.', true);
  lock(word ? 'Đang chuyển sang PDF' : 'Đang mở PDF', f.name); await sleep(50);
  try {
    await needLibs();
    const raw = new Uint8Array(await f.arrayBuffer()), conv = old ? await docToDocx(raw) : null, src = conv ? conv.bytes : raw, made = word ? await wordToPdf(src, false) : null, bytes = made ? made.bytes : raw;
    if (conv) made.warn = [...new Set(['file .doc đời cũ, bố cục có thể lệch nhiều hơn .docx', ...conv.warn, ...made.warn])];
    await preview(bytes);
    $('plain').checked = false; $('plainWrap').hidden = !made?.marked;
    main = { sign: made?.sign, raw: word ? src : null, name: f.name.replace(/\.(docx?|pdf|zip)$/i, '') + '.pdf', from: word ? f.name : '', bytes };
    $('warn').hidden = !made?.warn.length; $('warn').textContent = made?.warn.length ? 'Cần xem kỹ PDF bên dưới: ' + made.warn.join('; ') + '.' : '';
    extras = extras.filter(x => !x.auto);
    if (word) { const g = new File([raw], f.name.replace(/\.(docx?|zip)$/i, '') + (old ? '.doc' : '.docx'), { type: old ? 'application/msword' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }); g.auto = true; extras.unshift(g); await readSummary(g, src); }
    sig = null; $('clearSig').hidden = true; $('sigBox').hidden = false; showFiles();
  } catch (x) { say('Không mở được file: ' + (/encrypt/i.test(x.message) ? 'file có đặt mật khẩu' : x.message), true); }
  lock();
};
$('plain').onchange = async () => {
  if (!main?.raw || busy) return;
  const box = $('plain');
  lock('Đang chuyển lại PDF', main.from); await sleep(50);
  try {
    const made = await wordToPdf(main.raw, box.checked); await preview(made.bytes); main.bytes = made.bytes;
    if (sig) { const pg = root.querySelector(`.page[data-page="${sig.page}"]`); if (pg) pg.append(sig.el); else { sig = null; $('clearSig').hidden = true; } }
  } catch (x) { box.checked = !box.checked; say('Không chuyển lại được: ' + x.message, true); }
  lock();
};
$('inExtra').onchange = async e => {
  const list = [...e.target.files]; e.target.value = ''; say('');
  for (const f of list) {
    if (f.size > MAX || !f.size) { say(f.name + (f.size ? ' lớn hơn 130MB.' : ' là file trống.'), true); continue; }
    if (!extras.some(x => x.name === f.name && x.size === f.size)) extras.push(f);
  }
  showFiles();
  const d = extras.find(f => /\.docx?$/i.test(f.name));
  if (d && !$('summary').value.trim()) await readSummary(d);
};
async function readSummary(d, bytes) {
    try {
      if (!bytes) { bytes = new Uint8Array(await d.arrayBuffer()); if (bytes[0] === 0xD0) await needLibs(); if (bytes[0] === 0xD0) bytes = (await docToDocx(bytes)).bytes; }
      await needLibs(); info = await docxInfo(bytes);
      $('summary').value = info.summary; $('withType').checked = false;
      $('typeWrap').hidden = !info.type || info.type === 'CÔNG VĂN'; $('typeText').textContent = `Kèm chữ “${typeName()}” ở đầu`;
      guessType(); if (!info.summary) say('Không tìm thấy trích yếu trong file, bạn tự nhập nhé.');
    } catch (x) { say('Không đọc được trích yếu, bạn tự nhập nhé.'); }
    refresh();
}
$('summary').oninput = refresh; FIELDS.forEach(k => { $(k).onchange = () => { touchedBy.add(k); refresh(); }; });
$('withType').onchange = e => {
  const p = typeName() + ' ', t = $('summary');
  if (e.target.checked && !t.value.startsWith(p)) t.value = p + t.value;
  if (!e.target.checked && t.value.startsWith(p)) t.value = t.value.slice(p.length);
};

// ---------- Xem trước: Safari vẽ thẳng PDF, không dàn lại trang ----------
async function preview(bytes) {
  const { PDFDocument } = libs().PDF, src = await PDFDocument.load(bytes), els = [], next = [];
  for (let i = 0; i < src.getPageCount(); i++) {
    const one = await PDFDocument.create(), [p] = await one.copyPages(src, [i]); one.addPage(p);
    const b = p.getCropBox(), turned = p.getRotation().angle % 180 !== 0, w = turned ? b.height : b.width, h = turned ? b.width : b.height;
    const url = URL.createObjectURL(new Blob([await one.save()], { type: 'application/pdf' })); next.push(url);
    const d = document.createElement('div'), img = new Image(); d.className = 'page'; d.dataset.page = i; d.style.aspectRatio = `${w} / ${h}`;
    img.alt = 'Trang ' + (i + 1); img.draggable = false;
    img.onerror = () => { const t = document.createElement('p'); t.textContent = `Trang ${i + 1}: không xem trước được ở đây, tệp vẫn giữ nguyên.`; img.replaceWith(t); };
    img.src = url; d.append(img); els.push(d);
  }
  urls.forEach(u => URL.revokeObjectURL(u)); urls = next;
  const full = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), a = document.createElement('a'); next.push(full);
  a.href = full; a.target = '_blank'; a.className = 'open'; a.textContent = 'Mở PDF để xem rõ';
  $('pages').replaceChildren(a, ...els);
}

// ---------- Chữ ký (lưu trong app Userscripts, không lưu trên trang web) ----------
const loadImg = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Không đọc được ảnh')); i.src = url; });
async function showSigs() {
  $('sigs').replaceChildren(...saved.map(url => {
    const d = document.createElement('div'), b = document.createElement('button'), x = document.createElement('button'), i = new Image();
    i.src = url; i.alt = 'Chèn chữ ký này'; b.append(i); b.onclick = () => insert(url); x.className = 'del'; x.textContent = 'Xoá';
    x.onclick = async () => { if (!confirm('Xoá chữ ký này khỏi máy?')) return; saved = saved.filter(u => u !== url); await GM.setValue('chuky', saved); showSigs(); };
    d.append(b, x); return d;
  }));
}
GM.getValue('chuky', []).then(v => { saved = Array.isArray(v) ? v : []; showSigs(); }).catch(() => {});
$('inSig').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const url = URL.createObjectURL(f);
  try {
    const img = await loadImg(url), k = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, img.width * k); c.height = Math.max(1, img.height * k);
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let i = 0; i < p.length; i += 4) { // bỏ nền giấy trắng, giữ mực
      p[i + 3] *= Math.max(0, Math.min(1, (200 - Math.min(p[i], p[i + 1], p[i + 2])) / 60));
      if (p[i + 3] > 40) { const x = i / 4 % c.width, y = i / 4 / c.width | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    if (x1 < 0) throw new Error('Không thấy nét chữ ký trong ảnh');
    g.putImageData(d, 0, 0);
    const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(c, -x0, -y0);
    saved = [...saved, o.toDataURL('image/png')]; showSigs(); await GM.setValue('chuky', saved);
  } catch (x) { say(x.message, true); }
  URL.revokeObjectURL(url);
};
async function insert(url) {
  const pages = [...root.querySelectorAll('.page')]; if (!pages.length || busy) return;
  const old = sig, at = !old && main.sign, page = old ? old.el.parentNode : (at && pages[at.page]) || pages.at(-1); old?.el.remove();
  const img = await loadImg(url), w0 = .3; let w = w0, h = w0 * page.clientWidth * img.height / img.width / page.clientHeight;
  if (h > .3) { w *= .3 / h; h = .3; }
  const el = document.createElement('div'); el.className = 'sig'; el.append(img, document.createElement('i'));
  sig = { page: +page.dataset.page, x: Math.min(.6, 1 - w), y: Math.min(at ? at.y : .5, 1 - h), w, h, url, el }; page.append(el); place(); el.onpointerdown = drag;
  $('clearSig').hidden = false; el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
$('clearSig').onclick = () => { sig?.el.remove(); sig = null; $('clearSig').hidden = true; };
const place = () => { const p = n => n * 100 + '%'; Object.assign(sig.el.style, { left: p(sig.x), top: p(sig.y), width: p(sig.w), height: p(sig.h) }); };
function drag(e) {
  if (busy) return; e.preventDefault();
  const s = sig, el = s.el, resize = e.target.tagName === 'I', from = { ...s }, pages = [...root.querySelectorAll('.page')];
  const r0 = el.getBoundingClientRect(), dx = e.clientX - r0.left, dy = e.clientY - r0.top;
  const move = m => {
    if (m.pointerId !== e.pointerId) return;
    if (resize) {
      const p = el.parentNode.getBoundingClientRect();
      const k = Math.min(Math.max(.04 / from.w, 1 + (m.clientX - e.clientX) / p.width / from.w), (1 - from.x) / from.w, (1 - from.y) / from.h);
      s.w = from.w * k; s.h = from.h * k;
    } else {
      const t = pages.find(q => { const r = q.getBoundingClientRect(); return m.clientY >= r.top && m.clientY <= r.bottom; });
      if (t && t !== el.parentNode) { const o = el.parentNode; s.w *= o.clientWidth / t.clientWidth; s.h *= o.clientHeight / t.clientHeight; t.append(el); s.page = +t.dataset.page; } // trang đứng và trang ngang khác khổ: giữ nguyên kích thước chữ ký
      const p = el.parentNode.getBoundingClientRect();
      s.x = Math.min(1 - s.w, Math.max(0, (m.clientX - dx - p.left) / p.width)); s.y = Math.min(1 - s.h, Math.max(0, (m.clientY - dy - p.top) / p.height));
    }
    place();
  };
  const end = m => { if (m.pointerId !== e.pointerId) return; removeEventListener('pointermove', move, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true); };
  addEventListener('pointermove', move, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
}
async function finalPdf() {
  if (!sig) return main.bytes; // không chèn gì thì gửi đúng file gốc
  const { PDFDocument, degrees } = libs().PDF;
  const pdf = await PDFDocument.load(main.bytes), png = await pdf.embedPng(sig.url), page = pdf.getPages()[sig.page];
  const b = page.getCropBox(), rot = ((page.getRotation().angle % 360) + 360) % 360, turned = rot % 180 !== 0;
  const W = turned ? b.height : b.width, H = turned ? b.width : b.height, w = sig.w * W, h = sig.h * H, x = sig.x * W, y = H - sig.y * H - h;
  const at = { 0: [x, y], 90: [b.width - y, x], 180: [b.width - x, b.height - y], 270: [y, b.height - x] }[rot];
  page.drawImage(png, { x: b.x + at[0], y: b.y + at[1], width: w, height: h, rotate: degrees(rot) });
  return pdf.save();
}

// ---------- Thiết lập: điền và tải tệp; người dùng tự bấm Trình ký ----------
const cleanName = name => {
  const m = name.match(/\.[a-z0-9]+$/i), ext = m ? m[0].toLowerCase() : '';
  const s = name.slice(0, name.length - ext.length).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  return (s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'tep') + ext;
};
const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
$('go').onclick = async () => {
  if (busy || done) return;
  busy = true; say(''); refresh();
  const total = extras.length + 3, step = (t, n) => lock('Đang thiết lập', t, 100 * n / total);
  let touched = false;
  try {
    step('Kiểm tra các file', 0);
    const data = { trichYeu: $('summary').value.trim().replace(/\s+/g, ' ') }; FIELDS.forEach(k => { data[k] = $(k).value; });
    await needLibs(); const pdf = await finalPdf(), name = cleanName(main.name), used = new Set([name]), files = [];
    for (const f of extras) {
      let n = cleanName(f.name); const e = (n.match(/\.[a-z0-9]+$/) || [''])[0], b = n.slice(0, n.length - e.length);
      for (let i = 2; used.has(n); i++) n = `${b}_${i}${e}`;
      used.add(n); files.push({ n, f, bytes: new Uint8Array(await f.arrayBuffer()) });
    }
    const form = findForm(); if (!form) throw new Error('Biểu mẫu trên trang đã đóng');
    step('Điền trích yếu và thông tin', 1); touched = true;
    check(await form.fill(data));
    step('Tải PDF vào Tệp ký số', 1);
    check(await form.attach('tệp ký số', name, b64(pdf), 'application/pdf'));
    for (const [i, x] of files.entries()) {
      step(`Tải tệp khác ${i + 1}/${files.length}: ${x.f.name}`, 2 + i);
      check(await form.attach('tệp khác', x.n, b64(x.bytes), x.f.type || 'application/octet-stream'));
    }
    step('Kiểm tra lại thông tin đã điền', total - 1);
    check(form.verify(data));
    done = true; $('panel').hidden = true;
    toast('Đã thiết lập xong. Kiểm tra lại rồi bấm Trình ký trên trang.'); setTimeout(() => toast(''), 8000);
  } catch (e) {
    say('Chưa thiết lập xong: ' + e.message + (touched ? '\nBiểu mẫu có thể đã nhận một phần tệp. Hãy mở biểu mẫu mới để làm lại, tránh trùng tệp.' : ''), true);
    if (touched) { done = true; $('go').textContent = 'Mở biểu mẫu mới'; $('go').onclick = restart; }
  }
  busy = false; lock(); refresh(); if ($('go').onclick === restart) $('go').disabled = false;
};
// Gắn nút vào trang, và gắn lại mỗi khi trang tự vẽ lại hoặc quay về từ bộ nhớ đệm.
function mount() { if (!host.isConnected && document.documentElement) { document.documentElement.append(host); scale(); } }
mount(); const early = setInterval(() => { mount(); if (host.isConnected && document.body) { clearInterval(early); if (document.body && !busy && !opening && $('panel').hidden) { $('fab').textContent ||= 'Tạo văn bản trình ký'; $('fab').hidden = false; } } }, 100);
for (const ev of ['pageshow', 'DOMContentLoaded', 'load']) addEventListener(ev, mount);

// ---------- Báo có bản mới (chỉ tải số phiên bản, không gửi gì đi; cập nhật do người dùng bấm trong Userscripts) ----------
const VERSION = '1.4.2', META = 'https://raw.githubusercontent.com/anhnguyen7421/trinhky-iphone/main/trinhky.meta.js';
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
let asked = 0, hushed = '';
async function checkNews() {
  if (Date.now() - asked < 6e5 || document.hidden) return; asked = Date.now();
  const url = META + '?t=' + Math.floor(Date.now() / 3e5);
  let t = ''; try { const r = await fetch(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }); if (r.ok) t = await r.text(); } catch (e) {}
  if (!/@version/.test(t) && typeof GM.xmlHttpRequest === 'function') t = await new Promise(ok => { try { GM.xmlHttpRequest({ method: 'GET', url, onload: r => ok(String(r.responseText || '')), onerror: () => ok(''), ontimeout: () => ok('') }); } catch (e) { ok(''); } });
  const v = (/@version\s+(\d+(?:\.\d+)*)/.exec(t) || [])[1]; if (!v) { asked = Date.now() - 54e4; return; } // mạng lỗi: một phút sau hỏi lại
  if (!newer(v, VERSION) || v === hushed) return;
  $('news').hidden = false; $('news').dataset.v = v; $('newsText').textContent = `Có bản mới ${v} (đang dùng ${VERSION}). Bấm Cập nhật, rồi bấm biểu tượng cạnh thanh địa chỉ → Userscripts → cài, quay lại đây và tải lại trang.`;
  $('newsGo').href = META.replace('.meta.js', '.user.js') + '?v=' + v;
}
checkNews(); setInterval(checkNews, 6e4); document.addEventListener('visibilitychange', checkNews); addEventListener('pageshow', checkNews);
$('newsClose').onclick = () => { $('news').hidden = true; hushed = $('news').dataset.v; };
// Tải sẵn phần chuyển PDF lúc trang rảnh, để khi chọn file là chạy ngay.
setTimeout(() => needLibs().catch(() => {}), 2500);

} catch (e) {
  // Hỏng lúc khởi động thì nói ra, không im lặng mất nút.
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:8px;right:8px;bottom:90px;z-index:2147483000;background:#b3261e;color:#fff;padding:12px;border-radius:10px;font:16px sans-serif';
  d.textContent = 'Trình ký không khởi động được: ' + e; (document.body || document.documentElement).append(d);
}
})();
