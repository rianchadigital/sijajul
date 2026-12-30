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
  findUserForLogin,
  bootstrapFirstAdmin,
  updateUserPasswordHashById,
  getFullDatabaseState,
  syncCollectionsToDb,
  resetDatabaseEmpty,
  type DbRole,
  type SyncPayload,
} from './src/db/repository.ts';
import { testDatabaseConnection } from './src/db/index.ts';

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

  // Check whether any user / password-enabled user exists yet (booleans only, no user data exposed)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const [initialized, hasPassword] = await Promise.all([
        hasAnyUser(),
        hasAnyPasswordUser(),
      ]);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ hasUsers: initialized, hasPasswordUsers: hasPassword });
    } catch (error) {
      console.error('GET /api/auth/status error:', error);
      res.status(500).json({ error: 'Gagal memeriksa status akun.' });
    }
  });

  // One-time first-run administrator setup (locks permanently once any user exists)
  app.post('/api/auth/bootstrap-admin', async (req, res) => {
    try {
      const { username, nama, email, password } = req.body || {};
      const cleanUsername = String(username || '').trim().toLowerCase();
      const cleanNama = String(nama || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPass = String(password || '');

      if (!cleanUsername || cleanUsername.length < 3) {
        res.status(400).json({ error: 'Username minimal 3 karakter.' });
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
      const created = await bootstrapFirstAdmin({
        username: cleanUsername,
        nama: cleanNama,
        email: cleanEmail,
        passwordHash,
      });

      if (!created) {
        res.status(409).json({ error: 'Akun administrator sudah tersedia. Silakan masuk melalui formulir login.' });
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
      console.error('POST /api/auth/bootstrap-admin error:', error);
      res.status(500).json({ error: 'Gagal membuat akun administrator pertama.' });
    }
  });

  // Username / NIP / Email + Password Login (server-side scrypt verification)
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { username, password } = req.body || {};
      const identifier = String(username || '').trim();
      const rawPassword = String(password || '');

      if (!identifier || !rawPassword) {
        res.status(400).json({ error: 'Username/NIP dan password wajib diisi.' });
        return;
      }

      const user = await findUserForLogin(identifier);
      if (!user) {
        res.status(401).json({ error: 'Username/NIP atau password tidak valid.' });
        return;
      }

      if (!user.passwordHash) {
        res.status(401).json({
          error: 'Akun ini belum memiliki kata sandi. Masuk dengan Akun Google (atau minta Admin mengatur kata sandi) di menu Manajemen Pengguna.',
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
      res.status(500).json({ error: 'Gagal memverifikasi login.' });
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
