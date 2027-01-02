import React, { useState, useEffect } from 'react';
import {
  Building2,
  Shield,
  ArrowRight,
  MapPin,
  Sparkles,
  AlertCircle,
  Ship,
  Layers,
  ShieldCheck,
  Loader2,
  User as UserIcon,
  Lock,
  Eye,
  EyeOff,
  Mail,
  Link2,
  Copy,
  Check,
  RefreshCw,
  Code2,
  Download,
  X,
} from 'lucide-react';
import { setSessionToken } from '../lib/firebase';
import { gasService } from '../services/gasService';
import { storageService } from '../services/storageService';
import { GOOGLE_APPS_SCRIPT_CODE } from '../data/gasCode';
import type { User as UserType } from '../types';

interface LoginViewProps {
  onLoginSuccess: (user: UserType) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [authMode, setAuthMode] = useState<'checking' | 'gas' | 'unconfigured'>('checking');
  const [hasUsers, setHasUsers] = useState<boolean | null>(null);
  const [hasSuperAdmin, setHasSuperAdmin] = useState<boolean>(true);
  const [needsUpgrade, setNeedsUpgrade] = useState<boolean>(false);
  const [activeForm, setActiveForm] = useState<'login' | 'setup'>('login');
  const [errorMessage, setErrorMessage] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Inline GAS URL helper & v3.3 script viewer/copy helper
  const [showGasConnect, setShowGasConnect] = useState(false);
  const [showGasCodeModal, setShowGasCodeModal] = useState(false);
  const [gasUrlInput, setGasUrlInput] = useState('');
  const [copiedGasCode, setCopiedGasCode] = useState(false);

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run Super Admin setup state (shown when no active password-enabled Super Admin exists in GAS)
  const [setupNama, setSetupNama] = useState('');
  const [setupUsername, setSetupUsername] = useState('superadmin');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');

  const detectGasBackend = async () => {
    setAuthMode('checking');
    setErrorMessage('');
    setNoticeMessage('');
    setNeedsUpgrade(false);

    const gasCfg = await gasService.ensureConfigLoaded();
    setGasUrlInput(gasCfg.webAppUrl || '');

    const gasStatus = await gasService.checkAuthStatus();
    if (gasStatus.supported) {
      setAuthMode('gas');
      setHasUsers(gasStatus.hasUsers);
      setHasSuperAdmin(gasStatus.hasSuperAdmin);
      setActiveForm(!gasStatus.hasSuperAdmin ? 'setup' : 'login');
      if (gasStatus.hasUsers && !gasStatus.hasPasswordUsers) {
        setNoticeMessage(
          'Belum ada akun yang memiliki kata sandi di Google Spreadsheet. Gunakan formulir Buat Super Admin atau menu "SI JAJUL → 3. Buat / Reset Super Admin" di Spreadsheet Anda.'
        );
      }
    } else {
      setAuthMode('unconfigured');
      setHasUsers(true);
      setHasSuperAdmin(true);
      setNeedsUpgrade(Boolean(gasStatus.needsUpgrade));
      setActiveForm('login');
      setNoticeMessage(
        gasStatus.message ||
          'Pastikan URL Web App Google Apps Script (Code.gs v3.3) sudah terhubung dan di-deploy sebagai "Anyone".'
      );
    }
  };

  useEffect(() => {
    void detectGasBackend();
  }, []);

  const finishAuthenticatedSession = (user: UserType) => {
    storageService.setCurrentUser(user);
    onLoginSuccess(user);
    // Sync full Spreadsheet data in the background so login opens the dashboard immediately
    void gasService.syncAllFromSheets(true).catch(() => {});
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setErrorMessage('Username/NIP dan password wajib diisi.');
      return;
    }

    setIsLoading(true);
    try {
      const { token, user } = await gasService.loginWithPassword(cleanUser, password);
      setSessionToken(token);
      finishAuthenticatedSession(user);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Username/NIP atau password tidak sesuai di Google Apps Script.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConnectGas = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    const trimmed = gasUrlInput.trim();
    if (!trimmed) {
      setErrorMessage('Masukkan URL Web App Google Apps Script (berakhiran /exec).');
      return;
    }
    setIsLoading(true);
    try {
      gasService.saveConfig({ webAppUrl: trimmed });
      const status = await gasService.checkAuthStatus();
      if (!status.supported) {
        setNeedsUpgrade(Boolean(status.needsUpgrade));
        setErrorMessage(
          status.message ||
            'URL merespons tetapi belum mendukung login v3.3. Perbarui Code.gs di Apps Script lalu deploy ulang versi baru.'
        );
        return;
      }
      // Persist globally so every other browser automatically uses this GAS URL
      const globalRes = await gasService.saveGlobalGasUrl(trimmed);
      setAuthMode('gas');
      setNeedsUpgrade(false);
      setHasUsers(status.hasUsers);
      setHasSuperAdmin(status.hasSuperAdmin);
      setActiveForm(!status.hasSuperAdmin ? 'setup' : 'login');
      setShowGasConnect(false);
      setNoticeMessage(
        globalRes.savedGlobally
          ? 'Berhasil terhubung & disimpan secara global! Semua browser sekarang otomatis memakai Google Apps Script ini.'
          : 'Berhasil terhubung ke Google Apps Script v3.3. Silakan masuk atau buat akun Super Admin.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyGasCode = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = GOOGLE_APPS_SCRIPT_CODE;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedGasCode(true);
    setTimeout(() => setCopiedGasCode(false), 2500);
  };

  const handleDownloadGasCode = () => {
    const blob = new Blob([GOOGLE_APPS_SCRIPT_CODE], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!setupNama.trim()) {
      setErrorMessage('Nama lengkap administrator wajib diisi.');
      return;
    }
    if (setupUsername.trim().length < 3) {
      setErrorMessage('Username minimal 3 karakter.');
      return;
    }
    if (setupPassword.length < 6) {
      setErrorMessage('Password minimal 6 karakter.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setErrorMessage('Konfirmasi password tidak cocok.');
      return;
    }

    setIsLoading(true);
    try {
      const payload = {
        username: setupUsername.trim(),
        nama: setupNama.trim(),
        email: setupEmail.trim() || undefined,
        password: setupPassword,
      };
      const { token, user } = await gasService.bootstrapFirstAdmin(payload);
      setSessionToken(token);
      setHasUsers(true);
      setHasSuperAdmin(true);
      await finishAuthenticatedSession(user);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal membuat akun Super Admin pertama di Google Spreadsheet.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/3 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-teal-800/20 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-1/4 right-1/3 translate-x-1/2 translate-y-1/2 w-[450px] h-[450px] bg-emerald-900/15 rounded-full blur-3xl pointer-events-none"></div>

      <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-0 bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden relative z-10">
        {/* Left Side: Official Branding & App Profile */}
        <div className="lg:col-span-5 bg-gradient-to-b from-teal-950 via-slate-900 to-slate-950 p-6 sm:p-9 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800 text-white relative">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-12 h-12 bg-teal-800/90 rounded-2xl flex items-center justify-center border border-teal-500/60 shadow-lg flex-shrink-0">
                <Building2 className="w-6 h-6 text-teal-100" />
              </div>
              <div>
                <div className="text-[10px] font-extrabold tracking-widest text-teal-300 uppercase leading-tight">
                  Pemerintah Provinsi DKI Jakarta
                </div>
                <div className="text-xs text-slate-300 font-bold leading-tight mt-0.5">
                  Dinas Kesehatan • Sudin Kepulauan Seribu
                </div>
              </div>
            </div>

            <div className="space-y-2 mb-6">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-900/80 border border-teal-600/50 text-teal-200 text-[11px] font-bold">
                <Sparkles className="w-3 h-3 text-amber-300" />
                Database Google Spreadsheet (GAS)
              </div>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white leading-none">
                SI JAJUL
              </h1>
              <p className="text-xs sm:text-sm font-bold text-teal-400 leading-snug">
                Sistem Informasi Jaga Stok dan Jalur Logistik Puskesmas Kepulauan Seribu Selatan
              </p>
            </div>

            <div className="space-y-2.5 text-xs text-slate-300 pt-3 border-t border-slate-800/80">
              <p className="leading-relaxed text-slate-400 text-[11.5px]">
                Seluruh data login, akun pengguna, saldo stok obat, alkes, BHP, permintaan berjenjang, dropping antar pulau, BAST &amp; SBBK terhubung langsung ke Google Spreadsheet melalui Google Apps Script.
              </p>

              <div className="space-y-2 pt-2">
                <div className="flex items-start gap-2 text-slate-300">
                  <Ship className="w-4 h-4 text-teal-400 flex-shrink-0 mt-0.5" />
                  <span className="text-[11px]">Distribusi Logistik Antar Pulau Terintegrasi</span>
                </div>
                <div className="flex items-start gap-2 text-slate-300">
                  <Layers className="w-4 h-4 text-teal-400 flex-shrink-0 mt-0.5" />
                  <span className="text-[11px]">Satu Database Google Sheets di Semua Browser</span>
                </div>
                <div className="flex items-start gap-2 text-slate-300">
                  <ShieldCheck className="w-4 h-4 text-teal-400 flex-shrink-0 mt-0.5" />
                  <span className="text-[11px]">Audit Trail, Kartu Stok Digital, &amp; Dokumen Resmi</span>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-800/70">
              <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-2 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-teal-400" />
                Cakupan Layanan Wilayah Pulau:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['Gudang Induk KSS', 'P. Tidung', 'P. Pari', 'P. Lancang', 'P. Untung Jawa', 'P. Payung'].map((p) => (
                  <span
                    key={p}
                    className="px-2 py-0.5 bg-slate-800/90 text-slate-300 text-[10px] font-semibold rounded-md border border-slate-700"
                  >
                    {p}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-slate-800/80 text-[10px] text-slate-500 flex items-center justify-between">
            <span>SI JAJUL</span>
            <span>Tahun Anggaran 2026</span>
          </div>
        </div>

        {/* Right Side: GAS Username/Password Login or First-Run Super Admin Setup */}
        <div className="lg:col-span-7 p-6 sm:p-10 bg-slate-900 flex flex-col justify-between">
          <div className="flex-1 flex flex-col justify-center">
            {authMode === 'checking' || hasUsers === null ? (
              <div className="py-12 flex items-center justify-center gap-2.5 text-slate-400 text-sm">
                <Loader2 className="w-5 h-5 animate-spin text-teal-400" />
                <span>Menghubungkan ke Google Apps Script...</span>
              </div>
            ) : !hasSuperAdmin && activeForm === 'setup' ? (
              <>
                <div className="mb-4 flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => { setActiveForm('setup'); setErrorMessage(''); }}
                    className="flex-1 py-2 rounded-lg text-xs font-bold bg-teal-600 text-white cursor-pointer"
                  >
                    Buat Super Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => { setActiveForm('login'); setErrorMessage(''); }}
                    className="flex-1 py-2 rounded-lg text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                  >
                    Masuk Akun Ada
                  </button>
                </div>

                <div className="mb-5">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-950/70 border border-amber-700/60 text-amber-200 text-[10px] font-bold uppercase tracking-wider mb-2">
                    Setup Super Admin Pertama (GAS)
                  </div>
                  <h2 className="text-xl font-extrabold text-white">
                    Buat Akun Super Admin
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Akun ini akan langsung tersimpan di Google Spreadsheet Anda. Setelah aktif, Anda langsung masuk sebagai Super Admin untuk membuat akun pegawai lainnya di menu Manajemen Pengguna.
                  </p>
                </div>

                {errorMessage && (
                  <div className="mb-4 p-3 bg-rose-950/80 border border-rose-700/80 text-rose-200 rounded-xl text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 space-y-2">
                      <div className="font-medium">{errorMessage}</div>
                      {(errorMessage.toLowerCase().includes('tidak dikenali') ||
                        errorMessage.toLowerCase().includes('v3.3') ||
                        errorMessage.toLowerCase().includes('v3.2') ||
                        errorMessage.toLowerCase().includes('setupsuperadmin')) && (
                        <button
                          type="button"
                          onClick={() => setShowGasCodeModal(true)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 rounded-lg text-[11px] font-bold text-rose-100 cursor-pointer"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          <span>Lihat &amp; Salin Code.gs v3.3</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <form onSubmit={handleBootstrapAdmin} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Nama Lengkap *</label>
                      <input
                        id="input-setup-nama"
                        type="text"
                        required
                        value={setupNama}
                        onChange={(e) => setSetupNama(e.target.value)}
                        placeholder="Nama Administrator"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Username Login *</label>
                      <input
                        id="input-setup-username"
                        type="text"
                        required
                        value={setupUsername}
                        onChange={(e) => setSetupUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                        placeholder="superadmin"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white font-mono placeholder:text-slate-500 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">Email (Opsional)</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="input-setup-email"
                        type="email"
                        value={setupEmail}
                        onChange={(e) => setSetupEmail(e.target.value)}
                        placeholder="admin@puskesmas.go.id"
                        className="w-full pl-10 pr-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Password *</label>
                      <input
                        id="input-setup-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Ulangi Password *</label>
                      <input
                        id="input-setup-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={setupConfirmPassword}
                        onChange={(e) => setSetupConfirmPassword(e.target.value)}
                        placeholder="Ulangi password"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      />
                    </div>
                  </div>

                  <button
                    id="btn-submit-setup-admin"
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-3 bg-teal-600 hover:bg-teal-500 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer disabled:opacity-60"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menyimpan ke Spreadsheet...</span>
                      </>
                    ) : (
                      <>
                        <span>Buat Akun Super Admin &amp; Masuk</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              </>
            ) : (
              <>
                {!hasSuperAdmin && (
                  <div className="mb-4 flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                    <button
                      type="button"
                      onClick={() => { setActiveForm('setup'); setErrorMessage(''); }}
                      className="flex-1 py-2 rounded-lg text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                    >
                      Buat Super Admin
                    </button>
                    <button
                      type="button"
                      onClick={() => { setActiveForm('login'); setErrorMessage(''); }}
                      className="flex-1 py-2 rounded-lg text-xs font-bold bg-teal-600 text-white cursor-pointer"
                    >
                      Masuk Akun Ada
                    </button>
                  </div>
                )}

                <div className="mb-6">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                    Masuk ke SI JAJUL
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    Masuk menggunakan akun yang terdaftar di Google Spreadsheet (GAS).
                  </p>
                </div>

                {noticeMessage && !errorMessage && (
                  <div className="mb-4 p-3.5 bg-amber-950/70 border border-amber-700/70 text-amber-200 rounded-xl text-xs flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 leading-relaxed space-y-2">
                      <div className="font-medium">{noticeMessage}</div>
                      <div className="flex flex-wrap items-center gap-3">
                        {needsUpgrade && (
                          <button
                            type="button"
                            onClick={() => setShowGasCodeModal(true)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 rounded-lg text-[11px] font-bold text-amber-200 cursor-pointer"
                          >
                            <Code2 className="w-3.5 h-3.5" />
                            <span>Lihat &amp; Salin Code.gs v3.3</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowGasConnect((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 hover:text-amber-100 underline cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>{showGasConnect ? 'Sembunyikan URL GAS' : 'Atur URL Google Apps Script'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void detectGasBackend()}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-300 hover:text-teal-100 underline cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Periksa Ulang</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {showGasConnect && (
                  <form onSubmit={handleConnectGas} className="mb-4 p-3.5 bg-slate-950 border border-slate-700 rounded-xl space-y-2.5">
                    <label className="block text-[11px] font-bold text-slate-300">
                      URL Web App Google Apps Script (berakhiran /exec)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={gasUrlInput}
                        onChange={(e) => setGasUrlInput(e.target.value)}
                        placeholder="https://script.google.com/macros/s/.../exec"
                        className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                      />
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="px-3.5 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        Hubungkan
                      </button>
                    </div>
                  </form>
                )}

                {errorMessage && (
                  <div className="mb-4 p-3.5 bg-rose-950/80 border border-rose-700/80 text-rose-200 rounded-xl text-xs flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 font-medium">{errorMessage}</div>
                  </div>
                )}

                <form onSubmit={handlePasswordLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-300">
                      Username / NIP / Email
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="input-login-username"
                        type="text"
                        autoFocus
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Masukkan username atau NIP..."
                        className="w-full pl-10 pr-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-300">
                      Kata Sandi (Password)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="input-login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Masukkan kata sandi..."
                        className="w-full pl-10 pr-10 py-3 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 cursor-pointer"
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    id="btn-submit-login"
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-3 bg-teal-600 hover:bg-teal-500 active:bg-teal-700 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer disabled:opacity-60"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Memverifikasi Akun di GAS...</span>
                      </>
                    ) : (
                      <>
                        <span>Masuk</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>

                {authMode === 'gas' && (
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowGasConnect((v) => !v)}
                      className="text-[11px] font-semibold text-slate-500 hover:text-teal-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Link2 className="w-3 h-3" />
                      <span>{showGasConnect ? 'Tutup Pengaturan URL GAS' : 'Ubah URL Google Apps Script'}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="pt-4 mt-6 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-teal-400" />
              <span>Terhubung ke Google Spreadsheet (GAS)</span>
            </div>
            <button
              id="btn-open-gas-code-modal"
              type="button"
              onClick={() => setShowGasCodeModal(true)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-teal-300 hover:text-teal-200 underline underline-offset-2 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Lihat / Salin Code.gs v3.3</span>
            </button>
          </div>
        </div>
      </div>

      {/* Modal Viewer / Copy / Download Code.gs v3.3 */}
      {showGasCodeModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowGasCodeModal(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-white font-extrabold text-sm sm:text-base">
                  <Code2 className="w-4 h-4 text-teal-400" />
                  <span>Kode Google Apps Script (Code.gs v3.3)</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Salin atau unduh kode ini → tempel menggantikan isi <strong className="text-slate-200">Code.gs</strong> di Apps Script → Simpan → <strong className="text-slate-200">Deploy → Manage deployments → ikon Edit → New version → Deploy</strong> (akses: <strong className="text-slate-200">Anyone</strong>).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGasCodeModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-slate-400">
                Total {GOOGLE_APPS_SCRIPT_CODE.split('\n').length} baris • Mendukung login, setup Super Admin, &amp; sinkronisasi penuh
              </div>
              <div className="flex items-center gap-2">
                <button
                  id="btn-download-gas-code"
                  type="button"
                  onClick={handleDownloadGasCode}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 rounded-lg text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Code.gs</span>
                </button>
                <button
                  id="btn-copy-gas-code"
                  type="button"
                  onClick={() => void handleCopyGasCode()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  {copiedGasCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedGasCode ? 'Berhasil Disalin!' : 'Salin Semua Kode'}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-slate-950">
              <pre className="text-[11px] leading-relaxed font-mono text-emerald-200 whitespace-pre select-all">
                {GOOGLE_APPS_SCRIPT_CODE}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
