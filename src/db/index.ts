import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export interface ActiveDbSourceInfo {
  mode: 'external_url' | 'host_vars';
  provider: 'supabase' | 'cloud_sql' | 'postgresql';
  sslEnabled: boolean;
  detectedSecrets: {
    hasSupabaseDbUrl: boolean;
    hasDatabaseUrl: boolean;
    hasSqlHostVars: boolean;
    hasSupabaseApiKeys: boolean;
  };
}

function cleanEnvVal(value?: string): string {
  const trimmed = (value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function shouldUseSslForHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (
    lower.includes('supabase.co') ||
    lower.includes('supabase.com') ||
    lower.includes('pooler.supabase.com') ||
    lower.includes('neon.tech') ||
    lower.includes('render.com')
  ) {
    return true;
  }
  if (cleanEnvVal(process.env['SQL_SSL']) === 'true') return true;
  return false;
}

export function getDbConfigIssue(): { code: string; message: string } | null {
  const supabaseDbUrl = cleanEnvVal(process.env['SUPABASE_DB_URL']);
  const databaseUrl = cleanEnvVal(process.env['DATABASE_URL']);
  const chosenUrl = supabaseDbUrl || databaseUrl;

  if (chosenUrl) {
    const lower = chosenUrl.toLowerCase();
    if (!lower.startsWith('postgres://') && !lower.startsWith('postgresql://')) {
      return {
        code: 'DB_INVALID_URL',
        message:
          'Format DATABASE_URL / SUPABASE_DB_URL di server hosting tidak valid. Gunakan URI koneksi PostgreSQL (awalan postgresql://), bukan URL HTTPS.',
      };
    }
    return null;
  }

  const sqlHost = cleanEnvVal(process.env['SQL_HOST']);
  const sqlUser = cleanEnvVal(process.env['SQL_USER']);
  const sqlPassword = cleanEnvVal(process.env['SQL_PASSWORD']);
  const sqlDbName = cleanEnvVal(process.env['SQL_DB_NAME']);
  if (!sqlHost || !sqlUser || !sqlPassword || !sqlDbName) {
    return {
      code: 'DB_NOT_CONFIGURED',
      message:
        'Database belum dikonfigurasi di server hosting. Tambahkan SUPABASE_DB_URL / DATABASE_URL atau variabel SQL_* di pengaturan Secrets/Environment hosting.',
    };
  }
  return null;
}

export function getActiveDbSource(): ActiveDbSourceInfo {
  const supabaseDbUrl = cleanEnvVal(process.env['SUPABASE_DB_URL']);
  const databaseUrl = cleanEnvVal(process.env['DATABASE_URL']);
  const sqlHost = cleanEnvVal(process.env['SQL_HOST']);
  const hasSqlHostVars = Boolean(
    sqlHost &&
      cleanEnvVal(process.env['SQL_USER']) &&
      cleanEnvVal(process.env['SQL_PASSWORD']) &&
      cleanEnvVal(process.env['SQL_DB_NAME'])
  );
  const hasSupabaseApiKeys = Boolean(
    process.env['SUPABASE_URL'] ||
    process.env['SUPABASE_ANON_KEY'] ||
    process.env['NEXT_PUBLIC_SUPABASE_URL'] ||
    process.env['VITE_SUPABASE_URL']
  );

  const chosenUrl = supabaseDbUrl || databaseUrl;
  if (chosenUrl) {
    const lowerUrl = chosenUrl.toLowerCase();
    const isLocal = lowerUrl.includes('localhost') || lowerUrl.includes('127.0.0.1');
    const explicitDisable = lowerUrl.includes('sslmode=disable');
    const explicitSsl = lowerUrl.includes('sslmode=require') || lowerUrl.includes('sslmode=no-verify');
    const isSupabase = lowerUrl.includes('supabase.co') || lowerUrl.includes('supabase.com');
    const sslEnabled = explicitSsl || (!isLocal && !explicitDisable);
    return {
      mode: 'external_url',
      provider: isSupabase ? 'supabase' : 'postgresql',
      sslEnabled,
      detectedSecrets: {
        hasSupabaseDbUrl: Boolean(supabaseDbUrl),
        hasDatabaseUrl: Boolean(databaseUrl),
        hasSqlHostVars,
        hasSupabaseApiKeys,
      },
    };
  }

  const sslEnabled = shouldUseSslForHost(sqlHost);
  const isSupabaseHost = sqlHost.toLowerCase().includes('supabase.co') || sqlHost.toLowerCase().includes('supabase.com');
  return {
    mode: 'host_vars',
    provider: isSupabaseHost ? 'supabase' : 'cloud_sql',
    sslEnabled,
    detectedSecrets: {
      hasSupabaseDbUrl: false,
      hasDatabaseUrl: false,
      hasSqlHostVars,
      hasSupabaseApiKeys,
    },
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    const info = getActiveDbSource();
    const chosenUrl = cleanEnvVal(process.env['SUPABASE_DB_URL']) || cleanEnvVal(process.env['DATABASE_URL']);

    if (chosenUrl) {
      global._postgresPool = new Pool({
        connectionString: chosenUrl,
        ssl: info.sslEnabled ? { rejectUnauthorized: false } : false,
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    } else {
      const sqlHost = cleanEnvVal(process.env['SQL_HOST']);
      const sqlPort = Number(cleanEnvVal(process.env['SQL_PORT']) || 5432);
      global._postgresPool = new Pool({
        host: sqlHost || undefined,
        port: Number.isFinite(sqlPort) ? sqlPort : 5432,
        user: cleanEnvVal(process.env['SQL_USER']) || undefined,
        password: cleanEnvVal(process.env['SQL_PASSWORD']) || undefined,
        database: cleanEnvVal(process.env['SQL_DB_NAME']) || undefined,
        ssl: info.sslEnabled ? { rejectUnauthorized: false } : false,
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });

export async function testDatabaseConnection(): Promise<{
  connected: boolean;
  tableCount: number;
  source: ActiveDbSourceInfo;
}> {
  const source = getActiveDbSource();
  try {
    const result = await pool.query(
      "SELECT count(*)::int AS cnt FROM information_schema.tables WHERE table_schema = 'public'"
    );
    const cnt = Number(result.rows?.[0]?.cnt ?? 0);
    return {
      connected: true,
      tableCount: Number.isFinite(cnt) ? cnt : 0,
      source,
    };
  } catch (err) {
    console.error('Database connection status check failed:', err);
    return {
      connected: false,
      tableCount: 0,
      source,
    };
  }
}
