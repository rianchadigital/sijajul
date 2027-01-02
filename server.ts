import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
} from './src/lib/auth-security.ts';
import {
  upsertAuthUser,
  getUserByUid,
  hasAnyUser,
  hasAnyPasswordUser,
  hasActiveSuperAdminWithPassword,
  ensurePasswordHashColumn,
  ensureEnvSuperAdmin,
  setupFirstSuperAdmin,
  findUserForLogin,
  updateUserPasswordHashById,
  getFullDatabaseState,
  syncCollectionsToDb,
  resetDatabaseEmpty,
  type DbRole,
  type SyncPayload,
} from './src/db/repository.ts';
import { getDbConfigIssue, testDatabaseConnection } from './src/db/index.ts';

function safeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getEnvSuperAdmin() {
  const pass = (process.env['SUPER_ADMIN_PASSWORD'] || '').trim();
  if (!pass) return null;
  const user = (process.env['SUPER_ADMIN_USERNAME'] || 'superadmin').trim().toLowerCase() || 'superadmin';
  return { username: user, password: pass };
}

function extractPgErrorCode(error: unknown): string {
  let current: unknown = error;
  for (let i = 0; i < 4 && current && typeof current === 'object'; i++) {
    const rec = current as { code?: unknown; cause?: unknown };
    if (typeof rec.code === 'string' && rec.code) return rec.code;
    current = rec.cause;
  }
  return '';
}

function classifyDbError(error: unknown, fallbackMessage: string): { status: number; code: string; error: string } {
  const configIssue = getDbConfigIssue();
  if (configIssue) {
    return { status: 503, code: configIssue.code, error: configIssue.message };
  }
  const pgCode = extractPgErrorCode(error);
  if (pgCode === '42P01') {
    return {
      status: 503,
      code: 'DB_SCHEMA_MISSING',
      error: 'Tabel pengguna belum tersedia di database hosting. Pastikan migrasi skema database sudah dijalankan.',
    };
  }
  if (pgCode === '42703') {
    return {
      status: 503,
      code: 'DB_COLUMN_MISSING',
      error: 'Struktur tabel pengguna di database hosting belum terbaru. Perbarui skema database terlebih dahulu.',
    };
  }
  if (
    pgCode === '28P01' ||
    pgCode === '28000' ||
    pgCode === 'ECONNREFUSED' ||
    pgCode === 'ENOTFOUND' ||
    pgCode === 'ETIMEDOUT' ||
    pgCode === 'EHOSTUNREACH' ||
    pgCode === '57P03' ||
    pgCode === '08006' ||
    pgCode === '08001' ||
    pgCode === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    pgCode === 'DEPTH_ZERO_SELF_SIGNED_CERT'
  ) {
    return {
      status: 503,
      code: 'DB_CONNECTION_ERROR',
      error:
        'Server hosting tidak dapat terhubung ke database. Periksa pengaturan SUPABASE_DB_URL / DATABASE_URL (gunakan Session pooler) atau akses jaringan database.',
    };
  }
  return { status: 500, code: 'AUTH_ERROR', error: fallbackMessage };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function sanitizeUser(row: {
  id: string;
  email: string;
  nip: string;
  nama: string;
  jabatan: string;
  unitKerja: string;
  tempatTugas: string;
  gudangId: string | null;
  gudangNama: string;
  role: string;
  username: string;
  statusAktif: boolean;
  telepon: string;
  passwordHash?: string | null;
}) {
  return {
    id: row.id,
    email: row.email,
    nip: row.nip,
    nama: row.nama,
    jabatan: row.jabatan,
    unitKerja: row.unitKerja,
    tempatTugas: row.tempatTugas,
    gudangId: row.gudangId || undefined,
    gudangNama: row.gudangNama,
    role: row.role,
    username: row.username,
    statusAktif: row.statusAktif,
    telepon: row.telepon,
    noHp: row.telepon,
    hasPassword: Boolean(row.passwordHash),
  };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env['PORT'] || 3000);

  app.use(express.json({ limit: '10mb' }));

  // Check whether any user / password-enabled Super Admin exists yet (booleans only, no user data exposed)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const configIssue = getDbConfigIssue();
      if (configIssue) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(503).json({ code: configIssue.code, error: configIssue.message });
        return;
      }
      await ensurePasswordHashColumn();
      const envAdmin = getEnvSuperAdmin();
      const [initialized, hasPassword, hasDbSuperAdmin] = await Promise.all([
        hasAnyUser(),
        hasAnyPasswordUser(),
        hasActiveSuperAdminWithPassword(),
      ]);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        hasUsers: initialized || Boolean(envAdmin),
        hasPasswordUsers: hasPassword || Boolean(envAdmin),
        hasSuperAdmin: hasDbSuperAdmin || Boolean(envAdmin),
      });
    } catch (error) {
      console.error('GET /api/auth/status error:', error);
      const mapped = classifyDbError(error, 'Gagal memeriksa status akun.');
      res.status(mapped.status).json({ code: mapped.code, error: mapped.error });
    }
  });

  // One-time first-run Super Admin setup (locks permanently once any active ADMIN has a password or SUPER_ADMIN_PASSWORD env is set)
  const handleSuperAdminSetup = async (req: express.Request, res: express.Response) => {
    try {
      const configIssue = getDbConfigIssue();
      if (configIssue) {
        res.status(503).json({ code: configIssue.code, error: configIssue.message });
        return;
      }
      if (getEnvSuperAdmin()) {
        res.status(409).json({ error: 'Akun Super Admin sudah dikonfigurasi melalui Secrets server. Silakan masuk melalui formulir login.' });
        return;
      }
      await ensurePasswordHashColumn();

      const { username, nama, email, password } = req.body || {};
      const cleanUsername = String(username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
      const cleanNama = String(nama || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPass = String(password || '');

      if (!cleanUsername || cleanUsername.length < 3) {
        res.status(400).json({ error: 'Username minimal 3 karakter (huruf/angka/titik/underscore).' });
        return;
      }
      if (!cleanNama) {
        res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
        return;
      }
      if (cleanPass.length < 6) {
        res.status(400).json({ error: 'Password minimal 6 karakter.' });
        return;
      }

      const passwordHash = hashPassword(cleanPass);
      const created = await setupFirstSuperAdmin({
        username: cleanUsername,
        nama: cleanNama,
        email: cleanEmail,
        passwordHash,
      });

      if (!created) {
        res.status(409).json({ error: 'Akun Super Admin sudah aktif. Silakan masuk melalui formulir login.' });
        return;
      }

      const token = signSessionToken({
        uid: created.uid,
        email: created.email,
        name: created.nama,
        role: created.role,
      });

      res.status(201).json({
        token,
        user: sanitizeUser(created),
      });
    } catch (error) {
      console.error('POST /api/auth/setup-super-admin error:', error);
      const mapped = classifyDbError(error, 'Gagal membuat akun Super Admin pertama.');
      res.status(mapped.status).json({ code: mapped.code, error: mapped.error });
    }
  };

  app.post('/api/auth/bootstrap-admin', handleSuperAdminSetup);
  app.post('/api/auth/setup-super-admin', handleSuperAdminSetup);

  // Username / NIP / Email + Password Login (server-side scrypt verification + env SUPER_ADMIN override)
  app.post('/api/auth/login', async (req, res) => {
    try {
      const configIssue = getDbConfigIssue();
      if (configIssue) {
        res.status(503).json({ code: configIssue.code, error: configIssue.message });
        return;
      }

      const { username, password } = req.body || {};
      const identifier = String(username || '').trim();
      const rawPassword = String(password || '');

      if (!identifier || !rawPassword) {
        res.status(400).json({ error: 'Username/NIP dan password wajib diisi.' });
        return;
      }

      await ensurePasswordHashColumn();

      // Configured process.env SUPER_ADMIN_PASSWORD always takes precedence for the Super Admin account
      const envAdmin = getEnvSuperAdmin();
      if (envAdmin && identifier.toLowerCase() === envAdmin.username) {
        if (!safeStringEqual(rawPassword, envAdmin.password)) {
          res.status(401).json({ error: 'Username/NIP atau password tidak valid.' });
          return;
        }
        const ensured = await ensureEnvSuperAdmin({
          username: envAdmin.username,
          passwordHash: hashPassword(envAdmin.password),
        });
        const token = signSessionToken({
          uid: ensured.uid,
          email: ensured.email,
          name: ensured.nama,
          role: ensured.role,
        });
        res.json({
          token,
          user: sanitizeUser(ensured),
        });
        return;
      }

      const user = await findUserForLogin(identifier);
      if (!user) {
        res.status(401).json({ error: 'Username/NIP atau password tidak valid.' });
        return;
      }

      if (!user.passwordHash) {
        res.status(401).json({
          error: 'Akun ini belum memiliki kata sandi. Gunakan tab "Buat Super Admin", masuk dengan Akun Google, atau minta Administrator mengatur kata sandi.',
        });
        return;
      }

      if (!user.statusAktif) {
        res.status(403).json({ error: 'Akun ini sedang nonaktif. Hubungi Administrator.' });
        return;
      }

      if (!verifyPassword(rawPassword, user.passwordHash)) {
        res.status(401).json({ error: 'Username/NIP atau password tidak valid.' });
        return;
      }

      const token = signSessionToken({
        uid: user.uid,
        email: user.email,
        name: user.nama,
        role: user.role,
      });

      res.json({
        token,
        user: sanitizeUser(user),
      });
    } catch (error) {
      console.error('POST /api/auth/login error:', error);
      const mapped = classifyDbError(error, 'Gagal memverifikasi login.');
      res.status(mapped.status).json({ code: mapped.code, error: mapped.error });
    }
  });

  // Authenticated user changes their own password
  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.authUid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const { oldPassword, newPassword } = req.body || {};
      const newPass = String(newPassword || '');
      if (newPass.length < 6) {
        res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
        return;
      }

      const user = await getUserByUid(uid);
      if (!user) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }

      // If user already has a password hash, require verifying current password
      if (user.passwordHash) {
        if (!verifyPassword(String(oldPassword || ''), user.passwordHash)) {
          res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
          return;
        }
      }

      const updated = await updateUserPasswordHashById(user.id, hashPassword(newPass));
      res.json({ ok: true, user: updated ? sanitizeUser(updated) : null });
    } catch (error) {
      console.error('POST /api/auth/change-password error:', error);
      res.status(500).json({ error: 'Gagal memperbarui password.' });
    }
  });

  // ADMIN-only: set or reset another user's password (hashed server-side)
  app.post('/api/users/:id/password', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.authUid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const actor = await getUserByUid(uid);
      if (!actor || actor.role !== 'ADMIN') {
        res.status(403).json({ error: 'Hanya Administrator yang dapat mengatur password pengguna.' });
        return;
      }

      const targetId = String(req.params['id'] || '').trim();
      const newPass = String(req.body?.newPassword || '');
      if (!targetId) {
        res.status(400).json({ error: 'ID pengguna tidak valid.' });
        return;
      }
      if (newPass.length < 6) {
        res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
        return;
      }

      const updated = await updateUserPasswordHashById(targetId, hashPassword(newPass));
      if (!updated) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }

      res.json({ ok: true, user: sanitizeUser(updated) });
    } catch (error) {
      console.error('POST /api/users/:id/password error:', error);
      res.status(500).json({ error: 'Gagal memperbarui password pengguna.' });
    }
  });

  // Current authenticated user profile
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.authUid;
      const email = req.authEmail || '';
      const displayName = req.authName || '';
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized: Invalid user identity' });
        return;
      }

      const row = uid.startsWith('local:')
        ? await getUserByUid(uid)
        : await upsertAuthUser(uid, email, displayName);

      if (!row) {
        res.status(401).json({ error: 'Sesi pengguna tidak ditemukan.' });
        return;
      }

      res.json({ user: sanitizeUser(row) });
    } catch (error) {
      console.error('GET /api/me error:', error);
      res.status(500).json({ error: 'Gagal memuat profil pengguna.' });
    }
  });

  // Pull complete database state snapshot from PostgreSQL
  app.get('/api/db/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.authUid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const existing = await getUserByUid(uid);
      if (!existing && !uid.startsWith('local:')) {
        await upsertAuthUser(uid, req.authEmail || '', req.authName || '');
      }
      const state = await getFullDatabaseState();
      res.setHeader('Cache-Control', 'no-store');
      res.json(state);
    } catch (error) {
      console.error('GET /api/db/state error:', error);
      res.status(500).json({ error: 'Gagal mengambil data dari database.' });
    }
  });

  // Push dirty collections to PostgreSQL transactionally
  app.post('/api/db/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.authUid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const actor =
        (await getUserByUid(uid)) ||
        (!uid.startsWith('local:')
          ? await upsertAuthUser(uid, req.authEmail || '', req.authName || '')
          : null);

      if (!actor) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({ error: 'Payload sinkronisasi tidak valid.' });
        return;
      }

      const result = await syncCollectionsToDb(body as SyncPayload, actor.role as DbRole, uid);
      res.json(result);
    } catch (error) {
      console.error('POST /api/db/sync error:', error);
      res.status(500).json({ error: 'Gagal menyimpan perubahan ke database.' });
    }
  });

  // Reset all dummy/data tables (ADMIN only, keeps current admin account and logo configs)
  app.post('/api/db/reset-empty', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.authUid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const actor = await getUserByUid(uid);
      if (!actor || actor.role !== 'ADMIN') {
        res.status(403).json({ error: 'Hanya Admin yang dapat mengosongkan database.' });
        return;
      }

      const result = await resetDatabaseEmpty(uid);
      res.json(result);
    } catch (error) {
      console.error('POST /api/db/reset-empty error:', error);
      res.status(500).json({ error: 'Gagal mengosongkan database.' });
    }
  });

  // Admin-only database connection status (safe metadata only, never secrets)
  app.get('/api/db/connection-status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.authUid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const actor = await getUserByUid(uid);
      if (!actor || actor.role !== 'ADMIN') {
        res.status(403).json({ error: 'Hanya Admin yang dapat memeriksa status koneksi database.' });
        return;
      }
      const status = await testDatabaseConnection();
      res.setHeader('Cache-Control', 'no-store');
      res.json(status);
    } catch (error) {
      console.error('GET /api/db/connection-status error:', error);
      res.status(500).json({ error: 'Gagal memeriksa status koneksi database.' });
    }
  });

  // Global Google Apps Script (GAS) Web App config — shared across all browsers
  const GLOBAL_GAS_PATH = path.join(__dirname, 'public', 'global-config.json');
  const DIST_GLOBAL_GAS_PATH = path.join(__dirname, 'dist', 'global-config.json');
  const GAS_URL_PATTERN = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

  const readGlobalGasConfig = () => {
    try {
      if (!fs.existsSync(GLOBAL_GAS_PATH)) return {};
      const parsed = JSON.parse(fs.readFileSync(GLOBAL_GAS_PATH, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const probeGasAuthStatus = async (url: string, spreadsheetId = '') => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const target = new URL(url);
      target.searchParams.set('action', 'authStatus');
      if (spreadsheetId) target.searchParams.set('spreadsheetId', spreadsheetId);
      const r = await fetch(target.toString(), { method: 'GET', signal: controller.signal });
      if (!r.ok) return { ok: false, supported: false, message: `GAS merespons HTTP ${r.status}.` };
      const text = await r.text();
      const json = JSON.parse(text);
      return { ok: true, supported: Boolean(json && json.success), message: String(json?.message || '') };
    } catch (err: any) {
      return { ok: false, supported: false, message: err?.message || 'Tidak dapat menghubungi URL GAS.' };
    } finally {
      clearTimeout(timer);
    }
  };

  app.get('/api/global-gas-config', (_req, res) => {
    const cfg = readGlobalGasConfig() as Record<string, unknown>;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      webAppUrl: typeof cfg['webAppUrl'] === 'string' ? cfg['webAppUrl'] : '',
      spreadsheetId: typeof cfg['spreadsheetId'] === 'string' ? cfg['spreadsheetId'] : '',
      driveFolderId: typeof cfg['driveFolderId'] === 'string' ? cfg['driveFolderId'] : '',
      updatedAt: typeof cfg['updatedAt'] === 'string' ? cfg['updatedAt'] : '',
    });
  });

  app.post('/api/global-gas-config', async (req, res) => {
    try {
      const webAppUrl = String(req.body?.webAppUrl || '').trim();
      const spreadsheetId = String(req.body?.spreadsheetId || '').trim();
      const driveFolderId = String(req.body?.driveFolderId || '').trim();
      if (!GAS_URL_PATTERN.test(webAppUrl)) {
        res.status(400).json({
          error: 'URL Web App Google Apps Script harus berformat https://script.google.com/macros/s/.../exec',
        });
        return;
      }

      // Verify candidate URL actually supports Code.gs v3.2+ before saving globally
      const candidateProbe = await probeGasAuthStatus(webAppUrl, spreadsheetId);
      if (!candidateProbe.supported) {
        res.status(400).json({
          error:
            candidateProbe.message ||
            'URL GAS ini belum mendukung login v3.2/v3.3. Perbarui Code.gs lalu Deploy → New version terlebih dahulu.',
        });
        return;
      }

      const currentCfg = readGlobalGasConfig() as Record<string, unknown>;
      const currentUrl = typeof currentCfg['webAppUrl'] === 'string' ? currentCfg['webAppUrl'].trim() : '';
      if (currentUrl && currentUrl !== webAppUrl && GAS_URL_PATTERN.test(currentUrl)) {
        // Only allow replacing an already-working global URL if caller has an active GAS session token
        const currentProbe = await probeGasAuthStatus(
          currentUrl,
          typeof currentCfg['spreadsheetId'] === 'string' ? currentCfg['spreadsheetId'] : ''
        );
        if (currentProbe.supported) {
          const authHeader = String(req.headers['authorization'] || '');
          const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
          if (!token.startsWith('gas.')) {
            res.status(401).json({
              error: 'URL GAS global sudah aktif. Masuk sebagai Super Admin terlebih dahulu untuk menggantinya.',
            });
            return;
          }
        }
      }

      const nextCfg = {
        ...currentCfg,
        webAppUrl,
        spreadsheetId: spreadsheetId || (typeof currentCfg['spreadsheetId'] === 'string' ? currentCfg['spreadsheetId'] : ''),
        driveFolderId: driveFolderId || (typeof currentCfg['driveFolderId'] === 'string' ? currentCfg['driveFolderId'] : ''),
        updatedAt: new Date().toISOString(),
      };
      const serialized = JSON.stringify(nextCfg, null, 2) + '\n';
      fs.writeFileSync(GLOBAL_GAS_PATH, serialized, 'utf8');
      if (fs.existsSync(path.dirname(DIST_GLOBAL_GAS_PATH))) {
        fs.writeFileSync(DIST_GLOBAL_GAS_PATH, serialized, 'utf8');
      }
      res.json({
        success: true,
        config: {
          webAppUrl: nextCfg.webAppUrl,
          spreadsheetId: nextCfg.spreadsheetId,
          driveFolderId: nextCfg.driveFolderId,
          updatedAt: nextCfg.updatedAt,
        },
        message: 'URL Google Apps Script disimpan secara global untuk seluruh browser.',
      });
    } catch (err) {
      console.error('POST /api/global-gas-config error:', err);
      res.status(500).json({ error: 'Gagal menyimpan konfigurasi GAS global.' });
    }
  });

  // Public health check (no database query on startup)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
