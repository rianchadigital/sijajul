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
} from 'lucide-react';
import { signInWithGoogle, setSessionToken } from '../lib/firebase';
import { dbSyncService, BackendUnavailableError } from '../services/dbSyncService';
import { gasService } from '../services/gasService';
import { storageService } from '../services/storageService';
import type { User as UserType } from '../types';

interface LoginViewProps {
  onLoginSuccess: (user: UserType) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [authMode, setAuthMode] = useState<'checking' | 'server' | 'gas' | 'unconfigured'>('checking');
  const [hasUsers, setHasUsers] = useState<boolean | null>(null);
  const [hasPasswordUsers, setHasPasswordUsers] = useState<boolean>(true);
  const [hasSuperAdmin, setHasSuperAdmin] = useState<boolean>(true);
  const [activeForm, setActiveForm] = useState<'login' | 'setup'>('login');
  const [errorMessage, setErrorMessage] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Inline GAS URL helper for Hostinger/GitHub static hosting
  const [showGasConnect, setShowGasConnect] = useState(false);
  const [gasUrlInput, setGasUrlInput] = useState('');

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run Super Admin setup state (shown only when no active password-enabled Super Admin exists)
  const [setupNama, setSetupNama] = useState('');
  const [setupUsername, setSetupUsername] = useState('superadmin');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');

  const detectAuthBackend = async () => {
    setAuthMode('checking');
    setErrorMessage('');
    setNoticeMessage('');
    try {
      const res = await dbSyncService.checkAuthStatus();
      setAuthMode('server');
      setHasUsers(res.hasUsers);
      setHasPasswordUsers(res.hasPasswordUsers);
      setHasSuperAdmin(res.hasSuperAdmin);
      if (!res.hasSuperAdmin) {
        setActiveForm('setup');
      } else {
        setActiveForm('login');
      }
      if (res.hasUsers && !res.hasPasswordUsers) {
        setNoticeMessage(
          'Akun yang terdaftar saat ini belum memiliki kata sandi. Buat akun Super Admin di tab sebelah, atau masuk dengan Akun Google lalu atur kata sandi di Manajemen Pengguna.'
        );
      }
      return;
    } catch (err) {
      if (!(err instanceof BackendUnavailableError)) {
        // Server exists but temporarily errored
        setAuthMode('server');
        setHasUsers(true);
        setHasPasswordUsers(true);
        setHasSuperAdmin(true);
        setActiveForm('login');
        return;
      }
    }

    // Static hosting (GitHub / Hostinger shared hosting): use Google Apps Script v3.2
    const gasCfg = await gasService.ensureConfigLoaded();
    setGasUrlInput(gasCfg.webAppUrl || '');
    const gasStatus = await gasService.checkAuthStatus();
    if (gasStatus.supported) {
      setAuthMode('gas');
      setHasUsers(gasStatus.hasUsers);
      setHasPasswordUsers(gasStatus.hasPasswordUsers);
      setHasSuperAdmin(gasStatus.hasSuperAdmin);
      if (!gasStatus.hasSuperAdmin) {
        setActiveForm('setup');
      } else {
        setActiveForm('login');
      }
      if (gasStatus.hasUsers && !gasStatus.hasPasswordUsers) {
        setNoticeMessage(
          'Belum ada akun yang memiliki kata sandi di Google Spreadsheet. Gunakan formulir Buat Super Admin atau menu "SI JAJUL → Buat / Reset Super Admin" di Spreadsheet Anda.'
        );
      }
    } else {
      setAuthMode('unconfigured');
      setHasUsers(true);
      setHasPasswordUsers(false);
      setHasSuperAdmin(true);
      setActiveForm('login');
      setNoticeMessage(
        gasStatus.message ||
          'Login username/password di Hostinger memerlukan koneksi Google Apps Script (Code.gs v3.2) yang aktif.'
      );
    }
  };

  useEffect(() => {
    void detectAuthBackend();
  }, []);

  const finishAuthenticatedSession = async (user: UserType, viaGas: boolean) => {
    if (viaGas) {
      await gasService.syncAllFromSheets().catch(() => {});
    } else if (!dbSyncService.isStaticHost()) {
      await dbSyncService.pullState(true);
    }
    storageService.setCurrentUser(user);
    onLoginSuccess(user);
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
      if (authMode === 'gas' || authMode === 'unconfigured') {
        const { token, user } = await gasService.loginWithPassword(cleanUser, password);
        setSessionToken(token);
        await finishAuthenticatedSession(user, true);
        return;
      }

      try {
        const { token, user } = await dbSyncService.loginWithPassword(cleanUser, password);
        setSessionToken(token);
        await finishAuthenticatedSession(user, false);
      } catch (serverErr) {
        if (serverErr instanceof BackendUnavailableError) {
          const { token, user } = await gasService.loginWithPassword(cleanUser, password);
          setAuthMode('gas');
          setSessionToken(token);
          await finishAuthenticatedSession(user, true);
          return;
        }
        throw serverErr;
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Username/NIP atau password tidak sesuai.');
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
        setErrorMessage(
          status.message ||
            'URL merespons tetapi belum mendukung login v3.2. Perbarui Code.gs di Apps Script lalu deploy ulang versi baru.'
        );
        return;
      }
      setAuthMode('gas');
      setHasUsers(status.hasUsers);
      setHasPasswordUsers(status.hasPasswordUsers);
      setHasSuperAdmin(status.hasSuperAdmin);
      setActiveForm(!status.hasSuperAdmin ? 'setup' : 'login');
      setShowGasConnect(false);
      setNoticeMessage('Berhasil terhubung ke Google Apps Script. Silakan masuk atau buat akun Super Admin.');
    } finally {
      setIsLoading(false);
    }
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
      if (authMode === 'gas') {
        const { token, user } = await gasService.bootstrapFirstAdmin(payload);
        setSessionToken(token);
        setHasUsers(true);
        setHasPasswordUsers(true);
        setHasSuperAdmin(true);
        await finishAuthenticatedSession(user, true);
      } else {
        const { token, user } = await dbSyncService.bootstrapFirstAdmin(payload);
        setSessionToken(token);
        setHasUsers(true);
        setHasPasswordUsers(true);
        setHasSuperAdmin(true);
        await finishAuthenticatedSession(user, false);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal membuat akun Super Admin pertama.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage('');
    setIsLoading(true);
    try {
      setSessionToken(null);
      const cred = await signInWithGoogle();
      try {
        const user = await dbSyncService.fetchCurrentUser();
        if (!user) {
          setErrorMessage('Gagal memuat profil akun setelah masuk. Silakan coba lagi.');
          return;
        }
        await finishAuthenticatedSession(user, false);
      } catch (err) {
        if (err instanceof BackendUnavailableError) {
          // Static host fallback using verified Firebase Google profile
          const fbUser = cred.user;
          const fallbackUser: UserType = {
            id: `USR-${fbUser.uid.slice(0, 12)}`,
            username: (fbUser.email || fbUser.uid).split('@')[0].toLowerCase(),
            nama: fbUser.displayName || fbUser.email?.split('@')[0] || 'Pengguna Google',
            email: fbUser.email || undefined,
            jabatan: 'Pegawai',
            unitKerja: 'Puskesmas Kepulauan Seribu Selatan',
            tempatTugas: 'Puskesmas Kepulauan Seribu Selatan',
            role: 'PEGAWAI',
            statusAktif: true,
          };
          await finishAuthenticatedSession(fallbackUser, true);
          return;
        }
        throw err;
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setErrorMessage('Proses masuk dibatalkan.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMessage('Popup masuk diblokir browser. Izinkan popup untuk melanjutkan.');
      } else {
        setErrorMessage(err?.message || 'Tidak dapat masuk dengan akun Google saat ini.');
      }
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
                Sistem Logistik Resmi Puskesmas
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
                Platform terpadu untuk monitoring saldo stok obat, alkes, BHP, approval permintaan berjenjang, dropping antar pulau, penerimaan digital, dan cetak BAST / SBBK.
              </p>

              <div className="space-y-2 pt-2">
                <div className="flex items-start gap-2 text-slate-300">
                  <Ship className="w-4 h-4 text-teal-400 flex-shrink-0 mt-0.5" />
                  <span className="text-[11px]">Distribusi Logistik Antar Pulau Terintegrasi</span>
                </div>
                <div className="flex items-start gap-2 text-slate-300">
                  <Layers className="w-4 h-4 text-teal-400 flex-shrink-0 mt-0.5" />
                  <span className="text-[11px]">Data Tersimpan Terpusat di Semua Browser</span>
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

        {/* Right Side: Username/Password Login or First-Run Admin Setup */}
        <div className="lg:col-span-7 p-6 sm:p-10 bg-slate-900 flex flex-col justify-between">
          <div className="flex-1 flex flex-col justify-center">
            {authMode === 'checking' || hasUsers === null ? (
              <div className="py-12 flex items-center justify-center gap-2.5 text-slate-400 text-sm">
                <Loader2 className="w-5 h-5 animate-spin text-teal-400" />
                <span>Menyiapkan halaman masuk...</span>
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
                    Setup Super Admin Pertama
                  </div>
                  <h2 className="text-xl font-extrabold text-white">
                    Buat Akun Super Admin
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Atur username dan password pilihan Anda. Setelah aktif, Anda langsung masuk sebagai Super Admin untuk membuat akun pegawai lainnya di menu Manajemen Pengguna.
                  </p>
                </div>

                {errorMessage && (
                  <div className="mb-4 p-3 bg-rose-950/80 border border-rose-700/80 text-rose-200 rounded-xl text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 font-medium">{errorMessage}</div>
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
                        <span>Menyimpan Akun Admin...</span>
                      </>
                    ) : (
                      <>
                        <span>Buat Akun Admin &amp; Masuk</span>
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
                    Masukkan Username / NIP dan Kata Sandi akun Anda untuk mengakses sistem.
                  </p>
                </div>

                {noticeMessage && !errorMessage && (
                  <div className="mb-4 p-3.5 bg-amber-950/70 border border-amber-700/70 text-amber-200 rounded-xl text-xs flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 leading-relaxed">
                      <div className="font-medium">{noticeMessage}</div>
                      {authMode === 'unconfigured' && (
                        <button
                          type="button"
                          onClick={() => setShowGasConnect((v) => !v)}
                          className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 hover:text-amber-100 underline cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>{showGasConnect ? 'Sembunyikan Pengaturan URL Apps Script' : 'Hubungkan URL Google Apps Script'}</span>
                        </button>
                      )}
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
                        <span>Memverifikasi Akun...</span>
                      </>
                    ) : (
                      <>
                        <span>Masuk</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              </>
            )}

            {/* Secondary Option: Google Sign-In */}
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-800"></div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500">atau</span>
              <div className="h-px flex-1 bg-slate-800"></div>
            </div>

            <button
              id="btn-google-login"
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isLoading}
              className="w-full py-2.5 px-4 bg-white hover:bg-slate-100 active:bg-slate-200 text-slate-900 rounded-xl font-bold text-xs flex items-center justify-center gap-2.5 shadow-sm transition-all cursor-pointer disabled:opacity-60"
            >
              <span className="w-4 h-4 rounded-full bg-teal-800 text-white text-[10px] font-black flex items-center justify-center">
                G
              </span>
              <span>Masuk dengan Akun Google</span>
            </button>
          </div>

          <div className="pt-4 mt-6 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-teal-400" />
              <span>Akses Terproteksi &amp; Audit Trail Aktif</span>
            </div>
            <span className="text-slate-500 text-[10px]">Puskesmas KSS</span>
          </div>
        </div>
      </div>
    </div>
  );
};
