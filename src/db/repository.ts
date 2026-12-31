import { count, eq, ne, notInArray, or, sql } from 'drizzle-orm';
import { hashPassword } from '../lib/auth-security.ts';
import { db } from './index.ts';
import {
  users,
  warehouses,
  categories,
  items,
  warehouseStocks,
  itemRequests,
  droppings,
  stockTransactions,
  bastDocs,
  sbbkDocs,
  mutations,
  stockOpnames,
  itemProposals,
  activityLogs,
  notifications,
  appConfigs,
} from './schema.ts';

export type DbRole = 'ADMIN' | 'PIC_GUDANG_BESAR' | 'PIC_SUB_GUDANG' | 'PEGAWAI';

const toStr = (v: unknown, fallback = ''): string =>
  v === null || v === undefined ? fallback : String(v);

const toOptStr = (v: unknown): string | null =>
  v === null || v === undefined || v === '' ? null : String(v);

const toInt = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : fallback;
};

const toBool = (v: unknown, fallback = true): boolean =>
  typeof v === 'boolean' ? v : fallback;

const toArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const nowIso = () => new Date().toISOString();

const VALID_ROLES = new Set<DbRole>(['ADMIN', 'PIC_GUDANG_BESAR', 'PIC_SUB_GUDANG', 'PEGAWAI']);

function normalizeRole(raw: unknown): DbRole {
  const r = String(raw || '').toUpperCase().trim() as DbRole;
  return VALID_ROLES.has(r) ? r : 'PEGAWAI';
}

export interface SyncPayload {
  users?: Record<string, unknown>[];
  warehouses?: Record<string, unknown>[];
  categories?: Record<string, unknown>[];
  items?: Record<string, unknown>[];
  stocks?: Record<string, unknown>[];
  requests?: Record<string, unknown>[];
  droppings?: Record<string, unknown>[];
  transactions?: Record<string, unknown>[];
  bastDocs?: Record<string, unknown>[];
  sbbkDocs?: Record<string, unknown>[];
  mutations?: Record<string, unknown>[];
  opnames?: Record<string, unknown>[];
  proposals?: Record<string, unknown>[];
  activityLogs?: Record<string, unknown>[];
  notifications?: Record<string, unknown>[];
  numberConfig?: Record<string, unknown>;
  whatsappConfig?: Record<string, unknown>;
  logoConfig?: Record<string, unknown>;
  sheetsConfig?: Record<string, unknown>;
}

export async function upsertAuthUser(
  uid: string,
  email: string,
  displayName?: string
) {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const row = existing[0];
      const nextEmail = email || row.email;
      const nextNama = row.nama || displayName || email.split('@')[0] || 'Pengguna';
      const [updated] = await db
        .update(users)
        .set({
          email: nextEmail,
          nama: nextNama,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, uid))
        .returning();
      return updated;
    }

    const [{ total }] = await db.select({ total: count() }).from(users);
    const assignedRole: DbRole = Number(total) === 0 ? 'ADMIN' : 'PEGAWAI';
    const cleanName = (displayName || email.split('@')[0] || 'Pengguna').trim();
    const safeUsername = email
      ? email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '')
      : `user_${uid.slice(0, 6)}`;
    const userId = `USR-${uid.slice(0, 12)}`;

    const [created] = await db
      .insert(users)
      .values({
        id: userId,
        uid,
        email,
        nip: '',
        nama: cleanName,
        jabatan: assignedRole === 'ADMIN' ? 'Administrator Sistem' : 'Pegawai',
        unitKerja: 'Puskesmas Kepulauan Seribu Selatan',
        tempatTugas: 'Puskesmas Kepulauan Seribu Selatan',
        gudangId: null,
        gudangNama: '',
        role: assignedRole,
        username: safeUsername,
        statusAktif: true,
        telepon: '',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();

    return created;
  } catch (error) {
    console.error('upsertAuthUser failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('getUserByUid failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function hasAnyUser(): Promise<boolean> {
  try {
    const [{ total }] = await db.select({ total: count() }).from(users);
    return Number(total) > 0;
  } catch (error) {
    console.error('hasAnyUser failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function hasAnyPasswordUser(): Promise<boolean> {
  try {
    const rows = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users);
    return rows.some((r) => Boolean(r.passwordHash && r.passwordHash.trim().length > 0));
  } catch (error) {
    console.error('hasAnyPasswordUser failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function hasActiveSuperAdminWithPassword(): Promise<boolean> {
  try {
    const rows = await db
      .select({
        id: users.id,
        role: users.role,
        statusAktif: users.statusAktif,
        passwordHash: users.passwordHash,
      })
      .from(users);
    return rows.some(
      (r) =>
        r.role === 'ADMIN' &&
        r.statusAktif &&
        Boolean(r.passwordHash && r.passwordHash.trim().length > 0)
    );
  } catch (error) {
    console.error('hasActiveSuperAdminWithPassword failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

let ensurePasswordColDone = false;
export async function ensurePasswordHashColumn(): Promise<void> {
  if (ensurePasswordColDone) return;
  try {
    await db.execute(sql`ALTER TABLE IF EXISTS "users" ADD COLUMN IF NOT EXISTS "password_hash" text`);
    ensurePasswordColDone = true;
  } catch (error) {
    // Do not permanently cache failures; caller will handle/report DB errors
    console.warn('ensurePasswordHashColumn check warning:', error);
  }
}

export async function ensureEnvSuperAdmin(params: {
  username: string;
  passwordHash: string;
}) {
  const cleanUsername = params.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'superadmin';
  const email = `${cleanUsername}@puskesmas.local`;
  const id = 'USR-SUPERADMIN';
  const uid = `local:superadmin-${cleanUsername}`;
  try {
    const existing = await db
      .select()
      .from(users)
      .where(
        or(
          sql`LOWER(TRIM(${users.username})) = ${cleanUsername}`,
          eq(users.uid, uid),
          eq(users.id, id)
        )
      )
      .limit(1);

    if (existing[0]) {
      const [updated] = await db
        .update(users)
        .set({
          username: cleanUsername,
          role: 'ADMIN',
          statusAktif: true,
          jabatan: existing[0].jabatan || 'Super Admin Sistem',
          passwordHash: params.passwordHash,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(users)
      .values({
        id,
        uid,
        email,
        nip: '',
        nama: 'Super Admin',
        jabatan: 'Super Admin Sistem',
        unitKerja: 'Puskesmas Kepulauan Seribu Selatan',
        tempatTugas: 'Puskesmas Kepulauan Seribu Selatan',
        gudangId: null,
        gudangNama: '',
        role: 'ADMIN',
        username: cleanUsername,
        statusAktif: true,
        telepon: '',
        passwordHash: params.passwordHash,
      })
      .returning();

    return created;
  } catch (error) {
    console.error('ensureEnvSuperAdmin failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function setupFirstSuperAdmin(params: {
  username: string;
  nama: string;
  email: string;
  passwordHash: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(users);

      const alreadyHasSuperAdmin = existingRows.some(
        (r) =>
          r.role === 'ADMIN' &&
          r.statusAktif &&
          Boolean(r.passwordHash && r.passwordHash.trim().length > 0)
      );
      if (alreadyHasSuperAdmin) {
        return null;
      }

      const cleanUsername = params.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
      const cleanEmail = params.email.trim().toLowerCase() || `${cleanUsername}@puskesmas.local`;

      // If an existing passwordless ADMIN matches username or email, upgrade it cleanly
      const match = existingRows.find(
        (r) =>
          r.role === 'ADMIN' &&
          ((r.username && r.username.trim().toLowerCase() === cleanUsername) ||
            (params.email && r.email && r.email.trim().toLowerCase() === cleanEmail))
      );

      if (match) {
        const [updated] = await tx
          .update(users)
          .set({
            username: cleanUsername,
            nama: params.nama.trim() || match.nama,
            email: cleanEmail,
            jabatan: match.jabatan || 'Super Admin Sistem',
            role: 'ADMIN',
            statusAktif: true,
            passwordHash: params.passwordHash,
            updatedAt: new Date(),
          })
          .where(eq(users.id, match.id))
          .returning();
        return updated;
      }

      // Otherwise create a new dedicated Super Admin account
      let nextNum = 1;
      const usedIds = new Set(existingRows.map((r) => r.id.toUpperCase()));
      while (usedIds.has(`USR-${String(nextNum).padStart(3, '0')}`)) {
        nextNum++;
      }
      const id = `USR-${String(nextNum).padStart(3, '0')}`;
      const uid = `local:superadmin-${Date.now()}`;

      const [created] = await tx
        .insert(users)
        .values({
          id,
          uid,
          email: cleanEmail,
          nip: '',
          nama: params.nama.trim(),
          jabatan: 'Super Admin Sistem',
          unitKerja: 'Puskesmas Kepulauan Seribu Selatan',
          tempatTugas: 'Puskesmas Kepulauan Seribu Selatan',
          gudangId: null,
          gudangNama: '',
          role: 'ADMIN',
          username: cleanUsername,
          statusAktif: true,
          telepon: '',
          passwordHash: params.passwordHash,
        })
        .returning();

      return created;
    });
  } catch (error) {
    console.error('setupFirstSuperAdmin failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function findUserForLogin(identifier: string) {
  const raw = identifier.trim();
  const clean = raw.toLowerCase();
  if (!clean) return null;
  try {
    const rows = await db
      .select()
      .from(users)
      .where(
        or(
          sql`LOWER(TRIM(${users.username})) = ${clean}`,
          sql`LOWER(TRIM(${users.nip})) = ${clean}`,
          sql`LOWER(TRIM(${users.email})) = ${clean}`
        )
      )
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('findUserForLogin failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function bootstrapFirstAdmin(params: {
  username: string;
  nama: string;
  email: string;
  passwordHash: string;
}) {
  return setupFirstSuperAdmin(params);
}

export async function updateUserPasswordHashById(userId: string, passwordHash: string) {
  try {
    const [updated] = await db
      .update(users)
      .set({
        passwordHash,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('updateUserPasswordHashById failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getFullDatabaseState() {
  try {
    const [
      userRows,
      warehouseRows,
      categoryRows,
      itemRows,
      stockRows,
      requestRows,
      droppingRows,
      transactionRows,
      bastRows,
      sbbkRows,
      mutationRows,
      opnameRows,
      proposalRows,
      activityLogRows,
      notificationRows,
      configRows,
    ] = await Promise.all([
      db.select().from(users),
      db.select().from(warehouses),
      db.select().from(categories),
      db.select().from(items),
      db.select().from(warehouseStocks),
      db.select().from(itemRequests),
      db.select().from(droppings),
      db.select().from(stockTransactions),
      db.select().from(bastDocs),
      db.select().from(sbbkDocs),
      db.select().from(mutations),
      db.select().from(stockOpnames),
      db.select().from(itemProposals),
      db.select().from(activityLogs),
      db.select().from(notifications),
      db.select().from(appConfigs),
    ]);

    const configMap = new Map<string, unknown>();
    configRows.forEach((c) => {
      configMap.set(c.key, c.value);
    });

    return {
      serverTime: nowIso(),
      users: userRows.map((u) => ({
        id: u.id,
        email: u.email,
        nip: u.nip,
        nama: u.nama,
        jabatan: u.jabatan,
        unitKerja: u.unitKerja,
        tempatTugas: u.tempatTugas,
        gudangId: u.gudangId || undefined,
        gudangNama: u.gudangNama,
        role: normalizeRole(u.role),
        username: u.username,
        statusAktif: u.statusAktif,
        telepon: u.telepon,
        noHp: u.telepon,
        hasPassword: Boolean(u.passwordHash),
      })),
      warehouses: warehouseRows.map((w) => ({
        id: w.id,
        kodeGudang: w.kodeGudang,
        namaGudang: w.namaGudang,
        tipeGudang: w.tipeGudang === 'GUDANG_BESAR' ? 'GUDANG_BESAR' : 'SUB_GUDANG',
        parentGudangId: w.parentGudangId,
        picId: w.picId || undefined,
        picNama: w.picNama,
        picNip: w.picNip,
        picKontak: w.picKontak,
        lokasi: w.lokasi,
        lokasiPulau: w.lokasiPulau,
        statusAktif: w.statusAktif,
        keterangan: w.keterangan,
      })),
      categories: categoryRows.map((c) => ({
        id: c.id,
        kode: c.kode,
        nama: c.nama,
        deskripsi: c.deskripsi,
        statusAktif: c.statusAktif,
      })),
      items: itemRows.map((i) => ({
        id: i.id,
        kodeBarang: i.kodeBarang,
        namaBarang: i.namaBarang,
        kategoriId: i.kategoriId,
        kategoriNama: i.kategoriNama,
        satuan: i.satuan,
        merk: i.merk,
        spesifikasi: i.spesifikasi,
        stokMinimum: i.stokMinimum,
        hargaSatuan: i.hargaSatuan,
        hargaEstimasi: i.hargaSatuan,
        sumberAnggaran: i.sumberAnggaran,
        statusAktif: i.statusAktif,
        keterangan: i.keterangan,
        createdAt: i.createdAt.toISOString(),
        updatedAt: i.updatedAt.toISOString(),
      })),
      stocks: stockRows.map((s) => ({
        id: s.id,
        gudangId: s.gudangId,
        barangId: s.barangId,
        stokAwal: s.stokAwal,
        stokMasuk: s.stokMasuk,
        stokKeluar: s.stokKeluar,
        saldo: s.saldo,
        updateTerakhir: s.updateTerakhir,
      })),
      requests: requestRows.map((r) => ({
        id: r.id,
        nomorPermintaan: r.nomorPermintaan,
        tanggalPermintaan: r.tanggalPermintaan,
        pemohonId: r.pemohonId,
        pemohonNama: r.pemohonNama,
        pemohonNip: r.pemohonNip,
        pemohonJabatan: r.pemohonJabatan,
        tempatTugas: r.tempatTugas,
        gudangAsalId: r.gudangAsalId,
        gudangAsalNama: r.gudangAsalNama,
        gudangTujuanId: r.gudangTujuanId,
        gudangTujuanNama: r.gudangTujuanNama,
        status: r.status,
        catatanPemohon: r.catatanPemohon,
        items: toArr(r.items),
        approverId: r.approverId || undefined,
        approverNama: r.approverNama || undefined,
        tanggalApproval: r.tanggalApproval || undefined,
        catatanApproval: r.catatanApproval || undefined,
        nomorDropping: r.nomorDropping || undefined,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
      droppings: droppingRows.map((d) => ({
        id: d.id,
        nomorDropping: d.nomorDropping,
        permintaanId: d.permintaanId,
        nomorPermintaan: d.nomorPermintaan,
        tanggalDropping: d.tanggalDropping,
        gudangAsalId: d.gudangAsalId,
        gudangAsalNama: d.gudangAsalNama,
        gudangTujuanId: d.gudangTujuanId,
        gudangTujuanNama: d.gudangTujuanNama,
        petugasPengirimId: d.petugasPengirimId,
        petugasPengirimNama: d.petugasPengirimNama,
        status: d.status,
        keterangan: d.keterangan,
        items: toArr(d.items),
        nomorBast: d.nomorBast || undefined,
        nomorSbbk: d.nomorSbbk || undefined,
        tanggalPenerimaan: d.tanggalPenerimaan || undefined,
        penerimaId: d.penerimaId || undefined,
        penerimaNama: d.penerimaNama || undefined,
        catatanPenerima: d.catatanPenerima || undefined,
        createdAt: d.createdAt,
      })),
      transactions: transactionRows.map((t) => ({
        id: t.id,
        tanggal: t.tanggal,
        nomorTransaksi: t.nomorTransaksi,
        gudangId: t.gudangId,
        gudangNama: t.gudangNama,
        barangId: t.barangId,
        barangNama: t.barangNama,
        kodeBarang: t.kodeBarang,
        satuan: t.satuan,
        jenisTransaksi: t.jenisTransaksi,
        masuk: t.masuk,
        keluar: t.keluar,
        saldoSebelumnya: t.saldoSebelumnya,
        saldoAkhir: t.saldoAkhir,
        userId: t.userId,
        userNama: t.userNama,
        referensiDokumen: t.referensiDokumen || undefined,
        sumberAnggaran: t.sumberAnggaran || undefined,
        hargaSatuan: t.hargaSatuan ?? undefined,
        keterangan: t.keterangan,
        createdAt: t.createdAt,
      })),
      bastDocs: bastRows.map((b) => ({
        id: b.id,
        nomorBast: b.nomorBast,
        droppingId: b.droppingId,
        nomorDropping: b.nomorDropping,
        tanggal: b.tanggal,
        pihakPertamaId: b.pihakPertamaId,
        pihakPertamaNama: b.pihakPertamaNama,
        pihakPertamaNip: b.pihakPertamaNip,
        pihakPertamaJabatan: b.pihakPertamaJabatan,
        pihakKeduaId: b.pihakKeduaId,
        pihakKeduaNama: b.pihakKeduaNama,
        pihakKeduaNip: b.pihakKeduaNip,
        pihakKeduaJabatan: b.pihakKeduaJabatan,
        gudangAsalId: b.gudangAsalId,
        gudangAsalNama: b.gudangAsalNama,
        gudangTujuanId: b.gudangTujuanId,
        gudangTujuanNama: b.gudangTujuanNama,
        items: toArr(b.items),
        keterangan: b.keterangan,
        createdAt: b.createdAt,
      })),
      sbbkDocs: sbbkRows.map((s) => ({
        id: s.id,
        nomorSbbk: s.nomorSbbk,
        droppingId: s.droppingId,
        nomorDropping: s.nomorDropping,
        tanggal: s.tanggal,
        gudangAsalId: s.gudangAsalId,
        gudangAsalNama: s.gudangAsalNama,
        gudangTujuanId: s.gudangTujuanId,
        gudangTujuanNama: s.gudangTujuanNama,
        petugasGudangId: s.petugasGudangId,
        petugasGudangNama: s.petugasGudangNama,
        penerimaNama: s.penerimaNama,
        penerimaNip: s.penerimaNip,
        items: toArr(s.items),
        keterangan: s.keterangan,
        createdAt: s.createdAt,
      })),
      mutations: mutationRows.map((m) => ({
        id: m.id,
        nomorMutasi: m.nomorMutasi,
        tanggal: m.tanggal,
        gudangAsalId: m.gudangAsalId,
        gudangAsalNama: m.gudangAsalNama,
        gudangTujuanId: m.gudangTujuanId,
        gudangTujuanNama: m.gudangTujuanNama,
        barangId: m.barangId,
        kodeBarang: m.kodeBarang,
        namaBarang: m.namaBarang,
        satuan: m.satuan,
        jumlah: m.jumlah,
        alasan: m.alasan,
        petugasId: m.petugasId,
        petugasNama: m.petugasNama,
        status: m.status,
        approverId: m.approverId || undefined,
        approverNama: m.approverNama || undefined,
        catatanApproval: m.catatanApproval || undefined,
        createdAt: m.createdAt,
      })),
      opnames: opnameRows.map((o) => ({
        id: o.id,
        nomorOpname: o.nomorOpname,
        tanggal: o.tanggal,
        gudangId: o.gudangId,
        gudangNama: o.gudangNama,
        petugasId: o.petugasId,
        petugasNama: o.petugasNama,
        status: o.status,
        keterangan: o.keterangan,
        items: toArr(o.items),
        approverNama: o.approverNama || undefined,
        createdAt: o.createdAt,
      })),
      proposals: proposalRows.map((p) => ({
        id: p.id,
        nomorUsulan: p.nomorUsulan,
        tanggalUsulan: p.tanggalUsulan,
        pemohonId: p.pemohonId,
        pemohonNama: p.pemohonNama,
        pemohonNip: p.pemohonNip || '',
        pemohonJabatan: p.pemohonJabatan,
        unitKerja: p.unitKerja,
        tempatTugas: p.tempatTugas,
        namaBarang: p.namaBarang,
        kategoriId: p.kategoriId,
        kategoriNama: p.kategoriNama,
        spesifikasi: p.spesifikasi,
        merkRekomendasi: p.merkRekomendasi || '',
        jumlahDiusulkan: p.jumlahDiusulkan,
        satuan: p.satuan,
        estimasiHargaSatuan: p.estimasiHargaSatuan,
        estimasiTotalHarga: p.estimasiTotalHarga,
        alasanPengusulan: p.alasanPengusulan,
        prioritas: p.prioritas,
        urgensi: p.urgensi || '',
        linkReferensi: p.linkReferensi || '',
        status: p.status,
        catatanApproval: p.catatanApproval || undefined,
        approverId: p.approverId || undefined,
        approverNama: p.approverNama || undefined,
        tanggalApproval: p.tanggalApproval || undefined,
        nomorDpaRekening: p.nomorDpaRekening || undefined,
        sudahMasukMasterBarang: Boolean(p.sudahMasukMasterBarang),
        masterBarangIdGenerated: p.masterBarangIdGenerated || undefined,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      })),
      activityLogs: activityLogRows.map((l) => ({
        id: l.id,
        timestamp: l.timestamp,
        waktu: l.timestamp,
        userId: l.userId,
        userNama: l.userNama,
        role: l.role,
        action: l.action,
        aktivitas: l.action,
        module: l.module,
        modul: l.module,
        details: l.details,
        keterangan: l.details,
        nomorTransaksi: l.nomorTransaksi || undefined,
      })),
      notifications: notificationRows.map((n) => ({
        id: n.id,
        userId: n.userId,
        gudangId: n.gudangId || undefined,
        judul: n.judul,
        pesan: n.pesan,
        tipe: n.tipe,
        linkTarget: n.linkTarget || undefined,
        dibaca: n.dibaca,
        isRead: n.dibaca,
        waktu: n.waktu,
      })),
      numberConfig: configMap.get('number_config') || null,
      whatsappConfig: configMap.get('whatsapp_config') || null,
      logoConfig: configMap.get('logo_config') || null,
      sheetsConfig: configMap.get('sheets_config') || null,
    };
  } catch (error) {
    console.error('getFullDatabaseState failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function syncCollectionsToDb(
  payload: SyncPayload,
  actorRole: DbRole,
  actorUid: string
) {
  const isAdmin = actorRole === 'ADMIN';
  const isManager = actorRole === 'ADMIN' || actorRole === 'PIC_GUDANG_BESAR';

  try {
    await db.transaction(async (tx) => {
      // Users: only ADMIN can modify other users or roles
      if (Array.isArray(payload.users) && isAdmin) {
        for (const raw of payload.users) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          const email = toStr(raw['email']).trim() || `${toStr(raw['username'], id)}@puskesmas.local`;
          const uid = toStr(raw['uid']).trim() || `local:${id}`;
          const cleanUsername = toStr(raw['username']).trim().toLowerCase();
          const rawPass = typeof raw['password'] === 'string' ? raw['password'].trim() : '';
          const nextHash = rawPass.length >= 4 ? hashPassword(rawPass) : undefined;
          const existingById = await tx.select().from(users).where(eq(users.id, id)).limit(1);
          const cleanNip = toStr(raw['nip']).trim();
          const cleanEmail = email.toLowerCase();
          if (existingById.length > 0) {
            await tx
              .update(users)
              .set({
                nip: cleanNip,
                nama: toStr(raw['nama'], existingById[0].nama),
                email: cleanEmail || existingById[0].email,
                jabatan: toStr(raw['jabatan'], 'Pegawai'),
                unitKerja: toStr(raw['unitKerja']),
                tempatTugas: toStr(raw['tempatTugas']),
                gudangId: toOptStr(raw['gudangId']),
                gudangNama: toStr(raw['gudangNama']),
                role: normalizeRole(raw['role']),
                username: cleanUsername,
                statusAktif: toBool(raw['statusAktif'], true),
                telepon: toStr(raw['telepon'] ?? raw['noHp']),
                ...(nextHash ? { passwordHash: nextHash } : {}),
                updatedAt: new Date(),
              })
              .where(eq(users.id, id));
          } else {
            const existingByUid = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
            const finalUid = existingByUid.length > 0 ? `local:${id}-${Date.now()}` : uid;
            await tx
              .insert(users)
              .values({
                id,
                uid: finalUid,
                email: cleanEmail,
                nip: cleanNip,
                nama: toStr(raw['nama'], 'Pegawai'),
                jabatan: toStr(raw['jabatan'], 'Pegawai'),
                unitKerja: toStr(raw['unitKerja']),
                tempatTugas: toStr(raw['tempatTugas']),
                gudangId: toOptStr(raw['gudangId']),
                gudangNama: toStr(raw['gudangNama']),
                role: normalizeRole(raw['role']),
                username: cleanUsername,
                statusAktif: toBool(raw['statusAktif'], true),
                telepon: toStr(raw['telepon'] ?? raw['noHp']),
                passwordHash: nextHash || null,
              })
              .onConflictDoUpdate({
                target: users.id,
                set: {
                  nip: cleanNip,
                  nama: toStr(raw['nama'], 'Pegawai'),
                  email: cleanEmail,
                  jabatan: toStr(raw['jabatan'], 'Pegawai'),
                  unitKerja: toStr(raw['unitKerja']),
                  tempatTugas: toStr(raw['tempatTugas']),
                  gudangId: toOptStr(raw['gudangId']),
                  gudangNama: toStr(raw['gudangNama']),
                  role: normalizeRole(raw['role']),
                  username: cleanUsername,
                  statusAktif: toBool(raw['statusAktif'], true),
                  telepon: toStr(raw['telepon'] ?? raw['noHp']),
                  ...(nextHash ? { passwordHash: nextHash } : {}),
                  updatedAt: new Date(),
                },
              });
          }
        }
        const incomingIds = payload.users.map((u) => toStr(u['id']).trim()).filter(Boolean);
        if (incomingIds.length > 0) {
          // Never delete the currently authenticated admin user
          const existingActor = await tx.select().from(users).where(eq(users.uid, actorUid)).limit(1);
          if (existingActor[0] && !incomingIds.includes(existingActor[0].id)) {
            incomingIds.push(existingActor[0].id);
          }
          await tx.delete(users).where(notInArray(users.id, incomingIds));
        }
      }

      // Warehouses: ADMIN or PIC_GUDANG_BESAR
      if (Array.isArray(payload.warehouses) && isManager) {
        const ids: string[] = [];
        for (const raw of payload.warehouses) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(warehouses)
            .values({
              id,
              kodeGudang: toStr(raw['kodeGudang'], id),
              namaGudang: toStr(raw['namaGudang'], id),
              tipeGudang: raw['tipeGudang'] === 'GUDANG_BESAR' ? 'GUDANG_BESAR' : 'SUB_GUDANG',
              parentGudangId: toOptStr(raw['parentGudangId']),
              picId: toOptStr(raw['picId']),
              picNama: toStr(raw['picNama']),
              picNip: toStr(raw['picNip']),
              picKontak: toStr(raw['picKontak']),
              lokasi: toStr(raw['lokasi']),
              lokasiPulau: toStr(raw['lokasiPulau']),
              statusAktif: toBool(raw['statusAktif'], true),
              keterangan: toStr(raw['keterangan']),
            })
            .onConflictDoUpdate({
              target: warehouses.id,
              set: {
                kodeGudang: toStr(raw['kodeGudang'], id),
                namaGudang: toStr(raw['namaGudang'], id),
                tipeGudang: raw['tipeGudang'] === 'GUDANG_BESAR' ? 'GUDANG_BESAR' : 'SUB_GUDANG',
                parentGudangId: toOptStr(raw['parentGudangId']),
                picId: toOptStr(raw['picId']),
                picNama: toStr(raw['picNama']),
                picNip: toStr(raw['picNip']),
                picKontak: toStr(raw['picKontak']),
                lokasi: toStr(raw['lokasi']),
                lokasiPulau: toStr(raw['lokasiPulau']),
                statusAktif: toBool(raw['statusAktif'], true),
                keterangan: toStr(raw['keterangan']),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(warehouses).where(notInArray(warehouses.id, ids));
        } else {
          await tx.delete(warehouses);
        }
      }

      // Categories: ADMIN or PIC_GUDANG_BESAR
      if (Array.isArray(payload.categories) && isManager) {
        const ids: string[] = [];
        for (const raw of payload.categories) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(categories)
            .values({
              id,
              kode: toStr(raw['kode'], id),
              nama: toStr(raw['nama'], id),
              deskripsi: toStr(raw['deskripsi']),
              statusAktif: toBool(raw['statusAktif'], true),
            })
            .onConflictDoUpdate({
              target: categories.id,
              set: {
                kode: toStr(raw['kode'], id),
                nama: toStr(raw['nama'], id),
                deskripsi: toStr(raw['deskripsi']),
                statusAktif: toBool(raw['statusAktif'], true),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(categories).where(notInArray(categories.id, ids));
        } else {
          await tx.delete(categories);
        }
      }

      // Items: ADMIN or PIC_GUDANG_BESAR
      if (Array.isArray(payload.items) && isManager) {
        const ids: string[] = [];
        for (const raw of payload.items) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          const harga = toInt(raw['hargaSatuan'] ?? raw['hargaEstimasi'], 0);
          await tx
            .insert(items)
            .values({
              id,
              kodeBarang: toStr(raw['kodeBarang'], id),
              namaBarang: toStr(raw['namaBarang'], id),
              kategoriId: toStr(raw['kategoriId'], 'UMUM'),
              kategoriNama: toStr(raw['kategoriNama'], 'Umum'),
              satuan: toStr(raw['satuan'], 'Buah'),
              merk: toStr(raw['merk']),
              spesifikasi: toStr(raw['spesifikasi']),
              stokMinimum: toInt(raw['stokMinimum'], 0),
              hargaSatuan: harga,
              sumberAnggaran: toStr(raw['sumberAnggaran'], 'APBD'),
              statusAktif: toBool(raw['statusAktif'], true),
              keterangan: toStr(raw['keterangan']),
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: items.id,
              set: {
                kodeBarang: toStr(raw['kodeBarang'], id),
                namaBarang: toStr(raw['namaBarang'], id),
                kategoriId: toStr(raw['kategoriId'], 'UMUM'),
                kategoriNama: toStr(raw['kategoriNama'], 'Umum'),
                satuan: toStr(raw['satuan'], 'Buah'),
                merk: toStr(raw['merk']),
                spesifikasi: toStr(raw['spesifikasi']),
                stokMinimum: toInt(raw['stokMinimum'], 0),
                hargaSatuan: harga,
                sumberAnggaran: toStr(raw['sumberAnggaran'], 'APBD'),
                statusAktif: toBool(raw['statusAktif'], true),
                keterangan: toStr(raw['keterangan']),
                updatedAt: new Date(),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(items).where(notInArray(items.id, ids));
        } else {
          await tx.delete(items);
        }
      }

      // Warehouse stocks
      if (Array.isArray(payload.stocks)) {
        const ids: string[] = [];
        for (const raw of payload.stocks) {
          const id = toStr(raw['id']).trim();
          const gudangId = toStr(raw['gudangId']).trim();
          const barangId = toStr(raw['barangId']).trim();
          if (!id || !gudangId || !barangId) continue;
          ids.push(id);
          await tx
            .insert(warehouseStocks)
            .values({
              id,
              gudangId,
              barangId,
              stokAwal: toInt(raw['stokAwal'], 0),
              stokMasuk: toInt(raw['stokMasuk'], 0),
              stokKeluar: toInt(raw['stokKeluar'], 0),
              saldo: toInt(raw['saldo'], 0),
              updateTerakhir: toStr(raw['updateTerakhir'], nowIso()),
            })
            .onConflictDoUpdate({
              target: warehouseStocks.id,
              set: {
                gudangId,
                barangId,
                stokAwal: toInt(raw['stokAwal'], 0),
                stokMasuk: toInt(raw['stokMasuk'], 0),
                stokKeluar: toInt(raw['stokKeluar'], 0),
                saldo: toInt(raw['saldo'], 0),
                updateTerakhir: toStr(raw['updateTerakhir'], nowIso()),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(warehouseStocks).where(notInArray(warehouseStocks.id, ids));
        } else {
          await tx.delete(warehouseStocks);
        }
      }

      // Item requests
      if (Array.isArray(payload.requests)) {
        const ids: string[] = [];
        for (const raw of payload.requests) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(itemRequests)
            .values({
              id,
              nomorPermintaan: toStr(raw['nomorPermintaan'], id),
              tanggalPermintaan: toStr(raw['tanggalPermintaan'], nowIso().slice(0, 10)),
              pemohonId: toStr(raw['pemohonId']),
              pemohonNama: toStr(raw['pemohonNama']),
              pemohonNip: toStr(raw['pemohonNip']),
              pemohonJabatan: toStr(raw['pemohonJabatan']),
              tempatTugas: toStr(raw['tempatTugas']),
              gudangAsalId: toStr(raw['gudangAsalId']),
              gudangAsalNama: toStr(raw['gudangAsalNama']),
              gudangTujuanId: toStr(raw['gudangTujuanId']),
              gudangTujuanNama: toStr(raw['gudangTujuanNama']),
              status: toStr(raw['status'], 'DIAJUKAN'),
              catatanPemohon: toStr(raw['catatanPemohon']),
              items: toArr(raw['items']),
              approverId: toOptStr(raw['approverId']),
              approverNama: toOptStr(raw['approverNama']),
              tanggalApproval: toOptStr(raw['tanggalApproval']),
              catatanApproval: toOptStr(raw['catatanApproval']),
              nomorDropping: toOptStr(raw['nomorDropping']),
              createdAt: toStr(raw['createdAt'], nowIso()),
              updatedAt: toStr(raw['updatedAt'], nowIso()),
            })
            .onConflictDoUpdate({
              target: itemRequests.id,
              set: {
                status: toStr(raw['status'], 'DIAJUKAN'),
                catatanPemohon: toStr(raw['catatanPemohon']),
                items: toArr(raw['items']),
                approverId: toOptStr(raw['approverId']),
                approverNama: toOptStr(raw['approverNama']),
                tanggalApproval: toOptStr(raw['tanggalApproval']),
                catatanApproval: toOptStr(raw['catatanApproval']),
                nomorDropping: toOptStr(raw['nomorDropping']),
                updatedAt: toStr(raw['updatedAt'], nowIso()),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(itemRequests).where(notInArray(itemRequests.id, ids));
        } else {
          await tx.delete(itemRequests);
        }
      }

      // Droppings
      if (Array.isArray(payload.droppings)) {
        const ids: string[] = [];
        for (const raw of payload.droppings) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(droppings)
            .values({
              id,
              nomorDropping: toStr(raw['nomorDropping'], id),
              permintaanId: toStr(raw['permintaanId']),
              nomorPermintaan: toStr(raw['nomorPermintaan']),
              tanggalDropping: toStr(raw['tanggalDropping'], nowIso().slice(0, 10)),
              gudangAsalId: toStr(raw['gudangAsalId']),
              gudangAsalNama: toStr(raw['gudangAsalNama']),
              gudangTujuanId: toStr(raw['gudangTujuanId']),
              gudangTujuanNama: toStr(raw['gudangTujuanNama']),
              petugasPengirimId: toStr(raw['petugasPengirimId']),
              petugasPengirimNama: toStr(raw['petugasPengirimNama']),
              status: toStr(raw['status'], 'DIKIRIM'),
              keterangan: toStr(raw['keterangan']),
              items: toArr(raw['items']),
              nomorBast: toOptStr(raw['nomorBast']),
              nomorSbbk: toOptStr(raw['nomorSbbk']),
              tanggalPenerimaan: toOptStr(raw['tanggalPenerimaan']),
              penerimaId: toOptStr(raw['penerimaId']),
              penerimaNama: toOptStr(raw['penerimaNama']),
              catatanPenerima: toOptStr(raw['catatanPenerima']),
              createdAt: toStr(raw['createdAt'], nowIso()),
            })
            .onConflictDoUpdate({
              target: droppings.id,
              set: {
                status: toStr(raw['status'], 'DIKIRIM'),
                keterangan: toStr(raw['keterangan']),
                items: toArr(raw['items']),
                nomorBast: toOptStr(raw['nomorBast']),
                nomorSbbk: toOptStr(raw['nomorSbbk']),
                tanggalPenerimaan: toOptStr(raw['tanggalPenerimaan']),
                penerimaId: toOptStr(raw['penerimaId']),
                penerimaNama: toOptStr(raw['penerimaNama']),
                catatanPenerima: toOptStr(raw['catatanPenerima']),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(droppings).where(notInArray(droppings.id, ids));
        } else {
          await tx.delete(droppings);
        }
      }

      // Stock transactions
      if (Array.isArray(payload.transactions)) {
        const ids: string[] = [];
        for (const raw of payload.transactions) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(stockTransactions)
            .values({
              id,
              tanggal: toStr(raw['tanggal'], nowIso().slice(0, 10)),
              nomorTransaksi: toStr(raw['nomorTransaksi'], id),
              gudangId: toStr(raw['gudangId']),
              gudangNama: toStr(raw['gudangNama']),
              barangId: toStr(raw['barangId']),
              barangNama: toStr(raw['barangNama']),
              kodeBarang: toStr(raw['kodeBarang']),
              satuan: toStr(raw['satuan'], 'Buah'),
              jenisTransaksi: toStr(raw['jenisTransaksi'], 'PENYESUAIAN_MANUAL'),
              masuk: toInt(raw['masuk'], 0),
              keluar: toInt(raw['keluar'], 0),
              saldoSebelumnya: toInt(raw['saldoSebelumnya'], 0),
              saldoAkhir: toInt(raw['saldoAkhir'], 0),
              userId: toStr(raw['userId']),
              userNama: toStr(raw['userNama']),
              referensiDokumen: toOptStr(raw['referensiDokumen']),
              sumberAnggaran: toOptStr(raw['sumberAnggaran']),
              hargaSatuan: raw['hargaSatuan'] !== undefined && raw['hargaSatuan'] !== null
                ? toInt(raw['hargaSatuan'], 0)
                : null,
              keterangan: toStr(raw['keterangan']),
              createdAt: toStr(raw['createdAt'], nowIso()),
            })
            .onConflictDoUpdate({
              target: stockTransactions.id,
              set: {
                sumberAnggaran: toOptStr(raw['sumberAnggaran']),
                hargaSatuan: raw['hargaSatuan'] !== undefined && raw['hargaSatuan'] !== null
                  ? toInt(raw['hargaSatuan'], 0)
                  : null,
                keterangan: toStr(raw['keterangan']),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(stockTransactions).where(notInArray(stockTransactions.id, ids));
        } else {
          await tx.delete(stockTransactions);
        }
      }

      // BAST Docs
      if (Array.isArray(payload.bastDocs)) {
        const ids: string[] = [];
        for (const raw of payload.bastDocs) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(bastDocs)
            .values({
              id,
              nomorBast: toStr(raw['nomorBast'], id),
              droppingId: toStr(raw['droppingId']),
              nomorDropping: toStr(raw['nomorDropping']),
              tanggal: toStr(raw['tanggal'], nowIso().slice(0, 10)),
              pihakPertamaId: toStr(raw['pihakPertamaId']),
              pihakPertamaNama: toStr(raw['pihakPertamaNama']),
              pihakPertamaNip: toStr(raw['pihakPertamaNip']),
              pihakPertamaJabatan: toStr(raw['pihakPertamaJabatan']),
              pihakKeduaId: toStr(raw['pihakKeduaId']),
              pihakKeduaNama: toStr(raw['pihakKeduaNama']),
              pihakKeduaNip: toStr(raw['pihakKeduaNip']),
              pihakKeduaJabatan: toStr(raw['pihakKeduaJabatan']),
              gudangAsalId: toStr(raw['gudangAsalId']),
              gudangAsalNama: toStr(raw['gudangAsalNama']),
              gudangTujuanId: toStr(raw['gudangTujuanId']),
              gudangTujuanNama: toStr(raw['gudangTujuanNama']),
              items: toArr(raw['items']),
              keterangan: toStr(raw['keterangan']),
              createdAt: toStr(raw['createdAt'], nowIso()),
            })
            .onConflictDoUpdate({
              target: bastDocs.id,
              set: {
                items: toArr(raw['items']),
                keterangan: toStr(raw['keterangan']),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(bastDocs).where(notInArray(bastDocs.id, ids));
        } else {
          await tx.delete(bastDocs);
        }
      }

      // SBBK Docs
      if (Array.isArray(payload.sbbkDocs)) {
        const ids: string[] = [];
        for (const raw of payload.sbbkDocs) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(sbbkDocs)
            .values({
              id,
              nomorSbbk: toStr(raw['nomorSbbk'], id),
              droppingId: toStr(raw['droppingId']),
              nomorDropping: toStr(raw['nomorDropping']),
              tanggal: toStr(raw['tanggal'], nowIso().slice(0, 10)),
              gudangAsalId: toStr(raw['gudangAsalId']),
              gudangAsalNama: toStr(raw['gudangAsalNama']),
              gudangTujuanId: toStr(raw['gudangTujuanId']),
              gudangTujuanNama: toStr(raw['gudangTujuanNama']),
              petugasGudangId: toStr(raw['petugasGudangId']),
              petugasGudangNama: toStr(raw['petugasGudangNama']),
              penerimaNama: toStr(raw['penerimaNama']),
              penerimaNip: toStr(raw['penerimaNip']),
              items: toArr(raw['items']),
              keterangan: toStr(raw['keterangan']),
              createdAt: toStr(raw['createdAt'], nowIso()),
            })
            .onConflictDoUpdate({
              target: sbbkDocs.id,
              set: {
                items: toArr(raw['items']),
                keterangan: toStr(raw['keterangan']),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(sbbkDocs).where(notInArray(sbbkDocs.id, ids));
        } else {
          await tx.delete(sbbkDocs);
        }
      }

      // Mutations
      if (Array.isArray(payload.mutations)) {
        const ids: string[] = [];
        for (const raw of payload.mutations) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(mutations)
            .values({
              id,
              nomorMutasi: toStr(raw['nomorMutasi'], id),
              tanggal: toStr(raw['tanggal'], nowIso().slice(0, 10)),
              gudangAsalId: toStr(raw['gudangAsalId']),
              gudangAsalNama: toStr(raw['gudangAsalNama']),
              gudangTujuanId: toStr(raw['gudangTujuanId']),
              gudangTujuanNama: toStr(raw['gudangTujuanNama']),
              barangId: toStr(raw['barangId']),
              kodeBarang: toStr(raw['kodeBarang']),
              namaBarang: toStr(raw['namaBarang']),
              satuan: toStr(raw['satuan'], 'Buah'),
              jumlah: toInt(raw['jumlah'], 0),
              alasan: toStr(raw['alasan']),
              petugasId: toStr(raw['petugasId']),
              petugasNama: toStr(raw['petugasNama']),
              status: toStr(raw['status'], 'MENUNGGU_APPROVAL'),
              approverId: toOptStr(raw['approverId']),
              approverNama: toOptStr(raw['approverNama']),
              catatanApproval: toOptStr(raw['catatanApproval']),
              createdAt: toStr(raw['createdAt'], nowIso()),
            })
            .onConflictDoUpdate({
              target: mutations.id,
              set: {
                status: toStr(raw['status'], 'MENUNGGU_APPROVAL'),
                approverId: toOptStr(raw['approverId']),
                approverNama: toOptStr(raw['approverNama']),
                catatanApproval: toOptStr(raw['catatanApproval']),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(mutations).where(notInArray(mutations.id, ids));
        } else {
          await tx.delete(mutations);
        }
      }

      // Stock opnames
      if (Array.isArray(payload.opnames)) {
        const ids: string[] = [];
        for (const raw of payload.opnames) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(stockOpnames)
            .values({
              id,
              nomorOpname: toStr(raw['nomorOpname'], id),
              tanggal: toStr(raw['tanggal'], nowIso().slice(0, 10)),
              gudangId: toStr(raw['gudangId']),
              gudangNama: toStr(raw['gudangNama']),
              petugasId: toStr(raw['petugasId']),
              petugasNama: toStr(raw['petugasNama']),
              status: toStr(raw['status'], 'DRAFT'),
              keterangan: toStr(raw['keterangan']),
              items: toArr(raw['items']),
              approverNama: toOptStr(raw['approverNama']),
              createdAt: toStr(raw['createdAt'], nowIso()),
            })
            .onConflictDoUpdate({
              target: stockOpnames.id,
              set: {
                status: toStr(raw['status'], 'DRAFT'),
                keterangan: toStr(raw['keterangan']),
                items: toArr(raw['items']),
                approverNama: toOptStr(raw['approverNama']),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(stockOpnames).where(notInArray(stockOpnames.id, ids));
        } else {
          await tx.delete(stockOpnames);
        }
      }

      // Proposals
      if (Array.isArray(payload.proposals)) {
        const ids: string[] = [];
        for (const raw of payload.proposals) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(itemProposals)
            .values({
              id,
              nomorUsulan: toStr(raw['nomorUsulan'], id),
              tanggalUsulan: toStr(raw['tanggalUsulan'], nowIso().slice(0, 10)),
              pemohonId: toStr(raw['pemohonId']),
              pemohonNama: toStr(raw['pemohonNama']),
              pemohonNip: toOptStr(raw['pemohonNip']),
              pemohonJabatan: toStr(raw['pemohonJabatan']),
              unitKerja: toStr(raw['unitKerja']),
              tempatTugas: toStr(raw['tempatTugas']),
              namaBarang: toStr(raw['namaBarang'], id),
              kategoriId: toStr(raw['kategoriId']),
              kategoriNama: toStr(raw['kategoriNama']),
              spesifikasi: toStr(raw['spesifikasi']),
              merkRekomendasi: toOptStr(raw['merkRekomendasi']),
              jumlahDiusulkan: toInt(raw['jumlahDiusulkan'], 0),
              satuan: toStr(raw['satuan'], 'Buah'),
              estimasiHargaSatuan: toInt(raw['estimasiHargaSatuan'], 0),
              estimasiTotalHarga: toInt(raw['estimasiTotalHarga'], 0),
              alasanPengusulan: toStr(raw['alasanPengusulan']),
              prioritas: toStr(raw['prioritas'], 'SEDANG'),
              urgensi: toOptStr(raw['urgensi']),
              linkReferensi: toOptStr(raw['linkReferensi']),
              status: toStr(raw['status'], 'DIAJUKAN'),
              catatanApproval: toOptStr(raw['catatanApproval']),
              approverId: toOptStr(raw['approverId']),
              approverNama: toOptStr(raw['approverNama']),
              tanggalApproval: toOptStr(raw['tanggalApproval']),
              nomorDpaRekening: toOptStr(raw['nomorDpaRekening']),
              sudahMasukMasterBarang: toBool(raw['sudahMasukMasterBarang'], false),
              masterBarangIdGenerated: toOptStr(raw['masterBarangIdGenerated']),
              createdAt: toStr(raw['createdAt'], nowIso()),
              updatedAt: toStr(raw['updatedAt'], nowIso()),
            })
            .onConflictDoUpdate({
              target: itemProposals.id,
              set: {
                status: toStr(raw['status'], 'DIAJUKAN'),
                catatanApproval: toOptStr(raw['catatanApproval']),
                approverId: toOptStr(raw['approverId']),
                approverNama: toOptStr(raw['approverNama']),
                tanggalApproval: toOptStr(raw['tanggalApproval']),
                nomorDpaRekening: toOptStr(raw['nomorDpaRekening']),
                sudahMasukMasterBarang: toBool(raw['sudahMasukMasterBarang'], false),
                masterBarangIdGenerated: toOptStr(raw['masterBarangIdGenerated']),
                updatedAt: toStr(raw['updatedAt'], nowIso()),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(itemProposals).where(notInArray(itemProposals.id, ids));
        } else {
          await tx.delete(itemProposals);
        }
      }

      // Activity logs (keep latest 500)
      if (Array.isArray(payload.activityLogs)) {
        const trimmed = payload.activityLogs.slice(0, 500);
        for (const raw of trimmed) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          await tx
            .insert(activityLogs)
            .values({
              id,
              timestamp: toStr(raw['timestamp'] ?? raw['waktu'], nowIso()),
              userId: toStr(raw['userId']),
              userNama: toStr(raw['userNama']),
              role: toStr(raw['role']),
              action: toStr(raw['action'] ?? raw['aktivitas']),
              module: toStr(raw['module'] ?? raw['modul']),
              details: toStr(raw['details'] ?? raw['keterangan']),
              nomorTransaksi: toOptStr(raw['nomorTransaksi']),
            })
            .onConflictDoNothing();
        }
      }

      // Notifications (keep latest 100)
      if (Array.isArray(payload.notifications)) {
        const trimmed = payload.notifications.slice(0, 100);
        const ids: string[] = [];
        for (const raw of trimmed) {
          const id = toStr(raw['id']).trim();
          if (!id) continue;
          ids.push(id);
          await tx
            .insert(notifications)
            .values({
              id,
              userId: toStr(raw['userId'], 'ALL'),
              gudangId: toOptStr(raw['gudangId']),
              judul: toStr(raw['judul']),
              pesan: toStr(raw['pesan']),
              tipe: toStr(raw['tipe'], 'INFO'),
              linkTarget: toOptStr(raw['linkTarget']),
              dibaca: toBool(raw['dibaca'] ?? raw['isRead'], false),
              waktu: toStr(raw['waktu'], nowIso()),
            })
            .onConflictDoUpdate({
              target: notifications.id,
              set: {
                dibaca: toBool(raw['dibaca'] ?? raw['isRead'], false),
              },
            });
        }
        if (ids.length > 0) {
          await tx.delete(notifications).where(notInArray(notifications.id, ids));
        } else {
          await tx.delete(notifications);
        }
      }

      // Global configs (ADMIN only)
      if (isAdmin) {
        const configEntries: [string, unknown][] = [];
        if (payload.numberConfig && typeof payload.numberConfig === 'object') {
          configEntries.push(['number_config', payload.numberConfig]);
        }
        if (payload.whatsappConfig && typeof payload.whatsappConfig === 'object') {
          configEntries.push(['whatsapp_config', payload.whatsappConfig]);
        }
        if (payload.logoConfig && typeof payload.logoConfig === 'object') {
          configEntries.push(['logo_config', payload.logoConfig]);
        }
        if (payload.sheetsConfig && typeof payload.sheetsConfig === 'object') {
          configEntries.push(['sheets_config', payload.sheetsConfig]);
        }
        for (const [key, value] of configEntries) {
          await tx
            .insert(appConfigs)
            .values({
              key,
              value,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: appConfigs.key,
              set: {
                value,
                updatedAt: new Date(),
              },
            });
        }
      }
    });

    return { ok: true, serverTime: nowIso() };
  } catch (error) {
    console.error('syncCollectionsToDb failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function resetDatabaseEmpty(keepUid: string) {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(itemRequests);
      await tx.delete(droppings);
      await tx.delete(stockTransactions);
      await tx.delete(bastDocs);
      await tx.delete(sbbkDocs);
      await tx.delete(mutations);
      await tx.delete(stockOpnames);
      await tx.delete(itemProposals);
      await tx.delete(warehouseStocks);
      await tx.delete(items);
      await tx.delete(categories);
      await tx.delete(warehouses);
      await tx.delete(activityLogs);
      await tx.delete(notifications);
      await tx.delete(users).where(ne(users.uid, keepUid));
    });
    return { ok: true, serverTime: nowIso() };
  } catch (error) {
    console.error('resetDatabaseEmpty failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
