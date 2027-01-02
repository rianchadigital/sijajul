import * as XLSX from 'xlsx';
import { Category, Item, Warehouse } from '../types';

export interface ParsedImportItem {
  rowNumber: number;
  kodeBarang: string;
  namaBarang: string;
  kategoriNama: string;
  satuan: string;
  merk: string;
  spesifikasi: string;
  stokMinimum: number;
  stokAwalGudangBesar: number;
  keterangan: string;
  hargaSatuan?: number;
  sumberAnggaran?: 'APBD' | 'BLUD' | string;
  isExisting: boolean;
  status: 'VALID' | 'UPDATE' | 'INVALID';
  errors: string[];
  warnings: string[];
}

export class ExcelService {
  /**
   * Build column widths cleanly based on header text and cell lengths
   */
  private static computeColumnWidths(headers: string[], rows: unknown[][]): { wch: number }[] {
    return headers.map((header, colIdx) => {
      let maxLen = String(header || '').length;
      for (let r = 0; r < rows.length; r++) {
        const val = rows[r]?.[colIdx];
        const len = val === null || val === undefined ? 0 : String(val).length;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(Math.max(maxLen + 4, 12), 50) };
    });
  }

  /**
   * Generic Export array of objects to Excel with guaranteed column headers and optional title banner
   */
  static exportToExcel(
    data: Record<string, any>[],
    fileName: string,
    sheetName: string = 'Data',
    columns?: string[],
    title?: string
  ): void {
    const resolvedHeaders =
      columns && columns.length > 0
        ? columns
        : data.length > 0
        ? Object.keys(data[0])
        : ['No', 'Kode', 'Nama', 'Keterangan'];

    const dataRows = data.map((row) =>
      resolvedHeaders.map((col) => {
        const val = row[col];
        return val === undefined || val === null ? '' : val;
      })
    );

    const matrix: unknown[][] = [];
    const merges: XLSX.Range[] = [];

    if (title) {
      matrix.push([title]);
      matrix.push([`Diekspor pada: ${new Date().toLocaleString('id-ID')} | SI JAJUL Puskesmas Kepulauan Seribu Selatan`]);
      matrix.push([]);
      if (resolvedHeaders.length > 1) {
        merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: resolvedHeaders.length - 1 } });
        merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: resolvedHeaders.length - 1 } });
      }
    }

    matrix.push(resolvedHeaders);
    dataRows.forEach((r) => matrix.push(r));

    const ws = XLSX.utils.aoa_to_sheet(matrix);
    ws['!cols'] = this.computeColumnWidths(resolvedHeaders, dataRows);
    if (merges.length > 0) {
      ws['!merges'] = merges;
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
    XLSX.writeFile(wb, `${fileName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  /**
   * Export Stocks per Warehouse to formatted Excel (always includes headers even if empty)
   */
  static exportStockReport(stocks: any[]): void {
    const columns = [
      'No',
      'Kode Barang',
      'Nama Barang',
      'Kategori',
      'Gudang',
      'Saldo Stok',
      'Satuan',
      'Stok Minimum',
      'Status Stok',
      'Update Terakhir',
    ];
    const rows = stocks.map((s, idx) => ({
      'No': idx + 1,
      'Kode Barang': s.kodeBarang || '',
      'Nama Barang': s.namaBarang || '',
      'Kategori': s.kategoriNama || '',
      'Gudang': s.namaGudang || '',
      'Saldo Stok': s.saldo ?? 0,
      'Satuan': s.satuan || '',
      'Stok Minimum': s.stokMinimum ?? 0,
      'Status Stok': s.statusStok || '',
      'Update Terakhir': s.updateTerakhir || '',
    }));
    this.exportToExcel(
      rows,
      'Laporan_Stok_Puskesmas_KSS',
      'Laporan Stok',
      columns,
      'LAPORAN STOK BARANG - SI JAJUL PUSKESMAS KEPULAUAN SERIBU SELATAN'
    );
  }

  /**
   * Export Transaction Ledger to Excel (always includes headers even if empty)
   */
  static exportTransactions(transactions: any[]): void {
    const columns = [
      'No',
      'Tanggal',
      'No Transaksi',
      'Gudang',
      'Kode Barang',
      'Nama Barang',
      'Jenis Transaksi',
      'Masuk',
      'Keluar',
      'Saldo Akhir',
      'Satuan',
      'User Petugas',
      'Ref Dokumen',
      'Keterangan',
    ];
    const rows = transactions.map((t, idx) => ({
      'No': idx + 1,
      'Tanggal': t.tanggal || '',
      'No Transaksi': t.nomorTransaksi || '',
      'Gudang': t.gudangNama || '',
      'Kode Barang': t.kodeBarang || '',
      'Nama Barang': t.barangNama || '',
      'Jenis Transaksi': t.jenisTransaksi || '',
      'Masuk': t.masuk ?? 0,
      'Keluar': t.keluar ?? 0,
      'Saldo Akhir': t.saldoAkhir ?? 0,
      'Satuan': t.satuan || '',
      'User Petugas': t.userNama || '',
      'Ref Dokumen': t.referensiDokumen || '-',
      'Keterangan': t.keterangan || '',
    }));
    this.exportToExcel(
      rows,
      'Buku_Transaksi_Stok_Puskesmas_KSS',
      'Transaksi Stok',
      columns,
      'BUKU TRANSAKSI & KARTU STOK - SI JAJUL PUSKESMAS KEPULAUAN SERIBU SELATAN'
    );
  }

  /**
   * Generate and download Item Import Excel Template with guaranteed headers across all sheets
   */
  static downloadItemImportTemplate(categories: Category[], warehouses: Warehouse[]): void {
    const templateHeaders = [
      'Kode Barang',
      'Nama Barang',
      'Kategori',
      'Satuan',
      'Harga Satuan (Rp)',
      'Sumber Anggaran',
      'Merk / Pabrikan',
      'Spesifikasi',
      'Stok Minimum',
      'Stok Awal Gudang Besar',
      'Keterangan',
    ];

    const sampleRows = [
      [
        'BRG-OBT-001',
        'Amoxicillin 500 mg Kapsul',
        'Obat-obatan (Farmasi)',
        'Pak',
        45000,
        'APBD',
        'Kimia Farma',
        'Dus isi 10 strip @ 10 kapsul',
        20,
        150,
        'Simpan pada suhu sejuk di bawah 25°C',
      ],
      [
        'BRG-MED-002',
        'Spuit / Jarum Suntik 3 cc Disposable',
        'BMHP Medis',
        'Paket',
        95000,
        'BLUD',
        'OneMed / Terumo',
        'Dus isi 100 pcs steril with needle',
        15,
        80,
        'Sekali pakai (single use)',
      ],
      [
        'BRG-ALK-003',
        'Tensimeter Digital Lengan Atas',
        'Alat Kesehatan',
        'Buah',
        650000,
        'APBD',
        'Omron',
        'Tipe HEM-7120 cuff standard',
        2,
        10,
        'Alat diagnostik Poli Umum',
      ],
      [
        'BRG-ATK-004',
        'Kertas HVS A4 80 gram Putih',
        'ATK & Kantor',
        'Pak',
        55000,
        'BLUD',
        'PaperOne / Sinar Dunia',
        'Isi 500 lembar per pak',
        25,
        100,
        'Kebutuhan administrasi Puskesmas',
      ],
    ];

    const categoryHeaders = ['Kode Kategori', 'Nama Kategori', 'Deskripsi'];
    const categoryRows = categories.map((c) => [c.kode || '', c.nama || '', c.deskripsi || '-']);

    const unitHeaders = ['Satuan', 'Keterangan'];
    const unitRows = [
      ['Pak', 'Kemasan pak / dus'],
      ['Paket', 'Paket logistik terpadu'],
      ['Buah', 'Satuan buah / unit tunggal'],
      ['Pcs', 'Satuan bijian/potongan tunggal'],
      ['Box', 'Kotak/dus kemasan'],
      ['Botol', 'Kemasan cairan/sirup'],
      ['pack', 'Satuan kotak'],
      ['Rim', '500 lembar kertas'],
      ['Set', 'Satu perangkat lengkap'],
      ['Roll', 'Gulungan plester/kassa/kabel'],
      ['Unit', 'Perangkat alat medis/elektronik'],
      ['Jerigen', 'Kemasan jerigen/galon'],
      ['Dus', 'Kotak/dus kemasan'],
    ];

    const whHeaders = ['Kode Gudang', 'Nama Gudang', 'Tipe Gudang', 'Lokasi / Pulau'];
    const defaultWhRows = [
      ['GDG-545', 'Gudang Puskesmas Kepulauan Seribu Selatan', 'GUDANG_BESAR', 'Pulau Tidung'],
      ['GDG-323', 'Gudang Pustu Pulau Tidung', 'SUB_GUDANG', 'Pulau Tidung'],
      ['GDG-324', 'Gudang Pustu Pulau Pari', 'SUB_GUDANG', 'Pulau Pari'],
      ['GDG-325', 'Gudang Pustu Pulau Lancang', 'SUB_GUDANG', 'Pulau Lancang'],
      ['GDG-326', 'Gudang Pustu Pulau Untung Jawa', 'SUB_GUDANG', 'Pulau Untung Jawa'],
      ['GDG-327', 'Gudang Puskesmas Keliling Pulau Payung', 'SUB_GUDANG', 'Pulau Payung'],
    ];
    const whRows =
      warehouses && warehouses.length > 0
        ? warehouses.map((w) => [
            w.kodeGudang || '',
            w.namaGudang || '',
            w.tipeGudang || '',
            w.lokasiPulau || w.lokasi || '',
          ])
        : defaultWhRows;

    const guideHeaders = ['Kolom', 'Wajib', 'Penjelasan'];
    const guideRows = [
      ['Kode Barang', 'Opsional', 'Jika dikosongkan, sistem akan membuat kode otomatis (contoh: BRG-0123).'],
      ['Nama Barang', 'WAJIB', 'Nama lengkap barang beserta sediaan atau ukuran.'],
      ['Kategori', 'WAJIB', 'Nama kategori barang. Jika belum ada, kategori baru akan dibuat otomatis.'],
      ['Satuan', 'WAJIB', 'Gunakan Pak, Paket, atau Buah (atau satuan lain sesuai Referensi Satuan).'],
      ['Harga Satuan (Rp)', 'Opsional', 'Harga satuan barang dalam angka tanpa titik/koma (contoh: 45000).'],
      ['Sumber Anggaran', 'WAJIB', 'Isi APBD atau BLUD.'],
      ['Merk / Pabrikan', 'Opsional', 'Pabrikan obat atau brand produk (contoh: Kimia Farma, OneMed).'],
      ['Spesifikasi', 'Opsional', 'Keterangan kemasan atau detail teknis barang.'],
      ['Stok Minimum', 'Opsional', 'Batas ambang peringatan stok menipis (angka, default 10).'],
      ['Stok Awal Gudang Besar', 'Opsional', 'Jumlah stok awal untuk dimasukkan ke saldo Gudang Besar.'],
      ['Keterangan', 'Opsional', 'Catatan khusus cara penyimpanan atau program terkait.'],
    ];

    const wb = XLSX.utils.book_new();

    const wsTemplate = XLSX.utils.aoa_to_sheet([templateHeaders, ...sampleRows]);
    wsTemplate['!cols'] = this.computeColumnWidths(templateHeaders, sampleRows);
    XLSX.utils.book_append_sheet(wb, wsTemplate, 'Template Import Barang');

    const wsPetunjuk = XLSX.utils.aoa_to_sheet([guideHeaders, ...guideRows]);
    wsPetunjuk['!cols'] = this.computeColumnWidths(guideHeaders, guideRows);
    XLSX.utils.book_append_sheet(wb, wsPetunjuk, 'Petunjuk Pengisian');

    const wsCat = XLSX.utils.aoa_to_sheet([categoryHeaders, ...categoryRows]);
    wsCat['!cols'] = this.computeColumnWidths(categoryHeaders, categoryRows);
    XLSX.utils.book_append_sheet(wb, wsCat, 'Referensi Kategori');

    const wsUnits = XLSX.utils.aoa_to_sheet([unitHeaders, ...unitRows]);
    wsUnits['!cols'] = this.computeColumnWidths(unitHeaders, unitRows);
    XLSX.utils.book_append_sheet(wb, wsUnits, 'Referensi Satuan');

    const wsWh = XLSX.utils.aoa_to_sheet([whHeaders, ...whRows]);
    wsWh['!cols'] = this.computeColumnWidths(whHeaders, whRows);
    XLSX.utils.book_append_sheet(wb, wsWh, 'Referensi Gudang');

    XLSX.writeFile(wb, 'Template_Import_Barang_Puskesmas_KSS.xlsx');
  }

  /**
   * Parse uploaded Excel (.xlsx/.xls) or CSV (.csv) file to structured items for preview & import
   */
  static async parseItemsFromExcel(
    file: File,
    existingItems: Item[],
    preferredSheetName?: string
  ): Promise<{
    items: ParsedImportItem[];
    totalRows: number;
    validCount: number;
    updateCount: number;
    errorCount: number;
    detectedSheet?: string;
    detectedHeaderRow?: number;
    detectedHeaders?: string[];
    sheetNames?: string[];
  }> {
    const cleanHeaderText = (raw: unknown): string =>
      String(raw ?? '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/\u00a0/g, ' ')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\((?:wajib|opsional|optional|required|rp|idr|jika ada|contoh[^)]*)[^)]*\)/gi, '')
        .replace(/[*•:]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

    const compactHeader = (text: string): string => text.replace(/[^a-z0-9]/g, '');

    const toCellText = (raw: unknown): string => {
      if (raw === null || raw === undefined) return '';
      if (typeof raw === 'object') {
        if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
          return raw.toISOString().slice(0, 10);
        }
        return '';
      }
      return String(raw).replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00a0/g, ' ').trim();
    };

    const parseIdNumber = (raw: unknown, fallback: number): number => {
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        return Math.max(0, Math.round(raw));
      }
      let str = toCellText(raw).replace(/rp\.?|idr|\s+/gi, '').trim();
      if (!str) return fallback;
      // Handle Indonesian "45.000,00" vs US "45,000.00" vs plain "45000.00"
      if (str.includes('.') && str.includes(',')) {
        if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
          str = str.replace(/\./g, '').replace(',', '.');
        } else {
          str = str.replace(/,/g, '');
        }
      } else if (str.includes(',')) {
        const parts = str.split(',');
        str = parts.length === 2 && parts[1].length <= 2 ? str.replace(',', '.') : str.replace(/,/g, '');
      } else if (str.includes('.')) {
        const parts = str.split('.');
        if (!(parts.length === 2 && parts[1].length <= 2)) {
          str = str.replace(/\./g, '');
        }
      }
      const num = parseFloat(str.replace(/[^0-9.-]/g, ''));
      return Number.isFinite(num) ? Math.max(0, Math.round(num)) : fallback;
    };

    const EXACT_NAME_HEADERS = new Set([
      'nama barang',
      'nama barang persediaan',
      'nama obat',
      'nama alkes',
      'nama produk',
      'nama item',
      'nama persediaan',
      'uraian barang',
      'deskripsi barang',
      'nama/jenis barang',
    ]);

    const HEADER_KEYWORDS = [
      'nama barang', 'nama obat', 'nama alkes', 'nama produk', 'nama item', 'nama persediaan',
      'uraian barang', 'uraian', 'deskripsi barang', 'nama/jenis barang', 'nama',
      'kode barang', 'kode obat', 'kode item', 'kode', 'sku',
      'kategori', 'jenis barang', 'kelompok',
      'satuan', 'unit', 'uom',
      'harga satuan', 'harga beli', 'harga',
      'sumber anggaran', 'anggaran', 'sumber dana',
      'stok awal', 'saldo awal', 'saldo stok', 'stok minimum', 'stok min',
      'merk', 'merek', 'pabrikan', 'spesifikasi', 'keterangan'
    ];

    const getSheetMatrix = (ws: XLSX.WorkSheet): { rows: unknown[][]; baseRow: number } => {
      // Repair missing or truncated !ref by scanning real cell addresses when needed
      let minR = Infinity;
      let maxR = -1;
      let minC = Infinity;
      let maxC = -1;
      for (const key of Object.keys(ws)) {
        if (key.startsWith('!')) continue;
        const addr = XLSX.utils.decode_cell(key);
        if (addr.r < minR) minR = addr.r;
        if (addr.r > maxR) maxR = addr.r;
        if (addr.c < minC) minC = addr.c;
        if (addr.c > maxC) maxC = addr.c;
      }
      if (maxR >= 0 && maxC >= 0) {
        ws['!ref'] = XLSX.utils.encode_range({
          s: { r: minR, c: minC },
          e: { r: maxR, c: maxC },
        });
      }
      const baseRow = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']).s.r : 0;
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: '',
        raw: true,
        blankrows: true,
      });
      return { rows, baseRow };
    };

    const scoreRowAsHeader = (row: unknown[]): number => {
      if (!Array.isArray(row)) return 0;
      const nonEmpty = row.filter((c) => toCellText(c) !== '');
      if (nonEmpty.length === 0) return 0;
      let score = 0;
      let hasExplicitName = false;
      for (const cell of nonEmpty) {
        const text = cleanHeaderText(cell);
        if (!text || text.length > 60) continue;
        if (EXACT_NAME_HEADERS.has(text)) {
          score += 8;
          hasExplicitName = true;
        } else if (text === 'kode barang' || text === 'kode obat' || text === 'uraian') {
          score += 6;
        } else if (HEADER_KEYWORDS.some((kw) => text === kw || (kw.length >= 4 && text.includes(kw)))) {
          score += 2;
        }
      }
      // Require at least 2 filled columns unless one cell is explicitly "Nama Barang" / equivalent
      if (nonEmpty.length < 2 && !hasExplicitName) return 0;
      return score;
    };

    const parseSheetMatrix = (
      sheetName: string,
      ws: XLSX.WorkSheet,
      existingCodeMap: Map<string, Item>,
      existingNameMap: Map<string, Item>
    ) => {
      const { rows: rowsAoa, baseRow } = getSheetMatrix(ws);
      if (!rowsAoa || rowsAoa.length === 0) {
        return {
          items: [] as ParsedImportItem[],
          validCount: 0,
          updateCount: 0,
          errorCount: 0,
          headerRowIndex: 0,
          detectedHeaderRow: baseRow + 1,
          detectedHeaders: [] as string[],
          headerScore: 0,
        };
      }

      // Find best header row inside this sheet (scan up to 40 rows)
      let bestRowIdx = 0;
      let bestScore = -1;
      const maxScan = Math.min(rowsAoa.length, 40);
      for (let r = 0; r < maxScan; r++) {
        let s = scoreRowAsHeader(rowsAoa[r]);
        if (s > 0 && rowsAoa.length > r + 1) s += 1;
        if (s > bestScore) {
          bestScore = s;
          bestRowIdx = r;
        }
      }

      const headerRowRaw = Array.isArray(rowsAoa[bestRowIdx]) ? rowsAoa[bestRowIdx] : [];
      const columns = headerRowRaw
        .map((cell, idx) => {
          const raw = toCellText(cell).replace(/\s+/g, ' ');
          const key = cleanHeaderText(raw);
          return { idx, raw, key, compact: compactHeader(key) };
        })
        .filter((col) => col.raw !== '');

      const detectedHeaders = columns.map((c) => c.raw);

      const parsedItems: ParsedImportItem[] = [];
      let validCount = 0;
      let updateCount = 0;
      let errorCount = 0;

      for (let r = bestRowIdx + 1; r < rowsAoa.length; r++) {
        const row = rowsAoa[r];
        if (!Array.isArray(row)) continue;

        const rowNumber = baseRow + r + 1;

        const getVal = (aliases: string[], allowSubstring = true): unknown => {
          // Pass 1: exact / compact match
          for (const alias of aliases) {
            const clean = alias.toLowerCase();
            const comp = compactHeader(clean);
            for (const col of columns) {
              if (col.key === clean || col.compact === comp) {
                const v = row[col.idx];
                if (v !== '' && v !== null && v !== undefined && toCellText(v) !== '') {
                  return v;
                }
              }
            }
          }
          // Pass 2: safe substring match for variations like "Nama Barang / Jasa" or "Nama Barang Katalog"
          if (allowSubstring) {
            for (const alias of aliases) {
              const comp = compactHeader(alias.toLowerCase());
              if (comp.length < 4) continue;
              for (const col of columns) {
                if (col.compact.includes(comp)) {
                  const v = row[col.idx];
                  if (v !== '' && v !== null && v !== undefined && toCellText(v) !== '') {
                    return v;
                  }
                }
              }
            }
          }
          return '';
        };

        const rawKode = toCellText(getVal(['Kode Barang', 'Kode Obat', 'Kode Item', 'Item Code', 'ID Barang', 'SKU', 'Kode'], false));
        const rawNama = toCellText(
          getVal([
            'Nama Barang',
            'Nama Barang Persediaan',
            'Nama Obat',
            'Nama Alkes',
            'Nama Produk',
            'Nama Item',
            'Nama Persediaan',
            'Uraian Barang',
            'Deskripsi Barang',
            'Uraian',
            'Item Name',
            'Nama/Jenis Barang',
            'Nama',
          ])
        );
        const rawKategori = toCellText(getVal(['Kategori Barang', 'Kategori', 'Category', 'Kelompok', 'Jenis Barang', 'Jenis']));
        const rawSatuan = toCellText(getVal(['Satuan Barang', 'Satuan', 'Unit', 'UOM', 'Sat'])) || 'Buah';
        const rawMerk = toCellText(getVal(['Merk / Pabrikan', 'Merk', 'Merek', 'Pabrikan', 'Brand', 'Pabrik', 'Produsen']));
        const rawSpesifikasi = toCellText(getVal(['Spesifikasi Detail', 'Spesifikasi', 'Spec', 'Kemasan', 'Ukuran']));
        const rawStokMin = getVal(['Stok Minimum', 'Stok Min', 'Min Stock', 'Minimal Stok', 'Batas Minimum']);
        const rawStokAwal = getVal([
          'Stok Awal Gudang Besar',
          'Stok Awal',
          'Saldo Awal',
          'Saldo Stok',
          'Initial Stock',
          'Stok Gudang Induk',
          'Jumlah Stok',
          'Stok',
          'Saldo',
          'Jumlah',
          'Qty',
        ]);
        const rawHarga = getVal(['Harga Satuan', 'Harga Beli', 'Hrg Satuan', 'Harga Estimasi', 'Unit Price', 'Harga', 'Tarif']);
        const rawSumber = toCellText(getVal(['Sumber Anggaran', 'Sumber Dana', 'Anggaran', 'Alokasi'])).toUpperCase();
        const rawKeterangan = toCellText(getVal(['Keterangan Tambahan', 'Keterangan', 'Catatan', 'Note', 'Notes']));

        if (!rawNama && !rawKode) continue;
        const lowerNama = rawNama.toLowerCase();
        const lowerKode = rawKode.toLowerCase();
        // Skip repeated header row
        if (lowerNama === 'nama barang' && (lowerKode === 'kode barang' || lowerKode === '')) continue;

        const errors: string[] = [];
        const warnings: string[] = [];

        if (!rawNama) {
          errors.push('Nama barang tidak boleh kosong.');
        }

        const categoryName = rawKategori || 'Umum';
        const satuanClean = rawSatuan || 'Buah';
        const stokMinNum = parseIdNumber(rawStokMin, 10);
        const stokAwalNum = parseIdNumber(rawStokAwal, 0);
        const hargaClean = parseIdNumber(rawHarga, 0);
        const sumberAnggaranClean = rawSumber.includes('BLUD') ? 'BLUD' : 'APBD';

        const matchByCode = rawKode ? existingCodeMap.get(lowerKode) : undefined;
        const matchByName = rawNama ? existingNameMap.get(lowerNama) : undefined;
        const existingMatch = matchByCode || matchByName;

        let isExisting = false;
        let status: 'VALID' | 'UPDATE' | 'INVALID' = 'VALID';

        if (errors.length > 0) {
          status = 'INVALID';
          errorCount++;
        } else if (existingMatch) {
          isExisting = true;
          status = 'UPDATE';
          updateCount++;
          warnings.push(`Barang sudah ada di master (${existingMatch.kodeBarang} - ${existingMatch.namaBarang}). Data akan diperbarui.`);
        } else {
          status = 'VALID';
          validCount++;
        }

        parsedItems.push({
          rowNumber,
          kodeBarang: rawKode,
          namaBarang: rawNama,
          kategoriNama: categoryName,
          satuan: satuanClean,
          merk: rawMerk,
          spesifikasi: rawSpesifikasi,
          stokMinimum: stokMinNum,
          stokAwalGudangBesar: stokAwalNum,
          hargaSatuan: hargaClean,
          sumberAnggaran: sumberAnggaranClean,
          keterangan: rawKeterangan,
          isExisting,
          status,
          errors,
          warnings,
        });
      }

      return {
        items: parsedItems,
        validCount,
        updateCount,
        errorCount,
        headerRowIndex: bestRowIdx,
        detectedHeaderRow: baseRow + bestRowIdx + 1,
        detectedHeaders,
        headerScore: bestScore,
        sheetName,
      };
    };

    const isCsv = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv';

    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = (e) => {
        try {
          let workbook: XLSX.WorkBook;
          if (isCsv) {
            const rawText = String(e.target?.result || '').replace(/^\uFEFF/, '');
            const firstLine = rawText.split(/\r?\n/)[0] || '';
            const semicolonCount = (firstLine.match(/;/g) || []).length;
            const tabCount = (firstLine.match(/\t/g) || []).length;
            const commaCount = (firstLine.match(/,/g) || []).length;
            const fs = tabCount > semicolonCount && tabCount > commaCount ? '\t' : semicolonCount > commaCount ? ';' : ',';
            workbook = XLSX.read(rawText, { type: 'string', FS: fs });
          } else {
            const data = new Uint8Array(e.target?.result as ArrayBuffer);
            workbook = XLSX.read(data, { type: 'array', cellDates: false });
          }

          const sheetNames = workbook.SheetNames || [];
          if (sheetNames.length === 0) {
            resolve({ items: [], totalRows: 0, validCount: 0, updateCount: 0, errorCount: 0, sheetNames: [] });
            return;
          }

          const existingCodeMap = new Map<string, Item>();
          const existingNameMap = new Map<string, Item>();
          existingItems.forEach((item) => {
            const safeKode = toCellText(item?.kodeBarang);
            const safeNama = toCellText(item?.namaBarang);
            if (safeKode) existingCodeMap.set(safeKode.toLowerCase(), item);
            if (safeNama) existingNameMap.set(safeNama.toLowerCase(), item);
          });

          // If the user explicitly chose a sheet, parse only that sheet
          if (preferredSheetName && sheetNames.includes(preferredSheetName)) {
            const res = parseSheetMatrix(
              preferredSheetName,
              workbook.Sheets[preferredSheetName],
              existingCodeMap,
              existingNameMap
            );
            resolve({
              items: res.items,
              totalRows: res.items.length,
              validCount: res.validCount,
              updateCount: res.updateCount,
              errorCount: res.errorCount,
              detectedSheet: preferredSheetName,
              detectedHeaderRow: res.detectedHeaderRow,
              detectedHeaders: res.detectedHeaders,
              sheetNames,
            });
            return;
          }

          // Evaluate all non-meta sheets (skip Petunjuk / Referensi / Panduan when multiple sheets exist)
          const nonMetaSheets =
            sheetNames.length > 1
              ? sheetNames.filter((name) => {
                  const lower = name.toLowerCase();
                  return !lower.includes('petunjuk') && !lower.includes('referensi') && !lower.includes('panduan');
                })
              : sheetNames;

          const candidateNames = nonMetaSheets.length > 0 ? nonMetaSheets : sheetNames;

          let bestResult: (ReturnType<typeof parseSheetMatrix> & { sheetName: string; rankScore: number }) | null = null;
          for (const name of candidateNames) {
            const ws = workbook.Sheets[name];
            if (!ws) continue;
            const res = parseSheetMatrix(name, ws, existingCodeMap, existingNameMap);
            const lower = name.toLowerCase();
            const nameBonus =
              lower.includes('template') || lower.includes('barang') || lower.includes('master') ? 2 : 0;
            // Strongly prefer any sheet that actually contains parsed item rows
            const rankScore = (res.items.length > 0 ? 10000 : 0) + res.headerScore * 10 + nameBonus + Math.min(res.items.length, 50);
            if (!bestResult || rankScore > bestResult.rankScore) {
              bestResult = { ...res, sheetName: name, rankScore };
            }
          }

          if (!bestResult) {
            resolve({
              items: [],
              totalRows: 0,
              validCount: 0,
              updateCount: 0,
              errorCount: 0,
              detectedSheet: sheetNames[0],
              sheetNames,
            });
            return;
          }

          resolve({
            items: bestResult.items,
            totalRows: bestResult.items.length,
            validCount: bestResult.validCount,
            updateCount: bestResult.updateCount,
            errorCount: bestResult.errorCount,
            detectedSheet: bestResult.sheetName,
            detectedHeaderRow: bestResult.detectedHeaderRow,
            detectedHeaders: bestResult.detectedHeaders,
            sheetNames,
          });
        } catch (err: any) {
          reject(new Error(`Gagal membaca file Excel: ${err?.message || 'Format tidak valid'}`));
        }
      };

      reader.onerror = () => {
        reject(new Error('Gagal membaca file dari komputer Anda.'));
      };

      if (isCsv) {
        reader.readAsText(file, 'utf-8');
      } else {
        reader.readAsArrayBuffer(file);
      }
    });
  }
}

