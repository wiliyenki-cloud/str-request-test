var CONFIG = {
  // Master Site Base
  MASTER_BASE_APP_TOKEN:  'CBu2bJJfraK08es2cnolJbMlgFe',
  MASTER_SITE_TABLE_ID:   'tbl1vV6z4FJ2Ge07',
  MASTER_SITE_FIELD:      'SITE',
  MASTER_SITE_NAME_FIELD: 'STORE Name',
  MASTER_SM_USER_FIELD:   'STORE',       // array of {id, open_id} — Store Manager users

  // STR Management Base
  STR_BASE_APP_TOKEN:    'Z0BrbJIloaJtSxsOTY4lOsQagEb',
  STR_HEADER_TABLE_ID:   'tblQ7qPdqgZ6QcOg',
  STR_DETAIL_TABLE_ID:   'tbluAki3HiMe1ppg',
  STR_TYPE_TABLE_ID:     'tblfBWxKU8Fh7EMJ',
  DEPT_TABLE_ID:         'tblH112oh1QPLPiZ',
  MASTER_ICO_TABLE_ID:   'tbl53FFpAodzb70G',

  // Status values (exact strings used in Lark Base)
  STATUS_WAITING_MGR:    'Waiting Approval by Mgr',
  STATUS_WAITING_ICO:    'Waiting Create by ICO',
  STATUS_DONE:           'Done Create STR',
  STATUS_REJECT:         'Reject',

  // ICO user open_ids — admins maintain this list manually
  ICO_USER_IDS: ['ou_2dde95ccc246f145e2a4c7b4b60802b3'],

  // Developer open_ids — debug panel hanya muncul untuk user ini
  DEV_USER_IDS: ['ou_6799039c37a416e11c78b3d6417e235e'],

  // Lark App ID (dari Developer Console > Credentials & Basic Info)
  APP_ID: 'cli_aa9317810ab8ded4',

  // Google Apps Script deployment URL
  GAS_URL: 'https://script.google.com/macros/s/AKfycbzrMwaLg05__oyenINj69tvTo43scfDEGgPNjSPHBq--LN0pS-6g6CCElG63pHxLwd7/exec',

  API_BASE: 'https://open.larksuite.com',

  // ADJ Centralization (same STR_BASE_APP_TOKEN, tabel baru)
  ADJ_HEADER_TABLE_ID:  'tblFGno3ONx4BseJ',
  ADJ_DETAIL_TABLE_ID:  'tblUShPPgJW3fqBn',
  ARTICLE_TABLE_ID:     'tblewhldJCfMUQHF',

  // ADJ Status values (exact strings matching Lark Base Single Select options)
  STATUS_ADJ_WAITING_ICO:  'Waiting Create by ICO',
  STATUS_ADJ_NEED_POSTING: 'Need Posting by Mgr',
  STATUS_ADJ_DONE:         'Done Create ADJ',
  STATUS_ADJ_REJECT:       'Reject'
};

// Opsi fetch master data (Master Site & Master ICO) — dipakai semua halaman list.
// Tabel ini ditarik tiap kali halaman dibuka oleh SETIAP user, padahal isinya jarang
// berubah dan cuma 2 kolom yang kepakai. fieldNames memangkas payload (Master Site
// tanpa ini ~592 KB karena ikut bawa avatar/email/NIK yang gak dipakai), cacheTtl
// bikin hasilnya dipakai bareng semua user dari cache GAS.
CONFIG.MASTER_SITE_OPTS = {
  fieldNames: [CONFIG.MASTER_SITE_FIELD, CONFIG.MASTER_SM_USER_FIELD],
  cacheTtl:   600
};
// Mapping MD: kolom 'MD' (Person, multi) di tabel Department. Cache pendek supaya ganti MD cepat berlaku.
CONFIG.MD_OPTS = { fieldNames: ['Dept Name', 'MD'], cacheTtl: 300 };
CONFIG.MASTER_ICO_OPTS = {
  fieldNames: ['Site', 'ICO'],
  cacheTtl:   600
};

// ─── Alur STR V2 — hanya aktif bila home dibuka dengan ?env=test ─────────────
// Tanpa parameter itu, semua nilai di bawah memberi hasil yang sama dengan sebelumnya
// (config.test.js menjaganya). Env uji bertahan selama sesi supaya tombol Home dan
// redirect auth tidak diam-diam kembali ke produksi; keluar dengan membuka home
// dengan ?env=prod (config.test.js menjaganya).
// Aksi GAS larkBatchUpdate tersedia (nyalakan hanya setelah Code.gs baru ter-deploy).
CONFIG.GAS_BATCH = false;
// Detik cache bersama (di GAS) untuk query DAFTAR header (md-list, ip-list, approval, str-list).
// Ratusan user yang membuka daftar yang sama cukup memicu satu panggilan ke Lark (batas Lark
// ~20 req/detik per tabel). Setiap penulisan lewat GAS membatalkan cache tabelnya seketika,
// jadi daftar yang dimuat ulang setelah sebuah aksi tetap segar; perubahan dari luar GAS
// (mis. RPA/edit langsung di Lark) baru terlihat setelah TTL ini habis.
CONFIG.LIST_CACHE_TTL = 20;
CONFIG.FLOW_V2 = false;
// Field 'Koli' di STR Detail hanya ada di Base uji; di produksi tidak boleh diminta.
CONFIG.KOLI_FIELD = false;
// Daftar alasan tolak MD (dropdown tertutup di review MD per item, tolak STR, dan tolak massal). Ditetapkan MD (konfirmasi MD, Des 2026).
CONFIG.MD_REJECT_REASONS = [
  'Stock Availability - Stock Habis',
  'Stock Availability - Stock tidak Cukup',
  'Stock Allocation - Over Stock di Store',
  'Stock Allocation - Tidak Sesuai Koli',
  'Sales Performance - Slow Moving',
  'Sales Performance - Deadstock',
  'Assortment - Tidak Sesuai Market/Grade',
  'Product Status - Discontinued',
  'Display - Tidak Ada SQM',
  'Request - Pengajuan Terduplikasi',
  'Other - Merchandising Decision'
];
// Salin alasan tolak per item ke field teks `MD Reject Reason` di STR Detail. Nyalakan hanya setelah field itu ada di Base.
CONFIG.MD_REJECT_REASON_FIELD = false;
// Field 'Tracking Number' di STR Header (kolom 'Req Tracking Number' pada CSV ZPUPLOADPR). Nyalakan hanya setelah field itu ada di Base.
CONFIG.TRACKING_FIELD = false;
// Field 'RPA Data' di STR Detail baru ada di Base uji; di produksi tidak boleh diminta.
CONFIG.RPA_DATA_FIELD = false;
// Field 'Avg Sales 3M' dan 'Deadstock' di STR Detail baru ada di Base uji; di produksi tidak boleh diminta.
CONFIG.SALES_FIELDS = false;
// Site tambahan yang boleh di-approve oleh open_id tertentu. Kosong di produksi; di mode uji akun developer
// jadi manager site uji (Master Site produksi tidak boleh diubah, dan J999 dkk. tidak ada di sana).
CONFIG.MANAGER_SITE_OVERRIDE = {};
CONFIG.STATUS_AFTER_APPROVE = CONFIG.STATUS_WAITING_ICO;   // alur lama

CONFIG.TEST = {
  GAS_URL:             'https://script.google.com/macros/s/AKfycbzUP288YnQrfwBzZF6R1B9X0bY0dxNdT5t4pAqtAeEaUd1agKssA1-UDVSZfmOXSD2HTQ/exec',
  STR_BASE_APP_TOKEN:  'HhCmbYqmjaYe5qsKTzdlYUasgyc',
  STR_HEADER_TABLE_ID: 'tbl2DtVsgkBGbwM7',
  STR_DETAIL_TABLE_ID: 'tblEqH8IRqBF3aZC',
  DEPT_TABLE_ID:       'tblTk6SnGInDT7tr',
  MASTER_ICO_TABLE_ID: 'tblCowTNNfIoWFoX',
  ADJ_HEADER_TABLE_ID: 'tblOTKd6VUej2MNw',
  ADJ_DETAIL_TABLE_ID: 'tblpsx6GQgDP32Gg'
};

(function () {
  var onHome = location.pathname.indexOf('/home/') !== -1;
  var env = '';
  try {
    var m = location.search.match(/[?&]env=([a-z]+)/);
    if (onHome && m) {
      if (m[1] === 'test') sessionStorage.setItem('_env', 'test');
      else                 sessionStorage.removeItem('_env');   // ?env=prod keluar dari mode uji
    }
    env = sessionStorage.getItem('_env') || '';
  } catch (e) {}
  if (env !== 'test') return;

  var T   = CONFIG.TEST;
  var DEV = CONFIG.DEV_USER_IDS[0];
  // Mode uji memakai deployment GAS salinan (Code.gs baru), bukan GAS produksi.
  CONFIG.GAS_URL             = T.GAS_URL;
  CONFIG.FLOW_V2             = true;
  CONFIG.KOLI_FIELD          = true;
  CONFIG.RPA_DATA_FIELD      = true;
  CONFIG.SALES_FIELDS        = true;
  CONFIG.STR_BASE_APP_TOKEN  = T.STR_BASE_APP_TOKEN;
  CONFIG.STR_HEADER_TABLE_ID = T.STR_HEADER_TABLE_ID;
  CONFIG.STR_DETAIL_TABLE_ID = T.STR_DETAIL_TABLE_ID;
  CONFIG.MASTER_ICO_TABLE_ID = T.MASTER_ICO_TABLE_ID;
  CONFIG.ADJ_HEADER_TABLE_ID = T.ADJ_HEADER_TABLE_ID;
  CONFIG.ADJ_DETAIL_TABLE_ID = T.ADJ_DETAIL_TABLE_ID;
  CONFIG.STATUS_AFTER_APPROVE = 'Approved - Waiting RPA';

  // Mapping MD per department dibaca dari kolom 'MD' (Person) di tabel Department, bukan ditulis di kode.
  CONFIG.DEPT_TABLE_ID       = T.DEPT_TABLE_ID;
  // Peran IP sementara berupa daftar open_id, seperti ICO_USER_IDS. Akun developer supaya seluruh alur bisa diuji.
  CONFIG.IP_USER_IDS = [DEV];
  CONFIG.MANAGER_SITE_OVERRIDE[DEV] = ['J999', 'J347', 'J752', 'J218', 'J383', 'J353', 'J399', 'J474', 'J341'];
})();
