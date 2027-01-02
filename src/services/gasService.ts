import { getSessionToken } from '../lib/firebase';
import { storageService } from './storageService';
import type { AppLogoConfig, GasConfig, GoogleSheetsConfig, Item, User } from '../types';

function isValidGasUrl(url: string): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' || parsed.hostname === 'script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

class GasService {
  private globalConfigLoaded = false;
  private configLoadPromise: Promise<GasConfig> | null = null;
  private mutationListenerBound = false;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private inFlightPush = false;
  private inFlightPull = false;
  private pendingPush = false;
  private lastStateDigest = '';
  private lastPullFailedAt = 0;

  private bindMutationListener() {
    if (typeof window === 'undefined' || this.mutationListenerBound) return;
    this.mutationListenerBound = true;
    window.addEventListener('sijajul_data_mutated', () => {
      this.scheduleAutoPush();
    });
  }

  private scheduleAutoPush(delayMs = 800) {
    this.pendingPush = true;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      if (this.inFlightPush || !this.pendingPush) return;
      this.pendingPush = false;
      void this.pushToSheets();
    }, delayMs);
  }

  async ensureConfigLoaded(forceRefresh = false): Promise<GasConfig> {
    if (typeof window === 'undefined') return this.getConfig();
    if (!forceRefresh && this.globalConfigLoaded) {
      return this.getConfig();
    }
    if (!forceRefresh && this.configLoadPromise) {
      return this.configLoadPromise;
    }

    const loader = (async () => {
      const current = this.getConfig();
      const applyRemoteConfig = (cfg: any) => {
        const url = typeof cfg?.webAppUrl === 'string' ? cfg.webAppUrl.trim() : '';
        if (url && isValidGasUrl(url)) {
          this.saveConfig({
            webAppUrl: url,
            spreadsheetId: typeof cfg.spreadsheetId === 'string' ? cfg.spreadsheetId.trim() : current.spreadsheetId,
            driveFolderId: typeof cfg.driveFolderId === 'string' ? cfg.driveFolderId.trim() : current.driveFolderId,
            status: 'CONNECTED',
          });
          return true;
        }
        return false;
      };

      // 1. Prefer server-persisted global config so setting GAS once applies to EVERY browser automatically
      try {
        const res = await fetch('/api/global-gas-config', { cache: 'no-store' });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          const cfg = await res.json();
          if (applyRemoteConfig(cfg)) {
            this.globalConfigLoaded = true;
            return this.getConfig();
          }
        }
      } catch {
        // Ignore on static hosting (Hostinger / GitHub Pages)
      }

      // 2. Fallback to static global-config.json (used by Hostinger / GitHub Pages deployments)
      if (!current.webAppUrl || !isValidGasUrl(current.webAppUrl)) {
        try {
          const res = await fetch('./global-config.json', { cache: 'no-store' });
          if (res.ok) {
            const cfg = await res.json();
            applyRemoteConfig(cfg);
          }
        } catch {
          // Ignore if global-config.json is absent
        }
      }

      this.globalConfigLoaded = true;
      return this.getConfig();
    })();

    this.configLoadPromise = loader;
    try {
      return await loader;
    } finally {
      this.configLoadPromise = null;
    }
  }

  async saveGlobalGasUrl(
    webAppUrl: string,
    spreadsheetId?: string,
    driveFolderId?: string
  ): Promise<{ savedGlobally: boolean; message: string }> {
    const trimmed = String(webAppUrl || '').trim();
    this.saveConfig({
      webAppUrl: trimmed,
      spreadsheetId: spreadsheetId !== undefined ? spreadsheetId.trim() : undefined,
      driveFolderId: driveFolderId !== undefined ? driveFolderId.trim() : undefined,
      status: 'CONNECTED',
    });
    this.globalConfigLoaded = true;

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const token = getSessionToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/global-gas-config', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          webAppUrl: trimmed,
          spreadsheetId: spreadsheetId || this.getConfig().spreadsheetId || '',
          driveFolderId: driveFolderId || this.getConfig().driveFolderId || '',
        }),
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.includes('application/json')) {
        const data = await res.json();
        return {
          savedGlobally: Boolean(data?.success),
          message: data?.message || 'URL GAS berhasil disimpan secara global untuk seluruh browser.',
        };
      }
      if (ct.includes('application/json')) {
        const data = await res.json().catch(() => ({}));
        return {
          savedGlobally: false,
          message: data?.error || 'Tersimpan di browser ini saja.',
        };
      }
    } catch {
      // Static hosting without Node server
    }

    return {
      savedGlobally: false,
      message: 'Tersimpan di browser ini. Untuk menyamakan ke semua browser di Hostinger/GitHub, unduh lalu unggah global-config.json dari menu Pengaturan.',
    };
  }

  getConfig(): GasConfig {
    const saved = storageService.getSheetsConfig();
    return {
      webAppUrl: saved.gasDeploymentUrl || '',
      spreadsheetId: saved.spreadsheetId || '',
      driveFolderId: saved.driveFolderId || '1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5',
      autoSync: saved.autoSync !== false,
      lastSyncTime: saved.lastSyncTime || storageService.getLastSyncTime() || undefined,
      status: saved.isConnected && saved.gasDeploymentUrl ? 'CONNECTED' : 'OFFLINE',
    };
  }

  saveConfig(cfg: Partial<GasConfig>): void {
    const current = storageService.getSheetsConfig();
    const updated: GoogleSheetsConfig = {
      ...current,
      gasDeploymentUrl: cfg.webAppUrl !== undefined ? cfg.webAppUrl.trim() : current.gasDeploymentUrl,
      spreadsheetId: cfg.spreadsheetId !== undefined ? cfg.spreadsheetId.trim() : current.spreadsheetId,
      driveFolderId: cfg.driveFolderId !== undefined ? cfg.driveFolderId.trim() : current.driveFolderId,
      autoSync: cfg.autoSync !== undefined ? cfg.autoSync : current.autoSync,
      lastSyncTime: cfg.lastSyncTime || current.lastSyncTime,
      isConnected: cfg.status ? cfg.status === 'CONNECTED' : Boolean(cfg.webAppUrl || current.gasDeploymentUrl),
    };
    storageService.saveSheetsConfig(updated);
  }

  private async gasGet(url: string, params: Record<string, string>, timeoutMs = 15000): Promise<any> {
    if (!isValidGasUrl(url)) {
      throw new Error('URL Web App harus menggunakan HTTPS dari script.google.com dan berakhiran /exec.');
    }
    const target = new URL(url.trim());
    Object.entries(params).forEach(([k, v]) => {
      if (v) target.searchParams.set(k, v);
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(target.toString(), { method: 'GET', signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Endpoint Google Apps Script merespons status HTTP ${res.status}.`);
      }
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        throw new Error('Respons GAS bukan JSON valid. Pastikan Deployment disetel ke "Who has access: Anyone".');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('Koneksi ke Google Apps Script terlalu lama (timeout). Coba ulangi.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  private async gasPost(url: string, body: Record<string, unknown>, timeoutMs = 25000): Promise<any> {
    if (!isValidGasUrl(url)) {
      throw new Error('URL Web App harus menggunakan HTTPS dari script.google.com dan berakhiran /exec.');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Endpoint Google Apps Script merespons status HTTP ${res.status}.`);
      }
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        throw new Error('Respons GAS bukan JSON valid. Pastikan Deployment disetel ke "Who has access: Anyone".');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('Koneksi ke Google Apps Script terlalu lama (timeout). Coba ulangi.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async testConnection(url?: string): Promise<{ success: boolean; message: string }> {
    const cfg = await this.ensureConfigLoaded();
    const targetUrl = (url || cfg.webAppUrl || '').trim();
    if (!targetUrl) {
      return { success: false, message: 'Masukkan URL Web App Google Apps Script (akhiran /exec) terlebih dahulu.' };
    }
    try {
      const data = await this.gasGet(targetUrl, {
        action: 'ping',
        spreadsheetId: cfg.spreadsheetId || '',
      });
      if (data && (data.success || data.status === 'success')) {
        this.saveConfig({
          webAppUrl: targetUrl,
          spreadsheetId: data.spreadsheetId || cfg.spreadsheetId,
          status: 'CONNECTED',
          lastSyncTime: new Date().toISOString(),
        });
        const ver = data.version ? ` (v${data.version})` : '';
        return {
          success: true,
          message: `Terhubung ke Spreadsheet "${data.spreadsheetName || data.instansi || 'Google Sheets'}" melalui Google Apps Script${ver}!`,
        };
      }
      return { success: false, message: data?.message || 'Gagal memverifikasi koneksi GAS.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal menghubungi Google Apps Script.' };
    }
  }

  async checkAuthStatus(): Promise<{
    supported: boolean;
    needsUpgrade?: boolean;
    hasUsers: boolean;
    hasPasswordUsers: boolean;
    hasSuperAdmin: boolean;
    message?: string;
  }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return {
        supported: false,
        hasUsers: true,
        hasPasswordUsers: false,
        hasSuperAdmin: false,
        message: 'URL Web App Google Apps Script belum diatur.',
      };
    }
    try {
      const data = await this.gasGet(cfg.webAppUrl, {
        action: 'authStatus',
        spreadsheetId: cfg.spreadsheetId || '',
      });
      if (data && data.success) {
        return {
          supported: true,
          hasUsers: Boolean(data.hasUsers),
          hasPasswordUsers: Boolean(data.hasPasswordUsers),
          hasSuperAdmin: data.hasSuperAdmin !== undefined ? Boolean(data.hasSuperAdmin) : Boolean(data.hasPasswordUsers),
        };
      }
      const rawMsg = String(data?.message || '');
      const isOldScript =
        rawMsg.toLowerCase().includes('tidak dikenali') ||
        rawMsg.toLowerCase().includes('authstatus');
      return {
        supported: false,
        needsUpgrade: isOldScript,
        hasUsers: true,
        hasPasswordUsers: false,
        hasSuperAdmin: false,
        message: isOldScript
          ? 'Skrip Google Apps Script Anda masih versi lama (belum mendukung login v3.3). Perbarui Code.gs ke versi v3.3 di Apps Script lalu Deploy → Manage Deployments → Edit → New version.'
          : rawMsg || 'Skrip Google Apps Script perlu diperbarui ke versi v3.3.',
      };
    } catch (err: any) {
      return {
        supported: false,
        hasUsers: true,
        hasPasswordUsers: false,
        hasSuperAdmin: false,
        message: err?.message || 'Tidak dapat menghubungi Google Apps Script.',
      };
    }
  }

  async bootstrapFirstAdmin(params: {
    username: string;
    nama: string;
    email?: string;
    password: string;
  }): Promise<{ token: string; user: User }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      throw new Error('URL Web App Google Apps Script belum diatur.');
    }
    let data = await this.gasPost(cfg.webAppUrl, {
      action: 'setupSuperAdmin',
      spreadsheetId: cfg.spreadsheetId || '',
      ...params,
    });
    const firstMsg = String(data?.message || '').toLowerCase();
    if ((!data || !data.success) && (firstMsg.includes('tidak dikenali') || firstMsg.includes('setupsuperadmin'))) {
      // Backward compatibility for Code.gs v3.1 which uses action: "bootstrapAdmin"
      data = await this.gasPost(cfg.webAppUrl, {
        action: 'bootstrapAdmin',
        spreadsheetId: cfg.spreadsheetId || '',
        ...params,
      });
    }
    if (!data || !data.success || !data.token || !data.user) {
      const errMsg = String(data?.message || '');
      if (errMsg.toLowerCase().includes('tidak dikenali')) {
        throw new Error(
          'Skrip Google Apps Script Anda belum versi v3.3 (aksi setupSuperAdmin belum dikenal). Klik "Lihat / Salin Code.gs v3.3" di bawah, perbarui Code.gs, lalu Deploy → Manage deployments → Edit → New version.'
        );
      }
      throw new Error(errMsg || 'Gagal membuat akun Super Admin pertama di Google Spreadsheet.');
    }
    return { token: data.token as string, user: data.user as User };
  }

  async loginWithPassword(username: string, password: string): Promise<{ token: string; user: User }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      throw new Error('URL Web App Google Apps Script belum diatur.');
    }
    const data = await this.gasPost(cfg.webAppUrl, {
      action: 'login',
      spreadsheetId: cfg.spreadsheetId || '',
      username,
      password,
    });
    if (!data || !data.success || !data.token || !data.user) {
      throw new Error(data?.message || 'Username/NIP atau password tidak valid.');
    }
    return { token: data.token as string, user: data.user as User };
  }

  async setUserPassword(userId: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return { success: false, message: 'URL Web App Google Apps Script belum diatur.' };
    }
    const token = getSessionToken();
    if (!token || !token.startsWith('gas.')) {
      return { success: false, message: 'Sesi login GAS diperlukan untuk menyimpan password ke Spreadsheet. Silakan masuk ulang.' };
    }
    const data = await this.gasPost(cfg.webAppUrl, {
      action: 'setUserPassword',
      spreadsheetId: cfg.spreadsheetId || '',
      token,
      userId,
      newPassword,
    });
    return {
      success: Boolean(data?.success),
      message: data?.message || (data?.success ? 'Password tersimpan di Google Spreadsheet.' : 'Gagal menyimpan password di Google Spreadsheet.'),
    };
  }

  async bulkSetUserPasswords(
    newPassword: string,
    onlyWithoutPassword = true
  ): Promise<{ success: boolean; updatedCount?: number; message: string }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return { success: false, message: 'URL Web App Google Apps Script belum diatur.' };
    }
    const token = getSessionToken();
    if (!token || !token.startsWith('gas.')) {
      return { success: false, message: 'Sesi login Super Admin GAS diperlukan. Silakan masuk ulang.' };
    }
    const data = await this.gasPost(cfg.webAppUrl, {
      action: 'bulkSetUserPasswords',
      spreadsheetId: cfg.spreadsheetId || '',
      token,
      newPassword,
      onlyWithoutPassword,
    });
    const rawMsg = String(data?.message || '');
    if (!data?.success && rawMsg.toLowerCase().includes('tidak dikenali')) {
      return {
        success: false,
        message: 'Skrip Code.gs Anda belum v3.3. Perbarui Code.gs di Google Apps Script atau gunakan menu SI JAJUL → 4. Atur Password Awal Semua Pegawai.',
      };
    }
    return {
      success: Boolean(data?.success),
      updatedCount: Number(data?.updatedCount || 0),
      message: rawMsg || (data?.success ? 'Password massal berhasil disimpan di Google Spreadsheet.' : 'Gagal mengatur password massal.'),
    };
  }

  async changeOwnPassword(oldPassword: string, newPassword: string): Promise<{ ok: boolean }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      throw new Error('URL Web App Google Apps Script belum diatur.');
    }
    const token = getSessionToken();
    if (!token || !token.startsWith('gas.')) {
      throw new Error('Sesi login GAS berakhir. Silakan masuk ulang.');
    }
    const data = await this.gasPost(cfg.webAppUrl, {
      action: 'changePassword',
      spreadsheetId: cfg.spreadsheetId || '',
      token,
      oldPassword,
      newPassword,
    });
    if (!data || !data.success) {
      throw new Error(data?.message || 'Gagal memperbarui kata sandi.');
    }
    return { ok: true };
  }

  async saveGlobalConfig(gasCfg: Partial<GasConfig>, logoCfg?: AppLogoConfig): Promise<{ success: boolean; message: string }> {
    if (gasCfg.webAppUrl && isValidGasUrl(gasCfg.webAppUrl)) {
      await this.saveGlobalGasUrl(gasCfg.webAppUrl, gasCfg.spreadsheetId, gasCfg.driveFolderId);
    } else {
      this.saveConfig(gasCfg);
    }
    if (logoCfg) {
      storageService.saveLogoConfig(logoCfg);
    }

    const active = await this.ensureConfigLoaded();
    if (!active.webAppUrl || !isValidGasUrl(active.webAppUrl)) {
      return {
        success: false,
        message: 'Isi URL Web App Google Apps Script terlebih dahulu untuk menyimpan konfigurasi ke Google Spreadsheet.',
      };
    }

    try {
      const res = await this.gasPost(active.webAppUrl, {
        action: 'saveConfig',
        spreadsheetId: active.spreadsheetId || '',
        configs: {
          gasConfig: active,
          logoConfig: logoCfg || storageService.getLogoConfig(),
          numberConfig: storageService.getNumberConfig(),
          whatsappConfig: storageService.getWhatsappConfig(),
        },
      });
      if (res && res.success) {
        return {
          success: true,
          message: 'Konfigurasi global berhasil disimpan secara global & ke sheet CONFIG_SISTEM Google Spreadsheet!',
        };
      }
      return {
        success: false,
        message: res?.message || 'Gagal menyimpan konfigurasi ke Google Spreadsheet.',
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Gagal menyinkronkan konfigurasi ke Google Spreadsheet: ${err?.message || 'periksa URL GAS'}.`,
      };
    }
  }

  async testDriveFolderAccess(folderId?: string): Promise<{ success: boolean; message: string }> {
    const cfg = await this.ensureConfigLoaded();
    const targetFolder = (folderId || cfg.driveFolderId || '').trim();
    if (!targetFolder) {
      return { success: false, message: 'ID Folder Google Drive belum diisi.' };
    }
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return {
        success: false,
        message: 'Isi dan simpan URL Web App Google Apps Script terlebih dahulu untuk menguji akses Folder Drive.',
      };
    }
    try {
      const res = await this.gasPost(cfg.webAppUrl, {
        action: 'testDrive',
        spreadsheetId: cfg.spreadsheetId || '',
        folderId: targetFolder,
      });
      return {
        success: Boolean(res?.success),
        message: res?.message || 'Uji akses Drive selesai.',
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal menguji Folder Google Drive.' };
    }
  }

  async triggerRemoteDatabaseSetup(url?: string): Promise<{ success: boolean; message: string }> {
    const cfg = await this.ensureConfigLoaded();
    const targetUrl = (url || cfg.webAppUrl || '').trim();
    if (!targetUrl) {
      return { success: false, message: 'Masukkan URL Web App Google Apps Script terlebih dahulu.' };
    }
    try {
      const res = await this.gasPost(targetUrl, {
        action: 'setupDatabase',
        spreadsheetId: cfg.spreadsheetId || '',
      });
      if (res && res.success) {
        this.saveConfig({ webAppUrl: targetUrl, status: 'CONNECTED', lastSyncTime: new Date().toISOString() });
        return { success: true, message: res.message || 'Seluruh sheet Google Spreadsheet berhasil dibuat.' };
      }
      return { success: false, message: res?.message || 'Gagal menjalankan setup database Spreadsheet.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal menghubungi endpoint GAS.' };
    }
  }

  private buildFullSyncPayload(cfg: GasConfig) {
    const safeUsers = storageService.getUsers().map(({ password: _p, ...u }) => u);
    return {
      warehouses: storageService.getWarehouses(),
      categories: storageService.getCategories(),
      items: storageService.getItems(),
      stocks: storageService.getStocks(),
      users: safeUsers,
      requests: storageService.getRequests(),
      droppings: storageService.getDroppings(),
      transactions: storageService.getTransactions(),
      bastDocs: storageService.getBastDocs(),
      sbbkDocs: storageService.getSbbkDocs(),
      mutations: storageService.getMutations(),
      opnames: storageService.getOpnames(),
      proposals: storageService.getProposals(),
      activityLogs: storageService.getActivityLogs(),
      notifications: storageService.getNotifications(),
      configs: {
        gasConfig: cfg,
        logoConfig: storageService.getLogoConfig(),
        numberConfig: storageService.getNumberConfig(),
        whatsappConfig: storageService.getWhatsappConfig(),
      },
    };
  }

  async pushToSheets(): Promise<{ success: boolean; message: string }> {
    const waitStart = Date.now();
    while (this.inFlightPush && Date.now() - waitStart < 5000) {
      await new Promise((r) => setTimeout(r, 80));
    }

    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return { success: false, message: 'URL Web App Google Apps Script belum diatur.' };
    }

    this.inFlightPush = true;
    try {
      const payload = this.buildFullSyncPayload(cfg);
      const res = await this.gasPost(cfg.webAppUrl, {
        action: 'syncAll',
        spreadsheetId: cfg.spreadsheetId || '',
        data: payload,
      });
      if (res && res.success) {
        this.saveConfig({ lastSyncTime: new Date().toISOString(), status: 'CONNECTED' });
        this.lastStateDigest = '';
        return {
          success: true,
          message: res.message || 'Seluruh data berhasil disimpan ke Google Spreadsheet.',
        };
      }
      return { success: false, message: res?.message || 'Gagal menyimpan data ke Google Spreadsheet.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal mengirim data ke Google Spreadsheet.' };
    } finally {
      this.inFlightPush = false;
      if (this.pendingPush) {
        this.scheduleAutoPush(400);
      }
    }
  }

  async resetDatabaseEmpty(): Promise<{ success: boolean; message: string }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return { success: false, message: 'URL Web App Google Apps Script belum diatur.' };
    }
    storageService.clearDummyData(true);
    const res = await this.pushToSheets();
    if (!res.success) {
      return { success: false, message: res.message || 'Gagal mengosongkan data di Google Spreadsheet.' };
    }
    this.lastStateDigest = '';
    await this.syncAllFromSheets();
    return { success: true, message: 'Seluruh data transaksi & master berhasil dibersihkan dari Google Spreadsheet.' };
  }

  async syncAllData(): Promise<{ success: boolean; message: string }> {
    return this.pushToSheets();
  }

  async syncAllFromSheets(silent = false): Promise<{ success: boolean; message: string; counts?: any }> {
    if (this.inFlightPull || this.inFlightPush) {
      return { success: false, message: 'Sinkronisasi sedang berjalan.' };
    }
    if (silent && this.lastPullFailedAt > 0 && Date.now() - this.lastPullFailedAt < 10000) {
      return { success: false, message: 'Menunggu koneksi Google Apps Script stabil.' };
    }

    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return { success: false, message: 'URL Web App Google Apps Script belum diatur.' };
    }

    this.inFlightPull = true;
    try {
      const res = await this.gasGet(cfg.webAppUrl, {
        action: 'getAllData',
        spreadsheetId: cfg.spreadsheetId || '',
      });
      if (!res || !res.success || !res.data) {
        this.lastPullFailedAt = Date.now();
        return { success: false, message: res?.message || 'Gagal membaca data dari Google Spreadsheet.' };
      }

      this.lastPullFailedAt = 0;
      const d = res.data;
      const digest = JSON.stringify(d);
      const changed = digest !== this.lastStateDigest;
      this.lastStateDigest = digest;

      if (changed || !silent) {
        const configs = d.configs || {};
        storageService.hydrateFromServer({
          warehouses: Array.isArray(d.warehouses) ? d.warehouses : undefined,
          categories: Array.isArray(d.categories) ? d.categories : undefined,
          items: Array.isArray(d.items) ? d.items : undefined,
          stocks: Array.isArray(d.stocks) ? d.stocks : undefined,
          users: Array.isArray(d.users) ? d.users : undefined,
          requests: Array.isArray(d.requests) ? d.requests : undefined,
          droppings: Array.isArray(d.droppings) ? d.droppings : undefined,
          transactions: Array.isArray(d.transactions) ? d.transactions : undefined,
          bastDocs: Array.isArray(d.bastDocs) ? d.bastDocs : undefined,
          sbbkDocs: Array.isArray(d.sbbkDocs) ? d.sbbkDocs : undefined,
          mutations: Array.isArray(d.mutations) ? d.mutations : undefined,
          opnames: Array.isArray(d.opnames) ? d.opnames : undefined,
          proposals: Array.isArray(d.proposals) ? d.proposals : undefined,
          activityLogs: Array.isArray(d.activityLogs) ? d.activityLogs : undefined,
          notifications: Array.isArray(d.notifications) ? d.notifications : undefined,
          logoConfig: configs.logoConfig || undefined,
          numberConfig: configs.numberConfig || undefined,
          whatsappConfig: configs.whatsappConfig || undefined,
        });
        this.saveConfig({ lastSyncTime: new Date().toISOString(), status: 'CONNECTED' });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sijajul_autosync_completed', { detail: { changed: true } }));
        }
      }

      return {
        success: true,
        message: 'Data real berhasil ditarik dari Google Spreadsheet dan disinkronkan ke seluruh sistem.',
        counts: {
          items: d.items?.length || 0,
          stocks: d.stocks?.length || 0,
          warehouses: d.warehouses?.length || 0,
          requests: d.requests?.length || 0,
          droppings: d.droppings?.length || 0,
          transactions: d.transactions?.length || 0,
          users: d.users?.length || 0,
        },
      };
    } catch (err: any) {
      this.lastPullFailedAt = Date.now();
      return { success: false, message: err?.message || 'Gagal menarik data dari Google Spreadsheet.' };
    } finally {
      this.inFlightPull = false;
    }
  }

  async syncUsersFromSheets(replaceAll = false): Promise<{ success: boolean; message: string; users?: any[] }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return { success: false, message: 'URL Web App Google Apps Script belum diatur.' };
    }
    try {
      const res = await this.gasGet(cfg.webAppUrl, {
        action: 'getUsers',
        spreadsheetId: cfg.spreadsheetId || '',
      });
      if (!res || !res.success || !Array.isArray(res.users)) {
        return { success: false, message: res?.message || 'Gagal membaca sheet PENGGUNA_SISTEM.' };
      }
      const imported = storageService.importUsersFromSpreadsheetRows(
        res.users,
        storageService.getCurrentUser() || undefined,
        replaceAll
      );
      await this.pushToSheets();
      return {
        success: imported.success,
        message: imported.message,
        users: imported.users,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal sinkronisasi pengguna dari Spreadsheet.' };
    }
  }

  async saveItemToSheets(_item: Item, _initialStock = 0): Promise<{ success: boolean; message: string }> {
    return this.pushToSheets();
  }

  async deleteItemFromSheets(_itemId: string): Promise<{ success: boolean; message: string }> {
    return this.pushToSheets();
  }

  async updateStockToSheets(..._args: any[]): Promise<{ success: boolean; message: string }> {
    return this.pushToSheets();
  }

  async uploadLogoToDrive(
    base64Url: string,
    type: string,
    fileName?: string
  ): Promise<{ success: boolean; url?: string; directUrl?: string; message: string }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return {
        success: false,
        message: 'URL Web App Google Apps Script belum diatur untuk unggah ke Google Drive.',
      };
    }
    try {
      const res = await this.gasPost(cfg.webAppUrl, {
        action: 'uploadLogo',
        spreadsheetId: cfg.spreadsheetId || '',
        folderId: cfg.driveFolderId || '',
        base64: base64Url,
        fileName: fileName || `logo_${type.toLowerCase()}_${Date.now()}.png`,
      });
      if (res && res.success) {
        return {
          success: true,
          url: res.directUrl || res.url,
          directUrl: res.directUrl || res.url,
          message: res.message || 'Logo berhasil diunggah ke Google Drive.',
        };
      }
      return { success: false, message: res?.message || 'Gagal mengunggah logo ke Google Drive.' };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Gagal mengunggah logo ke Google Drive.',
      };
    }
  }

  async saveLogoLinksToSheets(logoConfig: AppLogoConfig): Promise<{ success: boolean; message: string }> {
    storageService.saveLogoConfig(logoConfig);
    return this.saveGlobalConfig(this.getConfig(), logoConfig);
  }

  startAutoSync(intervalSeconds = 5, onStatus?: (status: any) => void): void {
    this.bindMutationListener();
    this.stopAutoSync();
    const safeIntervalMs = Math.max(5000, Math.round(intervalSeconds * 1000));
    this.pollTimer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (this.pendingPush) {
        this.pendingPush = false;
        await this.pushToSheets();
        return;
      }
      const res = await this.syncAllFromSheets(true);
      if (res.success && onStatus) onStatus({ ok: true });
    }, safeIntervalMs);
  }

  stopAutoSync(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.pushTimer) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
  }
}

export const gasService = new GasService();
