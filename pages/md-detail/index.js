var HEADER_FIELDS = ['STR Number', 'Site', 'Site Name', 'Type STR', 'Supplying Site', 'Department',
                     'Plan Receive Date', 'Requested By', 'Submit Date', 'Status'];
var DETAIL_FIELDS = ['STR Number', 'Row Sequence', 'Article', 'Description', 'Request Qty', 'Approval Qty', 'Reason'];
// Field 'Koli' hanya ada di Base uji; di produksi daftar field tidak berubah.
if (CONFIG.KOLI_FIELD) DETAIL_FIELDS.push('Koli');
// Field 'RPA Data' (hasil RPA STR) hanya ada di Base uji; di produksi tidak diminta.
if (CONFIG.RPA_DATA_FIELD) DETAIL_FIELDS.push('RPA Data');
// Field 'Deadstock' (dari DATA MASTER) hanya ada di Base uji; di produksi tidak diminta.
if (CONFIG.SALES_FIELDS) DETAIL_FIELDS.push('Deadstock');

var _recordId  = '';
var _strNumber = '';
var _acting    = false;
var _items     = [];
var _supplyOriginal = '';   // Supplying Site saat dimuat
var _planOrigIso    = '';   // Plan Receive Date header (YYYY-MM-DD) = nilai awal tiap item
var _planOriginal   = '';   // Plan Receive Date saat dimuat (teks tampilan)
var _supplyMapped   = true;
var _supplySites    = null; // daftar dari aksi supplyingSites; null = gagal/belum dimuat (teks biasa)

function getParams() {
  var qs = location.search.substring(1);
  var params = {};
  qs.split('&').forEach(function(p) {
    var kv = p.split('=');
    if (kv[0]) params[kv[0]] = decodeURIComponent(kv[1] || '');
  });
  return params;
}

function show(id) {
  ['screen-loading', 'screen-error', 'screen-content'].forEach(function(s) {
    document.getElementById(s).style.display = (s === id) ? '' : 'none';
  });
}

function showFail(msg) {
  document.getElementById('err-text').textContent = msg;
  show('screen-error');
}

function escHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fmtDate(ms) { if (!ms) return '-'; return new Date(ms).toLocaleDateString('id-ID'); }

function showToast(msg, color) {
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.style.background = color || '#333';
  t.style.display = '';
  setTimeout(function() { t.style.display = 'none'; }, 2500);
}

function setActing(val) {
  _acting = val;
  document.getElementById('btn-send').disabled = val;
  Array.prototype.forEach.call(document.querySelectorAll('#items-table select.md-sup, #items-table input.md-plan, #items-table input.md-qty, #items-table select.md-rej'), function(s) { s.disabled = val; });
  document.getElementById('btn-start-reject').disabled = val;
  Array.prototype.forEach.call(document.querySelectorAll('#bulk-actions button'), function(b) { b.disabled = val; });
  document.getElementById('btn-send').textContent = val ? 'Menyimpan...' : 'Kirim ke IP';
  document.getElementById('btn-confirm-reject').disabled = val || !document.getElementById('reject-reason').value.trim();
}

function num(v) { return v != null ? v : ''; }

function koliTag(k) {
  return k > 1 ? '<div class="koli-tag">Koli ' + escHtml(String(k)) + '</div>' : '';
}

function renderHeader(h) {
  var rows = [
    ['STR Number', h.strNumber, true],
    ['Site', h.site + (h.siteName ? ' — ' + h.siteName : ''), false],
    ['Type STR', h.typeStr, false],
    ['Supplying Site', h.supplyingSite, false, 'supply-val'],
    ['Department', h.department, false],
    ['Plan Receive', h.planReceiveDate, false, 'plan-val'],
    ['Requested By', h.requestedBy, false],
    ['Submit Date', h.submitDate, false]
  ];
  document.getElementById('section-header').innerHTML =
    '<div class="section-title">Info STR</div>' +
    rows.map(function(r) {
      return '<div class="info-row"><span class="info-lbl">' + r[0] + '</span><span class="info-val' + (r[2] ? ' bold' : '') + '"' + (r[3] ? ' id="' + r[3] + '"' : '') + '>' + escHtml(r[1]) + '</span></div>';
    }).join('');
}

// Supplying Site per item (MD): opsi dari mapping DC site STR (aksi supplyingSites). Daftar gagal dimuat -> kolom tidak ada.
function supplyOptionsHtml(selected) {
  var cur = String(selected || '').trim().toUpperCase();
  var found = false;
  var html = _supplySites.map(function(s) {
    var isSel = String(s.code).toUpperCase() === cur;
    if (isSel) found = true;
    return '<option value="' + escHtml(s.code) + '"' + (isSel ? ' selected' : '') + '>' + escHtml(s.code + (s.name ? ' — ' + s.name : '')) + '</option>';
  }).join('');
  if (cur && !found) html = '<option value="' + escHtml(_supplyOriginal) + '" selected>' + escHtml(_supplyOriginal) + ' (di luar mapping)</option>' + html;
  return html;
}

function siteInfo(code) {
  var c = String(code || '').toUpperCase(), r = null;
  (_supplySites || []).forEach(function(s) { if (String(s.code).toUpperCase() === c) r = s; });
  return r;
}

// Keputusan MD per baris diturunkan dari Qty MD: 0 = tolak, sama dengan Apv Qty = setuju, selain itu ubah qty.
function rowDecision(tr) {
  return FLOW.mdDecisionFor(Number(tr.dataset.apv), tr.querySelector('.md-qty').value);
}

// Tampilkan kolom alasan tolak hanya untuk item yang Qty MD-nya 0.
function syncRejRow(tr) {
  var rej = document.querySelector('#items-table tr.rej-row[data-rej="' + tr.dataset.seq + '"]');
  var isRej = rowDecision(tr) === 'reject';
  if (rej) rej.style.display = isRej ? '' : 'none';
  tr.classList.toggle('row-reject', isRej);
}

// ── Antrean review berurutan (diisi md-list lewat sessionStorage) ──
var QUEUE_KEY = 'mdQueue';
function loadQueue() {
  try {
    var q = JSON.parse(sessionStorage.getItem(QUEUE_KEY) || 'null');
    return (q && Array.isArray(q.list) && q.list.length) ? q : null;
  } catch (e) { return null; }
}
function saveQueue(q) {
  try { if (q && q.list.length) sessionStorage.setItem(QUEUE_KEY, JSON.stringify(q)); else sessionStorage.removeItem(QUEUE_KEY); } catch (e) {}
}
function detailUrl(entry) {
  return 'index.html?str=' + encodeURIComponent(entry.s) + '&record=' + encodeURIComponent(entry.r || '');
}
function gotoEntry(q, entry, i) {
  saveQueue({ list: q.list, i: i });
  window.location.replace(detailUrl(entry));
}
// Posisi STR ini di antrean; antrean yang tidak memuat STR ini diabaikan (dibuka langsung dari tempat lain).
function currentQueue() {
  var q = loadQueue();
  if (!q) return null;
  var idx = -1;
  q.list.forEach(function(x, k) { if (x.s === _strNumber) idx = k; });
  if (idx < 0) return null;
  q.i = idx;
  return q;
}
function renderQueueNav() {
  var q = currentQueue(), bar = document.getElementById('queue-nav');
  if (!q) { bar.style.display = 'none'; return; }
  bar.style.display = '';
  document.getElementById('queue-pos').textContent = (q.i + 1) + ' / ' + q.list.length;
  document.getElementById('btn-prev').disabled = q.i === 0;
  document.getElementById('btn-next').disabled = q.i === q.list.length - 1;
}
// Setelah STR ini dikirim/ditolak: keluarkan dari antrean lalu langsung buka STR berikutnya; antrean habis -> kembali ke daftar.
function afterAction(delay) {
  var res = FLOW.queueAfterAction(currentQueue(), _strNumber);
  saveQueue(res.queue);
  setTimeout(function() {
    if (res.next) window.location.replace(detailUrl(res.next));
    else window.history.back();
  }, delay);
}

// Keadaan per item: kode DC terpilih, apakah berubah dari header, lead time DC itu, dan apakah item masih dipertahankan.
function supplyRows() {
  if (!_supplySites) return [];
  return Array.prototype.map.call(document.querySelectorAll('#items-table tbody tr[data-seq]'), function(tr) {
    var ss = tr.querySelector('.md-sup');
    var code = ss ? ss.value : _supplyOriginal;
    var info = siteInfo(code);
    var changed = String(code).toUpperCase() !== String(_supplyOriginal).toUpperCase();
    var keep = rowDecision(tr) !== 'reject';
    var pl = tr.querySelector('.md-plan');
    var plan = pl ? pl.value : _planOrigIso;
    return { seq: Number(tr.dataset.seq), code: code, vendor: info ? info.vendorCode : '', days: info ? info.days : undefined, changed: changed, keep: keep,
             plan: plan, planChanged: !!plan && plan !== _planOrigIso, minPlan: (info && typeof info.days === 'number') ? FLOW.leadPlanDate(info.days).iso : '',
             maxPlan: (info && typeof info.days === 'number') ? FLOW.leadPlanMax(info.days).iso : '' };
  });
}

// Header menampilkan Plan Receive terjauh di antara item yang dipertahankan bila ada item yang diubah (DC atau tanggal).
function headerPlanIso(rows) {
  var any = rows.some(function(r) { return r.changed || r.planChanged; });
  if (!any) return '';
  var best = '';
  rows.forEach(function(r) { if (r.keep && r.plan && r.plan > best) best = r.plan; });
  return best;
}

function updatePlanPreview() {
  var el = document.getElementById('plan-val');
  if (!el || !_supplySites) return;
  var iso = headerPlanIso(supplyRows());
  if (iso) {
    var p = iso.split('-');
    el.innerHTML = escHtml(p[2] + '/' + p[1] + '/' + p[0]) + ' <span class="note">(terjauh dari item; semula ' + escHtml(_planOriginal) + ')</span>';
  } else {
    el.textContent = _planOriginal;
  }
}

// DC item diganti -> Plan Receive item otomatis = hari ini + SLA DC itu (masih bisa dimajukan ke tanggal lebih jauh, tidak lebih awal dari SLA).
function onSupplyChange(tr) {
  var ss = tr.querySelector('.md-sup'), pl = tr.querySelector('.md-plan');
  if (!ss || !pl) return;
  var info = siteInfo(ss.value);
  if (String(ss.value).toUpperCase() === String(_supplyOriginal).toUpperCase()) {
    pl.value = _planOrigIso;
  } else if (info && typeof info.days === 'number') {
    pl.value = FLOW.leadPlanDate(info.days).iso;
  }
  pl.min = (info && typeof info.days === 'number') ? FLOW.leadPlanDate(info.days).iso : '';
  pl.max = (info && typeof info.days === 'number') ? FLOW.leadPlanMax(info.days).iso : '';
  updatePlanPreview();
}

function loadSupplySites(site) {
  return gasProxy({ action: 'supplyingSites', site: site })
    .then(function(res) { return (res && res.sites && res.sites.length) ? res : null; })
    .catch(function() { return null; });
}

function rpaCell(v) { return (v == null || v === '') ? '-' : escHtml(String(v)); }

// Gabungan kode DC dari semua item, urutan kemunculan pertama (urutan kolom sheet RPA).
function dcCodesOf(items) {
  var seen = {}, out = [];
  items.forEach(function(it) {
    var s = FLOW.rpaSummary(it.rpa);
    if (!s) return;
    s.dcs.forEach(function(d) { if (!seen[d.code]) { seen[d.code] = true; out.push(d.code); } });
  });
  return out;
}

// Sel stok: Toko, RDC, SPLT, lalu satu sel per kode DC; jumlahnya selalu 3 + dcCodes.length.
function stockCells(sum, dcCodes) {
  var st = FLOW.stockStatus(sum);
  var cells = ['<td class="num' + (st.storeZero ? ' stok-zero' : '') + '">' + rpaCell(sum && sum.store) + '</td>',
               '<td class="num">' + rpaCell(sum && sum.rdc) + '</td>',
               '<td class="num">' + rpaCell(sum && sum.splt) + '</td>'];
  dcCodes.forEach(function(code) {
    var v = null;
    if (sum) sum.dcs.forEach(function(d) { if (d.code === code) v = d.value; });
    cells.push('<td class="num">' + rpaCell(v) + '</td>');
  });
  return cells.join('');
}

function stockHeads(dcCodes) {
  return '<th class="num">Stok Toko</th><th class="num">RDC</th><th class="num">SPLT</th>' +
    dcCodes.map(function(c) { return '<th class="num">' + escHtml(c) + '</th>'; }).join('');
}

// Baris detail RPA (hidden bawaan): pasangan label: nilai sebagai chip; kosong bila tidak ada RPA Data.
function rpaExtraRow(sum, colspan) {
  if (!sum || !sum.extras.length) return '';
  return '<tr class="rpa-extra" style="display:none"><td colspan="' + colspan + '">' + sum.extras.map(function(e) {
    return '<span class="rpa-chip">' + escHtml(e.label) + ': ' + escHtml(String(e.value)) + '</span>';
  }).join('') + '</td></tr>';
}

// Sel Deadstock: pil merah bila deadstock, '-' bila tanpa informasi, kosong bila bukan deadstock.
function deadCell(sd) {
  return '<td>' + (sd.dead ? '<span class="pill-dead">Deadstock</span>' : escHtml(sd.deadLabel)) + '</td>';
}

// Opsi dropdown alasan tolak dari CONFIG.MD_REJECT_REASONS (daftar tertutup, ditetapkan MD).
function rejOptionsHtml() {
  return '<option value="">-- Pilih alasan tolak --</option>' + (CONFIG.MD_REJECT_REASONS || []).map(function(r) { return '<option value="' + escHtml(r) + '">' + escHtml(r) + '</option>'; }).join('');
}

// Baris alasan tolak (tersembunyi; muncul bila Qty MD = 0).
function rejRow(seq, colspan) {
  return '<tr class="rej-row" data-rej="' + escHtml(seq) + '" style="display:none"><td colspan="' + colspan + '">' +
    '<label class="rej-lbl">Alasan tolak item ' + escHtml(seq) + ' *</label>' +
    '<select class="md-rej">' + rejOptionsHtml() + '</select></td></tr>';
}

function renderItems(items) {
  _items = items;
  document.getElementById('items-title').textContent = 'Item List (' + items.length + ')';
  var dcCodes = dcCodesOf(items);
  var sales = !!CONFIG.SALES_FIELDS;
  document.getElementById('sales-note').style.display = sales ? '' : 'none';
  var supCol = !!_supplySites;
  var colCount = 4 + 3 + dcCodes.length + 1 + (sales ? 1 : 0) + (supCol ? 2 : 0) + 2; // #/Article/Description/Alasan PS + Toko/RDC/SPLT + DC + Jual 3 bln + [Deadstock] + Apv/Qty MD
  var thead = '<thead><tr><th>#</th><th>Article</th><th>Description</th><th>Alasan PS</th>' + stockHeads(dcCodes) +
    '<th class="num">Jual 3 bln</th>' + (sales ? '<th>Deadstock</th>' : '') + '<th class="num">Apv Qty</th>' + (supCol ? '<th>Supplying Site</th><th>Plan Receive</th>' : '') + '<th>Qty MD</th></tr></thead>';
  var tbody = '<tbody>' + items.map(function(it) {
    var apv = it.approvalQty !== '' ? it.approvalQty : it.requestQty;
    var sum = FLOW.rpaSummary(it.rpa);
    var toggle = sum && sum.extras.length ? ' <button type="button" class="rpa-toggle" title="Detail RPA">&#9656;</button>' : '';
    return '<tr data-seq="' + escHtml(it.seq) + '" data-apv="' + escHtml(String(apv)) + '"' + (FLOW.stockStatus(sum).allZero ? ' class="row-nostock"' : '') + '>' +
      '<td>' + escHtml(it.seq) + toggle + '</td><td>' + escHtml(it.article) + '</td><td>' + escHtml(it.description) + koliTag(it.koli) + '</td>' +
      '<td class="reason-cell">' + escHtml(it.reason) + '</td>' +
      stockCells(sum, dcCodes) + '<td class="num">' + rpaCell(sum && sum.avg3) + '</td>' +
      (sales ? deadCell(FLOW.salesDisplay(sum ? sum.avg3 : null, it.deadText)) : '') +
      '<td class="num">' + escHtml(String(apv)) + '</td>' +
      (supCol ? '<td><select class="md-sup">' + supplyOptionsHtml(_supplyOriginal) + '</select></td>' +
        '<td><input type="date" class="md-plan" value="' + escHtml(_planOrigIso) + '"></td>' : '') +
      '<td><input type="number" class="md-qty" min="0" max="999"' + (it.koli > 1 ? ' step="' + it.koli + '"' : '') + ' value="' + escHtml(String(apv)) + '" title="Sama dengan Apv Qty = setuju; isi 0 untuk menolak item"></td>' +
      '</tr>' + rpaExtraRow(sum, colCount) + rejRow(it.seq, colCount);
  }).join('') + '</tbody>';
  document.getElementById('items-table').innerHTML = '<table>' + thead + tbody + '</table>';
  document.querySelectorAll('#items-table input.md-qty').forEach(function(inp) {
    inp.addEventListener('input', function() {
      syncRejRow(inp.closest('tr'));
      updatePlanPreview();
    });
  });
  document.querySelectorAll('#items-table select.md-sup').forEach(function(sel) { sel.addEventListener('change', function() { onSupplyChange(sel.closest('tr')); }); });
  document.querySelectorAll('#items-table input.md-plan').forEach(function(inp) { inp.addEventListener('change', updatePlanPreview); });
  // Batas awal tanggal per item mengikuti SLA DC saat ini
  document.querySelectorAll('#items-table tbody tr[data-seq]').forEach(function(tr) {
    var pl = tr.querySelector('.md-plan'), info = siteInfo(_supplyOriginal);
    if (pl && info && typeof info.days === 'number') { pl.min = FLOW.leadPlanDate(info.days).iso; pl.max = FLOW.leadPlanMax(info.days).iso; }
  });
  document.querySelectorAll('#items-table button.rpa-toggle').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var extra = btn.closest('tr').nextElementSibling;
      var open = extra.style.display === 'none';
      extra.style.display = open ? '' : 'none';
      btn.innerHTML = open ? '&#9662;' : '&#9656;';
    });
  });
  document.getElementById('expand-bar').style.display = document.querySelectorAll('#items-table button.rpa-toggle').length ? '' : 'none';
  setAllRpaRows(true);   // detail RPA terbuka sejak awal; tombol "Tutup semua detail" untuk meringkas
}

// Buka / tutup semua baris detail RPA sekaligus (tombol ▸ per baris tetap bekerja sendiri-sendiri).
function setAllRpaRows(open) {
  document.querySelectorAll('#items-table tr.rpa-extra').forEach(function(r) { r.style.display = open ? '' : 'none'; });
  document.querySelectorAll('#items-table button.rpa-toggle').forEach(function(b) { b.innerHTML = open ? '&#9662;' : '&#9656;'; });
}
document.getElementById('btn-expand-all').addEventListener('click', function() { setAllRpaRows(true); });
document.getElementById('btn-collapse-all').addEventListener('click', function() { setAllRpaRows(false); });

// Aksi massal atas Qty MD: "Setuju semua" mengembalikan Qty MD = Apv Qty, "Tolak semua" mengisi 0.
// Event input dipicu supaya kolom alasan tolak dan pratinjau tanggal ikut diperbarui.
function applyBulk(value) {
  Array.prototype.forEach.call(document.querySelectorAll('#items-table tbody tr[data-seq]'), function(tr) {
    var inp = tr.querySelector('.md-qty');
    inp.value = value === 'reject' ? '0' : tr.dataset.apv;
    inp.dispatchEvent(new Event('input'));
  });
}

document.getElementById('bulk-actions').addEventListener('click', function(ev) {
  var b = ev.target.closest('button[data-bulk]');
  if (!b || _acting) return;
  applyBulk(b.getAttribute('data-bulk'));
});

function collectDecisions() {
  return Array.prototype.map.call(document.querySelectorAll('#items-table tbody tr[data-seq]'), function(tr) {
    var out = { seq: Number(tr.dataset.seq), d: rowDecision(tr), q: tr.querySelector('.md-qty').value };
    if (out.d === 'reject') {
      var rj = document.querySelector('#items-table tr.rej-row[data-rej="' + tr.dataset.seq + '"] .md-rej');
      out.r = rj ? rj.value.trim() : '';
    }
    var ss = tr.querySelector('.md-sup');
    if (ss && String(ss.value).toUpperCase() !== String(_supplyOriginal).toUpperCase()) {
      var info = siteInfo(ss.value);
      out.s = ss.value;
      if (info && info.vendorCode) out.v = info.vendorCode;
    }
    var pl = tr.querySelector('.md-plan');
    if (pl && pl.value && pl.value !== _planOrigIso) out.p = pl.value;
    return out;
  });
}

function loadDetail() {
  if (!CONFIG.FLOW_V2) { showFail('Halaman ini hanya tersedia di mode uji.'); return; }
  show('screen-loading');
  var filter = { conjunction: 'and', conditions: [{ field_name: 'STR Number', operator: 'is', value: [_strNumber] }] };
  Promise.all([
    larkSearch(CONFIG.STR_BASE_APP_TOKEN, CONFIG.STR_HEADER_TABLE_ID, filter, { fieldNames: HEADER_FIELDS }),
    larkSearch(CONFIG.STR_BASE_APP_TOKEN, CONFIG.STR_DETAIL_TABLE_ID, filter, { fieldNames: DETAIL_FIELDS })
  ]).then(function(results) {
    if (results[0].length === 0) return results;
    return loadSupplySites(fieldText(results[0][0].fields['Site'])).then(function(res) {
      _supplySites = res ? res.sites : null;
      _supplyMapped = res ? res.mapped : true;
      return results;
    });
  }).then(function(results) {
    if (results[0].length === 0) throw new Error('STR tidak ditemukan');
    var h = results[0][0];
    _recordId = h.record_id;
    var status = fieldText(h.fields['Status']);
    if (status !== FLOW.S.WAITING_MD) {
      showFail('STR ini tidak sedang menunggu review MD (status: ' + status + ').');
      return;
    }
    var details = results[1];
    details.sort(function(a, b) { return (a.fields['Row Sequence'] || 0) - (b.fields['Row Sequence'] || 0); });
    _supplyOriginal = fieldText(h.fields['Supplying Site']);
    _planOriginal   = fmtDate(h.fields['Plan Receive Date']);
    _planOrigIso    = h.fields['Plan Receive Date'] ? new Date(Number(h.fields['Plan Receive Date'])).toISOString().slice(0, 10) : '';
    renderHeader({
      strNumber:       fieldText(h.fields['STR Number']),
      site:            fieldText(h.fields['Site']),
      siteName:        fieldText(h.fields['Site Name']),
      typeStr:         fieldText(h.fields['Type STR']),
      supplyingSite:   fieldText(h.fields['Supplying Site']),
      department:      fieldText(h.fields['Department']),
      planReceiveDate: fmtDate(h.fields['Plan Receive Date']),
      requestedBy:     fieldText(h.fields['Requested By']),
      submitDate:      fmtDate(h.fields['Submit Date'])
    });
    renderItems(details.map(function(r) {
      return {
        recordId:     r.record_id,
        seq:          fieldText(r.fields['Row Sequence']),
        article:      fieldText(r.fields['Article']),
        description:  fieldText(r.fields['Description']),
        requestQty:   num(r.fields['Request Qty']),
        approvalQty:  num(r.fields['Approval Qty']),
        reason:       fieldText(r.fields['Reason']),
        rpa:          FLOW.parseRpaData(fieldText(r.fields['RPA Data'])),
        deadText:     CONFIG.SALES_FIELDS ? fieldText(r.fields['Deadstock']) : '',
        koli:         num(r.fields['Koli']) > 1 ? Number(r.fields['Koli']) : 1
      };
    }));
    document.getElementById('footer-main').style.display = '';
    show('screen-content');
    if (_supplySites && _supplyMapped === false) document.getElementById('sales-note').insertAdjacentHTML('afterend', '<div class="note">Site ini belum punya mapping DC, semua DC ditampilkan.</div>');
  }).catch(function(err) {
    showFail('Gagal memuat: ' + (err.message || String(err)));
  });
}

// Kirim ke IP: satu update header (Status + MD Review). Semua item ditolak = STR ditolak.
document.getElementById('btn-send').addEventListener('click', function() {
  if (_acting) return;
  var decisions = collectDecisions();
  var v = FLOW.validateMdDecisions(_items, decisions);
  if (!v.ok) { showToast(v.error, '#c62828'); return; }
  var rr = FLOW.validateMdRejectReasons(decisions, CONFIG.MD_REJECT_REASONS);
  if (!rr.ok) { showToast(rr.error, '#c62828'); return; }
  var badRows = supplyRows().filter(function(r) { return r.keep && (r.changed || r.planChanged) && r.minPlan && (!r.plan || r.plan < r.minPlan || r.plan > r.maxPlan); });
  if (badRows.length) {
    var bad = badRows[0];
    showToast('Item ' + bad.seq + ': Plan Receive harus antara ' + bad.minPlan + ' dan ' + bad.maxPlan + ' (SLA ' + bad.code + ' + maks 1 bulan).', '#c62828');
    return;
  }
  setActing(true);
  getUserInfo().then(function(user) {
    var fields = {
      'Status':         FLOW.statusAfterMd(v.kept),
      'MD Review':      FLOW.serializeMdReview(decisions),
      'MD Reviewed By': user.nickName || 'MD'
    };
    if (v.kept === 0) {
      fields['Reject Stage']  = 'MD';
      fields['Reject Reason'] = FLOW.mdRejectSummary(decisions);
    }
    // Ada item yang DC-nya diubah: header ikut DC dengan SLA terjauh (item yang dipertahankan) dan Plan Receive Date = hari ini + SLA itu.
    var rows = supplyRows();
    var far = rows.some(function(r) { return r.changed; }) ? FLOW.farthestLead(rows.filter(function(r) { return r.keep; })) : null;
    if (far) {
      fields['Supplying Site'] = far.code;
      if (far.vendor) fields['Kode Vendor'] = far.vendor;
    }
    var hdrPlan = headerPlanIso(rows);
    if (hdrPlan) fields['Plan Receive Date'] = Date.parse(hdrPlan);
    // Alasan tolak per item juga disalin ke kolom Base (bila field `MD Reject Reason` sudah ada); sumber utamanya tetap MD Review.
    var rejWrites = CONFIG.MD_REJECT_REASON_FIELD ? decisions.filter(function(x) { return x.d === 'reject' && x.r; }).map(function(x) {
      var it = _items.filter(function(i) { return String(i.seq) === String(x.seq); })[0];
      return it && it.recordId ? { record_id: it.recordId, fields: { 'MD Reject Reason': x.r } } : null;
    }).filter(Boolean) : [];
    return larkBatchUpdate(CONFIG.STR_BASE_APP_TOKEN, CONFIG.STR_DETAIL_TABLE_ID, rejWrites).then(function() {
      return larkUpdate(CONFIG.STR_BASE_APP_TOKEN, CONFIG.STR_HEADER_TABLE_ID, _recordId, fields);
    }).then(function() { return v.kept; });
  }).then(function(kept) {
    showToast(kept > 0 ? 'Terkirim ke IP.' : 'Semua item ditolak, STR ditolak.', kept > 0 ? '#2e7d32' : '#c62828');
    afterAction(700);
  }).catch(function(err) {
    showToast('Gagal: ' + (err.message || err), '#c62828');
    setActing(false);
  });
});

document.getElementById('btn-start-reject').addEventListener('click', function() {
  document.getElementById('section-reject').style.display = '';
  document.getElementById('footer-main').style.display = 'none';
  document.getElementById('footer-reject').style.display = '';
});

document.getElementById('btn-cancel-reject').addEventListener('click', function() {
  document.getElementById('section-reject').style.display = 'none';
  document.getElementById('reject-reason').value = '';
  document.getElementById('btn-confirm-reject').disabled = true;
  document.getElementById('footer-reject').style.display = 'none';
  document.getElementById('footer-main').style.display = '';
});

document.getElementById('reject-reason').innerHTML = rejOptionsHtml();
document.getElementById('reject-reason').addEventListener('change', function() {
  document.getElementById('btn-confirm-reject').disabled = !this.value.trim();
});

document.getElementById('btn-confirm-reject').addEventListener('click', function() {
  var reason = document.getElementById('reject-reason').value.trim();
  if (_acting || !reason) return;
  setActing(true);
  getUserInfo().then(function(user) {
    return larkUpdate(CONFIG.STR_BASE_APP_TOKEN, CONFIG.STR_HEADER_TABLE_ID, _recordId, {
      'Status':         FLOW.S.REJECT,
      'Reject Stage':   'MD',
      'Reject Reason':  reason,
      'MD Reviewed By': user.nickName || 'MD'
    });
  }).then(function() {
    showToast('STR ditolak.', '#c62828');
    afterAction(700);
  }).catch(function(err) {
    showToast('Gagal: ' + (err.message || err), '#c62828');
    setActing(false);
  });
});

var params = getParams();
_strNumber = params.str || '';
document.getElementById('btn-back').addEventListener('click', function() { window.location.href = '../md-list/index.html'; });
document.getElementById('btn-prev').addEventListener('click', function() {
  var q = currentQueue(), m = q && FLOW.queueMove(q, -1);
  if (m && !_acting) gotoEntry(q, q.list[m.i], m.i);
});
document.getElementById('btn-next').addEventListener('click', function() {
  var q = currentQueue(), m = q && FLOW.queueMove(q, 1);
  if (m && !_acting) gotoEntry(q, q.list[m.i], m.i);
});
renderQueueNav();
if (!_strNumber) showFail('Parameter STR tidak ditemukan.');
else loadDetail();
