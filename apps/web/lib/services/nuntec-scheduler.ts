import { getPgPool } from "@/lib/db";
import { runNuntecIntegration } from "@/lib/services/nuntec-integration-service";

interface SchedulerConfig {
  enabled: boolean;
  intervalMs: number;
  retryMs: number;
  runOnStart: boolean;
  syncCatalogs: boolean;
  importFuelings: boolean;
  lockKey1: number;
  lockKey2: number;
}

interface SchedulerState {
  started: boolean;
  running: boolean;
  timer: NodeJS.Timeout | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __nuntecSchedulerState: SchedulerState | undefined;
}

const LOG_PREFIX = "[nuntec-scheduler]";

function getNow(): string {
  return new Date().toISOString();
}

function logInfo(message: string): void {
  console.info(`${LOG_PREFIX} ${getNow()} ${message}`);
}

function logError(message: string, error?: unknown): void {
  const detail = error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error ?? "");
  console.error(`${LOG_PREFIX} ${getNow()} ${message}${detail ? `\n${detail}` : ""}`);
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback;
  const v = value.trim().toLowerCase();
  if (["1", "true", "yes", "sim"].includes(v)) return true;
  if (["0", "false", "no", "nao"].includes(v)) return false;
  return fallback;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value?.trim() ?? "", 10);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return n;
}

function loadConfig(): SchedulerConfig {
  return {
    enabled: parseBoolean(process.env.NUNTEC_SCHEDULER_ENABLED, true),
    intervalMs: parsePositiveInt(process.env.NUNTEC_SCHEDULER_INTERVAL_MINUTES, 60) * 60_000,
    retryMs: parsePositiveInt(process.env.NUNTEC_SCHEDULER_RETRY_MINUTES, 5) * 60_000,
    runOnStart: parseBoolean(process.env.NUNTEC_SCHEDULER_RUN_ON_START, true),
    syncCatalogs: parseBoolean(process.env.NUNTEC_SCHEDULER_SYNC_CATALOGS, true),
    importFuelings: parseBoolean(process.env.NUNTEC_SCHEDULER_IMPORT_FUELINGS, true),
    lockKey1: Number.parseInt(process.env.NUNTEC_SCHEDULER_LOCK_KEY_1?.trim() ?? "18031", 10),
    lockKey2: Number.parseInt(process.env.NUNTEC_SCHEDULER_LOCK_KEY_2?.trim() ?? "260305", 10),
  };
}

async function withAdvisoryLock<T>(key1: number, key2: number, fn: () => Promise<T>): Promise<{ acquired: boolean; result?: T }> {
  const pool = getPgPool();
  const client = await pool.connect();
  try {
    const lockRes = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_lock($1, $2) AS acquired",
      [key1, key2],
    );
    const acquired = lockRes.rows[0]?.acquired === true;
    if (!acquired) {
      return { acquired: false };
    }

    try {
      const result = await fn();
      return { acquired: true, result };
    } finally {
      await client.query("SELECT pg_advisory_unlock($1, $2)", [key1, key2]).catch(() => undefined);
    }
  } finally {
    client.release();
  }
}

function isReadyToRun(): boolean {
  return Boolean(process.env.NUNTEC_USERNAME?.trim() && process.env.NUNTEC_PASSWORD?.trim());
}

async function runJob(config: SchedulerConfig): Promise<boolean> {
  const lock = await withAdvisoryLock(config.lockKey1, config.lockKey2, async () =>
    runNuntecIntegration({
      syncCatalogs: config.syncCatalogs,
      importFuelings: config.importFuelings,
    }),
  );

  if (!lock.acquired) {
    logInfo("execucao ignorada: outro processo/instancia ja esta rodando o job");
    return false;
  }

  const result = lock.result;
  const fuelings = result?.fuelings;
  const catalogs = result?.catalogs;
  logInfo(
    `execucao concluida: abastecimentos processados=${fuelings?.processed ?? 0}, inseridos=${fuelings?.inserted ?? 0}, atualizados=${fuelings?.updated ?? 0}, equipamentos_atualizados=${catalogs?.vehiclesUpdated ?? 0}, motoristas_atualizados=${catalogs?.driversUpdated ?? 0}`,
  );
  return true;
}

function scheduleNext(state: SchedulerState, delayMs: number, config: SchedulerConfig): void {
  state.timer = setTimeout(() => {
    void runLoop(state, config);
  }, delayMs);
}

async function runLoop(state: SchedulerState, config: SchedulerConfig): Promise<void> {
  if (state.running) {
    return;
  }

  state.running = true;
  try {
    if (!isReadyToRun()) {
      logError("NUNTEC_USERNAME/NUNTEC_PASSWORD nao configurados. Scheduler nao executado.");
      scheduleNext(state, config.retryMs, config);
      return;
    }

    await runJob(config);
    scheduleNext(state, config.intervalMs, config);
  } catch (error) {
    logError(`falha na execucao; nova tentativa em ${Math.round(config.retryMs / 60_000)} minuto(s)`, error);
    scheduleNext(state, config.retryMs, config);
  } finally {
    state.running = false;
  }
}

export function startNuntecScheduler(): void {
  const config = loadConfig();
  if (!config.enabled) {
    logInfo("scheduler desabilitado por NUNTEC_SCHEDULER_ENABLED=false");
    return;
  }

  if (!global.__nuntecSchedulerState) {
    global.__nuntecSchedulerState = { started: false, running: false, timer: null };
  }

  const state = global.__nuntecSchedulerState;
  if (state.started) {
    return;
  }

  state.started = true;
  const delay = config.runOnStart ? 5_000 : config.intervalMs;
  logInfo(
    `scheduler iniciado (delay_inicial=${Math.round(delay / 1000)}s, intervalo=${Math.round(config.intervalMs / 60_000)}min, retry=${Math.round(config.retryMs / 60_000)}min)`,
  );
  scheduleNext(state, delay, config);
}
