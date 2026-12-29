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

function shouldUseSslForHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower.includes('supabase.co') || lower.includes('supabase.com')) return true;
  if (process.env['SQL_SSL'] === 'true') return true;
  return false;
}

export function getActiveDbSource(): ActiveDbSourceInfo {
  const supabaseDbUrl = (process.env['SUPABASE_DB_URL'] || '').trim();
  const databaseUrl = (process.env['DATABASE_URL'] || '').trim();
  const sqlHost = (process.env['SQL_HOST'] || '').trim();
  const hasSqlHostVars = Boolean(
    sqlHost && process.env['SQL_USER'] && process.env['SQL_PASSWORD'] && process.env['SQL_DB_NAME']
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
    const isSupabase = lowerUrl.includes('supabase.co') || lowerUrl.includes('supabase.com');
    const sslEnabled = !isLocal && !explicitDisable;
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
    const chosenUrl = (process.env['SUPABASE_DB_URL'] || process.env['DATABASE_URL'] || '').trim();

    if (chosenUrl) {
      global._postgresPool = new Pool({
        connectionString: chosenUrl,
        ssl: info.sslEnabled ? { rejectUnauthorized: false } : false,
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    } else {
      const sqlHost = process.env['SQL_HOST'];
      const sqlPort = Number(process.env['SQL_PORT'] || 5432);
      global._postgresPool = new Pool({
        host: sqlHost,
        port: Number.isFinite(sqlPort) ? sqlPort : 5432,
        user: process.env['SQL_USER'],
        password: process.env['SQL_PASSWORD'],
        database: process.env['SQL_DB_NAME'],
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
