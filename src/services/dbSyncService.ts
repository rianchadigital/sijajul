import { authFetch, getSessionToken } from '../lib/firebase';
import { storageService } from './storageService';
import type { User } from '../types';

export class BackendUnavailableError extends Error {
  constructor(message = 'Backend API Node.js tidak tersedia di hosting ini.') {
    super(message);
    this.name = 'BackendUnavailableError';
  }
}

function isJsonResponse(res: Response): boolean {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('application/json');
}

function isStaticHostResponse(res: Response): boolean {
  if (res.status === 404 || res.status === 405 || res.status === 501) return true;
  if (res.ok && !isJsonResponse(res)) return true;
  return false;
}

function isGasSession(): boolean {
  const t = getSessionToken();
  return Boolean(t && t.startsWith('gas.'));
}

export interface ServerDatabaseState {
  serverTime?: string;
  users?: any[];
  warehouses?: any[];
  categories?: any[];
  items?: any[];
  stocks?: any[];
  requests?: any[];
  droppings?: any[];
  transactions?: any[];
  bastDocs?: any[];
  sbbkDocs?: any[];
  mutations?: any[];
  opnames?: any[];
  proposals?: any[];
  activityLogs?: any[];
  notifications?: any[];
  numberConfig?: any;
  whatsappConfig?: any;
  logoConfig?: any;
  sheetsConfig?: any;
}

const KEY_TO_COLLECTION: Record<string, keyof ServerDatabaseState> = {
  sijajul_users_v1: 'users',
  sijajul_warehouses_v1: 'warehouses',
  sijajul_categories_v1: 'categories',
  sijajul_items_v1: 'items',
  sijajul_stocks_v1: 'stocks',
  sijajul_requests_v1: 'requests',
  sijajul_droppings_v1: 'droppings',
  sijajul_transactions_v1: 'transactions',
  sijajul_bast_docs_v1: 'bastDocs',
  sijajul_sbbk_docs_v1: 'sbbkDocs',
  sijajul_mutations_v1: 'mutations',
  sijajul_opnames_v1: 'opnames',
  sijajul_proposals_v1: 'proposals',
  sijajul_activity_logs_v1: 'activityLogs',
  sijajul_notifications_v1: 'notifications',
  sijajul_number_config_v1: 'numberConfig',
  sijajul_whatsapp_config_v1: 'whatsappConfig',
  sijajul_logo_config_v1: 'logoConfig',
  sijajul_sheets_config_v1: 'sheetsConfig',
};

const ALL_COLLECTIONS: (keyof ServerDatabaseState)[] = [
  'users',
  'warehouses',
  'categories',
  'items',
  'stocks',
  'requests',
  'droppings',
  'transactions',
  'bastDocs',
  'sbbkDocs',
  'mutations',
  'opnames',
  'proposals',
  'activityLogs',
  'notifications',
  'numberConfig',
  'whatsappConfig',
  'logoConfig',
  'sheetsConfig',
];

class DbSyncService {
  private dirtyCollections = new Set<keyof ServerDatabaseState>();
  private inFlightPull = false;
  private inFlightPush = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private mutationListenerBound = false;
  private lastPullFailedAt = 0;
  private stoppedForAuth = false;
  private staticHostDetected = false;
  private lastStateDigest = '';

  private bindMutationListener() {
    if (typeof window === 'undefined' || this.mutationListenerBound) return;
    this.mutationListenerBound = true;
    window.addEventListener('sijajul_data_mutated', (ev: Event) => {
      const detail = (ev as CustomEvent<{ key?: string; collection?: string }>).detail;
      const collection =
        (detail?.collection as keyof ServerDatabaseState | undefined) ||
        (detail?.key ? KEY_TO_COLLECTION[detail.key] : undefined);
      if (collection) {
        this.dirtyCollections.add(collection);
        void this.pushDirtyCollections();
      }
    });
  }

  private buildPayload(collections: Iterable<keyof ServerDatabaseState>): Record<string, unknown> {
    const payload: Record<string, unknown> = {};
    for (const col of collections) {
      switch (col) {
        case 'users':
          payload.users = storageService.getUsers();
          break;
        case 'warehouses':
          payload.warehouses = storageService.getWarehouses();
          break;
        case 'categories':
          payload.categories = storageService.getCategories();
          break;
        case 'items':
          payload.items = storageService.getItems();
          break;
        case 'stocks':
          payload.stocks = storageService.getStocks();
          break;
        case 'requests':
          payload.requests = storageService.getRequests();
          break;
        case 'droppings':
          payload.droppings = storageService.getDroppings();
          break;
        case 'transactions':
          payload.transactions = storageService.getTransactions();
          break;
        case 'bastDocs':
          payload.bastDocs = storageService.getBastDocs();
          break;
        case 'sbbkDocs':
          payload.sbbkDocs = storageService.getSbbkDocs();
          break;
        case 'mutations':
          payload.mutations = storageService.getMutations();
          break;
        case 'opnames':
          payload.opnames = storageService.getOpnames();
          break;
        case 'proposals':
          payload.proposals = storageService.getProposals();
          break;
        case 'activityLogs':
          payload.activityLogs = storageService.getActivityLogs();
          break;
        case 'notifications':
          payload.notifications = storageService.getNotifications();
          break;
        case 'numberConfig':
          payload.numberConfig = storageService.getNumberConfig();
          break;
        case 'whatsappConfig':
          payload.whatsappConfig = storageService.getWhatsappConfig();
          break;
        case 'logoConfig':
          payload.logoConfig = storageService.getLogoConfig();
          break;
        case 'sheetsConfig':
          payload.sheetsConfig = storageService.getSheetsConfig();
          break;
      }
    }
    return payload;
  }

  isStaticHost(): boolean {
    return this.staticHostDetected || isGasSession();
  }

  async fetchCurrentUser(): Promise<User | null> {
    if (isGasSession() || this.staticHostDetected) {
      throw new BackendUnavailableError();
    }
    const res = await authFetch('/api/me');
    if (isStaticHostResponse(res)) {
      this.staticHostDetected = true;
      this.stopAutoRefresh();
      throw new BackendUnavailableError();
    }
    if (res.status === 401) {
      this.stoppedForAuth = true;
      this.stopAutoRefresh();
      return null;
    }
    if (!res.ok) {
      const data = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
      throw new Error(data.error || 'Gagal memuat profil pengguna dari database.');
    }
    this.stoppedForAuth = false;
    const data = await res.json();
    const user = (data.user || null) as User | null;
    if (user) {
      storageService.setCurrentUser(user);
    }
    return user;
  }

  async pullState(forceNotify = false): Promise<{ success: boolean; message: string; state?: ServerDatabaseState }> {
    this.bindMutationListener();
    if (this.inFlightPull || this.stoppedForAuth || isGasSession() || this.staticHostDetected) {
      return { success: false, message: this.isStaticHost() ? 'Mode Google Spreadsheet aktif.' : 'Sinkronisasi sedang berjalan.' };
    }
    // Back off briefly if the previous request failed (never spam failing endpoints)
    if (!forceNotify && this.lastPullFailedAt > 0 && Date.now() - this.lastPullFailedAt < 5000) {
      return { success: false, message: 'Menunggu koneksi database stabil.' };
    }

    this.inFlightPull = true;
    try {
      const res = await authFetch('/api/db/state');
      if (isStaticHostResponse(res)) {
        this.staticHostDetected = true;
        this.stopAutoRefresh();
        return { success: false, message: 'Server API tidak aktif di hosting ini.' };
      }
      if (res.status === 401) {
        this.stoppedForAuth = true;
        this.stopAutoRefresh();
        return { success: false, message: 'Sesi login berakhir.' };
      }
      if (!res.ok) {
        this.lastPullFailedAt = Date.now();
        return { success: false, message: 'Gagal menarik data dari database.' };
      }

      this.lastPullFailedAt = 0;
      const state = (await res.json()) as ServerDatabaseState;

      // Avoid overwriting collections that are currently dirty / being pushed
      const filtered: ServerDatabaseState = { ...state };
      for (const dirtyKey of this.dirtyCollections) {
        delete filtered[dirtyKey];
      }

      // Compute compact digest (ignoring serverTime) so UI only refreshes when data changes
      const { serverTime: _st, ...comparable } = state;
      const digest = JSON.stringify(comparable);
      const changed = digest !== this.lastStateDigest;
      this.lastStateDigest = digest;

      if (changed || forceNotify) {
        storageService.hydrateFromServer(filtered);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sijajul_autosync_completed', { detail: { changed: true } }));
        }
      }

      return {
        success: true,
        message: 'Data berhasil diperbarui dari database.',
        state,
      };
    } catch {
      this.lastPullFailedAt = Date.now();
      return { success: false, message: 'Koneksi ke database sedang terganggu.' };
    } finally {
      this.inFlightPull = false;
    }
  }

  async pushDirtyCollections(): Promise<{ success: boolean; message: string }> {
    this.bindMutationListener();
    if (this.stoppedForAuth || isGasSession() || this.staticHostDetected) {
      return { success: false, message: this.isStaticHost() ? 'Mode Google Spreadsheet aktif.' : 'Belum login.' };
    }
    if (this.dirtyCollections.size === 0) return { success: true, message: 'Tidak ada perubahan.' };
    if (this.inFlightPush) return { success: true, message: 'Perubahan sedang dikirim.' };

    const batch = Array.from(this.dirtyCollections);
    batch.forEach((c) => this.dirtyCollections.delete(c));
    this.inFlightPush = true;

    try {
      const payload = this.buildPayload(batch);
      const res = await authFetch('/api/db/sync', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (isStaticHostResponse(res)) {
        this.staticHostDetected = true;
        this.stopAutoRefresh();
        return { success: false, message: 'Server API tidak aktif di hosting ini.' };
      }
      if (res.status === 401) {
        this.stoppedForAuth = true;
        this.stopAutoRefresh();
        return { success: false, message: 'Sesi login berakhir.' };
      }
      if (!res.ok) {
        // Re-mark failed batch so next manual save/push retries once
        batch.forEach((c) => this.dirtyCollections.add(c));
        const data = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
        return { success: false, message: data.error || 'Gagal menyimpan data ke database.' };
      }
      this.lastStateDigest = '';
      return { success: true, message: 'Perubahan tersimpan ke database.' };
    } catch {
      batch.forEach((c) => this.dirtyCollections.add(c));
      return { success: false, message: 'Gagal terhubung ke server database.' };
    } finally {
      this.inFlightPush = false;
    }
  }

  async pushAll(): Promise<{ success: boolean; message: string }> {
    // Wait for any in-flight mutation sync so callers can rely on DB rows existing immediately afterward
    const waitStart = Date.now();
    while (this.inFlightPush && Date.now() - waitStart < 5000) {
      await new Promise((r) => setTimeout(r, 50));
    }
    ALL_COLLECTIONS.forEach((c) => this.dirtyCollections.add(c));
    return this.pushDirtyCollections();
  }

  async resetDatabaseEmpty(): Promise<{ success: boolean; message: string }> {
    const res = await authFetch('/api/db/reset-empty', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, message: data.error || 'Gagal mengosongkan database.' };
    }
    this.dirtyCollections.clear();
    this.lastStateDigest = '';
    storageService.clearDummyData(false);
    await this.pullState(true);
    return { success: true, message: 'Seluruh data berhasil dibersihkan dari database.' };
  }

  startAutoRefresh(intervalMs = 1000, onUpdate?: () => void) {
    this.bindMutationListener();
    this.stopAutoRefresh();
    this.stoppedForAuth = false;
    this.pollTimer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (this.stoppedForAuth) {
        this.stopAutoRefresh();
        return;
      }
      if (this.dirtyCollections.size > 0) {
        await this.pushDirtyCollections();
        return;
      }
      const res = await this.pullState(false);
      if (res.success && onUpdate) {
        onUpdate();
      }
    }, Math.max(1000, intervalMs));
  }

  async checkAuthStatus(): Promise<{ hasUsers: boolean; hasPasswordUsers: boolean; hasSuperAdmin: boolean }> {
    const res = await fetch('/api/auth/status', { cache: 'no-store' });
    if (isStaticHostResponse(res)) {
      this.staticHostDetected = true;
      throw new BackendUnavailableError();
    }
    const data = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
    if (!res.ok) {
      const err = new Error(data.error || 'Gagal memeriksa status akun.');
      (err as Error & { status?: number }).status = res.status;
      throw err;
    }
    this.staticHostDetected = false;
    return {
      hasUsers: Boolean(data.hasUsers),
      hasPasswordUsers: data.hasPasswordUsers !== undefined ? Boolean(data.hasPasswordUsers) : Boolean(data.hasUsers),
      hasSuperAdmin: data.hasSuperAdmin !== undefined ? Boolean(data.hasSuperAdmin) : Boolean(data.hasPasswordUsers),
    };
  }

  async bootstrapFirstAdmin(params: {
    username: string;
    nama: string;
    email?: string;
    password: string;
  }): Promise<{ token: string; user: User }> {
    const res = await fetch('/api/auth/setup-super-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (isStaticHostResponse(res)) {
      this.staticHostDetected = true;
      throw new BackendUnavailableError();
    }
    const data = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
    if (!res.ok) {
      throw new Error(data.error || 'Gagal membuat akun administrator pertama.');
    }
    this.stoppedForAuth = false;
    return { token: data.token as string, user: data.user as User };
  }

  async loginWithPassword(username: string, password: string): Promise<{ token: string; user: User }> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (isStaticHostResponse(res)) {
      this.staticHostDetected = true;
      throw new BackendUnavailableError();
    }
    const data = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
    if (!res.ok) {
      throw new Error(data.error || 'Username/NIP atau password tidak valid.');
    }
    if (!data.token || !data.user) {
      throw new BackendUnavailableError('Respons login tidak valid dari server.');
    }
    this.stoppedForAuth = false;
    return { token: data.token as string, user: data.user as User };
  }

  async changeOwnPassword(oldPassword: string, newPassword: string): Promise<{ ok: boolean; user?: User | null }> {
    const res = await authFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ oldPassword, newPassword }),
    });
    if (isStaticHostResponse(res)) {
      this.staticHostDetected = true;
      throw new BackendUnavailableError();
    }
    const data = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
    if (!res.ok) {
      throw new Error(data.error || 'Gagal memperbarui password.');
    }
    return data;
  }

  async setUserPasswordByAdmin(userId: string, newPassword: string): Promise<{ ok: boolean; user?: User | null }> {
    const res = await authFetch(`/api/users/${encodeURIComponent(userId)}/password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
    if (isStaticHostResponse(res)) {
      this.staticHostDetected = true;
      throw new BackendUnavailableError();
    }
    const data = isJsonResponse(res) ? await res.json().catch(() => ({})) : {};
    if (!res.ok) {
      throw new Error(data.error || 'Gagal memperbarui password pengguna.');
    }
    return data;
  }

  stopAutoRefresh() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}

export const dbSyncService = new DbSyncService();
