import { getSessionToken } from '../lib/firebase';
import { dbSyncService } from './dbSyncService';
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

  async ensureConfigLoaded(): Promise<GasConfig> {
    const current = this.getConfig();
    if (current.webAppUrl && isValidGasUrl(current.webAppUrl)) {
      return current;
    }
    if (this.globalConfigLoaded || typeof window === 'undefined') {
      return current;
    }
    this.globalConfigLoaded = true;
    try {
      const res = await fetch('./global-config.json', { cache: 'no-store' });
      if (!res.ok) return current;
      const cfg = await res.json();
      const url = typeof cfg?.webAppUrl === 'string' ? cfg.webAppUrl.trim() : '';
      if (url && isValidGasUrl(url)) {
        this.saveConfig({
          webAppUrl: url,
          spreadsheetId: typeof cfg.spreadsheetId === 'string' ? cfg.spreadsheetId.trim() : current.spreadsheetId,
          driveFolderId: typeof cfg.driveFolderId === 'string' ? cfg.driveFolderId.trim() : current.driveFolderId,
          status: 'CONNECTED',
        });
      }
    } catch {
      // Ignore if global-config.json is absent
    }
    return this.getConfig();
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

  private async gasGet(url: string, params: Record<string, string>): Promise<any> {
    if (!isValidGasUrl(url)) {
      throw new Error('URL Web App harus menggunakan HTTPS dari script.google.com dan berakhiran /exec.');
    }
    const target = new URL(url.trim());
    Object.entries(params).forEach(([k, v]) => {
      if (v) target.searchParams.set(k, v);
    });
    const res = await fetch(target.toString(), { method: 'GET' });
    if (!res.ok) {
      throw new Error(`Endpoint Google Apps Script merespons status HTTP ${res.status}.`);
    }
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error('Respons GAS bukan JSON valid. Pastikan Deployment disetel ke "Who has access: Anyone".');
    }
  }

  private async gasPost(url: string, body: Record<string, unknown>): Promise<any> {
    if (!isValidGasUrl(url)) {
      throw new Error('URL Web App harus menggunakan HTTPS dari script.google.com dan berakhiran /exec.');
    }
    const res = await fetch(url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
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
  }

  async testConnection(url?: string): Promise<{ success: boolean; message: string }> {
    const cfg = this.getConfig();
    const targetUrl = (url || cfg.webAppUrl || '').trim();
    if (!targetUrl) {
      return { success: false, message: 'Masukkan URL Web App Google Apps Script (akhiran /exec) terlebih dahulu.' };
    }
    try {
      const data = await this.gasGet(targetUrl, {
        action: 'ping',
        spreadsheetId: cfg.spreadsheetId || '',
      });
      if (data && data.success) {
        this.saveConfig({
          webAppUrl: targetUrl,
          spreadsheetId: data.spreadsheetId || cfg.spreadsheetId,
          status: 'CONNECTED',
          lastSyncTime: new Date().toISOString(),
        });
        await dbSyncService.pushAll();
        return {
          success: true,
          message: `Terhubung ke Spreadsheet "${data.spreadsheetName || 'Google Sheets'}" melalui Google Apps Script!`,
        };
      }
      return { success: false, message: data?.message || 'Gagal memverifikasi koneksi GAS.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal menghubungi Google Apps Script.' };
    }
  }

  async checkAuthStatus(): Promise<{
    supported: boolean;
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
      return {
        supported: false,
        hasUsers: true,
        hasPasswordUsers: false,
        hasSuperAdmin: false,
        message: data?.message || 'Skrip Google Apps Script perlu diperbarui ke versi v3.2.',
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
    const data = await this.gasPost(cfg.webAppUrl, {
      action: 'setupSuperAdmin',
      spreadsheetId: cfg.spreadsheetId || '',
      ...params,
    });
    if (!data || !data.success || !data.token || !data.user) {
      throw new Error(data?.message || 'Gagal membuat akun Super Admin pertama di Spreadsheet.');
    }
    return { token: data.token as string, user: data.user as User };
  }

  async loginWithPassword(username: string, password: string): Promise<{ token: string; user: User }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      throw new Error('URL Web App Google Apps Script belum diatur untuk login di Hostinger.');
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
      return { success: false, message: 'Sesi login Spreadsheet diperlukan untuk menyimpan password ke Sheets.' };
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
      message: data?.message || (data?.success ? 'Password tersimpan di Spreadsheet.' : 'Gagal menyimpan password di Spreadsheet.'),
    };
  }

  async changeOwnPassword(oldPassword: string, newPassword: string): Promise<{ ok: boolean }> {
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      throw new Error('URL Web App Google Apps Script belum diatur.');
    }
    const token = getSessionToken();
    if (!token || !token.startsWith('gas.')) {
      throw new Error('Sesi login Spreadsheet berakhir. Silakan masuk ulang.');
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
    this.saveConfig(gasCfg);
    if (logoCfg) {
      storageService.saveLogoConfig(logoCfg);
    }
    await dbSyncService.pushAll();

    const active = this.getConfig();
    if (active.webAppUrl && isValidGasUrl(active.webAppUrl)) {
      try {
        const res = await this.gasPost(active.webAppUrl, {
          action: 'saveConfig',
          spreadsheetId: active.spreadsheetId || '',
          configs: {
            gasConfig: active,
            logoConfig: logoCfg || storageService.getLogoConfig(),
            numberConfig: storageService.getNumberConfig(),
          },
        });
        if (res && res.success) {
          return {
            success: true,
            message: 'Konfigurasi global berhasil disimpan di server aplikasi dan sheet CONFIG_SISTEM Spreadsheet!',
          };
        }
      } catch (err: any) {
        return {
          success: true,
          message: `Konfigurasi tersimpan secara global di server aplikasi (sinkronisasi Spreadsheet tertunda: ${err?.message || 'periksa URL GAS'}).`,
        };
      }
    }

    return {
      success: true,
      message: 'Konfigurasi global berhasil disimpan. Isi URL Web App GAS untuk menyinkronkan ke Google Spreadsheet.',
    };
  }

  async testDriveFolderAccess(folderId?: string): Promise<{ success: boolean; message: string }> {
    const cfg = this.getConfig();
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
    const cfg = this.getConfig();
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
        await dbSyncService.pushAll();
        return { success: true, message: res.message || 'Seluruh sheet Google Spreadsheet berhasil dibuat.' };
      }
      return { success: false, message: res?.message || 'Gagal menjalankan setup database Spreadsheet.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal menghubungi endpoint GAS.' };
    }
  }

  async pushToSheets(): Promise<{ success: boolean; message: string }> {
    // Persist to Node.js backend database when running on server mode
    const dbRes = dbSyncService.isStaticHost()
      ? { success: false, message: 'Mode Google Spreadsheet aktif.' }
      : await dbSyncService.pushAll();
    const cfg = await this.ensureConfigLoaded();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return dbRes;
    }

    try {
      const safeUsers = storageService.getUsers().map(({ password: _p, ...u }) => u);
      const res = await this.gasPost(cfg.webAppUrl, {
        action: 'syncAll',
        spreadsheetId: cfg.spreadsheetId || '',
        data: {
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
          },
        },
      });
      if (res && res.success) {
        this.saveConfig({ lastSyncTime: new Date().toISOString(), status: 'CONNECTED' });
        return {
          success: true,
          message: res.message || 'Seluruh data berhasil dikirim ke Google Spreadsheet.',
        };
      }
      return { success: false, message: res?.message || 'Gagal menyimpan data ke Google Spreadsheet.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gagal mengirim data ke Google Spreadsheet.' };
    }
  }

  async syncAllData(): Promise<{ success: boolean; message: string }> {
    return this.pushToSheets();
  }

  async syncAllFromSheets(): Promise<{ success: boolean; message: string; counts?: any }> {
    const cfg = this.getConfig();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      const res = await dbSyncService.pullState(true);
      return {
        success: res.success,
        message: res.message,
        counts: res.state
          ? {
              items: res.state.items?.length || 0,
              stocks: res.state.stocks?.length || 0,
              warehouses: res.state.warehouses?.length || 0,
              requests: res.state.requests?.length || 0,
              droppings: res.state.droppings?.length || 0,
              transactions: res.state.transactions?.length || 0,
              users: res.state.users?.length || 0,
            }
          : undefined,
      };
    }

    try {
      const res = await this.gasGet(cfg.webAppUrl, {
        action: 'getAllData',
        spreadsheetId: cfg.spreadsheetId || '',
      });
      if (!res || !res.success || !res.data) {
        return { success: false, message: res?.message || 'Gagal membaca data dari Google Spreadsheet.' };
      }

      const d = res.data;
      const configs = d.configs || {};
      storageService.hydrateFromServer({
        warehouses: Array.isArray(d.warehouses) ? d.warehouses : undefined,
        categories: Array.isArray(d.categories) ? d.categories : undefined,
        items: Array.isArray(d.items) ? d.items : undefined,
        stocks: Array.isArray(d.stocks) ? d.stocks : undefined,
        users: Array.isArray(d.users) && d.users.length > 0 ? d.users : undefined,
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
      });

      this.saveConfig({ lastSyncTime: new Date().toISOString(), status: 'CONNECTED' });
      if (!dbSyncService.isStaticHost()) {
        await dbSyncService.pushAll();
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
      return { success: false, message: err?.message || 'Gagal menarik data dari Google Spreadsheet.' };
    }
  }

  async syncUsersFromSheets(replaceAll = false): Promise<{ success: boolean; message: string; users?: any[] }> {
    const cfg = this.getConfig();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      const res = await dbSyncService.pullState(true);
      return {
        success: res.success,
        message: res.message,
        users: storageService.getUsers(),
      };
    }
    try {
      const res = await this.gasGet(cfg.webAppUrl, {
        action: 'getUsers',
        spreadsheetId: cfg.spreadsheetId || '',
      });
      if (!res || !res.success || !Array.isArray(res.users)) {
        return { success: false, message: res?.message || 'Gagal membaca sheet PENGGUNA_SISTEM.' };
      }
      const imported = storageService.importUsersFromSpreadsheetRows(res.users, storageService.getCurrentUser() || undefined, replaceAll);
      await dbSyncService.pushAll();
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
    const cfg = this.getConfig();
    if (!cfg.webAppUrl || !isValidGasUrl(cfg.webAppUrl)) {
      return {
        success: true,
        url: base64Url,
        directUrl: base64Url,
        message: 'Logo siap disimpan secara global di server aplikasi.',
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
        success: true,
        url: base64Url,
        directUrl: base64Url,
        message: `Logo disimpan langsung ke konfigurasi global (upload Drive tertunda: ${err?.message || 'periksa akses GAS'}).`,
      };
    }
  }

  async saveLogoLinksToSheets(logoConfig: AppLogoConfig): Promise<{ success: boolean; message: string }> {
    storageService.saveLogoConfig(logoConfig);
    return this.saveGlobalConfig(this.getConfig(), logoConfig);
  }

  startAutoSync(intervalSeconds = 1, onStatus?: (status: any) => void): void {
    if (dbSyncService.isStaticHost()) return;
    dbSyncService.startAutoRefresh(Math.max(1, intervalSeconds) * 1000, () => {
      if (onStatus) onStatus({ ok: true });
    });
  }

  stopAutoSync(): void {
    dbSyncService.stopAutoRefresh();
  }
}

export const gasService = new GasService();
