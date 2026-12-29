import React, { useState, useEffect, useCallback } from 'react';
import { Database, Copy, Check, Download, RotateCcw, ShieldCheck, ExternalLink, Terminal, RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react';
import { authFetch } from '../../lib/firebase';

export const SUPABASE_SCHEMA_SQL = `-- ============================================================================
-- SKEMA DATABASE POSTGRESQL / SUPABASE - SI JAJUL
-- Sistem Informasi Jaga Stok & Jalur Logistik
-- Jalankan skrip ini di: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  nip TEXT NOT NULL DEFAULT '',
  nama TEXT NOT NULL,
  jabatan TEXT NOT NULL DEFAULT 'Pegawai',
  unit_kerja TEXT NOT NULL DEFAULT '',
  tempat_tugas TEXT NOT NULL DEFAULT '',
  gudang_id TEXT,
  gudang_nama TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'PEGAWAI',
  username TEXT NOT NULL DEFAULT '',
  status_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  telepon TEXT NOT NULL DEFAULT '',
  password_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY,
  kode_gudang TEXT NOT NULL,
  nama_gudang TEXT NOT NULL,
  tipe_gudang TEXT NOT NULL DEFAULT 'SUB_GUDANG',
  parent_gudang_id TEXT,
  pic_id TEXT,
  pic_nama TEXT NOT NULL DEFAULT '',
  pic_nip TEXT NOT NULL DEFAULT '',
  pic_kontak TEXT NOT NULL DEFAULT '',
  lokasi TEXT NOT NULL DEFAULT '',
  lokasi_pulau TEXT NOT NULL DEFAULT '',
  status_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  keterangan TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  kode TEXT NOT NULL,
  nama TEXT NOT NULL,
  deskripsi TEXT NOT NULL DEFAULT '',
  status_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  kode_barang TEXT NOT NULL,
  nama_barang TEXT NOT NULL,
  kategori_id TEXT NOT NULL,
  kategori_nama TEXT NOT NULL DEFAULT 'Umum',
  satuan TEXT NOT NULL DEFAULT 'Buah',
  merk TEXT NOT NULL DEFAULT '',
  spesifikasi TEXT NOT NULL DEFAULT '',
  stok_minimum INTEGER NOT NULL DEFAULT 0,
  harga_satuan INTEGER NOT NULL DEFAULT 0,
  sumber_anggaran TEXT NOT NULL DEFAULT 'APBD',
  status_aktif BOOLEAN NOT NULL DEFAULT TRUE,
  keterangan TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warehouse_stocks (
  id TEXT PRIMARY KEY,
  gudang_id TEXT NOT NULL,
  barang_id TEXT NOT NULL,
  stok_awal INTEGER NOT NULL DEFAULT 0,
  stok_masuk INTEGER NOT NULL DEFAULT 0,
  stok_keluar INTEGER NOT NULL DEFAULT 0,
  saldo INTEGER NOT NULL DEFAULT 0,
  update_terakhir TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS item_requests (
  id TEXT PRIMARY KEY,
  nomor_permintaan TEXT NOT NULL,
  tanggal_permintaan TEXT NOT NULL,
  pemohon_id TEXT NOT NULL DEFAULT '',
  pemohon_nama TEXT NOT NULL DEFAULT '',
  pemohon_nip TEXT NOT NULL DEFAULT '',
  pemohon_jabatan TEXT NOT NULL DEFAULT '',
  tempat_tugas TEXT NOT NULL DEFAULT '',
  gudang_asal_id TEXT NOT NULL DEFAULT '',
  gudang_asal_nama TEXT NOT NULL DEFAULT '',
  gudang_tujuan_id TEXT NOT NULL DEFAULT '',
  gudang_tujuan_nama TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DIAJUKAN',
  catatan_pemohon TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  approver_id TEXT,
  approver_nama TEXT,
  tanggal_approval TEXT,
  catatan_approval TEXT,
  nomor_dropping TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS droppings (
  id TEXT PRIMARY KEY,
  nomor_dropping TEXT NOT NULL,
  permintaan_id TEXT NOT NULL DEFAULT '',
  nomor_permintaan TEXT NOT NULL DEFAULT '',
  tanggal_dropping TEXT NOT NULL,
  gudang_asal_id TEXT NOT NULL DEFAULT '',
  gudang_asal_nama TEXT NOT NULL DEFAULT '',
  gudang_tujuan_id TEXT NOT NULL DEFAULT '',
  gudang_tujuan_nama TEXT NOT NULL DEFAULT '',
  petugas_pengirim_id TEXT NOT NULL DEFAULT '',
  petugas_pengirim_nama TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DIKIRIM',
  keterangan TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  nomor_bast TEXT,
  nomor_sbbk TEXT,
  tanggal_penerimaan TEXT,
  penerima_id TEXT,
  penerima_nama TEXT,
  catatan_penerima TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_transactions (
  id TEXT PRIMARY KEY,
  tanggal TEXT NOT NULL,
  nomor_transaksi TEXT NOT NULL,
  gudang_id TEXT NOT NULL,
  gudang_nama TEXT NOT NULL DEFAULT '',
  barang_id TEXT NOT NULL,
  barang_nama TEXT NOT NULL DEFAULT '',
  kode_barang TEXT NOT NULL DEFAULT '',
  satuan TEXT NOT NULL DEFAULT 'Buah',
  jenis_transaksi TEXT NOT NULL,
  masuk INTEGER NOT NULL DEFAULT 0,
  keluar INTEGER NOT NULL DEFAULT 0,
  saldo_sebelumnya INTEGER NOT NULL DEFAULT 0,
  saldo_akhir INTEGER NOT NULL DEFAULT 0,
  user_id TEXT NOT NULL DEFAULT '',
  user_nama TEXT NOT NULL DEFAULT '',
  referensi_dokumen TEXT,
  sumber_anggaran TEXT,
  harga_satuan INTEGER,
  keterangan TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bast_docs (
  id TEXT PRIMARY KEY,
  nomor_bast TEXT NOT NULL,
  dropping_id TEXT NOT NULL DEFAULT '',
  nomor_dropping TEXT NOT NULL DEFAULT '',
  tanggal TEXT NOT NULL,
  pihak_pertama_id TEXT NOT NULL DEFAULT '',
  pihak_pertama_nama TEXT NOT NULL DEFAULT '',
  pihak_pertama_nip TEXT NOT NULL DEFAULT '',
  pihak_pertama_jabatan TEXT NOT NULL DEFAULT '',
  pihak_kedua_id TEXT NOT NULL DEFAULT '',
  pihak_kedua_nama TEXT NOT NULL DEFAULT '',
  pihak_kedua_nip TEXT NOT NULL DEFAULT '',
  pihak_kedua_jabatan TEXT NOT NULL DEFAULT '',
  gudang_asal_id TEXT NOT NULL DEFAULT '',
  gudang_asal_nama TEXT NOT NULL DEFAULT '',
  gudang_tujuan_id TEXT NOT NULL DEFAULT '',
  gudang_tujuan_nama TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  keterangan TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sbbk_docs (
  id TEXT PRIMARY KEY,
  nomor_sbbk TEXT NOT NULL,
  dropping_id TEXT NOT NULL DEFAULT '',
  nomor_dropping TEXT NOT NULL DEFAULT '',
  tanggal TEXT NOT NULL,
  gudang_asal_id TEXT NOT NULL DEFAULT '',
  gudang_asal_nama TEXT NOT NULL DEFAULT '',
  gudang_tujuan_id TEXT NOT NULL DEFAULT '',
  gudang_tujuan_nama TEXT NOT NULL DEFAULT '',
  petugas_gudang_id TEXT NOT NULL DEFAULT '',
  petugas_gudang_nama TEXT NOT NULL DEFAULT '',
  penerima_nama TEXT NOT NULL DEFAULT '',
  penerima_nip TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  keterangan TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mutations (
  id TEXT PRIMARY KEY,
  nomor_mutasi TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  gudang_asal_id TEXT NOT NULL DEFAULT '',
  gudang_asal_nama TEXT NOT NULL DEFAULT '',
  gudang_tujuan_id TEXT NOT NULL DEFAULT '',
  gudang_tujuan_nama TEXT NOT NULL DEFAULT '',
  barang_id TEXT NOT NULL DEFAULT '',
  kode_barang TEXT NOT NULL DEFAULT '',
  nama_barang TEXT NOT NULL DEFAULT '',
  satuan TEXT NOT NULL DEFAULT 'Buah',
  jumlah INTEGER NOT NULL DEFAULT 0,
  alasan TEXT NOT NULL DEFAULT '',
  petugas_id TEXT NOT NULL DEFAULT '',
  petugas_nama TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'MENUNGGU_APPROVAL',
  approver_id TEXT,
  approver_nama TEXT,
  catatan_approval TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_opnames (
  id TEXT PRIMARY KEY,
  nomor_opname TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  gudang_id TEXT NOT NULL DEFAULT '',
  gudang_nama TEXT NOT NULL DEFAULT '',
  petugas_id TEXT NOT NULL DEFAULT '',
  petugas_nama TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT',
  keterangan TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  approver_nama TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS item_proposals (
  id TEXT PRIMARY KEY,
  nomor_usulan TEXT NOT NULL,
  tanggal_usulan TEXT NOT NULL,
  pemohon_id TEXT NOT NULL DEFAULT '',
  pemohon_nama TEXT NOT NULL DEFAULT '',
  pemohon_nip TEXT,
  pemohon_jabatan TEXT NOT NULL DEFAULT '',
  unit_kerja TEXT NOT NULL DEFAULT '',
  tempat_tugas TEXT NOT NULL DEFAULT '',
  nama_barang TEXT NOT NULL,
  kategori_id TEXT NOT NULL DEFAULT '',
  kategori_nama TEXT NOT NULL DEFAULT '',
  spesifikasi TEXT NOT NULL DEFAULT '',
  merk_rekomendasi TEXT,
  jumlah_diusulkan INTEGER NOT NULL DEFAULT 0,
  satuan TEXT NOT NULL DEFAULT 'Buah',
  estimasi_harga_satuan INTEGER NOT NULL DEFAULT 0,
  estimasi_total_harga INTEGER NOT NULL DEFAULT 0,
  alasan_pengusulan TEXT NOT NULL DEFAULT '',
  prioritas TEXT NOT NULL DEFAULT 'SEDANG',
  urgensi TEXT,
  link_referensi TEXT,
  status TEXT NOT NULL DEFAULT 'DIAJUKAN',
  catatan_approval TEXT,
  approver_id TEXT,
  approver_nama TEXT,
  tanggal_approval TEXT,
  nomor_dpa_rekening TEXT,
  sudah_masuk_master_barang BOOLEAN DEFAULT FALSE,
  master_barang_id_generated TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL DEFAULT '',
  user_id TEXT NOT NULL DEFAULT '',
  user_nama TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT '',
  module TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  nomor_transaksi TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'ALL',
  gudang_id TEXT,
  judul TEXT NOT NULL,
  pesan TEXT NOT NULL,
  tipe TEXT NOT NULL DEFAULT 'INFO',
  link_target TEXT,
  dibaca BOOLEAN NOT NULL DEFAULT FALSE,
  waktu TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_configs (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indeks Performa
CREATE INDEX IF NOT EXISTS idx_users_username ON users (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_users_nip ON users (nip);
CREATE INDEX IF NOT EXISTS idx_warehouse_stocks_gudang_barang ON warehouse_stocks (gudang_id, barang_id);
CREATE INDEX IF NOT EXISTS idx_stock_transactions_barang ON stock_transactions (barang_id, gudang_id);
CREATE INDEX IF NOT EXISTS idx_item_requests_status ON item_requests (status);
CREATE INDEX IF NOT EXISTS idx_droppings_status ON droppings (status);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications (user_id, dibaca);
`;

interface ConnectionStatusResponse {
  connected: boolean;
  tableCount: number;
  source: {
    mode: 'external_url' | 'host_vars';
    provider: 'supabase' | 'cloud_sql' | 'postgresql';
    sslEnabled: boolean;
    detectedSecrets: {
      hasSupabaseDbUrl: boolean;
      hasDatabaseUrl: boolean;
      hasSqlHostVars: boolean;
      hasSupabaseApiKeys: boolean;
    };
  };
}

export const SupabaseSqlEditorTab: React.FC = () => {
  const [sqlText, setSqlText] = useState(SUPABASE_SCHEMA_SQL);
  const [copied, setCopied] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [connStatus, setConnStatus] = useState<ConnectionStatusResponse | null>(null);

  const checkConnection = useCallback(async () => {
    setStatusLoading(true);
    setStatusError('');
    try {
      const res = await authFetch('/api/db/connection-status');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusError(data.error || 'Gagal memeriksa status koneksi database.');
        return;
      }
      setConnStatus(data as ConnectionStatusResponse);
    } catch {
      setStatusError('Tidak dapat menghubungi server aplikasi.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    checkConnection();
  }, [checkConnection]);

  const handleCopySql = async () => {
    await navigator.clipboard.writeText(sqlText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleDownloadSql = () => {
    const blob = new Blob([sqlText], { type: 'application/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'schema_supabase.sql';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleResetSql = () => {
    setSqlText(SUPABASE_SCHEMA_SQL);
  };

  const lineCount = sqlText.split('\n').length;

  return (
    <div className="space-y-5">
      {/* Info Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center flex-shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                SQL Editor &amp; Skema Koneksi Supabase (PostgreSQL)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Skrip SQL lengkap untuk membuat 16 tabel SI JAJUL beserta indeks di proyek Supabase Anda agar strukturnya sama persis dengan database aktif aplikasi.
              </p>
            </div>
          </div>

          <a
            href="https://supabase.com/dashboard"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold whitespace-nowrap self-start sm:self-center"
          >
            <span>Buka Supabase</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Live Server Connection Status Card */}
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
              {connStatus?.connected ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              )}
              <span>Status Koneksi Database Aktif</span>
            </div>
            <button
              type="button"
              onClick={checkConnection}
              disabled={statusLoading}
              className="px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
              <span>{statusLoading ? 'Memeriksa...' : 'Cek Status Koneksi'}</span>
            </button>
          </div>

          {statusError && (
            <div className="text-xs text-rose-700 font-medium">{statusError}</div>
          )}

          {connStatus && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Status</div>
                <div className={`font-extrabold mt-0.5 ${connStatus.connected ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {connStatus.connected ? 'Terhubung' : 'Belum Terhubung'}
                </div>
              </div>
              <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Sumber Database</div>
                <div className="font-extrabold text-slate-800 mt-0.5">
                  {connStatus.source.provider === 'supabase'
                    ? 'Supabase (PostgreSQL)'
                    : connStatus.source.provider === 'cloud_sql'
                    ? 'Cloud SQL Bawaan (PostgreSQL)'
                    : 'PostgreSQL Eksternal'}
                </div>
              </div>
              <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Jumlah Tabel Public</div>
                <div className="font-extrabold text-slate-800 mt-0.5">
                  {connStatus.tableCount} tabel
                </div>
              </div>
            </div>
          )}

          {connStatus && connStatus.source.provider !== 'supabase' && (
            <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3 leading-relaxed">
              {connStatus.source.detectedSecrets.hasSupabaseApiKeys && !connStatus.source.detectedSecrets.hasDatabaseUrl && !connStatus.source.detectedSecrets.hasSupabaseDbUrl ? (
                <span>
                  Terdeteksi kunci API Supabase (<strong>SUPABASE_URL / ANON_KEY</strong>), tetapi backend ini memakai koneksi langsung PostgreSQL. Tambahkan Secret bernama <code className="font-mono font-bold bg-amber-100 px-1 rounded">DATABASE_URL</code> atau <code className="font-mono font-bold bg-amber-100 px-1 rounded">SUPABASE_DB_URL</code> berisi URI <strong>Session pooler</strong> dari Supabase, lalu muat ulang server.
                </span>
              ) : (
                <span>
                  Saat ini aplikasi masih terhubung ke database PostgreSQL bawaan (Cloud SQL). Secret <code className="font-mono font-bold bg-amber-100 px-1 rounded">DATABASE_URL</code> / <code className="font-mono font-bold bg-amber-100 px-1 rounded">SUPABASE_DB_URL</code> belum terdeteksi di server. Pastikan nama Secret tepat, nilainya memakai URI <strong>Session pooler</strong> Supabase, lalu simpan dan muat ulang server.
                </span>
              )}
            </div>
          )}
        </div>

        {/* Steps Guide */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <div className="font-bold text-slate-800">1. Buat 16 Tabel di Supabase</div>
            <p className="text-slate-600 leading-relaxed">
              Klik <strong>Salin SQL</strong> di bawah, buka Supabase Dashboard &rarr; <strong>SQL Editor</strong> &rarr; <strong>New Query</strong> &rarr; tempel &rarr; klik <strong>Run</strong>.
            </p>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <div className="font-bold text-slate-800">2. Ambil URI Session Pooler</div>
            <p className="text-slate-600 leading-relaxed">
              Di Supabase klik tombol <strong>Connect</strong> &rarr; pilih <strong>Session pooler</strong> (bukan Direct connection jika IPv4) &rarr; salin URI <code className="font-mono text-[10px] bg-slate-200 px-1 rounded">postgresql://...</code> dan ganti <code className="font-mono text-[10px] bg-slate-200 px-1 rounded">[YOUR-PASSWORD]</code> dengan password database Anda.
            </p>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <div className="font-bold text-slate-800">3. Simpan di Panel Secrets</div>
            <p className="text-slate-600 leading-relaxed">
              Tambahkan Secret bernama <code className="font-mono text-[11px] bg-slate-200 px-1 rounded font-bold">DATABASE_URL</code> (atau <code className="font-mono text-[11px] bg-slate-200 px-1 rounded font-bold">SUPABASE_DB_URL</code>), simpan, lalu restart/muat ulang aplikasi.
            </p>
          </div>
        </div>

        {/* Security Notice */}
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs text-emerald-900">
          <ShieldCheck className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Demi keamanan, aplikasi tidak meminta atau menyimpan kunci rahasia/password database Supabase di browser, dan hanya membaca kredensial dari environment server (<code className="font-mono text-[11px]">DATABASE_URL</code> / <code className="font-mono text-[11px]">SUPABASE_DB_URL</code>).
          </p>
        </div>
      </div>

      {/* SQL Editor Panel */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-900 border-b border-slate-800">
          <div className="flex items-center gap-2 text-xs text-slate-200 font-mono font-bold">
            <Terminal className="w-4 h-4 text-emerald-400" />
            <span>schema_supabase.sql</span>
            <span className="text-[10px] font-sans font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-400">
              {lineCount} baris &bull; 16 tabel
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleResetSql}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Standar</span>
            </button>

            <button
              id="btn-copy-supabase-sql"
              type="button"
              onClick={handleCopySql}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'SQL Disalin!' : 'Salin SQL'}</span>
            </button>

            <button
              id="btn-download-supabase-sql"
              type="button"
              onClick={handleDownloadSql}
              className="px-3 py-1.5 bg-teal-700 hover:bg-teal-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh .sql</span>
            </button>
          </div>
        </div>

        <textarea
          aria-label="Editor SQL Supabase"
          spellCheck={false}
          value={sqlText}
          onChange={(e) => setSqlText(e.target.value)}
          className="w-full h-[520px] p-4 bg-slate-950 text-emerald-300 font-mono text-xs leading-relaxed focus:outline-none resize-y"
        />
      </div>
    </div>
  );
};
