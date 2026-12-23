var PAGE_SIZE     = 50;
// Semua field yang dipakai di filter harus ikut di fieldNames: GAS menerapkan ulang filter pada field hasil proyeksi.
var HEADER_FIELDS = ['STR Number', 'Site', 'Site Name', 'Department', 'Plan Receive Date', 'Submit Date', 'Status'];
var _items = [];
var _shown = PAGE_SIZE;
var _all = [];        // hasil server (sudah dipersempit status + department)
var _depts = [];      // department yang boleh dilihat user ini
var _deptSel = '';    // '' = semua department milik user
var _sel = {};         // record_id yang dicentang untuk aksi massal
var _busy = false;     // aksi massal sedang berjalan
var _allDepts = false; // mode uji peran MD (panel DBG): semua department ditarik tanpa filter department

function show(id) {
  ['screen-loading', 'screen-error', 'screen-empty', 'screen-list'].forEach(function(s) {
    document.getElementById(s).style.display = (s === id) ? '' : 'none';
  });
}

function escHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fmtDate(ms) { if (!ms) return '-'; return new Date(ms).toLocaleDateString('id-ID'); }

function showError(err) {
  document.getElementById('err-text').textContent = 'Gagal memuat: ' + (err.message || String(err));
  show('screen-error');
}

function mapHeader(r) {
  return {
    recordId:        r.record_id,
    strNumber:       fieldText(r.fields['STR Number']),
    site:            fieldText(r.fields['Site']),
    siteName:        fieldText(r.fields['Site Name']),
    department:      fieldText(r.fields['Department']),
    submitRaw:       r.fields['Submit Date'] || 0,
    submitDate:      fmtDate(r.fields['Submit Date']),
    planReceiveDate: fmtDate(r.fields['Plan Receive Date'])
  };
}

function card(item) {
  return '<div class="card" data-str="' + escHtml(item.strNumber) + '" data-record="' + escHtml(item.recordId) + '">' +
    '<div class="card-header">' +
      '<label class="pick"><input type="checkbox" class="pick-box"' + (_sel[item.recordId] ? ' checked' : '') + '></label>' +
      '<span class="str-num">' + escHtml(item.strNumber) + '</span>' +
      '<span class="badge-ico">Review MD</span>' +
    '</div>' +
    '<div class="card-row"><span class="lbl">Site</span><span>' + escHtml(item.site) + (item.siteName ? ' — ' + escHtml(item.siteName) : '') + '</span></div>' +
    '<div class="card-row"><span class="lbl">Dept</span><span>' + escHtml(item.department) + '</span></div>' +
    '<div class="card-row"><span class="lbl">Submit</span><span>' + escHtml(item.submitDate) + '</span></div>' +
    '<div class="card-row"><span class="lbl">Plan Receive</span><span>' + escHtml(item.planReceiveDate) + '</span></div>' +
  '</div>';
}

function applyFilters() {
  Object.keys(_sel).forEach(function(rec) { if (!_all.some(function(x) { return x.recordId === rec; })) delete _sel[rec]; });
  _items = FLOW.filterItems(_all, {
    q:    document.getElementById('search-input').value,
    site: document.getElementById('site-select').value
  });
  _shown = PAGE_SIZE;
  render();
}

function fillSiteSelect() {
  var sel = document.getElementById('site-select');
  var keep = sel.value;
  var opts = FLOW.siteOptions(_all);
  sel.innerHTML = '<option value="">Semua site</option>' + opts.map(function(o) {
    return '<option value="' + escHtml(o.site) + '">' + escHtml(o.label) + '</option>';
  }).join('');
  sel.value = opts.some(function(o) { return o.site === keep; }) ? keep : '';
}

function fillDeptSelect() {
  var sel = document.getElementById('dept-select');
  if (_depts.length < 2) { sel.style.display = 'none'; return; }   // satu department: tidak perlu pilihan
  sel.innerHTML = '<option value="">Semua department</option>' + _depts.map(function(d) {
    return '<option value="' + escHtml(d) + '">' + escHtml(d) + '</option>';
  }).join('');
  sel.value = _deptSel;
  sel.style.display = '';
}

function render() {
  updateMassBar();
  if (_items.length === 0) {
    document.getElementById('empty-text').textContent = _all.length > 0 ? 'Tidak ada STR yang cocok dengan filter.' : 'Tidak ada STR yang perlu direview.';
    show('screen-empty'); return;
  }
  var container = document.getElementById('list-container');
  var html = _items.slice(0, _shown).map(card).join('');
  if (_items.length > _shown) {
    html += '<button id="btn-more" class="btn-more">Tampilkan lebih (' + (_items.length - _shown) + ')</button>';
  }
  container.innerHTML = '<div class="result-count">' + _items.length + ' STR' + (_items.length !== _all.length ? ' dari ' + _all.length : '') + '</div>' + html;
  container.querySelectorAll('.card').forEach(function(el) {
    el.addEventListener('click', function(ev) {
      if (ev.target.closest('.pick')) return;   // centang tidak membuka detail
      openReview(el.dataset.str);
    });
  });
  container.querySelectorAll('.pick-box').forEach(function(box) {
    box.addEventListener('click', function(ev) { ev.stopPropagation(); });
    box.addEventListener('change', function() {
      var rec = box.closest('.card').dataset.record;
      if (box.checked) _sel[rec] = true; else delete _sel[rec];
      updateMassBar();
    });
  });
  var more = document.getElementById('btn-more');
  if (more) more.addEventListener('click', function() { _shown += PAGE_SIZE; render(); });
  show('screen-list');
  updateMassBar();
}

// Buka review berurutan: antrean = seluruh daftar hasil filter saat ini (bukan hanya yang sudah tampil), mulai dari STR yang dipilih.
function openReview(startStr) {
  var q = FLOW.queueMake(_items.map(function(x) { return { s: x.strNumber, r: x.recordId }; }), startStr);
  try { sessionStorage.setItem('mdQueue', JSON.stringify(q)); } catch (e) {}
  var cur = q.list[q.i];
  window.location.href = '../md-detail/index.html?str=' + encodeURIComponent(cur.s) + '&record=' + encodeURIComponent(cur.r || '');
}

function selectedItems() {
  return _all.filter(function(x) { return _sel[x.recordId]; });
}

function updateMassBar() {
  var n = selectedItems().length;
  document.getElementById('mass-count').textContent = n + ' dipilih';
  document.getElementById('btn-mass-send').disabled = _busy || n === 0;
  document.getElementById('btn-mass-reject').disabled = _busy || n === 0;
  document.getElementById('btn-pick-all').textContent = (_items.length && _items.every(function(x) { return _sel[x.recordId]; })) ? 'Batal pilih semua' : 'Pilih semua (' + _items.length + ')';
  document.getElementById('btn-start-review').disabled = _busy || _items.length === 0;
}

function pickAll() {
  var all = _items.length && _items.every(function(x) { return _sel[x.recordId]; });
  _items.forEach(function(x) { if (all) delete _sel[x.recordId]; else _sel[x.recordId] = true; });
  render();
}

function showToast(msg, color) {
  var t = document.getElementById('toast');
  t.textContent = msg; t.style.background = color || '#333'; t.style.display = '';
  setTimeout(function() { t.style.display = 'none'; }, 3500);
}

// Aksi massal: satu update header per STR (konkurensi 2). Yang berhasil keluar dari daftar; yang gagal tetap tercentang.
function runMass(kind, reason) {
  var targets = selectedItems();
  if (!targets.length || _busy) return;
  _busy = true; updateMassBar();
  var done = 0, failed = [];
  getUserInfo().then(function(user) {
    var by = user.nickName || 'MD';
    var tasks = targets.map(function(it) {
      return function() {
        return larkUpdate(CONFIG.STR_BASE_APP_TOKEN, CONFIG.STR_HEADER_TABLE_ID, it.recordId, FLOW.mdMassFields(kind, reason, by))
          .then(function() { done++; delete _sel[it.recordId]; _all = _all.filter(function(x) { return x.recordId !== it.recordId; }); },
                function(err) { failed.push(it.strNumber + ': ' + (err.message || err)); })
          .then(function() { document.getElementById('mass-count').textContent = 'Memproses ' + (done + failed.length) + ' / ' + targets.length + '...'; });
      };
    });
    return FLOW.runLimited(tasks, 2);
  }).catch(function(err) {
    failed.push(String(err.message || err));
  }).then(function() {
    _busy = false;
    applyFilters();
    var verb = kind === 'send' ? 'dikirim ke IP' : 'ditolak';
    showToast(done + ' STR ' + verb + (failed.length ? ', ' + failed.length + ' gagal (' + failed[0] + ')' : '.'), failed.length ? '#c62828' : '#2e7d32');
  });
}

// Satu pencarian per department yang dipilih (status dan department difilter di server), paling banyak 2 paralel.
function fetchList() {
  show('screen-loading');
  // Peran MD dari panel DBG melihat SEMUA department (tidak terbatas pada department di tabel mapping).
  var target = _allDepts ? [null] : (_deptSel ? [_deptSel] : _depts);
  var tasks = target.map(function(d) {
    return function() {
      var conditions = [{ field_name: 'Status', operator: 'is', value: [FLOW.S.WAITING_MD] }];
      if (d) conditions.push({ field_name: 'Department', operator: 'is', value: [d] });
      return larkSearch(CONFIG.STR_BASE_APP_TOKEN, CONFIG.STR_HEADER_TABLE_ID,
        { conjunction: 'and', conditions: conditions }, { fieldNames: HEADER_FIELDS, cacheTtl: CONFIG.LIST_CACHE_TTL });
    };
  });
  return FLOW.runLimited(tasks, 2).then(function(results) {
    _all = [].concat.apply([], results).map(mapHeader);
    _all.sort(function(a, b) { return a.submitRaw - b.submitRaw; });
    fillSiteSelect();
    applyFilters();
  }).catch(showError);
}

function load() {
  if (!CONFIG.FLOW_V2) {
    document.getElementById('empty-text').textContent = 'Halaman ini hanya tersedia di mode uji.';
    show('screen-empty');
    return;
  }
  show('screen-loading');
  getUserInfo().then(function(user) {
    var asMd = FLOW.roleOverride() === 'md';   // mode uji: semua department
    return (asMd ? Promise.resolve({}) : loadMdMap()).then(function(mdMap) {
      var depts = FLOW.mdDepartmentsFor(user.openId, mdMap);
      if (depts.length === 0 && !asMd) {
        document.getElementById('empty-text').textContent = 'Anda tidak terdaftar sebagai MD.';
        show('screen-empty');
        return null;
      }
      _allDepts = asMd;
      _depts = asMd ? [] : depts;   // peran DBG: tanpa pilihan department (semua ditarik)
      fillDeptSelect();
      return fetchList();
    });
  }).catch(showError);
}

document.getElementById('btn-back').addEventListener('click', function() {
  window.location.href = '../home/index.html';
});
document.getElementById('btn-retry').addEventListener('click', load);
document.getElementById('btn-pick-all').addEventListener('click', pickAll);
document.getElementById('btn-start-review').addEventListener('click', function() { if (_items.length) openReview(_items[0].strNumber); });
document.getElementById('btn-mass-send').addEventListener('click', function() {
  var n = selectedItems().length;
  if (n && window.confirm('Kirim ' + n + ' STR ke IP apa adanya (Qty MD = Apv Qty, tanpa perubahan per item)?')) runMass('send');
});
document.getElementById('btn-mass-reject').addEventListener('click', function() {
  if (!selectedItems().length) return;
  document.getElementById('mass-reject-box').style.display = '';
  document.getElementById('mass-reject-reason').focus();
});
document.getElementById('btn-mass-reject-cancel').addEventListener('click', function() {
  document.getElementById('mass-reject-box').style.display = 'none';
  document.getElementById('mass-reject-reason').value = '';
});
document.getElementById('mass-reject-reason').innerHTML = '<option value="">-- Pilih alasan tolak --</option>' + (CONFIG.MD_REJECT_REASONS || []).map(function(r) { return '<option value="' + r.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '">' + r.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</option>'; }).join('');
document.getElementById('mass-reject-reason').addEventListener('change', function() {
  document.getElementById('btn-mass-reject-ok').disabled = !this.value.trim();
});
document.getElementById('btn-mass-reject-ok').addEventListener('click', function() {
  var reason = document.getElementById('mass-reject-reason').value.trim();
  if (!reason) return;
  document.getElementById('mass-reject-box').style.display = 'none';
  document.getElementById('mass-reject-reason').value = '';
  document.getElementById('btn-mass-reject-ok').disabled = true;
  runMass('reject', reason);
});
document.getElementById('search-input').addEventListener('input', applyFilters);
document.getElementById('site-select').addEventListener('change', applyFilters);
document.getElementById('dept-select').addEventListener('change', function() {
  _deptSel = this.value;   // department dipilih -> hanya department itu yang ditarik dari server
  fetchList();
});
load();
