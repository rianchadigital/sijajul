import React, { useState, useEffect, useRef } from 'react';
import { 
  Settings, Cloud, RefreshCw, 
  CheckCircle2, AlertCircle, Copy, Check, Download, Upload, RotateCcw, 
  FileCode2, MessageSquare, Send, Bot, 
  Sparkles, Image as ImageIcon, Trash2, Eye, ShieldCheck, 
  Layers, Rocket, Server, Globe, ExternalLink, Link2
} from 'lucide-react';
import { storageService } from '../services/storageService';
import { gasService } from '../services/gasService';
import { WhatsappBotService } from '../services/whatsappBotService';
import { User, GasConfig, WhatsappConfig, AppLogoConfig, BotChatMessage } from '../types';
import { KopSurat } from '../components/common/KopSurat';
import { GOOGLE_APPS_SCRIPT_CODE } from '../data/gasCode';
import { 
  DEFAULT_DRIVE_ASSET_ID, 
  getGoogleDriveThumbnailUrl,
  EMBEDDED_LINK_LOGO_JAYA_RAYA,
  EMBEDDED_LINK_LOGO_KESEHATAN,
  DEFAULT_LOGO_JAYA_RAYA,
  DEFAULT_LOGO_KESEHATAN,
  resolveLogoImageSrc
} from '../data/defaultLogos';

interface SettingsViewProps {
  currentUser: User | null;
  onRefreshAll: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ currentUser: _currentUser, onRefreshAll }) => {
  const [activeTab, setActiveTab] = useState<'GAS_CONFIG' | 'LOGO_CONFIG' | 'WHATSAPP_BOT' | 'SCRIPT_CODE' | 'HOSTINGER_DEPLOY' | 'BACKUP'>('GAS_CONFIG');
  
  // Feedback Banner / Toast State
  const [actionFeedback, setActionFeedback] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [isClearingDemo, setIsClearingDemo] = useState(false);
  const [driveAssetInput, setDriveAssetInput] = useState(DEFAULT_DRIVE_ASSET_ID);
  
  // GAS Config State
  const [gasConfig, setGasConfig] = useState<GasConfig>({
    webAppUrl: 'https://script.google.com/macros/s/AKfycbwK2MD6O2YVPmrkI4c9XB9feTOYyKn2nx74M3Vd3eyQL35JzBNRjwr_di3LIgKlJI1tHA/exec',
    spreadsheetId: '1BxiMVs0XRA5nFMdKvBdBZ_jgnUUqptlbs74OgvE2upms',
    driveFolderId: '1xsrknKxLZVC-YryvoTCbavbUKEn4EwLk',
    autoSync: true,
    lastSyncTime: '',
    status: 'CONNECTED'
  });

  // WhatsApp & Bot Config State
  const [waConfig, setWaConfig] = useState<WhatsappConfig>({
    provider: 'FONNTE',
    apiUrl: 'https://api.fonnte.com/send',
    apiKey: '',
    senderNumber: '081234567890',
    targetNumber: '081298765432',
    enableStockAlerts: true,
    enableRequestAlerts: true,
    enableDroppingAlerts: true,
    botActive: true,
    botName: 'SI JAJUL Bot KSS',
    botAutoReply: true,
    botPrefix: 'cek',
    lastTestStatus: null,
    lastTestMessage: ''
  });

  // Logo & Kop Surat Config State (Permanently saved to Google Drive & Google Sheets CONFIG_SISTEM)
  const [logoConfig, setLogoConfig] = useState<AppLogoConfig>({
    logoJayaRaya: 'https://drive.google.com/drive/u/0/folders/1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5',
    logoKesehatan: '1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5',
    driveAssetId: '1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5',
    namaPemprov: 'PEMERINTAH PROVINSI DAERAH KHUSUS IBUKOTA JAKARTA',
    namaDinas: 'DINAS KESEHATAN KABUPATEN ADMINISTRASI KEPULAUAN SERIBU',
    namaPuskesmas: 'PUSKESMAS KECAMATAN KEPULAUAN SERIBU SELATAN',
    alamatPuskesmas: 'Jl. Dermaga Pelabuhan Utama No. 4, Pulau Tidung - Telp: (021) 645-8901',
    kontakPuskesmas: 'Telepon: (021) 645-8901 | Email: puskesmas.kepseribuselatan@jakarta.go.id'
  });

  // Bot Simulator Interactive State
  const [chatMessages, setChatMessages] = useState<BotChatMessage[]>([
    {
      id: 'msg-0',
      sender: 'BOT',
      text: `👋 Halo! Saya *${storageService.getWhatsappConfig().botName || 'SI JAJUL Bot'}*, asisten otomatis untuk jaga stok dan informasi logistik Puskesmas Kepulauan Seribu Selatan.\n\nKetik nama barang atau klik salah satu tombol cepat di bawah untuk mengecek stok data riil!`,
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isBotTyping, setIsBotTyping] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // General States
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [waTestAlertSent, setWaTestAlertSent] = useState<string | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState<'JAYA_RAYA' | 'KESEHATAN' | null>(null);
  const [isSavingGlobalLogo, setIsSavingGlobalLogo] = useState(false);
  const [jayaRayaImgErr, setJayaRayaImgErr] = useState(false);
  const [kesehatanImgErr, setKesehatanImgErr] = useState(false);

  // File Upload Refs
  const jayaRayaFileRef = useRef<HTMLInputElement>(null);
  const kesehatanFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setGasConfig(gasService.getConfig());
    setWaConfig(storageService.getWhatsappConfig());
    setLogoConfig(storageService.getLogoConfig());
  }, []);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, isBotTyping]);

  // --- GAS HANDLERS ---
  const handleSaveGasConfig = (e: React.FormEvent) => {
    e.preventDefault();
    gasService.saveConfig(gasConfig);
    storageService.saveLogoConfig(logoConfig);
    setActionFeedback({
      message: 'Pengaturan integrasi Google Apps Script, Spreadsheet, dan Logo Kop Surat berhasil disimpan!',
      type: 'success'
    });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  const handleTestGasConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await gasService.testConnection(gasConfig.webAppUrl);
      setTestResult(res);
      if (res.success) {
        setGasConfig(prev => ({ ...prev, status: 'CONNECTED' }));
        setActionFeedback({
          message: 'Koneksi ke endpoint Google Apps Script berhasil dan aktif!',
          type: 'success'
        });
      } else {
        setActionFeedback({
          message: `Koneksi gagal: ${res.message}`,
          type: 'error'
        });
      }
    } catch (err: any) {
      setTestResult({ success: false, message: err.message || 'Gagal tersambung ke endpoint GAS' });
      setActionFeedback({
        message: err.message || 'Gagal tersambung ke endpoint GAS',
        type: 'error'
      });
    } finally {
      setTesting(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const handleLogoUrlChange = (type: 'JAYA_RAYA' | 'KESEHATAN', rawVal: string) => {
    const resolved = rawVal.trim();
    if (type === 'JAYA_RAYA') {
      setLogoConfig(prev => ({ ...prev, logoJayaRaya: resolved }));
      setJayaRayaImgErr(false);
    } else {
      setLogoConfig(prev => ({ ...prev, logoKesehatan: resolved }));
      setKesehatanImgErr(false);
    }
  };

  const handleResetJayaRaya = () => {
    const defaultVal = 'https://drive.google.com/drive/u/0/folders/1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5';
    setLogoConfig(prev => ({ ...prev, logoJayaRaya: defaultVal }));
    setJayaRayaImgErr(false);
    setActionFeedback({
      message: 'Logo Jaya Raya direset ke link Google Drive resmi (1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5).',
      type: 'info'
    });
    setTimeout(() => setActionFeedback(null), 3000);
  };

  const handleResetKesehatan = () => {
    const defaultVal = '1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5';
    setLogoConfig(prev => ({ ...prev, logoKesehatan: defaultVal }));
    setKesehatanImgErr(false);
    setActionFeedback({
      message: 'Logo Kesehatan direset ke default resmi Google Drive (1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5).',
      type: 'info'
    });
    setTimeout(() => setActionFeedback(null), 3000);
  };

  const handleSaveGlobalConfig = async () => {
    setTesting(true);
    try {
      gasService.saveConfig(gasConfig);
      storageService.saveLogoConfig(logoConfig);
      const res = await gasService.saveGlobalConfig(gasConfig, logoConfig);
      setActionFeedback({
        message: res.message || 'Konfigurasi global dan Logo Kop Surat berhasil disimpan!',
        type: 'success'
      });
      onRefreshAll();
    } catch (e: any) {
      setActionFeedback({
        message: `Konfigurasi disimpan secara lokal: ${e.message}`,
        type: 'info'
      });
    } finally {
      setTesting(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const handleTestDriveUpload = async () => {
    setTesting(true);
    try {
      const res = await gasService.testDriveFolderAccess(gasConfig.driveFolderId);
      setActionFeedback({
        message: res.message,
        type: res.success ? 'success' : 'error'
      });
    } catch (e: any) {
      setActionFeedback({
        message: `Gagal menguji Folder Google Drive: ${e.message}`,
        type: 'error'
      });
    } finally {
      setTesting(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const handleSetupDatabaseNow = async () => {
    setTesting(true);
    try {
      const res = await gasService.triggerRemoteDatabaseSetup(gasConfig.webAppUrl);
      setActionFeedback({
        message: res.message,
        type: res.success ? 'success' : 'error'
      });
      if (res.success) {
        onRefreshAll();
      }
    } catch (e: any) {
      setActionFeedback({
        message: `Gagal setup database: ${e.message}`,
        type: 'error'
      });
    } finally {
      setTesting(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const jayaRayaPreviewSrc = jayaRayaImgErr
    ? DEFAULT_LOGO_JAYA_RAYA
    : resolveLogoImageSrc(logoConfig.logoJayaRaya, 'JAYA_RAYA');

  const kesehatanPreviewSrc = kesehatanImgErr
    ? DEFAULT_LOGO_KESEHATAN
    : resolveLogoImageSrc(logoConfig.logoKesehatan, 'KESEHATAN');

  const handleSyncAllNow = async () => {
    setTesting(true);
    try {
      const res = await gasService.syncAllData();
      if (res.success) {
        setGasConfig(gasService.getConfig());
        onRefreshAll();
        setActionFeedback({
          message: 'Sinkronisasi penuh dengan Google Spreadsheet BERHASIL!',
          type: 'success'
        });
      } else {
        setActionFeedback({
          message: `Sinkronisasi gagal: ${res.message}`,
          type: 'error'
        });
      }
    } catch (err: any) {
      setActionFeedback({
        message: err.message || 'Terjadi kesalahan sinkronisasi',
        type: 'error'
      });
    } finally {
      setTesting(false);
      setTimeout(() => setActionFeedback(null), 4000);
    }
  };

  const handlePullRealDataFromSheets = async () => {
    if (!gasConfig.webAppUrl) {
      setActionFeedback({
        message: 'Masukkan URL Web App Google Apps Script terlebih dahulu.',
        type: 'error'
      });
      setTimeout(() => setActionFeedback(null), 4000);
      return;
    }

    setTesting(true);
    try {
      const res = await gasService.syncAllFromSheets();
      if (res.success) {
        setGasConfig(gasService.getConfig());
        onRefreshAll();
        setActionFeedback({
          message: `✅ ${res.message}`,
          type: 'success'
        });
      } else {
        setActionFeedback({
          message: `Gagal menarik data: ${res.message}`,
          type: 'error'
        });
      }
    } catch (err: any) {
      setActionFeedback({
        message: `Error: ${err.message || 'Gagal koneksi ke Spreadsheet'}`,
        type: 'error'
      });
    } finally {
      setTesting(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const handleClearDummyData = () => {
    const res = storageService.clearDummyData(true);
    onRefreshAll();
    setActionFeedback({
      message: res.message || 'Data contoh/dummy berhasil dibersihkan! Aplikasi kini fokus murni pada data Google Spreadsheet.',
      type: 'success'
    });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  // --- WHATSAPP & BOT HANDLERS ---
  const handleSaveWaConfig = (e: React.FormEvent) => {
    e.preventDefault();
    storageService.saveWhatsappConfig(waConfig);
    setActionFeedback({
      message: 'Konfigurasi API WhatsApp & Robot Bot berhasil disimpan!',
      type: 'success'
    });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  const handleSendTestWhatsapp = async () => {
    if (!waConfig.targetNumber) {
      setActionFeedback({
        message: 'Masukkan nomor WhatsApp tujuan terlebih dahulu.',
        type: 'error'
      });
      setTimeout(() => setActionFeedback(null), 4000);
      return;
    }
    setTesting(true);
    setWaTestAlertSent(null);
    try {
      const sampleText = `🔔 *TES KONEKSI API WHATSAPP SI-GUDANG*\n\n` +
        `Puskesmas Kecamatan Kepulauan Seribu Selatan\n` +
        `Status: ✅ Gateway Terhubung\n` +
        `Provider: ${waConfig.provider}\n` +
        `Waktu: ${new Date().toLocaleString('id-ID')}\n\n` +
        `_Pesan ini dikirim secara otomatis dari modul pengaturan SI-GUDANG._`;

      const res = await WhatsappBotService.sendWhatsappMessage(waConfig.targetNumber, sampleText, waConfig);
      setWaTestAlertSent(res.message);
      setWaConfig(prev => ({
        ...prev,
        lastTestStatus: res.success ? 'SUCCESS' : 'FAILED',
        lastTestMessage: res.message,
        lastTestedAt: new Date().toISOString()
      }));
      storageService.saveWhatsappConfig({
        ...waConfig,
        lastTestStatus: res.success ? 'SUCCESS' : 'FAILED',
        lastTestMessage: res.message,
        lastTestedAt: new Date().toISOString()
      });
    } catch (err: any) {
      setWaTestAlertSent(`Gagal: ${err.message}`);
    } finally {
      setTesting(false);
    }
  };

  const handleBroadcastStockAlert = async () => {
    setTesting(true);
    setWaTestAlertSent(null);
    try {
      const res = await WhatsappBotService.broadcastLowStockAlert(waConfig);
      setWaTestAlertSent(res.message);
      alert(`Hasil Pengiriman Broadcast Alert: ${res.message}`);
    } catch (err: any) {
      alert(`Error broadcast: ${err.message}`);
    } finally {
      setTesting(false);
    }
  };

  const handleSendBotMessage = (textToSend?: string) => {
    const text = (textToSend || chatInput).trim();
    if (!text) return;

    const userMsg: BotChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'USER',
      text: text,
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    };

    setChatMessages(prev => [...prev, userMsg]);
    if (!textToSend) setChatInput('');
    setIsBotTyping(true);

    setTimeout(() => {
      const botRes = WhatsappBotService.processStockQuery(text);
      const botMsg: BotChatMessage = {
        id: `bot-${Date.now()}`,
        sender: 'BOT',
        text: botRes.message,
        timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      };
      setChatMessages(prev => [...prev, botMsg]);
      setIsBotTyping(false);
    }, 450);
  };

  const handleClearChat = () => {
    setChatMessages([
      {
        id: `bot-${Date.now()}`,
        sender: 'BOT',
        text: `Percakapan telah direset. Silakan tanyakan stok barang seperti *amoxicillin*, *stok kritis*, atau nama gudang seperti *stok tidung*.`,
        timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  };

  // --- LOGO & KOP SURAT HANDLERS ---
  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>, 
    logoType: 'JAYA_RAYA' | 'KESEHATAN'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setActionFeedback({
        message: 'Harap pilih file gambar (PNG, JPG, JPEG, SVG, WebP).',
        type: 'error'
      });
      setTimeout(() => setActionFeedback(null), 4000);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setActionFeedback({
        message: 'Ukuran file maksimal adalah 5MB.',
        type: 'error'
      });
      setTimeout(() => setActionFeedback(null), 4000);
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64Url = event.target?.result as string;

      // Update preview lokal terlebih dahulu
      let preview: AppLogoConfig;
      if (logoType === 'JAYA_RAYA') {
        preview = { ...logoConfig, logoJayaRaya: base64Url };
        setJayaRayaImgErr(false);
      } else {
        preview = { ...logoConfig, logoKesehatan: base64Url };
        setKesehatanImgErr(false);
      }
      setLogoConfig(preview);
      storageService.saveLogoConfig(preview);
      onRefreshAll();

      setIsUploadingLogo(logoType);
      setActionFeedback({
        message: `⏳ Mengunggah ${logoType === 'JAYA_RAYA' ? 'Logo Jaya Raya' : 'Logo Kesehatan'} ke Google Drive & menyinkronkan ke Spreadsheet...`,
        type: 'info'
      });

      try {
        const gasType = logoType === 'JAYA_RAYA' ? 'jaya_raya' : 'kesehatan';
        const res = await gasService.uploadLogoToDrive(base64Url, gasType, file.name);

        if (res.success && res.url) {
          const finalUrl = res.url;
          let updated: AppLogoConfig;
          if (logoType === 'JAYA_RAYA') {
            updated = { ...logoConfig, logoJayaRaya: finalUrl };
          } else {
            updated = { ...logoConfig, logoKesehatan: finalUrl };
          }
          setLogoConfig(updated);
          storageService.saveLogoConfig(updated);
          await gasService.saveLogoLinksToSheets(updated);
          onRefreshAll();
          setActionFeedback({
            message: `✅ Berhasil! Logo permanen tersimpan di Google Drive & disinkronkan ke Spreadsheet untuk seluruh browser!`,
            type: 'success'
          });
        } else {
          // Tetap sinkronkan ke sheets
          await gasService.saveLogoLinksToSheets(preview);
          setActionFeedback({
            message: `Logo tersimpan di browser lokal & disinkronkan ke Spreadsheet. (Catatan Google Drive: ${res.message || 'tersimpan'})`,
            type: 'info'
          });
        }
      } catch (err: any) {
        setActionFeedback({
          message: `Gagal upload ke Google Drive: ${err.message || 'Koneksi terputus'}, logo tersimpan di lokal.`,
          type: 'error'
        });
      } finally {
        setIsUploadingLogo(null);
        setTimeout(() => setActionFeedback(null), 5000);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveLogoTexts = async (e: React.FormEvent) => {
    e.preventDefault();
    storageService.saveLogoConfig(logoConfig);
    onRefreshAll();
    if (gasConfig.webAppUrl) {
      gasService.saveLogoLinksToSheets(logoConfig);
    }
    setActionFeedback({
      message: '✅ Pengaturan teks Kop Surat & identitas resmi berhasil disimpan!',
      type: 'success'
    });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  const handleApplyDriveLogo = async (customAssetId?: string) => {
    const assetId = (customAssetId || driveAssetInput || DEFAULT_DRIVE_ASSET_ID).trim();
    const driveThumbUrl = getGoogleDriveThumbnailUrl(assetId, 400);
    const updated: AppLogoConfig = {
      ...logoConfig,
      driveAssetId: assetId,
      driveAssetUrl: driveThumbUrl,
      logoJayaRaya: driveThumbUrl,
      logoKesehatan: driveThumbUrl,
      useDriveAsset: true
    };
    setLogoConfig(updated);
    storageService.saveLogoConfig(updated);
    if (gasConfig.webAppUrl) {
      await gasService.saveLogoLinksToSheets(updated);
    }
    onRefreshAll();
    setActionFeedback({
      message: `✅ Logo resmi dari Google Drive (Asset: ${assetId}) berhasil dipasang pada Kop Surat & disinkronkan ke Spreadsheet!`,
      type: 'success'
    });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  const handleSetPresetLogo = async (type: 'JAYA_RAYA' | 'KESEHATAN', preset: 'EMBEDDED' | 'DRIVE') => {
    let newUrl = '';
    if (type === 'JAYA_RAYA') {
      newUrl = preset === 'EMBEDDED' 
        ? EMBEDDED_LINK_LOGO_JAYA_RAYA 
        : getGoogleDriveThumbnailUrl(driveAssetInput || DEFAULT_DRIVE_ASSET_ID, 400);
      const updated: AppLogoConfig = { ...logoConfig, logoJayaRaya: newUrl };
      setLogoConfig(updated);
      setJayaRayaImgErr(false);
      storageService.saveLogoConfig(updated);
      if (gasConfig.webAppUrl) gasService.saveLogoLinksToSheets(updated);
    } else {
      newUrl = preset === 'EMBEDDED' 
        ? EMBEDDED_LINK_LOGO_KESEHATAN 
        : getGoogleDriveThumbnailUrl(driveAssetInput || DEFAULT_DRIVE_ASSET_ID, 400);
      const updated: AppLogoConfig = { ...logoConfig, logoKesehatan: newUrl };
      setLogoConfig(updated);
      setKesehatanImgErr(false);
      storageService.saveLogoConfig(updated);
      if (gasConfig.webAppUrl) gasService.saveLogoLinksToSheets(updated);
    }
    onRefreshAll();
    setActionFeedback({
      message: `✅ Link ${type === 'JAYA_RAYA' ? 'Logo Jaya Raya' : 'Logo Kesehatan'} berhasil disematkan (${preset === 'EMBEDDED' ? 'Logo Bawaan Global' : 'Google Drive'})!`,
      type: 'success'
    });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  const handleSaveGlobalLogos = async () => {
    setIsSavingGlobalLogo(true);
    try {
      storageService.saveLogoConfig(logoConfig);
      onRefreshAll();
      let syncMsg = '';
      if (gasConfig.webAppUrl) {
        const res = await gasService.saveLogoLinksToSheets(logoConfig);
        if (res.success) {
          syncMsg = ' & tersinkronisasi ke Google Spreadsheet (tabel CONFIG_SISTEM)! Semua browser dan perangkat lain kini otomatis memuat logo ini.';
        } else {
          syncMsg = ` (Tersimpan lokal; Catatan Sheets: ${res.message || 'akan disinkron saat konek'})`;
        }
      } else {
        syncMsg = ' di penyimpanan aplikasi.';
      }
      setActionFeedback({
        message: `✅ Berhasil! Pengaturan link logo permanen tersimpan${syncMsg}`,
        type: 'success'
      });
    } catch (err: any) {
      setActionFeedback({
        message: `Pengaturan logo tersimpan lokal: ${err.message || ''}`,
        type: 'info'
      });
    } finally {
      setIsSavingGlobalLogo(false);
      setTimeout(() => setActionFeedback(null), 6000);
    }
  };

  const handleResetLogosToDefault = async () => {
    const reseted = storageService.resetLogoConfig();
    setLogoConfig(reseted);
    setJayaRayaImgErr(false);
    setKesehatanImgErr(false);
    if (gasConfig.webAppUrl) {
      await gasService.saveLogoLinksToSheets(reseted);
    }
    onRefreshAll();
    setActionFeedback({
      message: '✅ Logo telah dikembalikan ke logo resmi bawaan DKI Jakarta & Bakti Husada serta disinkronkan ke Spreadsheet!',
      type: 'info'
    });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  const handleClearLocalDemoData = async () => {
    setIsClearingDemo(true);
    try {
      storageService.clearDummyData(true);
      if (gasConfig.webAppUrl) {
        await gasService.syncAllFromSheets();
      }
      onRefreshAll();
      setActionFeedback({
        message: 'Data permintaan, logistik, dan transaksi mutasi demo di browser lokal telah berhasil dibersihkan! Aplikasi kini fokus murni pada data Google Spreadsheet.',
        type: 'success'
      });
    } catch (err: any) {
      setActionFeedback({
        message: `Pembersihan lokal selesai: ${err.message || ''}`,
        type: 'info'
      });
    } finally {
      setIsClearingDemo(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  // --- BACKUP & RESTORE HANDLERS ---
  const handleDownloadBackup = () => {
    const jsonStr = storageService.exportAllDataJson();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_SiGudang_KSS_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const res = storageService.importAllDataJson(content);
        if (res.success) {
          onRefreshAll();
          setWaConfig(storageService.getWhatsappConfig());
          setLogoConfig(storageService.getLogoConfig());
          setGasConfig(gasService.getConfig());
          setActionFeedback({
            message: 'Database berhasil dipulihkan dari file backup!',
            type: 'success'
          });
        } else {
          setActionFeedback({
            message: `Gagal memulihkan database: ${res.message}`,
            type: 'error'
          });
        }
      } catch (err: any) {
        setActionFeedback({
          message: 'File JSON backup tidak valid',
          type: 'error'
        });
      }
      setTimeout(() => setActionFeedback(null), 4000);
    };
    reader.readAsText(file);
  };

  const handleResetData = async () => {
    setIsClearingDemo(true);
    try {
      const res = await gasService.resetDatabaseEmpty();
      onRefreshAll();
      setWaConfig(storageService.getWhatsappConfig());
      setLogoConfig(storageService.getLogoConfig());
      setActionFeedback({
        message: res.message,
        type: res.success ? 'success' : 'error',
      });
    } catch (err: any) {
      setActionFeedback({
        message: err?.message || 'Gagal mengosongkan database.',
        type: 'error',
      });
    } finally {
      setIsClearingDemo(false);
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const googleAppsScriptCode = GOOGLE_APPS_SCRIPT_CODE;

  const handleDownloadCodeGs = () => {
    const blob = new Blob([googleAppsScriptCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadGlobalConfig = () => {
    const payload = {
      webAppUrl: (gasConfig.webAppUrl || '').trim(),
      spreadsheetId: (gasConfig.spreadsheetId || '').trim(),
      driveFolderId: (gasConfig.driveFolderId || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'global-config.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleTriggerRemoteSetup = async () => {
    if (!gasConfig.webAppUrl) {
      setActionFeedback({
        message: 'Silakan simpan URL Web App Google Apps Script terlebih dahulu pada tab "Google Spreadsheet & GAS".',
        type: 'error'
      });
      setActiveTab('GAS_CONFIG');
      return;
    }
    setTesting(true);
    const res = await gasService.triggerRemoteDatabaseSetup(gasConfig.webAppUrl);
    setTesting(false);
    setActionFeedback({
      message: res.success
        ? res.message
        : `${res.message} — Anda juga dapat menjalankan fungsi setupDatabase langsung di menu Google Spreadsheet (SI JAJUL > 1. Setup & Inisialisasi Database).`,
      type: res.success ? 'success' : 'error'
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight flex items-center gap-2">
          <Settings className="w-6 h-6 text-teal-800" />
          Pengaturan Sistem
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Konfigurasi database Google Spreadsheet &amp; Google Apps Script, kode Code.gs, logo kop surat resmi, WhatsApp bot, deployment, serta pencadangan data.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-2 overflow-x-auto pb-px">
        <button
          id="tab-gas-config"
          onClick={() => setActiveTab('GAS_CONFIG')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === 'GAS_CONFIG'
              ? 'border-teal-800 text-teal-900 bg-teal-50/60 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
        >
          <Cloud className="w-4 h-4 text-teal-700" />
          Google Spreadsheet &amp; GAS
        </button>

        <button
          id="tab-script-code"
          onClick={() => setActiveTab('SCRIPT_CODE')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === 'SCRIPT_CODE'
              ? 'border-emerald-700 text-emerald-900 bg-emerald-50/60 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
        >
          <FileCode2 className="w-4 h-4 text-emerald-700" />
          Kode Script (Code.gs)
        </button>

        <button
          onClick={() => setActiveTab('LOGO_CONFIG')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === 'LOGO_CONFIG'
              ? 'border-teal-800 text-teal-900 bg-teal-50/50 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
        >
          <ImageIcon className="w-4 h-4 text-teal-700" />
          Logo &amp; Kop Surat Resmi
        </button>

        <button
          onClick={() => setActiveTab('WHATSAPP_BOT')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === 'WHATSAPP_BOT'
              ? 'border-emerald-600 text-emerald-800 bg-emerald-50/50 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
        >
          <MessageSquare className="w-4 h-4 text-emerald-600" />
          API WhatsApp &amp; Bot Cek Stok
        </button>

        <button
          onClick={() => setActiveTab('HOSTINGER_DEPLOY')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === 'HOSTINGER_DEPLOY'
              ? 'border-indigo-700 text-indigo-900 bg-indigo-50/50 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
        >
          <Rocket className="w-4 h-4 text-indigo-600" />
          Deploy Hostinger
        </button>

        <button
          onClick={() => setActiveTab('BACKUP')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === 'BACKUP'
              ? 'border-teal-800 text-teal-900 bg-teal-50/50 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
          }`}
        >
          <RotateCcw className="w-4 h-4 text-teal-700" />
          Backup &amp; Bersihkan Data
        </button>
      </div>

      {/* Action Notification Banner */}
      {actionFeedback && (
        <div className={`p-4 rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 border shadow-xs animate-in fade-in slide-in-from-top-2 ${
          actionFeedback.type === 'success'
            ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
            : actionFeedback.type === 'error'
            ? 'bg-rose-50 text-rose-900 border-rose-300'
            : 'bg-teal-50 text-teal-900 border-teal-300'
        }`}>
          <div className="flex items-center gap-2.5">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            ) : actionFeedback.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
            ) : (
              <Check className="w-5 h-5 text-teal-600 flex-shrink-0" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
          <button
            onClick={() => setActionFeedback(null)}
            className="text-xs px-2.5 py-1 bg-white/80 hover:bg-white rounded-lg border border-slate-300 text-slate-700"
          >
            Tutup
          </button>
        </div>
      )}

      {/* TAB 1: WHATSAPP BOT & GATEWAY */}
      {activeTab === 'WHATSAPP_BOT' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Configuration Form */}
          <div className="lg:col-span-6 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Konfigurasi Gateway WhatsApp
                    </h2>
                    <p className="text-xs text-slate-500">
                      Hubungkan gateway WhatsApp untuk bot tanya stok & notifikasi dropping otomatis
                    </p>
                  </div>
                </div>
                <div className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                  waConfig.lastTestStatus === 'SUCCESS'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}>
                  <span className="w-2 h-2 rounded-full bg-current animate-pulse"></span>
                  {waConfig.lastTestStatus === 'SUCCESS' ? 'Gateway Aktif' : 'Mode Simulasi / Siap'}
                </div>
              </div>

              <form onSubmit={handleSaveWaConfig} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Pilihan Provider WhatsApp
                    </label>
                    <select
                      value={waConfig.provider}
                      onChange={(e) => {
                        const prov = e.target.value as any;
                        let defaultUrl = 'https://api.fonnte.com/send';
                        if (prov === 'WABLAS') defaultUrl = 'https://kudus.wablas.com/api/send-message';
                        if (prov === 'ULTRAMSG') defaultUrl = 'https://api.ultramsg.com/instance/messages/chat';
                        if (prov === 'GENERIC_WEBHOOK' || prov === 'CUSTOM') defaultUrl = '';
                        setWaConfig(prev => ({ ...prev, provider: prov, apiUrl: defaultUrl }));
                      }}
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                    >
                      <option value="FONNTE">Fonnte (Rekomendasi Indonesia)</option>
                      <option value="WABLAS">Wablas Gateway</option>
                      <option value="ULTRAMSG">UltraMsg WhatsApp API</option>
                      <option value="GENERIC_WEBHOOK">Custom Webhook / N8N / Node.js</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nama Robot Asisten (Bot)
                    </label>
                    <input
                      type="text"
                      value={waConfig.botName}
                      onChange={(e) => setWaConfig(prev => ({ ...prev, botName: e.target.value }))}
                      placeholder="Contoh: SiGudang Bot KSS"
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    URL Endpoint API Gateway
                  </label>
                  <input
                    type="url"
                    value={waConfig.apiUrl}
                    onChange={(e) => setWaConfig(prev => ({ ...prev, apiUrl: e.target.value }))}
                    placeholder="https://api.fonnte.com/send"
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-mono focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Endpoint pengiriman pesan API dari provider yang Anda gunakan.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    API Token / Authorization Key
                  </label>
                  <input
                    type="password"
                    value={waConfig.apiKey}
                    onChange={(e) => setWaConfig(prev => ({ ...prev, apiKey: e.target.value }))}
                    placeholder="Masukkan API Token / Secret Token dari Dashboard Gateway WA"
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-mono focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    *Jika dikosongkan, robot bot tetap berjalan lancar dalam <strong>Mode Simulasi & Simulator Chat Interaktif</strong>.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nomor WA Pengirim / Device ID
                    </label>
                    <input
                      type="text"
                      value={waConfig.senderNumber}
                      onChange={(e) => setWaConfig(prev => ({ ...prev, senderNumber: e.target.value }))}
                      placeholder="08123456789"
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nomor WA Tujuan Alert (PIC / Group)
                    </label>
                    <input
                      type="text"
                      value={waConfig.targetNumber}
                      onChange={(e) => setWaConfig(prev => ({ ...prev, targetNumber: e.target.value }))}
                      placeholder="081298765432"
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  <div className="text-xs font-bold text-slate-800">Fitur Otomatisasi Robot WhatsApp:</div>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waConfig.botActive}
                      onChange={(e) => setWaConfig(prev => ({ ...prev, botActive: e.target.checked }))}
                      className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                    />
                    <span><strong>Aktifkan Robot Cek Stok:</strong> Merespons chat masuk untuk inquiry saldo barang seluruh pulau.</span>
                  </label>

                  <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waConfig.enableStockAlerts}
                      onChange={(e) => setWaConfig(prev => ({ ...prev, enableStockAlerts: e.target.checked }))}
                      className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                    />
                    <span><strong>Notifikasi Stok Kritis:</strong> Kirim alert WhatsApp otomatis saat saldo barang mencapai batas minimum.</span>
                  </label>

                  <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waConfig.enableDroppingAlerts}
                      onChange={(e) => setWaConfig(prev => ({ ...prev, enableDroppingAlerts: e.target.checked }))}
                      className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                    />
                    <span><strong>Notifikasi Dropping & BAST:</strong> Kirim info pengiriman logistik ke nomor PIC Sub Gudang tujuan.</span>
                  </label>
                </div>

                {waTestAlertSent && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <span>{waTestAlertSent}</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="submit"
                    className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-colors shadow-xs"
                  >
                    Simpan Konfigurasi WA
                  </button>

                  <button
                    type="button"
                    onClick={handleSendTestWhatsapp}
                    disabled={testing}
                    className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors border border-slate-300 flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5 text-emerald-600" />
                    {testing ? 'Mengirim...' : 'Tes Kirim WA'}
                  </button>

                  <button
                    type="button"
                    onClick={handleBroadcastStockAlert}
                    disabled={testing}
                    className="px-3.5 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl text-xs font-bold transition-colors border border-amber-200 flex items-center gap-1.5"
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                    Broadcast Alert Stok Kritis
                  </button>
                </div>
              </form>
            </div>

            {/* Webhook Guide Box */}
            <div className="bg-slate-900 text-slate-200 p-5 rounded-2xl space-y-3 text-xs">
              <div className="flex items-center gap-2 text-emerald-400 font-bold">
                <Bot className="w-4 h-4" />
                <span>Format Perintah Robot WA untuk Staf & Nakes di Pulau:</span>
              </div>
              <p className="text-slate-400 leading-relaxed text-[11px]">
                Staf di Puskesmas Kelurahan Pulau Tidung, Pustu Pari, Pustu Lancang, dan Pusling Payung dapat mengirim chat teks berikut ke nomor WhatsApp Bot untuk cek stok seketika:
              </p>
              <div className="bg-slate-950 p-3 rounded-xl font-mono text-[11px] space-y-1.5 border border-slate-800 text-emerald-300">
                <div>💬 <strong>cek amoxicillin</strong> ➔ Cek stok barang riil di semua pulau</div>
                <div>💬 <strong>stok kritis</strong> ➔ Lihat daftar obat/barang yang menipis</div>
                <div>💬 <strong>stok tidung</strong> ➔ Lihat stok lengkap di Sub Gudang Tidung</div>
                <div>💬 <strong>stok pari</strong> ➔ Lihat persediaan di Pustu Pari</div>
                <div>💬 <strong>bantuan</strong> ➔ Panduan format lengkap</div>
              </div>
            </div>
          </div>

          {/* Right: Interactive Robot Chat Simulator */}
          <div className="lg:col-span-6 flex flex-col h-[650px] bg-slate-900 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
            {/* WA Header */}
            <div className="bg-emerald-800 px-4 py-3 text-white flex items-center justify-between border-b border-emerald-700">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center font-bold text-white border border-white/30 relative">
                  <Bot className="w-5 h-5 text-white" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 absolute bottom-0 right-0 border-2 border-emerald-800"></span>
                </div>
                <div>
                  <div className="font-bold text-sm leading-tight flex items-center gap-1.5">
                    {waConfig.botName || 'Robot Cek Stok SI-GUDANG'}
                    <span className="px-1.5 py-0.2 bg-emerald-900/60 text-[10px] rounded font-mono">Simulasi WA</span>
                  </div>
                  <div className="text-[11px] text-emerald-200 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-ping"></span>
                    Online • Otomatis membalas stok real-time
                  </div>
                </div>
              </div>

              <button
                onClick={handleClearChat}
                className="text-xs text-emerald-200 hover:text-white px-2.5 py-1 bg-emerald-900/50 hover:bg-emerald-900 rounded-lg transition-colors"
                title="Bersihkan percakapan"
              >
                Reset Chat
              </button>
            </div>

            {/* Quick Action Suggestion Pills */}
            <div className="bg-slate-950/80 px-3 py-2 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto text-[11px]">
              <span className="text-slate-400 flex-shrink-0 font-semibold flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-400" /> Contoh Cepat:
              </span>
              <button
                onClick={() => handleSendBotMessage('stok kritis')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-amber-900 hover:text-amber-300 text-slate-200 rounded-full whitespace-nowrap border border-slate-700 transition-colors"
              >
                ⚠️ Stok Kritis
              </button>
              <button
                onClick={() => handleSendBotMessage('cek kertas hvs')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-emerald-900 hover:text-emerald-300 text-slate-200 rounded-full whitespace-nowrap border border-slate-700 transition-colors"
              >
                📄 Kertas HVS
              </button>
              <button
                onClick={() => handleSendBotMessage('stok tidung')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-teal-900 hover:text-teal-300 text-slate-200 rounded-full whitespace-nowrap border border-slate-700 transition-colors"
              >
                🏝️ Stok Tidung
              </button>
              <button
                onClick={() => handleSendBotMessage('stok pari')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-teal-900 hover:text-teal-300 text-slate-200 rounded-full whitespace-nowrap border border-slate-700 transition-colors"
              >
                🏖️ Stok Pari
              </button>
              <button
                onClick={() => handleSendBotMessage('bantuan')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-full whitespace-nowrap border border-slate-700 transition-colors"
              >
                ❓ Bantuan
              </button>
            </div>

            {/* WA Chat Body */}
            <div 
              ref={chatScrollRef}
              className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#0b141a] bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px]"
            >
              {chatMessages.map((msg) => {
                const isUser = msg.sender === 'USER';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-xs shadow-md space-y-1 ${
                        isUser
                          ? 'bg-[#005c4b] text-emerald-50 rounded-tr-none'
                          : 'bg-[#202c33] text-slate-200 rounded-tl-none border border-slate-800'
                      }`}
                    >
                      <div className="whitespace-pre-wrap leading-relaxed">
                        {/* Simple parser to render *bold* text in WhatsApp style */}
                        {msg.text.split('\n').map((line, lIdx) => (
                          <div key={lIdx} className="min-h-[1rem]">
                            {line.split(/(\*[^*]+\*|`[^`]+`)/g).map((part, pIdx) => {
                              if (part.startsWith('*') && part.endsWith('*')) {
                                return <strong key={pIdx} className="font-extrabold text-white">{part.slice(1, -1)}</strong>;
                              }
                              if (part.startsWith('`') && part.endsWith('`')) {
                                return <code key={pIdx} className="bg-black/30 px-1 py-0.5 rounded text-emerald-300 font-mono text-[11px]">{part.slice(1, -1)}</code>;
                              }
                              return <span key={pIdx}>{part}</span>;
                            })}
                          </div>
                        ))}
                      </div>
                      <div className={`text-[10px] text-right ${isUser ? 'text-emerald-200' : 'text-slate-400'} flex items-center justify-end gap-1`}>
                        <span>{msg.timestamp}</span>
                        {isUser && <span className="text-emerald-300 font-bold">✓✓</span>}
                      </div>
                    </div>
                  </div>
                );
              })}

              {isBotTyping && (
                <div className="flex justify-start">
                  <div className="bg-[#202c33] text-slate-400 rounded-2xl rounded-tl-none px-4 py-2.5 text-xs flex items-center gap-1.5 border border-slate-800">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce"></span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.2s]"></span>
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-bounce [animation-delay:0.4s]"></span>
                    <span className="text-[11px] ml-1 text-slate-300">Robot sedang mengecek saldo gudang...</span>
                  </div>
                </div>
              )}
            </div>

            {/* WA Input Footer */}
            <div className="bg-[#202c33] p-3 border-t border-slate-800">
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendBotMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ketik nama obat/barang, contoh: cek amoxicillin, cek stok..."
                  className="flex-1 bg-[#2a3942] text-white text-xs px-4 py-2.5 rounded-full placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || isBotTyping}
                  className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#008f6f] disabled:bg-slate-700 text-white flex items-center justify-center transition-colors flex-shrink-0 shadow-md"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: UPLOAD LOGO JAYA RAYA & LOGO KESEHATAN + KOP SURAT */}
      {activeTab === 'LOGO_CONFIG' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center font-bold">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Upload Logo Instansi & Kop Surat Resmi
                  </h2>
                  <p className="text-xs text-slate-500">
                    Upload Logo Jaya Raya (Pemprov DKI Jakarta) dan Logo Kesehatan (Bakti Husada / Puskesmas) untuk dokumen resmi BAST, SBBK, dan Kop Laporan
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetLogosToDefault}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold border border-slate-300 flex items-center gap-1.5 transition-colors self-start sm:self-auto cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                Kembalikan Logo Bawaan
              </button>
            </div>

            {/* Card Khusus: Logo Kop Surat Resmi dari Google Drive (Asset: 1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5) */}
            <div className="bg-gradient-to-r from-teal-900 via-teal-800 to-slate-900 rounded-2xl p-5 text-white shadow-md border border-teal-700/60 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center font-bold text-teal-300 border border-white/20">
                    <Cloud className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm sm:text-base font-extrabold text-white">
                        Logo Resmi dari Google Drive
                      </h3>
                      <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] rounded-full font-bold">
                        Tersambung
                      </span>
                    </div>
                    <p className="text-xs text-teal-200">
                      ID Asset: <strong className="font-mono bg-teal-950/70 px-1.5 py-0.5 rounded border border-teal-600/40">1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5</strong> (Logo Kesehatan & Logo Jaya Raya)
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleApplyDriveLogo(driveAssetInput)}
                  className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-md transition-all self-start sm:self-auto cursor-pointer active:scale-95"
                >
                  <Sparkles className="w-4 h-4 text-slate-950" />
                  Terapkan Logo dari Google Drive
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center bg-black/30 p-3 rounded-xl border border-white/10 text-xs">
                <div className="flex-1 flex items-center gap-2">
                  <span className="text-teal-300 font-bold whitespace-nowrap text-[11px]">ID File Asset Google Drive:</span>
                  <input
                    type="text"
                    value={driveAssetInput}
                    onChange={(e) => setDriveAssetInput(e.target.value)}
                    placeholder="1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5"
                    className="w-full bg-slate-950/80 border border-teal-500/40 rounded-lg px-3 py-1.5 text-xs text-teal-100 font-mono focus:outline-none focus:ring-1 focus:ring-teal-400"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`https://drive.google.com/file/d/${driveAssetInput || DEFAULT_DRIVE_ASSET_ID}/view`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Lihat di Google Drive
                  </a>
                </div>
              </div>
            </div>

            {/* Global Persistence Information Box */}
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-blue-900">
              <div className="flex items-start gap-3">
                <Globe className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Tips Tampil Global di Semua Browser:</span>
                  <p className="text-blue-700 mt-0.5">
                    Sematkan <strong>Link URL langsung</strong> (seperti Link Bawaan Global <code className="bg-blue-100 px-1 py-0.5 rounded font-mono text-[11px]">/images/logo_...svg</code> atau link gambar publik). Setelah mengatur, klik tombol <strong>"Simpan Logo Global & Sinkronkan ke Spreadsheet"</strong> agar link tersimpan di Google Spreadsheet (<code className="bg-blue-100 px-1 py-0.5 rounded font-mono text-[11px]">CONFIG_SISTEM</code>) dan otomatis tampil di semua browser, HP, PC, dan jendela Incognito tanpa login Google Drive.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSaveGlobalLogos}
                disabled={isSavingGlobalLogo}
                className="w-full sm:w-auto px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors whitespace-nowrap cursor-pointer flex-shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSavingGlobalLogo ? 'animate-spin' : ''}`} />
                {isSavingGlobalLogo ? 'Menyinkronkan...' : 'Simpan Logo Global'}
              </button>
            </div>

            {/* Two Logo Configuration Cards with Direct URL & Presets */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Card 1: Logo Jaya Raya (DKI Jakarta) */}
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-xs sm:text-sm text-slate-800 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-teal-700" />
                    1. Logo Jaya Raya (Prov. DKI Jakarta)
                  </div>
                  <span className="text-[10px] bg-teal-100 text-teal-800 px-2.5 py-0.5 rounded-full font-bold">
                    Kiri Kop Surat
                  </span>
                </div>

                {/* Preview Box & Status */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-20 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden flex-shrink-0 p-2 shadow-inner relative">
                      <img 
                        src={jayaRayaImgErr ? DEFAULT_LOGO_JAYA_RAYA : resolveLogoImageSrc(logoConfig.logoJayaRaya, 'JAYA_RAYA')} 
                        alt="Logo Jaya Raya" 
                        className="w-full h-full object-contain"
                        referrerPolicy="no-referrer"
                        onError={() => setJayaRayaImgErr(true)}
                        onLoad={() => setJayaRayaImgErr(false)}
                      />
                    </div>

                    <div className="flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-700">Status Gambar:</span>
                        {jayaRayaImgErr ? (
                          <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md font-semibold">
                            ⚠️ Gagal muat, pakai cadangan resmi
                          </span>
                        ) : logoConfig.logoJayaRaya === EMBEDDED_LINK_LOGO_JAYA_RAYA || !logoConfig.logoJayaRaya ? (
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                            <Check className="w-3 h-3" /> Link Bawaan Global (Aktif)
                          </span>
                        ) : (logoConfig.logoJayaRaya.includes('drive.google.com') || logoConfig.logoJayaRaya.includes('1sx65Ff')) ? (
                          <span className="text-[10px] bg-teal-100 text-teal-800 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                            <Check className="w-3 h-3 text-teal-600" /> 📁 Link Google Drive Permanen (Aktif)
                          </span>
                        ) : logoConfig.logoJayaRaya.startsWith('data:') ? (
                          <span className="text-[10px] bg-purple-100 text-purple-800 px-2 py-0.5 rounded-md font-semibold">
                            💾 File Upload Gambar
                          </span>
                        ) : (
                          <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-md font-semibold">
                            🌐 Custom Link URL
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2 break-all font-mono">
                        {logoConfig.logoJayaRaya || EMBEDDED_LINK_LOGO_JAYA_RAYA}
                      </p>
                    </div>
                  </div>

                  {/* Direct Link Input */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <label className="block text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-teal-700" />
                      Sematkan Link Gambar Langsung (URL Global):
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={logoConfig.logoJayaRaya}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          setLogoConfig(prev => ({ ...prev, logoJayaRaya: val }));
                          setJayaRayaImgErr(false);
                        }}
                        placeholder={EMBEDDED_LINK_LOGO_JAYA_RAYA}
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-700"
                      />
                      {logoConfig.logoJayaRaya && (
                        <button
                          type="button"
                          onClick={() => {
                            const updated = { ...logoConfig, logoJayaRaya: '' };
                            setLogoConfig(updated);
                            storageService.saveLogoConfig(updated);
                            onRefreshAll();
                          }}
                          title="Kosongkan link"
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Preset & Upload Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSetPresetLogo('JAYA_RAYA', 'EMBEDDED')}
                      className="px-2.5 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-teal-700" />
                      Sematkan Link Bawaan
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetPresetLogo('JAYA_RAYA', 'DRIVE')}
                      className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Cloud className="w-3 h-3 text-emerald-700" />
                      Link Drive Asset
                    </button>

                    <input 
                      type="file" 
                      ref={jayaRayaFileRef}
                      accept="image/*"
                      onChange={(e) => handleFileUpload(e, 'JAYA_RAYA')}
                      className="hidden" 
                    />

                    <button
                      type="button"
                      disabled={isUploadingLogo === 'JAYA_RAYA'}
                      onClick={() => jayaRayaFileRef.current?.click()}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Upload className={`w-3 h-3 ${isUploadingLogo === 'JAYA_RAYA' ? 'animate-bounce' : ''}`} />
                      {isUploadingLogo === 'JAYA_RAYA' ? 'Mengunggah...' : 'Upload File'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Card 2: Logo Kesehatan (Bakti Husada / Puskesmas) */}
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-xs sm:text-sm text-slate-800 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-emerald-700" />
                    2. Logo Kesehatan / Puskesmas
                  </div>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full font-bold">
                    Kanan Kop Surat
                  </span>
                </div>

                {/* Preview Box & Status */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-20 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden flex-shrink-0 p-2 shadow-inner relative">
                      <img 
                        src={kesehatanImgErr ? DEFAULT_LOGO_KESEHATAN : resolveLogoImageSrc(logoConfig.logoKesehatan, 'KESEHATAN')} 
                        alt="Logo Kesehatan" 
                        className="w-full h-full object-contain"
                        referrerPolicy="no-referrer"
                        onError={() => setKesehatanImgErr(true)}
                        onLoad={() => setKesehatanImgErr(false)}
                      />
                    </div>

                    <div className="flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-700">Status Gambar:</span>
                        {kesehatanImgErr ? (
                          <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md font-semibold">
                            ⚠️ Gagal muat, pakai cadangan resmi
                          </span>
                        ) : logoConfig.logoKesehatan === EMBEDDED_LINK_LOGO_KESEHATAN || !logoConfig.logoKesehatan ? (
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                            <Check className="w-3 h-3" /> Link Bawaan Global (Aktif)
                          </span>
                        ) : (logoConfig.logoKesehatan.includes('drive.google.com') || logoConfig.logoKesehatan.includes('1sx65Ff')) ? (
                          <span className="text-[10px] bg-teal-100 text-teal-800 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                            <Check className="w-3 h-3 text-teal-600" /> 📁 Link Google Drive Permanen (Aktif)
                          </span>
                        ) : logoConfig.logoKesehatan.startsWith('data:') ? (
                          <span className="text-[10px] bg-purple-100 text-purple-800 px-2 py-0.5 rounded-md font-semibold">
                            💾 File Upload Gambar
                          </span>
                        ) : (
                          <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-md font-semibold">
                            🌐 Custom Link URL
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2 break-all font-mono">
                        {logoConfig.logoKesehatan || EMBEDDED_LINK_LOGO_KESEHATAN}
                      </p>
                    </div>
                  </div>

                  {/* Direct Link Input */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <label className="block text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-emerald-700" />
                      Sematkan Link Gambar Langsung (URL Global):
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={logoConfig.logoKesehatan}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          setLogoConfig(prev => ({ ...prev, logoKesehatan: val }));
                          setKesehatanImgErr(false);
                        }}
                        placeholder={EMBEDDED_LINK_LOGO_KESEHATAN}
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-700"
                      />
                      {logoConfig.logoKesehatan && (
                        <button
                          type="button"
                          onClick={() => {
                            const updated = { ...logoConfig, logoKesehatan: '' };
                            setLogoConfig(updated);
                            storageService.saveLogoConfig(updated);
                            onRefreshAll();
                          }}
                          title="Kosongkan link"
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Preset & Upload Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSetPresetLogo('KESEHATAN', 'EMBEDDED')}
                      className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-emerald-700" />
                      Sematkan Link Bawaan
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetPresetLogo('KESEHATAN', 'DRIVE')}
                      className="px-2.5 py-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Cloud className="w-3 h-3 text-teal-700" />
                      Link Drive Asset
                    </button>

                    <input 
                      type="file" 
                      ref={kesehatanFileRef}
                      accept="image/*"
                      onChange={(e) => handleFileUpload(e, 'KESEHATAN')}
                      className="hidden" 
                    />

                    <button
                      type="button"
                      disabled={isUploadingLogo === 'KESEHATAN'}
                      onClick={() => kesehatanFileRef.current?.click()}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Upload className={`w-3 h-3 ${isUploadingLogo === 'KESEHATAN' ? 'animate-bounce' : ''}`} />
                      {isUploadingLogo === 'KESEHATAN' ? 'Mengunggah...' : 'Upload File'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Prominent Global Save Button */}
            <div className="bg-gradient-to-r from-teal-50 via-emerald-50 to-slate-50 border border-teal-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-700" />
                  Simpan Pengaturan Logo ke Spreadsheet (Global)
                </h4>
                <p className="text-xs text-slate-600">
                  Klik tombol di samping untuk menyimpan tautan logo secara permanen ke Google Spreadsheet sehingga semua browser lain otomatis menampilkan logo yang sama.
                </p>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleSaveGlobalLogos}
                  disabled={isSavingGlobalLogo}
                  className="flex-1 sm:flex-none px-5 py-2.5 bg-teal-800 hover:bg-teal-900 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer active:scale-95"
                >
                  <RefreshCw className={`w-4 h-4 ${isSavingGlobalLogo ? 'animate-spin' : ''}`} />
                  {isSavingGlobalLogo ? 'Menyinkronkan ke Spreadsheet...' : 'Simpan Logo Global & Sinkronkan'}
                </button>
              </div>
            </div>

            {/* Kop Surat Text Form */}
            <form onSubmit={handleSaveLogoTexts} className="space-y-4 pt-4 border-t border-slate-200">
              <div className="text-xs sm:text-sm font-bold text-slate-800">
                Informasi & Identitas Teks Kop Surat Dokumen Resmi:
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Pemerintah Provinsi
                  </label>
                  <input
                    type="text"
                    value={logoConfig.namaPemprov}
                    onChange={(e) => setLogoConfig(prev => ({ ...prev, namaPemprov: e.target.value }))}
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-teal-700 focus:outline-none uppercase font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Dinas / Suku Dinas Kesehatan
                  </label>
                  <input
                    type="text"
                    value={logoConfig.namaDinas}
                    onChange={(e) => setLogoConfig(prev => ({ ...prev, namaDinas: e.target.value }))}
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-teal-700 focus:outline-none uppercase font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Satuan Kerja / Puskesmas
                </label>
                <input
                  type="text"
                  value={logoConfig.namaPuskesmas}
                  onChange={(e) => setLogoConfig(prev => ({ ...prev, namaPuskesmas: e.target.value }))}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-teal-700 focus:outline-none uppercase font-bold text-teal-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Alamat Lengkap Kantor / Pos Pulau
                  </label>
                  <input
                    type="text"
                    value={logoConfig.alamatPuskesmas}
                    onChange={(e) => setLogoConfig(prev => ({ ...prev, alamatPuskesmas: e.target.value }))}
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-teal-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Kontak, Telepon, Email, & Website
                  </label>
                  <input
                    type="text"
                    value={logoConfig.kontakPuskesmas}
                    onChange={(e) => setLogoConfig(prev => ({ ...prev, kontakPuskesmas: e.target.value }))}
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="px-4 py-2.5 bg-teal-800 hover:bg-teal-900 text-white rounded-xl text-xs font-bold transition-colors shadow-xs"
              >
                Simpan Perubahan Teks Kop Surat
              </button>
            </form>

            {/* Live Preview Section */}
            <div className="space-y-3 pt-6 border-t border-slate-200">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Eye className="w-4 h-4 text-teal-700" />
                Live Preview Kop Surat Resmi (Tampilan BAST & SBBK):
              </div>
              <div className="bg-white p-6 rounded-2xl border-2 border-dashed border-slate-300 shadow-xs">
                <KopSurat />
                <div className="text-center text-slate-400 text-xs py-2 italic">
                  [Bagian isi dokumen Berita Acara Serah Terima / Surat Bukti Barang Keluar akan tercetak di bawah kop ini]
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: GOOGLE APPS SCRIPT & SPREADSHEET CONFIG (SESUAI GAMBAR RESMI) */}
      {activeTab === 'GAS_CONFIG' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-6">
            
            {/* Header: Konfigurasi Spreadsheet & Google Drive */}
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-800 flex items-center justify-center font-bold">
                <Layers className="w-5 h-5 text-teal-700" />
              </div>
              <h2 className="text-base font-extrabold text-slate-800">
                Konfigurasi Spreadsheet &amp; Google Drive
              </h2>
            </div>

            <div className="space-y-5">
              {/* Field 1: URL Web App Google Apps Script */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  URL Web App Google Apps Script (Akhiran /exec) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="url"
                  value={gasConfig.webAppUrl}
                  onChange={(e) => setGasConfig({ ...gasConfig, webAppUrl: e.target.value })}
                  placeholder="https://script.google.com/macros/s/AKfycbzaDgad9O3nMyEjlydjwvgmeL9oPNKZh-.../exec"
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-teal-700 focus:outline-none transition-all shadow-2xs"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Didapatkan setelah menerapkan skrip sebagai Web App dengan akses &quot;Anyone&quot;.
                </p>
              </div>

              {/* Field 2: ID Google Spreadsheet (Opsional) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  ID Google Spreadsheet (Opsional)
                </label>
                <input
                  type="text"
                  value={gasConfig.spreadsheetId || ''}
                  onChange={(e) => setGasConfig({ ...gasConfig, spreadsheetId: e.target.value })}
                  placeholder="1BxiMVs0XRA5nFMdKvBdBZ_jgnUUqptlbs74OgvE2upms"
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-teal-700 focus:outline-none transition-all shadow-2xs"
                />
              </div>

              {/* Field 3: ID Folder Google Drive */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    ID Folder Google Drive untuk Penyimpanan Foto <span className="text-rose-500">*</span>
                  </label>
                  <a
                    href={`https://drive.google.com/drive/folders/${gasConfig.driveFolderId || '1xsrknKxLZVC-YryvoTCbavbUKEn4EwLk'}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 underline underline-offset-2"
                  >
                    Buka Folder Drive <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                <input
                  type="text"
                  value={gasConfig.driveFolderId || ''}
                  onChange={(e) => setGasConfig({ ...gasConfig, driveFolderId: e.target.value })}
                  placeholder="1xsrknKxLZVC-YryvoTCbavbUKEn4EwLk"
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-teal-700 focus:outline-none transition-all shadow-2xs"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Folder Google Drive ini digunakan untuk menyimpan aset logo kop surat resmi SI JAJUL yang tampil di semua browser.
                </p>
              </div>

              {/* SUB-CARD: Logo Kop Surat Resmi Dokumen (DKI Jakarta & Kemenkes) */}
              <div className="rounded-2xl border border-teal-200/90 bg-teal-50/20 p-4 sm:p-5 space-y-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-teal-700" />
                    <h3 className="text-sm font-extrabold text-slate-800">
                      Logo Kop Surat Resmi Dokumen (DKI Jakarta &amp; Kemenkes)
                    </h3>
                  </div>
                  <div className="mt-1.5">
                    <span className="inline-block px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-[11px] font-bold">
                      Tersimpan Global &amp; Tampil di Semua Cetak PDF
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    Kedua logo ini otomatis dicetak pada Kop Surat BAST, SBBK, Kartu Stok, dan seluruh laporan resmi SI JAJUL. Anda dapat memasukkan link URL langsung atau link Google Drive asset.
                  </p>
                </div>

                {/* 2 Kolom Kiri & Kanan */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  {/* Kolom 1: Jaya Raya */}
                  <div className="bg-white rounded-xl border border-teal-200 p-3.5 space-y-3 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        1. Logo Jaya Raya DKI Jakarta (Kiri Kop)
                      </span>
                      <button
                        type="button"
                        onClick={handleResetJayaRaya}
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 underline underline-offset-1 cursor-pointer"
                      >
                        Reset Default Resmi
                      </button>
                    </div>

                    <input
                      type="text"
                      value={logoConfig.logoJayaRaya}
                      onChange={(e) => handleLogoUrlChange('JAYA_RAYA', e.target.value)}
                      placeholder="https://drive.google.com/drive/u/0/folders/1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5"
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2 font-mono text-slate-700 focus:bg-white focus:ring-1 focus:ring-teal-700 focus:outline-none"
                    />

                    <div className="flex items-center gap-3 p-2 bg-slate-50/80 rounded-lg border border-slate-200/80">
                      <div className="w-12 h-12 bg-white rounded-lg border border-slate-200 flex items-center justify-center p-1 flex-shrink-0">
                        <img
                          src={jayaRayaPreviewSrc}
                          alt="Logo DKI Jakarta"
                          className="w-10 h-10 object-contain"
                          onError={() => setJayaRayaImgErr(true)}
                        />
                      </div>
                      <div className="text-xs text-slate-600">
                        <div className="font-bold text-slate-800">Pratinjau Logo DKI Jakarta</div>
                        <div className="text-[11px] text-slate-500">Tampil pada sisi kiri kop surat resmi Puskesmas.</div>
                      </div>
                    </div>
                  </div>

                  {/* Kolom 2: Kemenkes */}
                  <div className="bg-white rounded-xl border border-teal-200 p-3.5 space-y-3 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        2. Logo Kesehatan / Kemenkes RI (Kanan Kop)
                      </span>
                      <button
                        type="button"
                        onClick={handleResetKesehatan}
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 underline underline-offset-1 cursor-pointer"
                      >
                        Reset Default Resmi
                      </button>
                    </div>

                    <input
                      type="text"
                      value={logoConfig.logoKesehatan}
                      onChange={(e) => handleLogoUrlChange('KESEHATAN', e.target.value)}
                      placeholder="1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5"
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2 font-mono text-slate-700 focus:bg-white focus:ring-1 focus:ring-teal-700 focus:outline-none"
                    />

                    <div className="flex items-center gap-3 p-2 bg-slate-50/80 rounded-lg border border-slate-200/80">
                      <div className="w-12 h-12 bg-white rounded-lg border border-slate-200 flex items-center justify-center p-1 flex-shrink-0">
                        <img
                          src={kesehatanPreviewSrc}
                          alt="Logo Kemenkes RI"
                          className="w-10 h-10 object-contain"
                          onError={() => setKesehatanImgErr(true)}
                        />
                      </div>
                      <div className="text-xs text-slate-600">
                        <div className="font-bold text-slate-800">Pratinjau Logo Kemenkes RI</div>
                        <div className="text-[11px] text-slate-500">Tampil pada sisi kanan kop surat resmi Puskesmas.</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* SIMULASI TAMPILAN KOP SURAT CETAK (A4 PDF) */}
                <div className="pt-2">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                    SIMULASI TAMPILAN KOP SURAT CETAK (A4 PDF):
                  </div>
                  <div className="bg-white rounded-xl border border-slate-300 p-4 shadow-2xs">
                    <div className="flex items-center justify-between gap-4">
                      <div className="w-14 h-14 flex-shrink-0 flex items-center justify-center">
                        <img
                          src={jayaRayaPreviewSrc}
                          alt="DKI Jakarta"
                          className="w-14 h-14 object-contain"
                        />
                      </div>

                      <div className="text-center flex-1">
                        <div className="text-xs font-black text-slate-900 uppercase">
                          PEMERINTAH PROVINSI DAERAH KHUSUS IBUKOTA JAKARTA
                        </div>
                        <div className="text-xs font-extrabold text-slate-800 uppercase">
                          DINAS KESEHATAN KABUPATEN ADMINISTRASI KEPULAUAN SERIBU
                        </div>
                        <div className="text-sm font-black text-slate-900 uppercase">
                          PUSKESMAS KEPULAUAN SERIBU SELATAN
                        </div>
                        <div className="text-[10px] text-slate-600 mt-0.5">
                          Jl. Dermaga Pelabuhan Utama No. 4, Pulau Tidung - Telp: (021) 645-8901
                        </div>
                      </div>

                      <div className="w-14 h-14 flex-shrink-0 flex items-center justify-center">
                        <img
                          src={kesehatanPreviewSrc}
                          alt="Bakti Husada"
                          className="w-14 h-14 object-contain"
                        />
                      </div>
                    </div>
                    <div className="h-[2px] bg-slate-900 mt-3"></div>
                  </div>
                </div>
              </div>

              {/* ACTION BUTTONS (ROW OF 3 BUTTONS) */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleSaveGlobalConfig}
                  disabled={testing}
                  className="px-5 py-2.5 bg-teal-900 hover:bg-teal-950 text-white rounded-xl text-xs font-bold transition-colors shadow-sm flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Simpan Konfigurasi Global</span>
                </button>

                <button
                  type="button"
                  onClick={handleTestGasConnection}
                  disabled={testing || !gasConfig.webAppUrl}
                  className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition-colors border border-slate-300 shadow-2xs flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                  <span>Uji Koneksi GAS</span>
                </button>

                <button
                  type="button"
                  onClick={handleTestDriveUpload}
                  disabled={testing}
                  className="px-4 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-xl text-xs font-bold transition-colors border border-blue-200 shadow-2xs flex items-center gap-2 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Uji Upload Drive</span>
                </button>
              </div>

              {/* CARD: 1-KLIK Setup Database Otomatis di Google Sheets */}
              <div className="rounded-2xl border border-teal-200/90 bg-teal-50/20 p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 bg-teal-900 text-white rounded-md text-[10px] font-black tracking-wide">
                    1-KLIK
                  </span>
                  <h3 className="text-sm font-extrabold text-slate-800">
                    Setup Database Otomatis di Google Sheets
                  </h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Inisialisasi seluruh 16 sheet database SI JAJUL (<code className="font-mono text-[11px]">MASTER_GUDANG, MASTER_KATEGORI, MASTER_BARANG, STOK_GUDANG, PENGGUNA_SISTEM, PERMINTAAN_BARANG, DROPPING_BARANG, TRANSAKSI_STOK, DOKUMEN_BAST, DOKUMEN_SBBK, MUTASI_BARANG, STOK_OPNAME, USULAN_BARANG, LOG_AKTIVITAS, NOTIFIKASI, CONFIG_SISTEM</code>) lengkap dengan judul kolom otomatis.
                </p>
                <button
                  type="button"
                  onClick={handleSetupDatabaseNow}
                  disabled={testing || !gasConfig.webAppUrl}
                  className="w-full py-2.5 px-4 bg-teal-900 hover:bg-teal-950 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Setup Database Google Sheets Sekarang</span>
                </button>
              </div>

              {/* STATUS INDICATORS */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs py-2 px-1 text-slate-700">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span className="font-semibold">Auto-Refresh &amp; Sinkronisasi Latar Belakang:</span>
                  </div>
                  <span className="px-3 py-1 bg-emerald-100 text-emerald-800 font-bold rounded-full text-xs">
                    Aktif (Setiap 1 Detik)
                  </span>
                </div>

                <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <span className="font-extrabold text-emerald-950">
                      Konfigurasi Tersimpan Global di Semua Browser
                    </span>
                    <p className="text-emerald-800 mt-0.5">
                      URL Web App GAS, ID Spreadsheet, ID Folder Drive, serta Logo Kop Surat disimpan sekali dan langsung digunakan di semua perangkat &amp; browser.
                    </p>
                  </div>
                </div>
              </div>

              {/* Quick Sync & Pull Buttons */}
              <div className="flex flex-wrap gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handlePullRealDataFromSheets}
                  disabled={testing || !gasConfig.webAppUrl}
                  className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
                  title="Tarik data real dari Google Spreadsheet dan perbarui master barang serta stok"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tarik Data Real dari Spreadsheet (Pull Real Data)</span>
                </button>

                <button
                  type="button"
                  onClick={handleSyncAllNow}
                  disabled={testing || !gasConfig.webAppUrl}
                  className="px-4 py-2.5 bg-teal-50 hover:bg-teal-100 text-teal-800 rounded-xl text-xs font-bold transition-colors border border-teal-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Kirim Data Lokal ke Spreadsheet (Push)</span>
                </button>

                <button
                  type="button"
                  onClick={handleClearDummyData}
                  className="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl text-xs font-bold transition-colors border border-amber-300 flex items-center gap-1.5 cursor-pointer"
                  title="Bersihkan transaksi dummy/contoh agar data murni dari Spreadsheet"
                >
                  <Trash2 className="w-3.5 h-3.5 text-amber-700" />
                  <span>Bersihkan Seluruh Data Dummy</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadGlobalConfig}
                  disabled={!gasConfig.webAppUrl}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 rounded-xl text-xs font-bold transition-colors border border-slate-300 flex items-center gap-1.5 cursor-pointer"
                  title="Unduh global-config.json untuk diunggah ke hosting statis (Hostinger/GitHub Pages)"
                >
                  <Download className="w-3.5 h-3.5 text-slate-700" />
                  <span>Unduh global-config.json</span>
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SCRIPT CODE */}
      {activeTab === 'SCRIPT_CODE' && (
        <div className="space-y-6">
          {/* Header & Actions */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Kode Backend Google Apps Script (Code.gs) & Setup Database
                  </h2>
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-extrabold rounded-full">
                    v3.3 Auto-Setup, Login &amp; Cache
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Skrip otomatis v3.3 untuk membuat 16 sheet database Google Spreadsheet, login aman &amp; pengaturan password massal, cache baca cepat, API sinkronisasi dua arah, serta unggah logo Google Drive.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCodeGs}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-300 shadow-2xs"
                  title="Unduh file Code.gs"
                >
                  <Download className="w-4 h-4 text-slate-600" />
                  Unduh Code.gs
                </button>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(googleAppsScriptCode);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  }}
                  className="px-4 py-2 bg-teal-800 hover:bg-teal-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedCode ? 'Tersalin ke Clipboard!' : 'Salin Seluruh Kode'}
                </button>

                {gasConfig.webAppUrl && (
                  <button
                    type="button"
                    onClick={handleTriggerRemoteSetup}
                    disabled={testing}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                    title="Jalankan setupDatabase jarak jauh via Web App"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    {testing ? 'Memproses...' : 'Inisialisasi Database via API'}
                  </button>
                )}
              </div>
            </div>

            {/* Quick Steps Banner */}
            <div className="bg-emerald-50/70 rounded-xl border border-emerald-200 p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="flex gap-2.5">
                <div className="w-6 h-6 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                  1
                </div>
                <div>
                  <div className="font-bold text-emerald-950">Buka Spreadsheet & Apps Script</div>
                  <div className="text-emerald-800 text-[11px] mt-0.5">
                    Buat Google Spreadsheet baru, lalu klik <strong>Ekstensi &gt; Apps Script</strong>.
                  </div>
                </div>
              </div>

              <div className="flex gap-2.5">
                <div className="w-6 h-6 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                  2
                </div>
                <div>
                  <div className="font-bold text-emerald-950">Tempel & Jalankan setupDatabase</div>
                  <div className="text-emerald-800 text-[11px] mt-0.5">
                    Paste kode di bawah ke <code className="font-mono bg-white/70 px-1 py-0.2 rounded">Code.gs</code>, pilih fungsi <strong className="font-mono">setupDatabase</strong> lalu klik <strong>Run ▶️</strong>.
                  </div>
                </div>
              </div>

              <div className="flex gap-2.5">
                <div className="w-6 h-6 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                  3
                </div>
                <div>
                  <div className="font-bold text-emerald-950">Deploy Web App (Akses Anyone)</div>
                  <div className="text-emerald-800 text-[11px] mt-0.5">
                    Klik <strong>Deploy &gt; New Deployment &gt; Web App</strong>, pilih akses <strong>Anyone</strong>, lalu salin URL ke SI-GUDANG.
                  </div>
                </div>
              </div>
            </div>

            {/* 12 Tables Architecture Preview */}
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-teal-700" />
                  12 Tabel Sheet yang Otomatis Dibuat oleh Fungsi <code className="text-teal-900 bg-teal-100 px-1 py-0.5 rounded">setupDatabase()</code>:
                </span>
                <span className="text-[11px] text-slate-500 font-normal">Format Resmi Puskesmas KSS</span>
              </div>
              
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-[11px]">
                {[
                  { name: 'MASTER_BARANG', desc: 'Daftar obat, BHP, alkes, ATK' },
                  { name: 'GUDANG_PULAU', desc: '5 Gudang pulau KSS' },
                  { name: 'STOK_GUDANG', desc: 'Saldo & status kritis tiap pulau' },
                  { name: 'PERMINTAAN_BARANG', desc: 'Surat permintaan logistik' },
                  { name: 'DROPPING_LOGISTIK', desc: 'Distribusi kapal & ekspedisi' },
                  { name: 'TRANSAKSI_MUTASI', desc: 'Riwayat mutasi keluar/masuk' },
                  { name: 'DOKUMEN_BAST', desc: 'Berita acara serah terima' },
                  { name: 'DOKUMEN_SBBK', desc: 'Surat bukti barang keluar' },
                  { name: 'STOCK_OPNAME', desc: 'Hasil fisik opname berkala' },
                  { name: 'PENGGUNA_SISTEM', desc: 'Akun nakes & petugas pulau' },
                  { name: 'LOG_AKTIVITAS', desc: 'Audit trail log sistem' },
                  { name: 'CONFIG_SISTEM', desc: 'Kunci & variabel aplikasi' },
                ].map((t, idx) => (
                  <div key={idx} className="bg-white p-2 rounded-lg border border-slate-200">
                    <div className="font-bold text-teal-900 truncate font-mono text-[10px]">{t.name}</div>
                    <div className="text-slate-500 text-[10px] truncate">{t.desc}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Code Box */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono text-slate-700 font-bold">📄 Code.gs (Google Apps Script)</span>
                <span>Ukuran: ~{Math.round(googleAppsScriptCode.length / 1024)} KB</span>
              </div>
              <pre className="bg-slate-950 text-slate-200 p-4 rounded-xl text-xs font-mono overflow-x-auto max-h-[520px] border border-slate-800 leading-relaxed scrollbar-thin scrollbar-thumb-slate-800">
                {googleAppsScriptCode}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* TAB: DEPLOY HOSTINGER & GITHUB (FIX LAYAR BLANK & AUTO-DEPLOY) */}
      {activeTab === 'HOSTINGER_DEPLOY' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                  <Rocket className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Otomatisasi Deployment GitHub ke Hostinger
                  </h2>
                  <p className="text-xs text-slate-500">
                    Solusi tuntas masalah tampilan blank ("ngeblenk") &amp; panduan deploy otomatis langsung tampil saat web diakses.
                  </p>
                </div>
              </div>

              <div className="px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1.5 self-start sm:self-auto">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Fix Blank Screen &amp; .htaccess Siap</span>
              </div>
            </div>

            {/* Diagnostic Alert Box */}
            <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 font-extrabold text-blue-950 text-sm">
                <AlertCircle className="w-4 h-4 text-blue-700" />
                <span>Penyebab Sebelumnya Belum Terupdate di GitHub &amp; Hostinger:</span>
              </div>
              <p className="text-xs text-blue-900 leading-relaxed">
                Hosting standar Hostinger (Apache / LiteSpeed) tidak memiliki runtime Node.js untuk menjalankan <code className="bg-blue-100 px-1 py-0.5 rounded font-mono text-[11px]">npm run build</code> secara langsung di server. Ketika repositori di-push dari AI Studio atau GitHub tanpa folder <code className="bg-blue-100 px-1 py-0.5 rounded font-mono text-[11px]">dist/</code> dan <code className="bg-blue-100 px-1 py-0.5 rounded font-mono text-[11px]">assets/</code> yang baru dikompilasi, Hostinger tetap menyajikan file cache lama.
              </p>
              <div className="bg-white/90 p-3.5 rounded-xl border border-blue-200 text-xs text-blue-950 space-y-1.5 font-medium">
                <div>✅ <strong>Build Produksi Terkompilasi:</strong> Seluruh file bundel di <code className="bg-blue-50 px-1 py-0.5 rounded font-mono text-[11px]">dist/</code>, <code className="bg-blue-50 px-1 py-0.5 rounded font-mono text-[11px]">assets/</code>, dan <code className="bg-blue-50 px-1 py-0.5 rounded font-mono text-[11px]">images/</code> telah selesai dikompilasi dan siap di-push ke GitHub.</div>
                <div>✅ <strong>Package-Lock &amp; Actions Diperbaiki:</strong> File <code className="bg-blue-50 px-1 py-0.5 rounded font-mono text-[11px]">package-lock.json</code> telah dibuat dan workflow GitHub Actions kini memiliki izin otomatis meng-commit bundle build terbaru ke GitHub (<code className="bg-blue-50 px-1 py-0.5 rounded font-mono text-[11px]">chore(deploy): auto-sync production build</code>).</div>
                <div>✅ <strong>Cara Update di Hostinger:</strong> Buka <strong>hPanel Hostinger &gt; Git</strong> &gt; klik tombol <strong>Deploy</strong>, lalu tekan tombol <strong>Flush Cache LiteSpeed</strong> di Dashboard Hostinger agar perubahan langsung tampil.</div>
              </div>
            </div>

            {/* Three Methods Section */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Method 1: GitHub Actions Auto Deploy */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 bg-blue-600 text-white text-[11px] font-extrabold rounded-full">
                      METODE 1 (FTP ACTIONS)
                    </span>
                    <span className="text-[11px] text-slate-500 font-bold">Auto-Deploy</span>
                  </div>

                  <h3 className="text-sm font-extrabold text-slate-900">
                    Deploy Otomatis via GitHub Actions &amp; FTP
                  </h3>

                  <ol className="text-xs text-slate-600 space-y-2.5 list-decimal pl-4 leading-relaxed">
                    <li>
                      Buka <strong>hPanel Hostinger</strong> &gt; menu <strong>Akun FTP (FTP Accounts)</strong>. Catat <em>Host</em>, <em>Username</em>, dan <em>Password</em>.
                    </li>
                    <li>
                      Buka repositori Anda di <strong>GitHub</strong> &gt; klik <strong>Settings</strong> &gt; <strong>Secrets and variables</strong> &gt; <strong>Actions</strong>.
                    </li>
                    <li>
                      Klik <strong>New repository secret</strong> dan buat 3 variabel ini:
                      <div className="mt-1.5 bg-slate-900 text-slate-200 p-2.5 rounded-lg font-mono text-[10px] space-y-1">
                        <div><strong className="text-amber-400">HOSTINGER_FTP_HOST</strong>: ftp.domainanda.com</div>
                        <div><strong className="text-amber-400">HOSTINGER_FTP_USER</strong>: u123456789</div>
                        <div><strong className="text-amber-400">HOSTINGER_FTP_PASSWORD</strong>: PasswordFTPAnda</div>
                      </div>
                    </li>
                    <li>
                      <strong>Selesai!</strong> Setiap kali Anda push commit ke GitHub, GitHub Actions otomatis mengompilasi dan mengunggah ke Hostinger.
                    </li>
                  </ol>
                </div>

                <div className="pt-3 border-t border-slate-200">
                  <div className="text-[11px] text-slate-500">
                    File: <code className="bg-slate-200 px-1 py-0.5 rounded font-mono text-slate-800">.github/workflows/deploy.yml</code>
                  </div>
                </div>
              </div>

              {/* Method 2: Hostinger Git Deployment (hPanel) */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 bg-purple-600 text-white text-[11px] font-extrabold rounded-full">
                      METODE 2 (HPANEL GIT)
                    </span>
                    <span className="text-[11px] text-slate-500 font-bold">Hostinger Git</span>
                  </div>

                  <h3 className="text-sm font-extrabold text-slate-900">
                    Deploy Langsung dari Menu Git hPanel
                  </h3>

                  <ol className="text-xs text-slate-600 space-y-2.5 list-decimal pl-4 leading-relaxed">
                    <li>
                      Pastikan Anda menjalankan <code className="bg-slate-200 px-1 py-0.5 rounded font-mono text-slate-800">npm run build</code> sebelum push agar folder <code>dist/</code> dan <code>assets/</code> tersinkron.
                    </li>
                    <li>
                      Buka <strong>hPanel Hostinger</strong> &gt; menu <strong>Tingkat Lanjut (Advanced)</strong> &gt; <strong>Git</strong>.
                    </li>
                    <li>
                      Masukkan URL Repositori GitHub Anda dan pilih branch <strong>main</strong>. Set Install Directory ke <strong>public_html</strong>.
                    </li>
                    <li>
                      Klik <strong>Buat (Create)</strong> / <strong>Deploy</strong>. Hostinger akan menarik seluruh file.
                    </li>
                    <li>
                      <strong>Anti-Blank Aktif:</strong> File <code>index.php</code> &amp; <code>.htaccess</code> otomatis mengarahkan pengunjung ke bundel aplikasi yang sudah dikompilasi!
                    </li>
                  </ol>
                </div>

                <div className="pt-3 border-t border-slate-200">
                  <div className="text-[11px] text-slate-500">
                    💡 Didukung penuh oleh <code className="bg-slate-200 px-1 py-0.5 rounded font-mono text-slate-800">index.php</code> Hostinger Bridge.
                  </div>
                </div>
              </div>

              {/* Method 3: Manual Upload Build dist */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 bg-emerald-700 text-white text-[11px] font-extrabold rounded-full">
                      METODE 3 (INSTAN)
                    </span>
                    <span className="text-[11px] text-slate-500 font-bold">File Manager</span>
                  </div>

                  <h3 className="text-sm font-extrabold text-slate-900">
                    Upload Hasil Build Folder "dist/" ke Hostinger
                  </h3>

                  <ol className="text-xs text-slate-600 space-y-2.5 list-decimal pl-4 leading-relaxed">
                    <li>
                      Jalankan perintah build di terminal proyek Anda:
                      <div className="mt-1 bg-slate-900 text-emerald-400 p-2 rounded-lg font-mono text-[11px]">
                        npm run build
                      </div>
                    </li>
                    <li>
                      Buka folder <strong>dist/</strong> yang dihasilkan.
                    </li>
                    <li>
                      Buka <strong>File Manager</strong> di hPanel Hostinger &gt; masuk ke folder <strong>public_html/</strong>.
                    </li>
                    <li>
                      Unggah seluruh isi file di dalam <code>dist/</code> (yaitu <code>index.html</code>, <code>index.php</code>, <code>assets/</code>, dan <code>.htaccess</code>) langsung ke dalam <code>public_html/</code>.
                    </li>
                    <li>
                      Buka domain Anda. Aplikasi SI JAJUL langsung tampil sempurna!
                    </li>
                  </ol>
                </div>

                <div className="pt-3 border-t border-slate-200">
                  <div className="text-[11px] text-slate-500">
                    💡 Tips: Unggah <strong>isi yang ada di dalam dist</strong>, bukan foldernya sendiri.
                  </div>
                </div>
              </div>
            </div>

            {/* Apache .htaccess Preview */}
            <div className="bg-slate-900 text-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold">
                  <Server className="w-4 h-4" />
                  <span>Konfigurasi Rewrite Rule (.htaccess) untuk Server Hostinger:</span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono">.htaccess</span>
              </div>
              <pre className="bg-slate-950 p-3.5 rounded-xl font-mono text-[11px] text-slate-300 overflow-x-auto leading-relaxed border border-slate-800">
{`<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  DirectoryIndex index.php dist/index.html index.html
  RewriteCond %{DOCUMENT_ROOT}/index.php -f [OR]
  RewriteCond index.php -f
  RewriteRule ^index\\.html$ /index.php [L]
  RewriteRule ^index\\.php$ - [L]
  RewriteCond %{DOCUMENT_ROOT}/assets/$2 -f
  RewriteRule ^(.*/)?assets/(.*)$ /assets/$2 [L]
  RewriteCond %{REQUEST_FILENAME} -f
  RewriteRule ^ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.php [L]
</IfModule>`}
              </pre>
              <p className="text-[11px] text-slate-400">
                Aturan rewrite ini otomatis menyalurkan rute SPA (Single Page Application) ke <code>index.php</code> / <code>index.html</code>, sehingga saat pengguna me-refresh halaman seperti <code>/stok</code> atau <code>/usulan</code>, tidak akan muncul error 404 Not Found.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: BACKUP & RESTORE */}
      {activeTab === 'BACKUP' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center font-bold">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Cadangkan Database (Backup)</h3>
                <p className="text-xs text-slate-500">Unduh seluruh data aplikasi ke dalam format file JSON aman</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              File cadangan ini mencakup seluruh data pengguna, barang, saldo per gudang pulau, mutasi, BAST, SBBK, hingga konfigurasi logo & WhatsApp.
            </p>

            <button
              onClick={handleDownloadBackup}
              className="w-full py-2.5 bg-teal-800 hover:bg-teal-900 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-xs"
            >
              <Download className="w-4 h-4" /> Unduh File Cadangan (.JSON)
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Pulihkan Data (Restore)</h3>
                <p className="text-xs text-slate-500">Unggah file cadangan JSON untuk memulihkan database</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Pilih file cadangan JSON yang pernah Anda unduh sebelumnya. Seluruh data saat ini akan diselaraskan dengan file tersebut.
            </p>

            <label className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-slate-600" />
              <span>Pilih File Backup JSON</span>
              <input type="file" accept=".json" onChange={handleRestoreBackup} className="hidden" />
            </label>
          </div>

          <div className="md:col-span-2 bg-rose-50 rounded-2xl border border-rose-200 p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center font-bold">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-rose-900">Kosongkan Seluruh Data Aplikasi</h3>
                <p className="text-xs text-rose-700">Hapus seluruh data barang, stok, gudang, dan transaksi agar database siap diisi data real</p>
              </div>
            </div>

            <p className="text-xs text-rose-800">
              Tindakan ini hanya tersedia untuk Administrator. Akun Administrator Anda serta pengaturan Logo Kop Surat tetap dipertahankan.
            </p>

            <button
              onClick={handleResetData}
              disabled={isClearingDemo}
              className="px-4 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition-colors shadow-xs cursor-pointer"
            >
              {isClearingDemo ? 'Membersihkan...' : 'Kosongkan Database'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
