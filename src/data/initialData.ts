import {
  Warehouse,
  Category,
  Item,
  User,
  WarehouseStock,
  ItemRequest,
  Dropping,
  StockTransaction,
  BastDocument,
  SbbkDocument,
  NumberFormatConfig,
  GoogleSheetsConfig,
  ActivityLog,
  AppNotification,
  ItemProposal,
} from '../types';

// Seluruh data master & transaksi dikosongkan agar aplikasi murni memakai data real dari database PostgreSQL
export const INITIAL_WAREHOUSES: Warehouse[] = [];
export const INITIAL_CATEGORIES: Category[] = [];
export const INITIAL_ITEMS: Item[] = [];
export const INITIAL_USERS: User[] = [];

export const generateInitialStocks = (_itemsList: Item[] = INITIAL_ITEMS): WarehouseStock[] => [];

export const INITIAL_REQUESTS: ItemRequest[] = [];
export const INITIAL_DROPPINGS: Dropping[] = [];
export const INITIAL_BAST_DOCS: BastDocument[] = [];
export const INITIAL_SBBK_DOCS: SbbkDocument[] = [];
export const INITIAL_TRANSACTIONS: StockTransaction[] = [];
export const INITIAL_ACTIVITY_LOGS: ActivityLog[] = [];
export const INITIAL_NOTIFICATIONS: AppNotification[] = [];
export const INITIAL_PROPOSALS: ItemProposal[] = [];

export const DEFAULT_NUMBER_CONFIG: NumberFormatConfig = {
  prefixPermintaan: 'REQ/{YYYY}/{MM}/{XXXX}',
  prefixDropping: 'DRP/{YYYY}/{MM}/{XXXX}',
  prefixBast: 'BAST/{YYYY}/{MM}/{XXXX}',
  prefixSbbk: 'SBBK/{YYYY}/{MM}/{XXXX}',
  prefixMutasi: 'MUT/{YYYY}/{MM}/{XXXX}',
  prefixOpname: 'OPN/{YYYY}/{MM}/{XXXX}',
  prefixTransaksi: 'TRX/{YYYY}/{MM}/{XXXX}',
};

export const DEFAULT_SHEETS_CONFIG: GoogleSheetsConfig = {
  spreadsheetId: '',
  gasDeploymentUrl: '',
  driveFolderId: '1sx65Ff-VWSPYeEoC2ZcNa9PUDAz-htk5',
  autoSync: true,
  isConnected: false,
};
