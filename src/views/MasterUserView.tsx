import React, { useState, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  Users, Plus, Edit2, Trash2, Search, Shield, Building2,
  Phone, KeyRound, Lock, Eye, EyeOff, CheckCircle2,
  Copy, Send, RefreshCw, AlertCircle, Filter,
  Check, UserCheck, ShieldAlert, ShieldCheck, MapPin,
  FileSpreadsheet, Download, FileUp, Table, X
} from 'lucide-react';
import { storageService } from '../services/storageService';
import { gasService } from '../services/gasService';
import { User, Warehouse, Role } from '../types';

interface MasterUserViewProps {
  currentUser: User | null;
  onSwitchUser?: (user: User) => void;
}

interface ParsedImportUser {
  id: string;
  nip: string;
  nama: string;
  jabatan: string;
  unitKerja: string;
  tempatTugas: string;
  role: string;
  username: string;
  password: string;
  status: string;
  noHp: string;
  email: string;
}

export const MasterUserView: React.FC<MasterUserViewProps> = ({ currentUser, onSwitchUser: _onSwitchUser }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');

  // Modal State for Add / Edit
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [savingUser, setSavingUser] = useState(false);

  // Form Fields
  const [nama, setNama] = useState('');
  const [nip, setNip] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [unitKerja, setUnitKerja] = useState('');
  const [tempatTugas, setTempatTugas] = useState('');
  const [role, setRole] = useState<Role>('PEGAWAI');
  const [gudangId, setGudangId] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [noHp, setNoHp] = useState('');
  const [email, setEmail] = useState('');
  const [statusAktif, setStatusAktif] = useState(true);
  const [formError, setFormError] = useState('');

  // Modal State for Reset Password (Admin)
  const [resetModalUser, setResetModalUser] = useState<User | null>(null);
  const [newResetPassword, setNewResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccessData, setResetSuccessData] = useState<{ user: User; assignedPass: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Modal State for Delete Confirmation
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<User | null>(null);

  // Modal for Change Own Password
  const [showOwnPassModal, setShowOwnPassModal] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingOwnPass, setChangingOwnPass] = useState(false);
  const [ownPassError, setOwnPassError] = useState('');
  const [ownPassSuccess, setOwnPassSuccess] = useState('');

  // Import & Refresh States
  const [showImportModal, setShowImportModal] = useState(false);
  const [pasteSpreadsheetText, setPasteSpreadsheetText] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [parsedPreviewUsers, setParsedPreviewUsers] = useState<ParsedImportUser[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Bulk Initial Password Modal (Super Admin sets any chosen initial password, never hardcoded)
  const [showBulkPassModal, setShowBulkPassModal] = useState(false);
  const [bulkPassword, setBulkPassword] = useState('');
  const [bulkOnlyMissing, setBulkOnlyMissing] = useState(true);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkError, setBulkError] = useState('');

  const loadData = () => {
    setUsers(storageService.getUsers());
    setWarehouses(storageService.getWarehouses());
  };

  useEffect(() => {
    loadData();
  }, []);

  const isSuperAdmin = currentUser?.role === 'ADMIN';

  const handleRefreshFromDatabase = async () => {
    setIsRefreshing(true);
    setSyncFeedback(null);
    try {
      const pullRes = await gasService.syncAllFromSheets();
      loadData();
      setSyncFeedback({
        type: pullRes.success ? 'success' : 'error',
        message: pullRes.success
          ? 'Data pengguna berhasil diperbarui langsung dari database.'
          : pullRes.message || 'Gagal memuat ulang data dari database. Periksa koneksi Anda.'
      });
    } catch {
      setSyncFeedback({
        type: 'error',
        message: 'Terjadi kesalahan saat memuat ulang data pengguna.'
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDownloadImportTemplate = () => {
    const headers = [
      'ID User',
      'NIP',
      'Nama Lengkap',
      'Jabatan',
      'Unit Kerja',
      'Gudang Penugasan',
      'Hak Akses (Role)',
      'Username',
      'Password',
      'Status Akun',
      'No WhatsApp',
      'Email'
    ];

    const sampleRows = [
      [
        'USR-001',
        '199001012020121001',
        'Contoh Administrator',
        'Administrator Logistik',
        'Puskesmas Kepulauan Seribu Selatan',
        warehouses[0]?.namaGudang || 'Gudang Besar Pusat',
        'ADMIN',
        'contoh_admin',
        'GantiPasswordAman123',
        'Aktif',
        '081200000001',
        'admin.contoh@jakarta.go.id'
      ],
      [
        'USR-002',
        '199205122021012002',
        'Contoh PIC Pulau',
        'Petugas Logistik Pustu',
        'Pustu Pulau Tidung',
        warehouses[1]?.namaGudang || 'Sub Gudang Pulau Tidung',
        'PIC_SUB_GUDANG',
        'pic_contoh',
        'GantiPasswordAman456',
        'Aktif',
        '081200000002',
        'pic.contoh@jakarta.go.id'
      ]
    ];

    const guideHeaders = ['Kolom', 'Wajib', 'Keterangan'];
    const guideRows = [
      ['ID User', 'Opsional', 'Kode unik akun (contoh: USR-001). Jika kosong akan dibuat otomatis.'],
      ['NIP', 'Opsional', 'Nomor Induk Pegawai (tanpa spasi).'],
      ['Nama Lengkap', 'Wajib', 'Nama lengkap beserta gelar.'],
      ['Jabatan', 'Wajib', 'Jabatan pegawai di Puskesmas / Pustu.'],
      ['Unit Kerja', 'Opsional', 'Unit kerja penempatan.'],
      ['Gudang Penugasan', 'Opsional', 'Nama gudang penugasan (lihat sheet Referensi_Gudang).'],
      ['Hak Akses (Role)', 'Wajib', 'Isi salah satu: ADMIN, PIC_GUDANG_BESAR, PIC_SUB_GUDANG, PEGAWAI.'],
      ['Username', 'Wajib', 'Username login unik (huruf kecil, tanpa spasi).'],
      ['Password', 'Disarankan', 'Password awal minimal 6 karakter. Disimpan terenkripsi di server.'],
      ['Status Akun', 'Wajib', 'Isi: Aktif atau Nonaktif.'],
      ['No WhatsApp', 'Opsional', 'Nomor WhatsApp aktif (contoh: 081234567890).'],
      ['Email', 'Opsional', 'Alamat email resmi pegawai.']
    ];

    const whHeaders = ['Kode Gudang', 'Nama Gudang', 'Tipe Gudang', 'Lokasi / Pulau'];
    const whRows = warehouses.map((w) => [
      w.kodeGudang || '',
      w.namaGudang || '',
      w.tipeGudang || '',
      w.lokasiPulau || w.lokasi || ''
    ]);

    const wb = XLSX.utils.book_new();
    const wsData = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
    wsData['!cols'] = [
      { wch: 12 }, { wch: 22 }, { wch: 26 }, { wch: 24 },
      { wch: 32 }, { wch: 28 }, { wch: 18 }, { wch: 18 },
      { wch: 24 }, { wch: 12 }, { wch: 16 }, { wch: 28 }
    ];
    const wsGuide = XLSX.utils.aoa_to_sheet([guideHeaders, ...guideRows]);
    wsGuide['!cols'] = [{ wch: 20 }, { wch: 14 }, { wch: 68 }];

    const wsWh = XLSX.utils.aoa_to_sheet([whHeaders, ...whRows]);
    wsWh['!cols'] = [{ wch: 16 }, { wch: 30 }, { wch: 18 }, { wch: 24 }];

    XLSX.utils.book_append_sheet(wb, wsData, 'Data_Pengguna');
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk');
    XLSX.utils.book_append_sheet(wb, wsWh, 'Referensi_Gudang');
    XLSX.writeFile(wb, 'Template_Import_Pengguna_SI_JAJUL.xlsx');

    setSyncFeedback({
      type: 'info',
      message: 'Template Excel berhasil diunduh (Template_Import_Pengguna_SI_JAJUL.xlsx). Ganti baris contoh dengan data pegawai asli lalu unggah lewat tombol Import Excel / Paste.'
    });
  };

  const normalizeObjectRow = (row: Record<string, unknown>, idx: number): ParsedImportUser => {
    const get = (...keys: string[]): string => {
      for (const k of keys) {
        if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
          return String(row[k]).trim();
        }
      }
      return '';
    };
    return {
      id: get('ID User', 'id', 'ID') || `USR-IMP-${Date.now()}-${idx + 1}`,
      nip: get('NIP', 'nip'),
      nama: get('Nama Lengkap', 'Nama', 'nama', 'NAMA'),
      jabatan: get('Jabatan', 'jabatan') || 'Pegawai Puskesmas',
      unitKerja: get('Unit Kerja', 'unitKerja') || 'Puskesmas Kepulauan Seribu Selatan',
      tempatTugas: get('Gudang Penugasan', 'Tempat Tugas', 'tempatTugas', 'Lokasi') || 'Puskesmas Kepulauan Seribu Selatan',
      role: get('Hak Akses (Role)', 'Role', 'role', 'HAK AKSES') || 'PEGAWAI',
      username: get('Username', 'username'),
      password: get('Password', 'password', 'Kata Sandi'),
      status: get('Status Akun', 'Status', 'status', 'statusAktif') || 'Aktif',
      noHp: get('No WhatsApp', 'No HP', 'telepon', 'noHp', 'Kontak'),
      email: get('Email', 'email')
    };
  };

  const handleImportFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    setPasteSpreadsheetText('');

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheetName = workbook.SheetNames.includes('Data_Pengguna')
        ? 'Data_Pengguna'
        : workbook.SheetNames.find((n) => !n.toLowerCase().includes('petunjuk') && !n.toLowerCase().includes('referensi')) || workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];

      const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
      let headerRowIdx = 0;
      let bestScore = -1;
      for (let r = 0; r < Math.min(aoa.length, 15); r++) {
        const row = aoa[r];
        if (!Array.isArray(row)) continue;
        let score = 0;
        for (const cell of row) {
          const t = String(cell ?? '').trim().toLowerCase();
          if (t === 'nama lengkap' || t === 'username' || t === 'nip') score += 4;
          else if (t.includes('nama') || t.includes('role') || t.includes('jabatan') || t.includes('password') || t.includes('email')) score += 2;
        }
        if (score > bestScore) {
          bestScore = score;
          headerRowIdx = r;
        }
      }

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
        range: headerRowIdx,
      });

      const parsed = rows
        .map((r, i) => normalizeObjectRow(r, i))
        .filter((u) => u.nama || u.username || u.nip);

      setParsedPreviewUsers(parsed);
      if (parsed.length === 0) {
        setSyncFeedback({
          type: 'error',
          message: 'Tidak ditemukan baris pengguna valid di dalam file yang diunggah. Pastikan memiliki kolom Nama Lengkap / Username.'
        });
      }
    } catch {
      setParsedPreviewUsers([]);
      setSyncFeedback({
        type: 'error',
        message: 'File tidak dapat dibaca. Pastikan formatnya .xlsx, .xls, atau .csv sesuai template.'
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleParsePastedSpreadsheet = (rawText: string) => {
    setPasteSpreadsheetText(rawText);
    setImportFileName('');
    if (!rawText.trim()) {
      setParsedPreviewUsers([]);
      return;
    }

    const lines = rawText.trim().split(/\r?\n/);
    if (lines.length === 0) return;

    const firstLineLower = lines[0].toLowerCase();
    const hasHeader =
      firstLineLower.includes('nama') ||
      firstLineLower.includes('nip') ||
      firstLineLower.includes('jabatan') ||
      firstLineLower.includes('username') ||
      firstLineLower.includes('role');
    const dataLines = hasHeader ? lines.slice(1) : lines;

    const parsed: ParsedImportUser[] = [];
    dataLines.forEach((line, idx) => {
      if (!line.trim()) return;
      let cols = line.split('\t');
      if (cols.length < 2) cols = line.split(';');
      if (cols.length < 2) cols = line.split(',');

      if (cols.some((c) => c.trim().length > 0)) {
        const hasPasswordCol = cols.length >= 11;
        parsed.push({
          id: cols[0]?.trim() || `USR-IMP-${Date.now()}-${idx + 1}`,
          nip: cols[1]?.trim() || '',
          nama: cols[2]?.trim() || cols[0]?.trim() || `Pegawai ${idx + 1}`,
          jabatan: cols[3]?.trim() || 'Pegawai Puskesmas',
          unitKerja: cols[4]?.trim() || 'Puskesmas Kepulauan Seribu Selatan',
          tempatTugas: cols[5]?.trim() || 'Puskesmas Kepulauan Seribu Selatan',
          role: cols[6]?.trim() || 'PEGAWAI',
          username: cols[7]?.trim() || '',
          password: hasPasswordCol ? (cols[8]?.trim() || '') : '',
          status: hasPasswordCol ? (cols[9]?.trim() || 'Aktif') : (cols[8]?.trim() || 'Aktif'),
          noHp: hasPasswordCol ? (cols[10]?.trim() || '') : (cols[9]?.trim() || ''),
          email: hasPasswordCol ? (cols[11]?.trim() || '') : ''
        });
      }
    });

    setParsedPreviewUsers(parsed);
  };

  const handleApplyImportedUsers = async () => {
    if (parsedPreviewUsers.length === 0) return;
    setIsImporting(true);
    try {
      const res = storageService.importUsersFromSpreadsheetRows(parsedPreviewUsers, currentUser || undefined);
      const pushRes = await gasService.pushToSheets();
      if (!pushRes.success) {
        throw new Error(pushRes.message || 'Gagal menyimpan data pengguna ke Google Spreadsheet.');
      }
      for (const entry of res.passwordsToSync) {
        await gasService.setUserPassword(entry.userId, entry.password);
      }
      await gasService.syncAllFromSheets();

      loadData();
      setSyncFeedback({
        type: res.success ? 'success' : 'error',
        message: res.message
      });
      setShowImportModal(false);
      setPasteSpreadsheetText('');
      setImportFileName('');
      setParsedPreviewUsers([]);
    } catch (err) {
      setSyncFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan data import pengguna ke database.'
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingUser(null);
    setNama('');
    setNip('');
    setJabatan('');
    setUnitKerja('Puskesmas Kepulauan Seribu Selatan');
    setTempatTugas('Puskesmas Kepulauan Seribu Selatan');
    setRole('PEGAWAI');
    setGudangId(warehouses[0]?.id || '');
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setNoHp('');
    setEmail('');
    setStatusAktif(true);
    setFormError('');
    setShowModal(true);
  };

  const handleOpenEdit = (u: User) => {
    setEditingUser(u);
    setNama(u.nama);
    setNip(u.nip || '');
    setJabatan(u.jabatan);
    setUnitKerja(u.unitKerja || '');
    setTempatTugas(u.tempatTugas || '');
    setRole(u.role);
    setGudangId(u.gudangId || '');
    setUsername(u.username || '');
    setPassword('');
    setShowPassword(false);
    setNoHp(u.noHp || u.telepon || '');
    setEmail(u.email || '');
    setStatusAktif(u.statusAktif);
    setFormError('');
    setShowModal(true);
  };

  const handleNameChange = (val: string) => {
    setNama(val);
    if (!editingUser) {
      const clean = val.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').slice(0, 15);
      if (clean) setUsername(clean);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername) {
      setFormError('Username login wajib diisi.');
      return;
    }

    const trimmedPassword = password.trim();
    if (!editingUser && trimmedPassword.length < 6) {
      setFormError('Password akun baru wajib diisi minimal 6 karakter.');
      return;
    }
    if (editingUser && trimmedPassword.length > 0 && trimmedPassword.length < 6) {
      setFormError('Password baru minimal 6 karakter (kosongkan jika tidak ingin mengubah).');
      return;
    }

    const duplicate = users.find((u) =>
      u.username.toLowerCase() === cleanUsername &&
      (!editingUser || u.id !== editingUser.id)
    );
    if (duplicate) {
      setFormError(`Username "${cleanUsername}" sudah digunakan oleh pegawai ${duplicate.nama}.`);
      return;
    }

    const wh = warehouses.find((w) => w.id === gudangId);
    const userId = editingUser ? editingUser.id : `USR-${Date.now()}`;

    const userData: User = {
      id: userId,
      username: cleanUsername,
      nama: nama.trim(),
      nip: nip.trim() || undefined,
      jabatan: jabatan.trim(),
      unitKerja: unitKerja.trim() || (wh ? wh.namaGudang : 'Puskesmas Kepulauan Seribu Selatan'),
      tempatTugas: tempatTugas.trim() || (wh ? wh.namaGudang : 'Puskesmas Kepulauan Seribu Selatan'),
      role,
      gudangId: gudangId || undefined,
      gudangNama: wh?.namaGudang,
      telepon: noHp.trim() || undefined,
      noHp: noHp.trim() || undefined,
      email: email.trim() || undefined,
      statusAktif,
      hasPassword: editingUser?.hasPassword || trimmedPassword.length >= 6
    };

    setSavingUser(true);
    try {
      storageService.saveUser(userData, currentUser?.nama || 'Administrator');
      const pushRes = await gasService.pushToSheets();
      if (!pushRes.success) {
        throw new Error(pushRes.message || 'Gagal menyimpan pengguna ke Google Spreadsheet.');
      }
      if (trimmedPassword.length >= 6) {
        const pwRes = await gasService.setUserPassword(userId, trimmedPassword);
        if (!pwRes.success) {
          throw new Error(pwRes.message || 'Gagal menyimpan password di Google Spreadsheet.');
        }
      }
      await gasService.syncAllFromSheets();

      setShowModal(false);
      loadData();
      setSyncFeedback({
        type: 'success',
        message: editingUser
          ? `Data akun ${userData.nama} berhasil diperbarui.`
          : `Akun baru ${userData.nama} (@${cleanUsername}) berhasil dibuat dan siap digunakan login.`
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan akun pengguna.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleTriggerResetPassword = (u: User) => {
    setResetModalUser(u);
    setNewResetPassword('');
    setShowResetPassword(false);
    setResetError('');
    setResetSuccessData(null);
    setCopiedKey(false);
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModalUser) return;
    setResetError('');

    const trimmed = newResetPassword.trim();
    if (trimmed.length < 6) {
      setResetError('Kata sandi baru minimal 6 karakter.');
      return;
    }

    setResettingPassword(true);
    try {
      const res = await gasService.setUserPassword(resetModalUser.id, trimmed);
      if (!res.success) {
        throw new Error(res.message || 'Gagal memperbarui kata sandi di Google Spreadsheet.');
      }
      await gasService.syncAllFromSheets();
      setResetSuccessData({ user: resetModalUser, assignedPass: trimmed });
      loadData();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi pengguna.');
    } finally {
      setResettingPassword(false);
    }
  };

  const handleCopyCredentials = (u: User, pass: string) => {
    const text = `KREDENSIAL LOGIN SI JAJUL\nNama: ${u.nama}\nRole: ${u.role}\nUsername: ${u.username}\nPassword: ${pass}\nLink Login: ${window.location.origin}`;
    navigator.clipboard.writeText(text);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2500);
  };

  const buildWhatsAppUrl = (u: User, pass?: string) => {
    const phone = (u.noHp || u.telepon || '').replace(/[^0-9]/g, '');
    const cleanPhone = phone.startsWith('0') ? '62' + phone.slice(1) : phone;
    const passLine = pass ? `\nKata Sandi Baru: ${pass}` : '';
    const msg = `Halo Bapak/Ibu ${u.nama},\n\nInformasi akun SI JAJUL Anda:\nUsername: ${u.username}${passLine}\nHak Akses: ${u.role}\nUnit: ${u.tempatTugas || u.gudangNama || 'Puskesmas KSS'}\n\nDemi keamanan, segera ubah kata sandi Anda setelah berhasil masuk.`;
    return cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  const handleSelfPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnPassError('');
    setOwnPassSuccess('');

    if (!currentUser) return;

    if (newPassword.length < 6) {
      setOwnPassError('Kata sandi baru minimal 6 karakter.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setOwnPassError('Konfirmasi kata sandi baru tidak sama.');
      return;
    }

    setChangingOwnPass(true);
    try {
      await gasService.changeOwnPassword(oldPassword, newPassword);
      await gasService.syncAllFromSheets();
      loadData();
      setOwnPassSuccess('Kata sandi Anda berhasil diperbarui di server.');
      setTimeout(() => {
        setShowOwnPassModal(false);
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setOwnPassSuccess('');
      }, 1500);
    } catch (err) {
      setOwnPassError(err instanceof Error ? err.message : 'Gagal mengubah kata sandi.');
    } finally {
      setChangingOwnPass(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmUser) return;
    storageService.deleteUser(deleteConfirmUser.id);
    await gasService.pushToSheets();
    await gasService.syncAllFromSheets();
    loadData();
    setSyncFeedback({
      type: 'info',
      message: `Akun ${deleteConfirmUser.nama} telah dihapus.`
    });
    setDeleteConfirmUser(null);
  };

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
    if (warehouseFilter !== 'ALL' && u.gudangId !== warehouseFilter) return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      u.nama.toLowerCase().includes(q) ||
      (u.username && u.username.toLowerCase().includes(q)) ||
      (u.nip && u.nip.includes(q)) ||
      u.jabatan.toLowerCase().includes(q) ||
      (u.gudangNama && u.gudangNama.toLowerCase().includes(q))
    );
  });

  const totalUsers = users.length;
  const adminCount = users.filter((u) => u.role === 'ADMIN').length;
  const picBesarCount = users.filter((u) => u.role === 'PIC_GUDANG_BESAR').length;
  const picSubCount = users.filter((u) => u.role === 'PIC_SUB_GUDANG').length;
  const activeCount = users.filter((u) => u.statusAktif).length;

  return (
    <div className="space-y-6">
      {/* Top Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 p-6 rounded-3xl border border-slate-800 text-white shadow-xl">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2.5 py-0.5 rounded-full bg-teal-800/80 border border-teal-500/50 text-[11px] font-bold text-teal-200 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
              Kontrol Hak Akses &amp; Keamanan Akun
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            Manajemen Pengguna &amp; Akun Login
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
            Kelola akun login berbasis username &amp; password terenkripsi, impor massal dengan template Excel, dan atur hak akses setiap gudang.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isSuperAdmin && (
            <>
              <button
                id="btn-refresh-users-db"
                onClick={handleRefreshFromDatabase}
                disabled={isRefreshing}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 text-teal-300 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'Memuat...' : 'Muat Ulang Data'}</span>
              </button>

              <button
                id="btn-export-user-template"
                onClick={handleDownloadImportTemplate}
                className="px-3.5 py-2.5 bg-amber-600/90 hover:bg-amber-500 border border-amber-400/50 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>Export Template Import</span>
              </button>

              <button
                id="btn-open-import-spreadsheet"
                onClick={() => {
                  setSyncFeedback(null);
                  setShowImportModal(true);
                }}
                className="px-3.5 py-2.5 bg-emerald-700 hover:bg-emerald-600 border border-emerald-500/60 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Import Excel / Paste</span>
              </button>
            </>
          )}

          <button
            id="btn-open-change-own-password"
            onClick={() => {
              setOwnPassError('');
              setOwnPassSuccess('');
              setOldPassword('');
              setNewPassword('');
              setConfirmPassword('');
              setShowOwnPassModal(true);
            }}
            className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer"
          >
            <Lock className="w-4 h-4 text-amber-400" />
            <span>Ganti Password Saya</span>
          </button>

          {isSuperAdmin && (
            <>
              <button
                id="btn-bulk-password-users"
                onClick={() => {
                  setBulkPassword('');
                  setBulkError('');
                  setBulkOnlyMissing(true);
                  setShowBulkPassModal(true);
                }}
                className="px-3.5 py-2.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>Atur Password Massal</span>
              </button>
              <button
                id="btn-add-user"
                onClick={handleOpenCreate}
                className="px-4 py-2.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg shadow-teal-950 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Akun Baru</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {syncFeedback && (
        <div className={`p-4 rounded-2xl border text-xs flex items-start justify-between gap-3 ${
          syncFeedback.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : syncFeedback.type === 'error'
            ? 'bg-rose-50 border-rose-200 text-rose-900'
            : 'bg-blue-50 border-blue-200 text-blue-900'
        }`}>
          <div className="flex items-start gap-2.5">
            {syncFeedback.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />}
            {syncFeedback.type === 'error' && <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />}
            {syncFeedback.type === 'info' && <FileSpreadsheet className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />}
            <div>
              <div className="font-bold text-sm">
                {syncFeedback.type === 'success' ? 'Berhasil' : syncFeedback.type === 'error' ? 'Perhatian' : 'Informasi'}
              </div>
              <p className="mt-0.5 leading-relaxed">{syncFeedback.message}</p>
            </div>
          </div>
          <button onClick={() => setSyncFeedback(null)} className="p-1 rounded-lg hover:bg-black/5 text-slate-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-800">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Akun</div>
            <div className="text-xl font-black text-slate-800">{totalUsers} <span className="text-xs font-semibold text-slate-500">Pegawai</span></div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-800">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Super Admin</div>
            <div className="text-xl font-black text-purple-900">{adminCount} <span className="text-xs font-semibold text-slate-500">Akun</span></div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-800">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">PIC Gudang</div>
            <div className="text-xl font-black text-blue-900">{picBesarCount + picSubCount} <span className="text-xs font-semibold text-slate-500">Akun</span></div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-800">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Akun Aktif</div>
            <div className="text-xl font-black text-emerald-800">{activeCount} <span className="text-xs font-semibold text-slate-500">User</span></div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="input-search-users"
              type="text"
              placeholder="Cari nama pegawai, username login, NIP, atau jabatan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white transition-all font-medium"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Filter className="w-4 h-4 text-slate-400" />
              <span className="font-bold">Role:</span>
            </div>
            <select
              id="select-filter-role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="ALL">Semua Hak Akses</option>
              <option value="ADMIN">ADMIN / Super Admin</option>
              <option value="PIC_GUDANG_BESAR">PIC Gudang Besar</option>
              <option value="PIC_SUB_GUDANG">PIC Sub Gudang</option>
              <option value="PEGAWAI">Pegawai Pemohon</option>
            </select>

            <select
              id="select-filter-warehouse"
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="ALL">Semua Wilayah Gudang</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.namaGudang}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100 flex-wrap gap-2">
          <div className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-600" />
            <span>Semua kata sandi disimpan terenkripsi di server.</span>
          </div>
          <div>
            Menampilkan <strong>{filteredUsers.length}</strong> dari <strong>{users.length}</strong> akun terdaftar
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3.5 w-12 text-center">No</th>
                <th className="px-4 py-3.5">Profil &amp; Pegawai</th>
                <th className="px-4 py-3.5">Akun Login</th>
                <th className="px-4 py-3.5">Hak Akses (Role)</th>
                <th className="px-4 py-3.5">Penugasan / Gudang</th>
                <th className="px-4 py-3.5">Kontak WhatsApp</th>
                <th className="px-4 py-3.5 text-center">Status</th>
                <th className="px-4 py-3.5 text-center w-36">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-400">
                    <Users className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                    <p className="font-bold text-slate-600">Tidak ada akun pengguna yang cocok</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Tambahkan akun baru atau impor dari file Excel template.</p>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u, idx) => {
                  const isCurrent = currentUser?.id === u.id;
                  const hasPass = Boolean(u.hasPassword);

                  return (
                    <tr key={`${u.id}-${u.username || ''}-${idx}`} className={`hover:bg-slate-50/80 transition-colors ${isCurrent ? 'bg-teal-50/40' : ''}`}>
                      <td className="px-4 py-3.5 text-center text-slate-400 font-mono">{idx + 1}</td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs flex-shrink-0 ${
                            u.role === 'ADMIN' ? 'bg-purple-100 text-purple-800 border border-purple-200' :
                            u.role === 'PIC_GUDANG_BESAR' ? 'bg-teal-100 text-teal-800 border border-teal-200' :
                            u.role === 'PIC_SUB_GUDANG' ? 'bg-blue-100 text-blue-800 border border-blue-200' :
                            'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}>
                            {u.nama.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span>{u.nama}</span>
                              {isCurrent && (
                                <span className="bg-teal-800 text-white text-[9px] px-1.5 py-0.5 rounded font-bold">
                                  Akun Anda
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium">{u.jabatan}</div>
                            {u.nip && (
                              <div className="text-[10px] text-slate-400 font-mono">NIP. {u.nip}</div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold text-slate-400">User:</span>
                            <span className="font-mono font-bold text-xs bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-200">
                              {u.username || '-'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 text-[11px]">
                            <span className="text-[10px] font-bold text-slate-400">Pass:</span>
                            {hasPass ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                <Lock className="w-3 h-3 text-emerald-600" />
                                Tersetel (Terenkripsi)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                <KeyRound className="w-3 h-3 text-amber-600" />
                                Belum Diatur
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-block leading-tight ${
                          u.role === 'ADMIN' ? 'bg-purple-100 text-purple-800 border border-purple-200' :
                          u.role === 'PIC_GUDANG_BESAR' ? 'bg-teal-100 text-teal-800 border border-teal-200' :
                          u.role === 'PIC_SUB_GUDANG' ? 'bg-blue-100 text-blue-800 border border-blue-200' :
                          'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}>
                          {u.role === 'ADMIN' ? 'SUPER ADMIN' :
                           u.role === 'PIC_GUDANG_BESAR' ? 'PIC GUDANG BESAR' :
                           u.role === 'PIC_SUB_GUDANG' ? 'PIC SUB GUDANG' : 'PEGAWAI'}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="text-slate-800 font-semibold flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-teal-600 flex-shrink-0" />
                          <span>{u.gudangNama || u.tempatTugas || '-'}</span>
                        </div>
                        {u.unitKerja && (
                          <div className="text-[10px] text-slate-400">{u.unitKerja}</div>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        {u.noHp || u.telepon ? (
                          <a
                            href={buildWhatsAppUrl(u)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg text-[11px] font-semibold border border-emerald-200 transition-colors"
                            title="Hubungi lewat WhatsApp"
                          >
                            <Phone className="w-3 h-3 text-emerald-600" />
                            <span>{u.noHp || u.telepon}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400 text-[11px]">-</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.statusAktif ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-400 border border-slate-200'
                        }`}>
                          {u.statusAktif ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        {isSuperAdmin ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              id={`btn-reset-pass-${u.id}`}
                              onClick={() => handleTriggerResetPassword(u)}
                              className="p-1.5 text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
                              title="Atur / reset kata sandi pengguna"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>

                            <button
                              id={`btn-edit-user-${u.id}`}
                              onClick={() => handleOpenEdit(u)}
                              className="p-1.5 text-slate-600 hover:text-teal-800 bg-slate-50 hover:bg-teal-50 border border-slate-200 hover:border-teal-300 rounded-lg transition-colors cursor-pointer"
                              title="Edit data akun & role"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {!isCurrent && (
                              <button
                                id={`btn-delete-user-${u.id}`}
                                onClick={() => setDeleteConfirmUser(u)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 bg-slate-50 hover:bg-rose-50 border border-slate-200 hover:border-rose-300 rounded-lg transition-colors cursor-pointer"
                                title="Hapus akun"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: CREATE / EDIT USER */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl my-8 border border-slate-100">
            <div className="border-b border-slate-100 pb-4 mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-800">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">
                    {editingUser ? 'Edit Akun Pengguna' : 'Buat Akun Pengguna Baru'}
                  </h3>
                  <p className="text-xs text-slate-400">SI JAJUL Puskesmas Kepulauan Seribu Selatan</p>
                </div>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center font-bold cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nama Lengkap &amp; Gelar *</label>
                  <input
                    id="input-user-nama"
                    type="text"
                    required
                    placeholder="Contoh: dr. Surya Pratama, M.K.M."
                    value={nama}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">NIP / NRK / NIK</label>
                  <input
                    id="input-user-nip"
                    type="text"
                    placeholder="198402152008011005"
                    value={nip}
                    onChange={(e) => setNip(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Jabatan Resmi *</label>
                  <input
                    id="input-user-jabatan"
                    type="text"
                    required
                    placeholder="Contoh: PIC Sub Gudang / Bidan"
                    value={jabatan}
                    onChange={(e) => setJabatan(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none font-medium"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Unit Kerja</label>
                  <input
                    id="input-user-unit-kerja"
                    type="text"
                    placeholder="Contoh: Pustu Pulau Pari"
                    value={unitKerja}
                    onChange={(e) => setUnitKerja(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Hak Akses (Role) *</label>
                  <select
                    id="select-user-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                  >
                    <option value="ADMIN">ADMIN / Super Admin (Akses Penuh)</option>
                    <option value="PIC_GUDANG_BESAR">PIC GUDANG BESAR</option>
                    <option value="PIC_SUB_GUDANG">PIC SUB GUDANG</option>
                    <option value="PEGAWAI">PEGAWAI (Pemohon)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Wilayah Gudang Tugas</label>
                  <select
                    id="select-user-gudang"
                    value={gudangId}
                    onChange={(e) => {
                      setGudangId(e.target.value);
                      const wh = warehouses.find((w) => w.id === e.target.value);
                      if (wh) setTempatTugas(wh.namaGudang);
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                  >
                    <option value="">Semua Wilayah (Pusat / Admin)</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.namaGudang} ({w.lokasi})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-3 border border-slate-800">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-teal-400" />
                    <span className="font-bold text-xs text-teal-200">Kredensial Login SI JAJUL</span>
                  </div>
                  <span className="text-[10px] text-slate-400">Dienkripsi di server</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">Username Login *</label>
                    <input
                      id="input-user-username"
                      type="text"
                      required
                      placeholder="Contoh: admin, pic_tidung"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 text-white rounded-xl font-mono text-xs focus:ring-2 focus:ring-teal-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">
                      {editingUser ? 'Password Baru (Opsional)' : 'Kata Sandi (min. 6 karakter) *'}
                    </label>
                    <div className="relative">
                      <input
                        id="input-user-password"
                        type={showPassword ? 'text' : 'password'}
                        required={!editingUser}
                        minLength={editingUser ? undefined : 6}
                        placeholder={editingUser ? 'Kosongkan jika tidak diubah' : 'Minimal 6 karakter'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full pl-3 pr-10 py-2 bg-slate-950 border border-slate-700 text-white rounded-xl font-mono text-xs focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-white cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nomor WhatsApp</label>
                  <input
                    id="input-user-nohp"
                    type="text"
                    placeholder="08123456789"
                    value={noHp}
                    onChange={(e) => setNoHp(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none font-medium"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email Pegawai</label>
                  <input
                    id="input-user-email"
                    type="email"
                    placeholder="nama@jakarta.go.id"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="statusPegawaiActive"
                  checked={statusAktif}
                  onChange={(e) => setStatusAktif(e.target.checked)}
                  className="w-4 h-4 text-teal-600 rounded border-slate-300 focus:ring-teal-500 cursor-pointer"
                />
                <label htmlFor="statusPegawaiActive" className="font-bold text-slate-700 cursor-pointer">
                  Akun Aktif Bertugas (Dapat login ke SI JAJUL)
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  id="btn-save-user"
                  type="submit"
                  disabled={savingUser}
                  className="px-5 py-2.5 font-bold bg-teal-700 hover:bg-teal-600 disabled:opacity-60 text-white rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingUser ? 'Menyimpan...' : 'Simpan Akun Pengguna'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADMIN SET / RESET PASSWORD */}
      {resetModalUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl my-8 border border-slate-100">
            {!resetSuccessData ? (
              <form onSubmit={handleConfirmResetPassword} className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mx-auto">
                  <KeyRound className="w-6 h-6" />
                </div>

                <div className="text-center">
                  <h3 className="text-base font-black text-slate-800">Atur / Reset Password Akun</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Masukkan password baru untuk akun <strong>{resetModalUser.nama}</strong> ({resetModalUser.username}).
                  </p>
                </div>

                {resetError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                    <span>{resetError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Password Baru (min. 6 karakter) *</label>
                  <div className="relative">
                    <input
                      id="input-admin-reset-pass"
                      type={showResetPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                      placeholder="Masukkan password baru..."
                      className="w-full pl-3 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword(!showResetPassword)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
                  <span>Password disimpan dalam bentuk hash terenkripsi di database server dan tidak dapat dilihat kembali setelah disimpan.</span>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setResetModalUser(null)}
                    className="px-4 py-2.5 font-bold text-slate-600 hover:bg-slate-100 rounded-xl text-xs cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    id="btn-confirm-reset-pass"
                    type="submit"
                    disabled={resettingPassword}
                    className="px-5 py-2.5 font-bold bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white rounded-xl text-xs shadow-md flex items-center gap-2 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{resettingPassword ? 'Menyimpan...' : 'Simpan Password Baru'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>

                <div>
                  <h3 className="text-base font-black text-slate-800">Password Berhasil Diperbarui!</h3>
                  <p className="text-xs text-slate-500 mt-1">Bagikan informasi ini kepada pengguna terkait.</p>
                </div>

                <div className="p-4 bg-slate-900 text-white rounded-2xl text-left text-xs space-y-2 border border-slate-800">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Username:</span>
                    <code className="font-mono font-bold text-teal-300 text-sm">{resetSuccessData.user.username}</code>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Password Baru:</span>
                    <code className="font-mono font-bold text-amber-300 text-sm">{resetSuccessData.assignedPass}</code>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyCredentials(resetSuccessData.user, resetSuccessData.assignedPass)}
                    className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKey ? 'Disalin!' : 'Salin Info'}</span>
                  </button>

                  <a
                    href={buildWhatsAppUrl(resetSuccessData.user, resetSuccessData.assignedPass)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    <Send className="w-4 h-4" />
                    <span>Kirim WA</span>
                  </a>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setResetModalUser(null)}
                    className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 3: DELETE CONFIRMATION */}
      {deleteConfirmUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-800">Hapus Akun Pengguna?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Akun <strong>{deleteConfirmUser.nama}</strong> ({deleteConfirmUser.username}) akan dihapus permanen.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmUser(null)}
                className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-5 py-2 font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: SELF CHANGE PASSWORD */}
      {showOwnPassModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl my-8 border border-slate-100">
            <div className="border-b border-slate-100 pb-3 mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">Ganti Password Saya</h3>
                  <p className="text-xs text-slate-400">{currentUser?.nama} ({currentUser?.username})</p>
                </div>
              </div>
              <button
                onClick={() => setShowOwnPassModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {ownPassError && (
              <div className="mb-3.5 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <span>{ownPassError}</span>
              </div>
            )}

            {ownPassSuccess && (
              <div className="mb-3.5 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                <span>{ownPassSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSelfPasswordChange} className="space-y-3.5 text-xs">
              {currentUser?.hasPassword && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Kata Sandi Saat Ini *</label>
                  <input
                    id="input-self-old-pass"
                    type="password"
                    required
                    placeholder="Masukkan kata sandi saat ini..."
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Kata Sandi Baru (min. 6 karakter) *</label>
                <input
                  id="input-self-new-pass"
                  type="password"
                  required
                  minLength={6}
                  placeholder="Minimal 6 karakter..."
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ulangi Kata Sandi Baru *</label>
                <input
                  id="input-self-confirm-pass"
                  type="password"
                  required
                  minLength={6}
                  placeholder="Ketik ulang kata sandi baru..."
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowOwnPassModal(false)}
                  className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  id="btn-submit-self-pass"
                  type="submit"
                  disabled={changingOwnPass}
                  className="px-5 py-2 font-bold bg-teal-800 hover:bg-teal-700 disabled:opacity-60 text-white rounded-xl shadow-md cursor-pointer"
                >
                  {changingOwnPass ? 'Menyimpan...' : 'Perbarui Kata Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: IMPORT EXCEL / PASTE USERS */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 shadow-2xl my-8 border border-slate-100">
            <div className="border-b border-slate-100 pb-3 mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">Import Data Pengguna (Excel / Paste)</h3>
                  <p className="text-xs text-slate-500">Unggah file .xlsx/.csv hasil pengisian template atau tempel data langsung dari spreadsheet.</p>
                </div>
              </div>
              <button
                onClick={() => setShowImportModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-bold">Urutan Kolom Standar Template Import:</div>
                  <div className="font-mono text-[11px] text-amber-800 mt-1">
                    ID User | NIP | Nama Lengkap | Jabatan | Unit Kerja | Gudang Penugasan | Role | Username | Password | Status | No WhatsApp | Email
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadImportTemplate}
                  className="px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Template</span>
                </button>
              </div>

              {/* Upload Excel / CSV */}
              <div className="border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-2xl p-4 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center">
                    <FileUp className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-slate-800">
                      {importFileName ? `File dipilih: ${importFileName}` : 'Unggah File Excel (.xlsx / .xls) atau CSV'}
                    </div>
                    <div className="text-[11px] text-slate-500">Data akan langsung dibaca ke tabel pratinjau sebelum disimpan.</div>
                  </div>
                </div>
                <label className="px-4 py-2 bg-teal-800 hover:bg-teal-700 text-white rounded-xl font-bold cursor-pointer whitespace-nowrap">
                  Pilih File
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleImportFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Textarea Paste */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Atau Tempel (Paste) Baris Data dari Spreadsheet:</label>
                <textarea
                  rows={4}
                  value={pasteSpreadsheetText}
                  onChange={(e) => handleParsePastedSpreadsheet(e.target.value)}
                  placeholder="Salin baris data dari Excel / Google Sheets lalu tempel di sini..."
                  className="w-full p-3 font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:ring-2 focus:ring-teal-600 focus:outline-none"
                />
              </div>

              {/* Parsed Preview Table */}
              {parsedPreviewUsers.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Table className="w-4 h-4 text-teal-700" />
                      Pratinjau Data ({parsedPreviewUsers.length} Pengguna Terdeteksi)
                    </span>
                    <span className="text-[11px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                      Siap Diimport
                    </span>
                  </div>

                  <div className="border border-slate-200 rounded-2xl max-h-52 overflow-y-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-100 text-slate-600 sticky top-0 font-bold border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3">Nama</th>
                          <th className="py-2 px-3">NIP</th>
                          <th className="py-2 px-3">Role</th>
                          <th className="py-2 px-3">Username</th>
                          <th className="py-2 px-3">Password</th>
                          <th className="py-2 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedPreviewUsers.map((u, i) => (
                          <tr key={i} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-bold text-slate-800">{u.nama}</td>
                            <td className="py-2 px-3 font-mono text-slate-500">{u.nip || '-'}</td>
                            <td className="py-2 px-3">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                                {u.role}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono text-teal-700 font-semibold">
                              {u.username || u.nama.toLowerCase().replace(/[^a-z0-9]/g, '_')}
                            </td>
                            <td className="py-2 px-3">
                              {u.password && u.password.length >= 6 ? (
                                <span className="text-emerald-700 font-bold">Diisi</span>
                              ) : (
                                <span className="text-amber-700 font-semibold">Kosong</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-600">{u.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowImportModal(false);
                    setPasteSpreadsheetText('');
                    setImportFileName('');
                    setParsedPreviewUsers([]);
                  }}
                  className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleApplyImportedUsers}
                  disabled={parsedPreviewUsers.length === 0 || isImporting}
                  className="px-5 py-2.5 font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-xl shadow-md flex items-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isImporting ? 'Menyimpan...' : `Import (${parsedPreviewUsers.length}) Pengguna`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Atur Password Awal Massal (Super Admin) */}
      {showBulkPassModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <KeyRound className="w-4 h-4 text-amber-400" />
                <span>Atur Password Awal Massal</span>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkPassModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBulkError('');
                if (bulkPassword.length < 6) {
                  setBulkError('Password awal minimal 6 karakter.');
                  return;
                }
                setBulkSaving(true);
                try {
                  const res = await gasService.bulkSetUserPasswords(bulkPassword, bulkOnlyMissing);
                  if (!res.success) {
                    setBulkError(res.message);
                    return;
                  }
                  await gasService.syncAllFromSheets();
                  loadData();
                  setSyncFeedback({
                    type: 'success',
                    message: res.message,
                  });
                  setShowBulkPassModal(false);
                  setBulkPassword('');
                } catch (err: any) {
                  setBulkError(err?.message || 'Gagal mengatur password massal.');
                } finally {
                  setBulkSaving(false);
                }
              }}
              className="p-5 space-y-4 text-xs"
            >
              <p className="text-slate-600 leading-relaxed">
                Tentukan kata sandi awal untuk pegawai. Setiap akun akan dienkripsi secara terpisah di Google Spreadsheet. Ingatkan pegawai untuk mengganti kata sandinya setelah pertama kali masuk.
              </p>

              {bulkError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl font-medium">
                  {bulkError}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Password Awal Baru *</label>
                <input
                  id="input-bulk-password"
                  type="password"
                  required
                  minLength={6}
                  value={bulkPassword}
                  onChange={(e) => setBulkPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:outline-none focus:border-teal-600"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkOnlyMissing}
                  onChange={(e) => setBulkOnlyMissing(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-teal-600"
                />
                <span className="text-slate-700 leading-snug">
                  <strong>Hanya akun yang belum memiliki password</strong> (disarankan — tidak menimpa akun yang sudah punya kata sandi sendiri).
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBulkPassModal(false)}
                  className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  id="btn-submit-bulk-password"
                  type="submit"
                  disabled={bulkSaving}
                  className="px-4 py-2 rounded-xl font-bold bg-teal-700 hover:bg-teal-800 text-white disabled:opacity-50 cursor-pointer"
                >
                  {bulkSaving ? 'Menyimpan...' : 'Terapkan ke Pegawai'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
