'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const money = n => '₹' + (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const round = n => Math.round(n * 100) / 100;
const day = d => new Date(d).toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
const CATS = ['Laptop', 'Phone', 'Appliance', 'Accessory', 'Other'];
const PAGES = ['Dashboard', 'Products', 'New sale', 'Sales', 'Stock history', 'Sales report'];
// Printed on invoices. Type your details between the quotes.
const SHOP = { address: '', phone: '', gstin: '' };
const blank = () => ({ products: [], sales: [], moves: [] });

let data = blank(), page = 'Dashboard', cart = [];

/* ---------- Database (Supabase) ---------- */
// The publishable key is safe to keep here: only approved logins can read or change data.
const sb = supabase.createClient('https://nijwrmwkitiyvqkmpnvr.supabase.co', 'sb_publishable_Qu_LZXDB49vi4TNFNwTiPg_IkQN0hJg');
const must = ({ data, error }) => { if (error) throw Error(error.message); return data; };

async function fetchAll(name, order) {
  let rows = [];
  for (let from = 0; ; from += 1000) {
    const part = must(await sb.from(name).select('*').order(order).order('id').range(from, from + 999));
    rows = rows.concat(part);
    if (part.length < 1000) return rows;
  }
}
async function load() {
  const [products, sales, moves] = await Promise.all([fetchAll('products', 'name'), fetchAll('sales', 'date'), fetchAll('moves', 'date')]);
  data = { products, sales, moves };
}
async function save(work, message) {
  try {
    const result = await work();
    must(result);
    await load();
    toast(message);
    return result.data ?? true;
  } catch (e) { alert('Problem: ' + e.message); return false; }
}

/* ---------- Helpers ---------- */
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.className = 'show';
  clearTimeout(t.timer);
  t.timer = setTimeout(() => t.className = '', 2500);
}
const table = (heads, rows) => `<div class="scroll"><table><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr>${rows.join('') || `<tr><td colspan="${heads.length}">Nothing here yet.</td></tr>`}</table></div>`;
const field = (label, name, value = '', type = 'text', extra = '') =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const btn = (act, id, text, cls = 'alt') => `<button type="button" class="${cls}" data-act="${act}" data-id="${id ?? ''}">${text}</button>`;
const isLow = p => p.qty <= p.reorder;
const find = (d, id) => d.products.find(p => p.id === id);

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function csv(name, rows) {
  const cell = v => {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s; // stops Excel running it as a formula
    return `"${s.replace(/"/g, '""')}"`;
  };
  download(name, '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
}

/* ---------- Pages ---------- */
// Line chart with a shaded area. rows = [[label, value], ...]
let chartTab = 'Sales';
const short = n => {
  const a = Math.abs(n), [d, u] = a >= 1e7 ? [1e7, 'Cr'] : a >= 1e5 ? [1e5, 'L'] : a >= 1e3 ? [1e3, 'K'] : [1, ''];
  return (n < 0 ? '−' : '') + +(a / d).toFixed(1) + u;
};
function areaChart(rows, unit, color) {
  const values = rows.map(r => r[1]), min = Math.min(0, ...values), max = Math.max(0, ...values) || (min ? 0 : 1);
  const x = i => 60 + i * 640 / (rows.length - 1), y = v => 30 + (max - v) / (max - min) * 220;
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const grid = [0, .25, .5, .75, 1].map(f => min + f * (max - min)).filter(v => unit || Number.isInteger(v));
  return `<div style="overflow-x:auto"><svg viewBox="0 0 720 285" style="width:100%;min-width:560px;font-size:12px" role="img" aria-label="${chartTab} by month">
    ${grid.map(v => `<line x1="60" x2="700" y1="${y(v)}" y2="${y(v)}" stroke="#d5dde7"/><text x="50" y="${y(v) + 4}" text-anchor="end">${unit}${short(v)}</text>`).join('')}
    <polygon points="60,${y(0)} ${points} 700,${y(0)}" fill="${color}" opacity=".22"/>
    <polyline points="${points}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>
    ${rows.map(([label, v], i) => `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${color}"><title>${label}: ${unit}${v.toLocaleString('en-IN')}</title></circle>
      ${v ? `<text x="${x(i)}" y="${y(v) - 10}" text-anchor="middle" font-weight="700">${unit}${short(v)}</text>` : ''}
      <text x="${x(i)}" y="275" text-anchor="middle">${label}</text>`).join('')}
  </svg></div>`;
}
// Horizontal bars, best first
function bars(title, totals) {
  const rows = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const max = rows[0]?.[1] || 1;
  return `<div class="panel"><h3>${title}</h3>${rows.map(([label, v]) =>
    `<div style="margin-bottom:8px">${esc(label)} <b style="float:right">${money(v)}</b>
      <div style="height:12px;width:${v / max * 100}%;background:var(--amber);border-radius:3px;clear:both"></div></div>`).join('') || 'No sales yet.'}</div>`;
}

const views = {
  'Sales report'() {
    const now = new Date();
    const months = [...Array(12)].map((_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1));
    const live = data.sales.filter(s => !s.cancelled);
    const rows = months.map(m => {
      const list = live.filter(s => day(s.date).slice(0, 7) === day(m).slice(0, 7));
      return { label: m.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }), list,
        total: round(list.reduce((t, s) => t + s.total, 0)), profit: round(list.reduce((t, s) => t + s.profit, 0)) };
    });
    const byCategory = {}, byProduct = {};
    rows.forEach(r => r.list.forEach(s => s.items.forEach(i => {
      const category = find(data, i.id)?.category || 'Deleted products';
      byCategory[category] = (byCategory[category] || 0) + i.qty * i.price;
      byProduct[i.name] = (byProduct[i.name] || 0) + i.qty * i.price;
    })));
    const tabs = { Sales: ['total', '₹', '#1757c2', 'Monthly sales, with GST'], Profit: ['profit', '₹', '#18794e', 'Monthly profit'], Bills: ['count', '', '#b97800', 'Bills per month'] };
    rows.forEach(r => r.count = r.list.length);
    const [key, unit, color, heading] = tabs[chartTab];
    return `<div class="panel"><div class="bar">${Object.keys(tabs).map(t => btn('tab', t, t, t === chartTab ? '' : 'alt')).join('')}</div>
      <h3>${heading}</h3>${areaChart(rows.map(r => [r.label, r[key]]), unit, color)}
      ${live.length ? '' : '<p>No sales yet. The line will rise after your first bill.</p>'}</div>`
      + bars('Sales by category, last 12 months (before GST and discount)', byCategory)
      + bars('Top products, last 12 months (before GST and discount)', byProduct);
  },
  Dashboard() {
    const live = data.sales.filter(s => !s.cancelled);
    const today = live.filter(s => day(s.date) === day(Date.now()));
    const month = live.filter(s => day(s.date).slice(0, 7) === day(Date.now()).slice(0, 7));
    const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
    const stats = [
      ['Today’s sales', money(sum(today, s => s.total))],
      ['This month’s sales', money(sum(month, s => s.total))],
      ['This month’s profit', money(sum(month, s => s.profit))],
      ['Stock value (at cost)', money(sum(data.products, p => p.qty * p.cost))],
      ['Units in stock', sum(data.products, p => p.qty)],
      ['Low stock items', data.products.filter(isLow).length]
    ];
    return `<div class="stats">${stats.map(([l, v]) => `<div class="stat">${l}<b>${v}</b></div>`).join('')}</div>
      <div class="bar">${btn('backup', '', 'Download backup')} ${btn('logout', '', 'Sign out')}</div>
      <h3>Reorder soon</h3>${table(['Product', 'Category', 'In stock', 'Supplier'],
        data.products.filter(isLow).map(p => `<tr><td>${esc(p.name)}</td><td>${p.category}</td><td class="low">${p.qty}</td><td>${esc(p.supplier)}</td></tr>`))}`;
  },
  Products() {
    return `<div class="bar">
        <input id="q" placeholder="Search name, brand, SKU, supplier">
        <select id="cat"><option value="">All categories</option>${CATS.map(c => `<option>${c}</option>`).join('')}</select>
        <select id="sort"><option value="name">Sort by name</option><option value="qty">Lowest stock first</option><option value="price">Lowest price first</option></select>
        ${btn('edit', '', 'Add product', '')} ${btn('csvProducts', '', 'Export CSV')}
      </div><div id="list"></div>`;
  },
  'New sale'() {
    const options = data.products.filter(p => p.qty > 0).map(p => `<option value="${p.id}">${esc(p.name)} (${p.qty} left, ${money(p.price)})</option>`).join('');
    const rows = cart.map((c, i) => `<tr><td>${esc(c.name)}</td>
      <td><input type="number" min="1" step="1" value="${c.qty}" data-i="${i}" data-k="qty"></td>
      <td><input type="number" min="0" step="0.01" value="${c.price}" data-i="${i}" data-k="price"></td>
      <td><input value="${esc(c.serial)}" data-i="${i}" data-k="serial" placeholder="Serial / IMEI"></td>
      <td>${btn('drop', i, 'Remove', 'bad')}</td></tr>`);
    return `<div class="bar"><select id="pick"><option value="">Choose a product to add</option>${options}</select></div>
      ${table(['Product', 'Qty', 'Price before GST', 'Serial / IMEI', ''], rows)}
      <form id="saleForm" class="panel"><div class="grid">
        ${field('Customer name', 'customer')} ${field('Customer phone', 'phone', '', 'tel')}
        ${field('Discount before GST (₹)', 'discount', 0, 'number', 'min="0" step="0.01"')}
        <label>Payment<select name="payment"><option>Cash</option><option>UPI</option><option>Card</option><option>Bank transfer</option></select></label>
      </div><h3 id="total"></h3><button>Complete sale</button></form>`;
  },
  Sales() {
    return `<div class="bar"><input id="q" placeholder="Search invoice, customer, phone, serial">${btn('csvSales', '', 'Export CSV')}</div><div id="list"></div>`;
  },
  'Stock history'() {
    return table(['Date', 'Product', 'Change', 'Reason'], data.moves.slice().reverse().map(m =>
      `<tr><td>${new Date(m.date).toLocaleString('en-IN')}</td><td>${esc(m.name)}</td><td>${m.change > 0 ? '+' : ''}${m.change}</td><td>${esc(m.reason)}</td></tr>`));
  }
};

function renderList() {
  const q = ($('#q')?.value || '').toLowerCase();
  if (page === 'Products') {
    const cat = $('#cat').value, key = $('#sort').value;
    const items = data.products
      .filter(p => (!cat || p.category === cat) && `${p.name} ${p.brand} ${p.sku} ${p.supplier}`.toLowerCase().includes(q))
      .sort((a, b) => key === 'name' ? a.name.localeCompare(b.name) : a[key] - b[key]);
    $('#list').innerHTML = table(['SKU', 'Product', 'Brand', 'Category', 'Cost', 'Price', 'GST', 'Stock', 'Warranty', ''], items.map(p =>
      `<tr><td>${esc(p.sku)}</td><td>${esc(p.name)}</td><td>${esc(p.brand)}</td><td>${p.category}</td><td>${money(p.cost)}</td><td>${money(p.price)}</td><td>${p.gst}%</td>
      <td class="${isLow(p) ? 'low' : ''}">${p.qty}</td><td>${p.warranty} mo</td>
      <td>${btn('stock', p.id, 'Stock +/−')} ${btn('edit', p.id, 'Edit')} ${btn('remove', p.id, 'Delete', 'bad')}</td></tr>`));
  }
  if (page === 'Sales') {
    const items = data.sales.filter(s => `${s.no} ${s.customer} ${s.phone} ${s.items.map(i => i.serial).join(' ')}`.toLowerCase().includes(q)).reverse();
    $('#list').innerHTML = table(['Invoice', 'Date', 'Customer', 'Total', 'Payment', ''], items.map(s =>
      `<tr><td>${s.no}</td><td>${day(s.date)}</td><td>${esc(s.customer || 'Walk-in')}</td><td>${money(s.total)}</td><td>${s.cancelled ? '<span class="low">Cancelled</span>' : s.payment}</td>
      <td>${btn('invoice', s.id, 'Invoice')} ${s.cancelled ? '' : btn('cancel', s.id, 'Cancel sale', 'bad')}</td></tr>`));
  }
}

function render() {
  $('#nav').innerHTML = PAGES.map(p => `<button data-page="${p}" class="${p === page ? 'on' : ''}">${p}</button>`).join('');
  $('#view').innerHTML = `<h2>${page}</h2>` + views[page]();
  renderList();
  if (page === 'New sale') showTotal();
}

/* ---------- Sale maths ---------- */
function totals(discount) {
  const sub = cart.reduce((t, c) => t + c.qty * c.price, 0);
  const off = Math.min(Math.max(+discount || 0, 0), sub);
  const factor = sub ? 1 - off / sub : 0; // spread the discount across items
  const gst = round(cart.reduce((t, c) => t + c.qty * c.price * factor * c.gst / 100, 0));
  const cost = cart.reduce((t, c) => t + c.qty * c.cost, 0);
  return { sub: round(sub), discount: off, gst, total: round(sub - off + gst), profit: round(sub - off - cost) };
}
function showTotal() {
  const t = totals($('[name=discount]').value);
  $('#total').textContent = `Subtotal ${money(t.sub)} + GST ${money(t.gst)} − discount ${money(t.discount)} = ${money(t.total)}`;
}

/* ---------- Dialogs ---------- */
function openDialog(html) { $('#dialog').innerHTML = html; $('#dialog').showModal(); }

function productDialog(id) {
  const p = find(data, id) || { category: 'Laptop', gst: 18, qty: 0, reorder: 2, warranty: 12, cost: '', price: '' };
  const num = 'min="0" step="0.01" required', whole = 'min="0" step="1" required';
  openDialog(`<form id="productForm" data-id="${id}"><h3>${id ? 'Edit' : 'Add'} product</h3><div class="grid">
    ${field('Product name', 'name', p.name, 'text', 'required')} ${field('SKU / code', 'sku', p.sku)} ${field('Brand', 'brand', p.brand)}
    <label>Category<select name="category">${CATS.map(c => `<option ${c === p.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    ${field('Cost price before GST', 'cost', p.cost, 'number', num)} ${field('Selling price before GST', 'price', p.price, 'number', num)}
    ${field('GST %', 'gst', p.gst, 'number', num)} ${id ? '' : field('Opening stock', 'qty', p.qty, 'number', whole)}
    ${field('Reorder level', 'reorder', p.reorder, 'number', whole)} ${field('Warranty (months)', 'warranty', p.warranty, 'number', whole)}
    ${field('Supplier', 'supplier', p.supplier)}
    </div><p><button>Save product</button> ${btn('close', '', 'Close')}</p></form>`);
}
function stockDialog(id) {
  openDialog(`<form id="stockForm" data-id="${id}"><h3>${esc(find(data, id).name)}</h3>
    ${field('Quantity to add (use a minus sign to remove)', 'change', '', 'number', 'step="1" required')}
    ${field('Reason (purchase, return, damaged…)', 'reason', 'Purchase', 'text', 'required')}
    <p><button>Update stock</button> ${btn('close', '', 'Close')}</p></form>`);
}
function invoiceDialog(id) {
  const s = data.sales.find(x => x.id === id), sh = SHOP;
  openDialog(`<h2>Shakti Sales and Infotech</h2>
    <p>${esc(sh.address)}<br>${esc(sh.phone)} ${sh.gstin ? '<br>GSTIN: ' + esc(sh.gstin) : ''}</p>
    <p><b>Invoice ${s.no}</b> ${s.cancelled ? '(CANCELLED)' : ''}<br>${new Date(s.date).toLocaleString('en-IN')}<br>${esc(s.customer || 'Walk-in')} ${esc(s.phone)}</p>
    ${table(['Item', 'Qty', 'Rate', 'GST', 'Amount'], s.items.map(i => `<tr><td>${esc(i.name)}<br><small>${esc(i.serial)} ${i.warranty ? `Warranty ${i.warranty} mo` : ''}</small></td><td>${i.qty}</td><td>${money(i.price)}</td><td>${i.gst}%</td><td>${money(i.qty * i.price)}</td></tr>`))}
    <p>Subtotal: ${money(s.sub)}<br>Discount: ${money(s.discount)}<br>CGST: ${money(s.gst / 2)}<br>SGST: ${money(s.gst / 2)}<br><b>Total: ${money(s.total)}</b> (${s.payment})</p>
    <div class="noprint"><button type="button" data-act="print">Print / save PDF</button> ${btn('close', '', 'Close')}</div>`);
}

/* ---------- Actions ---------- */
const actions = {
  edit: id => productDialog(id),
  stock: id => stockDialog(id),
  invoice: id => invoiceDialog(id),
  close: () => $('#dialog').close(),
  tab: name => { chartTab = name; render(); },
  print: () => window.print(),
  drop: i => { cart.splice(+i, 1); render(); },
  async logout() { await sb.auth.signOut(); location.reload(); },
  async remove(id) {
    if (!confirm('Delete this product? Past invoices are kept.')) return;
    if (await save(() => sb.from('products').delete().eq('id', id), 'Product deleted')) cart = cart.filter(c => c.id !== id);
    render();
  },
  async cancel(id) {
    if (!confirm('Cancel this sale and put the items back in stock?')) return;
    await save(() => sb.rpc('cancel_sale', { p_id: id }), 'Sale cancelled');
    render();
  },
  backup: () => download(`shakti-backup-${day(Date.now())}.json`, JSON.stringify(data), 'application/json'),
  csvProducts() {
    const keys = ['sku', 'name', 'brand', 'category', 'cost', 'price', 'gst', 'qty', 'reorder', 'warranty', 'supplier'];
    csv('products.csv', [keys, ...data.products.map(p => keys.map(k => p[k]))]);
  },
  csvSales() {
    csv('sales.csv', [['Invoice', 'Date', 'Customer', 'Phone', 'Items', 'GST', 'Total', 'Profit', 'Payment', 'Status'],
      ...data.sales.map(s => [s.no, day(s.date), s.customer, s.phone, s.items.map(i => `${i.qty} x ${i.name} ${i.serial}`).join('; '), s.gst, s.total, s.profit, s.payment, s.cancelled ? 'Cancelled' : 'Sold'])]);
  }
};

const forms = {
  async loginForm(v) {
    const { error } = await sb.auth.signInWithPassword(v);
    if (error) return alert(error.message);
    start();
  },
  async productForm(v, id) {
    ['cost', 'price', 'gst', 'qty', 'reorder', 'warranty'].forEach(k => { if (k in v) v[k] = +v[k]; });
    const ok = await save(() => id ? sb.from('products').update(v).eq('id', id) : sb.from('products').insert(v), 'Product saved');
    if (ok) { $('#dialog').close(); render(); }
  },
  async stockForm(v, id) {
    const ok = await save(() => sb.rpc('adjust_stock', { p_id: id, p_change: +v.change, p_reason: v.reason }), 'Stock updated');
    if (ok) { $('#dialog').close(); render(); }
  },
  async saleForm(v) {
    if (!cart.length) return alert('Add at least one product first.');
    const button = $('#saleForm button');
    button.disabled = true; // stops a double click making two bills
    const id = await save(() => sb.rpc('complete_sale', {
      p_customer: v.customer, p_phone: v.phone, p_payment: v.payment, p_discount: +v.discount || 0, p_items: cart
    }), 'Sale completed');
    button.disabled = false;
    if (id) { cart = []; page = 'Sales'; render(); invoiceDialog(id); }
  }
};

/* ---------- Events ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.page) { page = b.dataset.page; render(); }
  else if (b.dataset.act) actions[b.dataset.act](b.dataset.id);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  forms[e.target.id](Object.fromEntries(new FormData(e.target)), e.target.dataset.id);
});
document.addEventListener('input', e => {
  const { i, k } = e.target.dataset;
  if (k) cart[i][k] = k === 'serial' ? e.target.value : +e.target.value;
  if (page === 'New sale' && $('#total')) showTotal();
  if (['q', 'cat', 'sort'].includes(e.target.id)) renderList();
});
document.addEventListener('change', async e => {
  if (e.target.id === 'pick' && e.target.value) {
    const p = find(data, e.target.value), line = cart.find(c => c.id === p.id);
    if (line) line.qty++;
    else cart.push({ id: p.id, name: p.name, qty: 1, price: p.price, cost: p.cost, gst: p.gst, warranty: p.warranty, serial: '' });
    render();
  }
});

function showLogin() {
  $('#nav').innerHTML = '';
  $('#view').innerHTML = `<form id="loginForm" class="panel"><h2>Sign in</h2><div class="grid">
    ${field('Email', 'email', '', 'email', 'required')} ${field('Password', 'password', '', 'password', 'required')}
    </div><p><button>Sign in</button></p></form>`;
}
async function start() {
  try {
    const { data: auth } = await sb.auth.getSession();
    if (!auth.session) return showLogin();
    await load();
    render();
  } catch (e) { $('#view').textContent = 'Could not load: ' + e.message; }
}
// Picks up changes made elsewhere when you come back to this tab.
window.addEventListener('focus', async () => {
  if (!$('#nav').innerHTML || $('#dialog').open || page === 'New sale') return;
  try { await load(); render(); } catch {}
});
start();