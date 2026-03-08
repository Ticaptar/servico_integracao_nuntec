import { Pool } from "pg";

declare global {
  var __gastoPgPool: Pool | undefined;
}

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL nao configurada.");
  }
  return url;
}

export function getPgPool(): Pool {
  if (!global.__gastoPgPool) {
    global.__gastoPgPool = new Pool({
      connectionString: getDatabaseUrl(),
    });
  }
  return global.__gastoPgPool;
}
