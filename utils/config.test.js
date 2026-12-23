const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const code = fs.readFileSync(path.join(__dirname, 'config.js'), 'utf8');

// Jalankan config.js dengan location dan sessionStorage palsu; kembalikan CONFIG dan isi storage.
function load(pathname, search, stored) {
  const store = Object.assign({}, stored || {});
  const sessionStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const location = { pathname, search };
  const CONFIG = new Function('location', 'sessionStorage', code + '\n;return CONFIG;')(location, sessionStorage);
  return { CONFIG, store };
}

const PROD = {
  STR_BASE_APP_TOKEN: 'Z0BrbJIloaJtSxsOTY4lOsQagEb',
  STR_HEADER_TABLE_ID: 'tblQ7qPdqgZ6QcOg',
  STR_DETAIL_TABLE_ID: 'tbluAki3HiMe1ppg',
  MASTER_ICO_TABLE_ID: 'tbl53FFpAodzb70G',
  ADJ_HEADER_TABLE_ID: 'tblFGno3ONx4BseJ',
  ADJ_DETAIL_TABLE_ID: 'tblUShPPgJW3fqBn',
  DEPT_TABLE_ID: 'tblH112oh1QPLPiZ'
};

test('default (tanpa env) = produksi persis, flag mati', () => {
  const { CONFIG } = load('/str-request/lark-mini-app/pages/home/index.html', '');
  assert.strictEqual(CONFIG.FLOW_V2, false);
  assert.strictEqual(CONFIG.STATUS_AFTER_APPROVE, 'Waiting Create by ICO');
  Object.keys(PROD).forEach((k) => assert.strictEqual(CONFIG[k], PROD[k], k));
});

test('?env=test di home menyalakan flag dan menimpa Base', () => {
  const { CONFIG, store } = load('/str-request/lark-mini-app/pages/home/index.html', '?env=test');
  assert.strictEqual(CONFIG.FLOW_V2, true);
  assert.strictEqual(CONFIG.STATUS_AFTER_APPROVE, 'Approved - Waiting RPA');
  assert.strictEqual(store._env, 'test');
  assert.notStrictEqual(CONFIG.STR_BASE_APP_TOKEN, PROD.STR_BASE_APP_TOKEN);
  assert.ok(!/FILL_FROM_TASK_0/.test(CONFIG.STR_BASE_APP_TOKEN), 'nilai Base uji belum diisi');
  ['STR_HEADER_TABLE_ID', 'STR_DETAIL_TABLE_ID', 'MASTER_ICO_TABLE_ID', 'ADJ_HEADER_TABLE_ID', 'ADJ_DETAIL_TABLE_ID']
    .forEach((k) => {
      assert.notStrictEqual(CONFIG[k], PROD[k], k + ' masih ID produksi');
      assert.ok(!/FILL_FROM_TASK_0/.test(CONFIG[k]), k + ' belum diisi');
    });
  assert.ok(CONFIG.IP_USER_IDS.length > 0);
  assert.strictEqual(CONFIG.DEPT_TABLE_ID, 'tblTk6SnGInDT7tr');
  assert.strictEqual(CONFIG.MD_MAP, undefined);   // mapping MD dari Base, bukan dari kode
});

test('halaman non-home mengikuti env yang tersimpan', () => {
  const { CONFIG } = load('/str-request/lark-mini-app/pages/md-list/index.html', '', { _env: 'test' });
  assert.strictEqual(CONFIG.FLOW_V2, true);
});

test('home tanpa parameter env mempertahankan env tersimpan', () => {
  const { CONFIG, store } = load('/str-request/lark-mini-app/pages/home/index.html', '', { _env: 'test' });
  assert.strictEqual(CONFIG.FLOW_V2, true);
  assert.strictEqual(store._env, 'test');
});

test('home dengan ?env=prod menghapus env tersimpan', () => {
  const { CONFIG, store } = load('/str-request/lark-mini-app/pages/home/index.html', '?env=prod', { _env: 'test' });
  assert.strictEqual(CONFIG.FLOW_V2, false);
  assert.ok(!('_env' in store));
  Object.keys(PROD).forEach((k) => assert.strictEqual(CONFIG[k], PROD[k], k));
});

test('nilai env selain test diabaikan', () => {
  const { CONFIG } = load('/str-request/lark-mini-app/pages/home/index.html', '?env=prod');
  assert.strictEqual(CONFIG.FLOW_V2, false);
});

test('GAS_URL: produksi tanpa env, salinan GAS hanya di ?env=test', () => {
  const prod = load('/str-request/lark-mini-app/pages/home/index.html', '').CONFIG;
  const uji  = load('/str-request/lark-mini-app/pages/home/index.html', '?env=test').CONFIG;
  assert.ok(prod.GAS_URL.indexOf('AKfycbzrMwaLg05') !== -1, 'GAS produksi berubah');
  assert.ok(uji.GAS_URL.indexOf('AKfycbzUP288') !== -1);
  assert.notStrictEqual(uji.GAS_URL, prod.GAS_URL);
});

test('KOLI_FIELD: mati di produksi, menyala hanya di ?env=test', () => {
  assert.strictEqual(load('/x/pages/home/index.html', '').CONFIG.KOLI_FIELD, false);
  assert.strictEqual(load('/x/pages/home/index.html', '?env=test').CONFIG.KOLI_FIELD, true);
  assert.strictEqual(load('/x/pages/md-detail/index.html', '', { _env: 'test' }).CONFIG.KOLI_FIELD, true);
});

test('RPA_DATA_FIELD: mati di produksi, menyala hanya di ?env=test', () => {
  assert.strictEqual(load('/x/pages/home/index.html', '').CONFIG.RPA_DATA_FIELD, false);
  assert.strictEqual(load('/x/pages/home/index.html', '?env=test').CONFIG.RPA_DATA_FIELD, true);
});

test('SALES_FIELDS: mati di produksi, menyala hanya di ?env=test', () => {
  assert.strictEqual(load('/x/pages/home/index.html', '').CONFIG.SALES_FIELDS, false);
  assert.strictEqual(load('/x/pages/home/index.html', '?env=test').CONFIG.SALES_FIELDS, true);
  assert.strictEqual(load('/x/pages/md-detail/index.html', '', { _env: 'test' }).CONFIG.SALES_FIELDS, true);
});

test('MANAGER_SITE_OVERRIDE: kosong di produksi, akun developer jadi manager site uji hanya di ?env=test', () => {
  const prod = load('/x/pages/home/index.html', '').CONFIG;
  assert.deepStrictEqual(prod.MANAGER_SITE_OVERRIDE, {});
  const uji = load('/x/pages/home/index.html', '?env=test').CONFIG;
  const dev = uji.DEV_USER_IDS[0];
  assert.deepStrictEqual(uji.MANAGER_SITE_OVERRIDE[dev], ['J999', 'J347', 'J752', 'J218', 'J383', 'J353', 'J399', 'J474', 'J341']);
  assert.strictEqual(Object.keys(uji.MANAGER_SITE_OVERRIDE).length, 1);
});

test('LIST_CACHE_TTL: detik cache daftar bersama, angka positif', () => {
  const { CONFIG } = load('/pages/home/index.html', '');
  assert.strictEqual(typeof CONFIG.LIST_CACHE_TTL, 'number');
  assert.ok(CONFIG.LIST_CACHE_TTL > 0);
});

test('MD_REJECT_REASONS: 11 alasan dari MD, tanpa duplikat, berlaku di produksi maupun uji', () => {
  const FLOW = require('./flow.js');
  ['', '?env=test'].forEach((q) => {
    const list = load('/str-request/lark-mini-app/pages/home/index.html', q).CONFIG.MD_REJECT_REASONS;
    assert.strictEqual(list.length, 11);
    assert.strictEqual(new Set(list.map((x) => x.toLowerCase())).size, 11);
    list.forEach((r, i) => assert.strictEqual(FLOW.validateMdRejectReasons([{ seq: i + 1, d: 'reject', r }], list).ok, true));
  });
});
