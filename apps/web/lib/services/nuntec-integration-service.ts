import { XMLParser } from "fast-xml-parser";
import type { PoolClient } from "pg";
import { getPgPool } from "@/lib/db";

type GenericRecord = Record<string, unknown>;

export interface NuntecRunInput {
  startAt?: string;
  endAt?: string;
  syncCatalogs?: boolean;
  importFuelings?: boolean;
}

export interface NuntecCatalogSyncSummary {
  vehiclesProcessed: number;
  vehiclesUpdated: number;
  vehiclesNotMatched: number;
  driversProcessed: number;
  driversUpdated: number;
  driversNotMatched: number;
  fuelsProcessed: number;
  fuelsUpdated: number;
  fuelsNotMatched: number;
  warnings: string[];
}

export interface NuntecFuelingImportSummary {
  processed: number;
  inserted: number;
  updated: number;
  skippedMissingNuntecId: number;
  skippedMissingItem: number;
  skippedByError: number;
  pointingsCreated: number;
  pointingsUpdated: number;
  warnings: string[];
}

export interface NuntecRunSummary {
  startAt: string;
  endAt: string;
  syncCatalogs: boolean;
  importFuelings: boolean;
  catalogs?: NuntecCatalogSyncSummary;
  fuelings?: NuntecFuelingImportSummary;
}

interface NuntecConfig {
  baseUrl: string;
  username: string;
  password: string;
  requestTimeoutMs: number;
  timezone: string;
  defaultItemId: number | null;
  defaultStartAt: string;
  itemTable: string;
}

interface CatalogEntry {
  remoteId: string | null;
  description: string | null;
}

interface FuelingEntry {
  nuntecId: string | null;
  dateTime: Date | null;
  dateOnly: string | null;
  quantity: number | null;
  unitValue: number | null;
  totalValue: number | null;
  hourmeter: number | null;
  previousHourmeter: number | null;
  vehicleCode: string | null;
  vehicleLabel: string | null;
  driverCode: string | null;
  driverLabel: string | null;
  fuelCode: string | null;
  fuelName: string | null;
  pointingCode: string | null;
  pointingName: string | null;
}

interface TableRef {
  schema: string;
  table: string;
  sql: string;
}

interface ItemLookupContext {
  enabled: boolean;
  hasCodigoNuntec: boolean;
  hasDescricao: boolean;
  hasItemId: boolean;
  itemIdRequired: boolean;
  table?: TableRef;
  warning?: string;
}

const XML = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  parseTagValue: false,
  trimValues: true,
});

const DEFAULT_BASE_URL = "http://captar.nuntec.com.br";
const DEFAULT_START_AT = "2026-02-17";
const INTEGRACAO_NUNTEC = "NUNTEC";

function isRecord(value: unknown): value is GenericRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function normalizeForMatch(value: string): string {
  return stripAccents(value).toUpperCase().trim();
}

function safeDateInput(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const s = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new Error(`Data invalida: "${value}". Use o formato YYYY-MM-DD.`);
  }
  return s;
}

function toText(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "string") {
    const v = value.trim();
    return v || null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const parsed = toText(item);
      if (parsed) return parsed;
    }
    return null;
  }
  if (isRecord(value)) {
    const direct = toText(value["#text"]) ?? toText(value.text);
    if (direct) return direct;
  }
  return null;
}

function toDecimal(value: unknown): number | null {
  const text = toText(value);
  if (!text) return null;
  let normalized = text.replace(/\s/g, "").replace(/R\$/gi, "");
  if (normalized.includes(",")) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  }
  normalized = normalized.replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

function parseDateOnly(value: string | null, parsedDate: Date | null): string | null {
  if (value) {
    const isoPrefix = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoPrefix) return isoPrefix[1];
    const br = value.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  }
  if (!parsedDate) return null;
  return parsedDate.toISOString().slice(0, 10);
}

function toDateTime(value: string | null): Date | null {
  if (!value) return null;
  const text = value.trim();
  if (!text) return null;

  const iso = new Date(text);
  if (Number.isFinite(iso.getTime())) return iso;

  const br = text.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (br) {
    const d = Number(br[1]);
    const m = Number(br[2]) - 1;
    const y = Number(br[3]);
    const hh = Number(br[4] ?? "0");
    const mm = Number(br[5] ?? "0");
    const ss = Number(br[6] ?? "0");
    const dt = new Date(y, m, d, hh, mm, ss);
    if (Number.isFinite(dt.getTime())) return dt;
  }

  return null;
}

function readKey(obj: GenericRecord, key: string): unknown {
  if (key in obj) return obj[key];
  const k1 = key.replace(/_/g, "-");
  if (k1 in obj) return obj[k1];
  const k2 = key.replace(/-/g, "_");
  if (k2 in obj) return obj[k2];
  return undefined;
}

function readPath(source: unknown, path: string): unknown {
  const segments = path.split(".");
  let current: unknown = source;

  for (const segment of segments) {
    if (Array.isArray(current)) {
      current = current[0];
    }
    if (!isRecord(current)) return undefined;
    current = readKey(current, segment);
  }

  return current;
}

function firstText(source: unknown, candidates: string[]): string | null {
  for (const key of candidates) {
    const value = readPath(source, key);
    const parsed = toText(value);
    if (parsed) return parsed;
  }
  return null;
}

function firstDecimal(source: unknown, candidates: string[]): number | null {
  for (const key of candidates) {
    const value = readPath(source, key);
    const parsed = toDecimal(value);
    if (parsed != null) return parsed;
  }
  return null;
}

function extractEntityId(value: unknown): string | null {
  const direct = toText(value);
  if (direct && !isRecord(value)) return direct;
  if (!isRecord(value)) return null;
  return firstText(value, ["id", "_id", "@_id"]);
}

function extractEntityName(value: unknown): string | null {
  if (!isRecord(value)) return null;
  return firstText(value, ["name", "identification", "description", "descricao", "nome"]);
}

function buildVehicleTerms(value: string | null): string[] {
  if (!value) return [];
  const normalized = normalizeForMatch(value);
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const out = new Set<string>([normalized, ...tokens]);
  return [...out];
}

function buildDriverTerms(value: string | null): string[] {
  if (!value) return [];
  const normalized = normalizeForMatch(value);
  const parts = normalized.split(" - ").map((v) => v.trim()).filter(Boolean);
  const out = new Set<string>([normalized, ...parts]);
  return [...out];
}

function quoteIdent(identifier: string): string {
  return `"${identifier.replace(/"/g, "\"\"")}"`;
}

function parseTableRef(raw: string): TableRef | null {
  const input = raw.trim();
  const match = input.match(/^([A-Za-z_][A-Za-z0-9_$]*)\.([A-Za-z_][A-Za-z0-9_$]*)$/);
  if (!match) return null;
  const schema = match[1];
  const table = match[2];
  return {
    schema,
    table,
    sql: `${quoteIdent(schema)}.${quoteIdent(table)}`,
  };
}

function buildAuthHeader(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`;
}

class NuntecApiClient {
  private authHeader: string;

  constructor(private readonly config: NuntecConfig) {
    this.authHeader = buildAuthHeader(config.username, config.password);
  }

  private async fetchXml(path: string, params?: Record<string, string>): Promise<GenericRecord> {
    const url = new URL(path, this.config.baseUrl.endsWith("/") ? this.config.baseUrl : `${this.config.baseUrl}/`);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v) url.searchParams.set(k, v);
      }
    }

    const response = await fetch(url, {
      headers: {
        Authorization: this.authHeader,
        Accept: "application/xml,text/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(this.config.requestTimeoutMs),
      cache: "no-store",
    });

    const body = await response.text();
    if (!response.ok) {
      throw new Error(`Falha ao consultar ${url.pathname}: HTTP ${response.status}. ${body.slice(0, 250)}`);
    }

    const parsed = XML.parse(body);
    if (!isRecord(parsed)) {
      throw new Error(`Resposta XML invalida em ${url.pathname}.`);
    }
    return parsed;
  }

  async getFuelings(startAt: string, endAt: string): Promise<GenericRecord[]> {
    const doc = await this.fetchXml("fuelings.xml", { start_at: startAt, end_at: endAt });
    return asArray(readPath(doc, "fuelings.fueling")).filter(isRecord);
  }

  async getVehicles(): Promise<GenericRecord[]> {
    const doc = await this.fetchXml("vehicles.xml");
    return asArray(readPath(doc, "vehicles.vehicle")).filter(isRecord);
  }

  async getDrivers(): Promise<GenericRecord[]> {
    const doc = await this.fetchXml("drivers.xml");
    return asArray(readPath(doc, "drivers.driver")).filter(isRecord);
  }

  async getFuels(): Promise<GenericRecord[]> {
    const doc = await this.fetchXml("fuels.xml");
    return asArray(readPath(doc, "fuels.fuel")).filter(isRecord);
  }
}

function toCatalogEntries(rows: GenericRecord[], labelCandidates: string[]): CatalogEntry[] {
  return rows.map((row) => ({
    remoteId: extractEntityId(row),
    description: firstText(row, labelCandidates),
  }));
}

function normalizeFueling(source: GenericRecord): FuelingEntry {
  const vehicleNode = readPath(source, "vehicle");
  const driverNode = readPath(source, "driver");
  const pointingNode = readPath(source, "pointing");
  const reservoirNode = readPath(source, "reservoir");
  const fuelNode = readPath(source, "fuel") ?? readPath(reservoirNode, "fuel") ?? reservoirNode;

  const dateText = firstText(source, [
    "start_at",
    "end_at",
    "dt",
    "date",
    "datetime",
    "occurred_at",
    "created_at",
    "fueling_at",
    "started_at",
    "finished_at",
  ]);
  const dateTime = toDateTime(dateText);
  const dateOnly = parseDateOnly(dateText, dateTime);

  const unitValueRaw = firstDecimal(source, [
    "vl_un",
    "unit_price",
    "price_per_liter",
    "liter_price",
    "price",
  ]);
  const totalValueRaw = firstDecimal(source, [
    "vl",
    "total",
    "value",
    "amount_total",
    "total_value",
    "total_price",
    "price_total",
  ]);

  let unitValue = unitValueRaw;
  let totalValue = totalValueRaw;
  let quantity = firstDecimal(source, [
    "qt",
    "quantity",
    "liters",
    "volume",
    "fueling_volume",
    "fueling_liters",
    "total_volume",
    "amount",
    "pointing.amount",
  ]);
  if (quantity != null && quantity < 0) {
    quantity = Math.abs(quantity);
  }

  const pointingCode = firstText(source, ["station", "pointing_id"]) ?? extractEntityId(pointingNode);
  const pointingName =
    firstText(source, ["station", "pointing.reservoir.name", "pointing_name"]) ??
    extractEntityName(pointingNode);

  if (unitValue == null && totalValue != null && quantity != null && quantity > 0) {
    unitValue = totalValue / quantity;
  }
  if (totalValue == null && unitValue != null && quantity != null) {
    totalValue = unitValue * quantity;
  }

  return {
    nuntecId: firstText(source, ["id", "_id"]),
    dateTime,
    dateOnly,
    quantity,
    unitValue,
    totalValue,
    hourmeter: firstDecimal(source, ["hourmeter", "horimeter", "odometer", "contador_final", "counter_final", "counter"]),
    previousHourmeter: firstDecimal(source, ["hourmeter_previous", "previous_hourmeter", "contador_inicial", "counter_initial"]),
    vehicleCode: firstText(source, ["vehicle_id"]) ?? extractEntityId(vehicleNode),
    vehicleLabel: extractEntityName(vehicleNode) ?? firstText(source, ["vehicle_identification", "plate", "placa"]),
    driverCode: firstText(source, ["driver_id"]) ?? extractEntityId(driverNode),
    driverLabel: extractEntityName(driverNode) ?? firstText(source, ["driver_name"]),
    fuelCode: extractEntityId(fuelNode) ?? firstText(source, ["fuel_id", "reservoir_id"]),
    fuelName: extractEntityName(fuelNode) ?? firstText(source, ["fuel_name"]),
    pointingCode,
    pointingName,
  };
}

async function resolveEquipamentoByTerms(client: PoolClient, terms: string[]): Promise<number | null> {
  if (terms.length === 0) return null;
  const res = await client.query<{ id: number }>(
    `SELECT id
       FROM frota.equipamento
      WHERE upper(coalesce(placa, '')) = ANY($1)
         OR upper(coalesce(codigo, '')) = ANY($1)
         OR upper(coalesce(descricao, '')) = ANY($1)
      ORDER BY id
      LIMIT 1`,
    [terms],
  );
  return res.rows[0]?.id ?? null;
}

async function resolveMotoristaByTerms(client: PoolClient, terms: string[]): Promise<number | null> {
  if (terms.length === 0) return null;
  const res = await client.query<{ id: number }>(
    `SELECT id
       FROM frota.motorista
      WHERE upper(coalesce(nome_motorista, '')) = ANY($1)
      ORDER BY id
      LIMIT 1`,
    [terms],
  );
  return res.rows[0]?.id ?? null;
}

async function resolveEquipamentoId(client: PoolClient, code: string | null, label: string | null): Promise<number | null> {
  if (code) {
    const byCode = await client.query<{ id: number }>(
      `SELECT id
         FROM frota.equipamento
        WHERE codigo_nuntec = $1
        LIMIT 1`,
      [code],
    );
    if (byCode.rows[0]) return byCode.rows[0].id;
  }

  const terms = buildVehicleTerms(label);
  const candidateId = await resolveEquipamentoByTerms(client, terms);
  if (candidateId && code) {
    await client.query(
      `UPDATE frota.equipamento
          SET codigo_nuntec = $1,
              updated_on = now()
        WHERE id = $2
          AND (codigo_nuntec IS NULL OR codigo_nuntec <> $1)`,
      [code, candidateId],
    );
  }
  return candidateId;
}

async function resolveMotoristaId(client: PoolClient, code: string | null, label: string | null): Promise<number | null> {
  if (code) {
    const byCode = await client.query<{ id: number }>(
      `SELECT id
         FROM frota.motorista
        WHERE codigo_nuntec = $1
        LIMIT 1`,
      [code],
    );
    if (byCode.rows[0]) return byCode.rows[0].id;
  }

  const terms = buildDriverTerms(label);
  const candidateId = await resolveMotoristaByTerms(client, terms);
  if (candidateId && code) {
    await client.query(
      `UPDATE frota.motorista
          SET codigo_nuntec = $1,
              updated_on = now()
        WHERE id = $2
          AND (codigo_nuntec IS NULL OR codigo_nuntec <> $1)`,
      [code, candidateId],
    );
  }
  return candidateId;
}

async function ensurePointingId(
  client: PoolClient,
  code: string | null,
  name: string | null,
): Promise<{ id: number | null; created: boolean; updated: boolean }> {
  if (!code) return { id: null, created: false, updated: false };

  const existing = await client.query<{ id: number; nome: string | null }>(
    `SELECT id, nome
       FROM frota.ponto_abastecimento
      WHERE codigo_nuntec = $1
      ORDER BY id
      LIMIT 1`,
    [code],
  );
  if (existing.rows[0]) {
    const row = existing.rows[0];
    if (name && row.nome !== name) {
      await client.query(
        `UPDATE frota.ponto_abastecimento
            SET nome = $1,
                updated_on = now()
          WHERE id = $2`,
        [name, row.id],
      );
      return { id: row.id, created: false, updated: true };
    }
    return { id: row.id, created: false, updated: false };
  }

  const inserted = await client.query<{ id: number }>(
    `INSERT INTO frota.ponto_abastecimento
      (nome, active, codigo_nuntec, created_on, updated_on)
     VALUES ($1, true, $2, now(), now())
     RETURNING id`,
    [name ?? code, code],
  );
  return { id: inserted.rows[0].id, created: true, updated: false };
}

async function initItemLookup(client: PoolClient, rawTable: string): Promise<ItemLookupContext> {
  const table = parseTableRef(rawTable);
  if (!table) {
    return {
      enabled: false,
      hasCodigoNuntec: false,
      hasDescricao: false,
      hasItemId: false,
      itemIdRequired: false,
      warning: `Tabela de item invalida em NUNTEC_ITEM_TABLE: "${rawTable}". Use "schema.tabela".`,
    };
  }

  try {
    const columnsRes = await client.query<{ column_name: string }>(
      `SELECT column_name
         FROM information_schema.columns
        WHERE table_schema = $1
          AND table_name = $2`,
      [table.schema, table.table],
    );

    const columns = new Set(columnsRes.rows.map((r) => r.column_name));
    const hasCodigoNuntec = columns.has("codigo_nuntec");
    const hasDescricao = columns.has("descricao");
    const hasItemId = columns.has("item_id");
    let itemIdRequired = false;
    if (hasItemId) {
      const itemIdMeta = await client.query<{ is_nullable: string }>(
        `SELECT is_nullable
           FROM information_schema.columns
          WHERE table_schema = $1
            AND table_name = $2
            AND column_name = 'item_id'
          LIMIT 1`,
        [table.schema, table.table],
      );
      itemIdRequired = itemIdMeta.rows[0]?.is_nullable === "NO";
    }

    if (!columns.has("id")) {
      return {
        enabled: false,
        hasCodigoNuntec,
        hasDescricao,
        hasItemId,
        itemIdRequired,
        table,
        warning: `Tabela ${table.schema}.${table.table} nao possui coluna "id".`,
      };
    }

    if (!hasCodigoNuntec && !hasDescricao) {
      return {
        enabled: false,
        hasCodigoNuntec,
        hasDescricao,
        hasItemId,
        itemIdRequired,
        table,
        warning: `Tabela ${table.schema}.${table.table} sem colunas "codigo_nuntec" ou "descricao".`,
      };
    }

    return { enabled: true, hasCodigoNuntec, hasDescricao, hasItemId, itemIdRequired, table };
  } catch (error) {
    return {
      enabled: false,
      hasCodigoNuntec: false,
      hasDescricao: false,
      hasItemId: false,
      itemIdRequired: false,
      table,
      warning: `Nao foi possivel validar tabela ${table.schema}.${table.table}.`,
    };
  }
}

async function resolveItemId(
  client: PoolClient,
  itemCtx: ItemLookupContext,
  fuelCode: string | null,
  fuelName: string | null,
): Promise<number | null> {
  if (!itemCtx.enabled || !itemCtx.table) return null;

  if (fuelCode && itemCtx.hasCodigoNuntec) {
    const byCode = await client.query<{ resolved_item_id: number | null }>(
      `SELECT ${itemCtx.hasItemId ? "item_id" : "id"} AS resolved_item_id
         FROM ${itemCtx.table.sql}
        WHERE codigo_nuntec = $1
        ORDER BY id
        LIMIT 1`,
      [fuelCode],
    );
    if (byCode.rows[0]?.resolved_item_id != null) return byCode.rows[0].resolved_item_id;
  }

  if (fuelName && itemCtx.hasDescricao) {
    const terms = buildDriverTerms(fuelName);
    if (terms.length > 0) {
      const exact = await client.query<{ id: number; resolved_item_id: number | null; codigo_nuntec: string | null }>(
        `SELECT id,
                ${itemCtx.hasItemId ? "item_id" : "id"} AS resolved_item_id,
                ${
          itemCtx.hasCodigoNuntec ? "codigo_nuntec" : "NULL::text AS codigo_nuntec"
        }
           FROM ${itemCtx.table.sql}
          WHERE upper(coalesce(descricao, '')) = ANY($1)
          ORDER BY id
          LIMIT 1`,
        [terms],
      );
      const chosen = exact.rows[0];
      if (chosen) {
        if (fuelCode && itemCtx.hasCodigoNuntec && chosen.codigo_nuntec !== fuelCode) {
          await client.query(
            `UPDATE ${itemCtx.table.sql}
                SET codigo_nuntec = $1
              WHERE id = $2`,
            [fuelCode, chosen.id],
          );
        }
        if (chosen.resolved_item_id != null) return chosen.resolved_item_id;
      }
    }
  }

  return null;
}

async function upsertAbastecimento(
  client: PoolClient,
  payload: {
    codigoNuntec: string;
    itemId: number;
    qt: number | null;
    vlUn: number | null;
    vl: number | null;
    motoristaId: number | null;
    equipamentoId: number | null;
    pontoAbastecimentoId: number | null;
    horimetro: number | null;
    horimetroAnterior: number | null;
    consumoMedio: number | null;
    dt: Date | null;
    oldDate: string | null;
  },
): Promise<"inserted" | "updated" | "unchanged"> {
  const existing = await client.query<{ id: number }>(
    `SELECT id
       FROM frota.abastecimento
      WHERE codigo_nuntec = $1
      ORDER BY id
      LIMIT 1`,
    [payload.codigoNuntec]
  );

  if (existing.rows[0]) {
    const changed = await client.query(
      `UPDATE frota.abastecimento
          SET qt = COALESCE($2, qt),
              vl_un = COALESCE($3, vl_un),
              vl = COALESCE($4, vl),
              motorista_id = COALESCE($5, motorista_id),
              equipamento_id = COALESCE($6, equipamento_id),
              ponto_abastecimento_id = COALESCE($7, ponto_abastecimento_id),
              horimetro = COALESCE($8, horimetro),
              horimetro_anterior = COALESCE($9, horimetro_anterior),
              consumo_medio = COALESCE($10, consumo_medio),
              dt = COALESCE($11, dt),
              old__dt_1 = COALESCE($12, old__dt_1),
              item_id = COALESCE($13, item_id),
              importado = true,
              integracao = $14,
              updated_on = now()
        WHERE id = $1
          AND (
            ($2 IS NOT NULL AND qt IS DISTINCT FROM $2) OR
            ($3 IS NOT NULL AND vl_un IS DISTINCT FROM $3) OR
            ($4 IS NOT NULL AND vl IS DISTINCT FROM $4) OR
            ($5 IS NOT NULL AND motorista_id IS DISTINCT FROM $5) OR
            ($6 IS NOT NULL AND equipamento_id IS DISTINCT FROM $6) OR
            ($7 IS NOT NULL AND ponto_abastecimento_id IS DISTINCT FROM $7) OR
            ($8 IS NOT NULL AND horimetro IS DISTINCT FROM $8) OR
            ($9 IS NOT NULL AND horimetro_anterior IS DISTINCT FROM $9) OR
            ($10 IS NOT NULL AND consumo_medio IS DISTINCT FROM $10) OR
            ($11 IS NOT NULL AND dt IS DISTINCT FROM $11) OR
            ($12 IS NOT NULL AND old__dt_1 IS DISTINCT FROM $12) OR
            item_id IS DISTINCT FROM $13 OR
            importado IS DISTINCT FROM true OR
            integracao IS DISTINCT FROM $14
          )`,
      [
        existing.rows[0].id,
        payload.qt,
        payload.vlUn,
        payload.vl,
        payload.motoristaId,
        payload.equipamentoId,
        payload.pontoAbastecimentoId,
        payload.horimetro,
        payload.horimetroAnterior,
        payload.consumoMedio,
        payload.dt,
        payload.oldDate,
        payload.itemId,
        INTEGRACAO_NUNTEC,
      ],
    );
    if ((changed.rowCount ?? 0) > 0) return "updated";
    return "unchanged";
  }

  await client.query(
    `INSERT INTO frota.abastecimento
      (item_id, qt, vl_un, vl, motorista_id, equipamento_id, ponto_abastecimento_id, horimetro, horimetro_anterior,
       consumo_medio, dt, old__dt_1, importado, integracao, codigo_nuntec, created_on, updated_on)
     VALUES
      ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true, $13, $14, now(), now())`,
    [
      payload.itemId,
      payload.qt ?? 0,
      payload.vlUn,
      payload.vl,
      payload.motoristaId,
      payload.equipamentoId,
      payload.pontoAbastecimentoId,
      payload.horimetro,
      payload.horimetroAnterior,
      payload.consumoMedio,
      payload.dt,
      payload.oldDate,
      INTEGRACAO_NUNTEC,
      payload.codigoNuntec,
    ],
  );
  return "inserted";
}

async function syncCatalogs(
  client: PoolClient,
  api: NuntecApiClient,
  itemCtx: ItemLookupContext,
  config: NuntecConfig,
): Promise<NuntecCatalogSyncSummary> {
  const summary: NuntecCatalogSyncSummary = {
    vehiclesProcessed: 0,
    vehiclesUpdated: 0,
    vehiclesNotMatched: 0,
    driversProcessed: 0,
    driversUpdated: 0,
    driversNotMatched: 0,
    fuelsProcessed: 0,
    fuelsUpdated: 0,
    fuelsNotMatched: 0,
    warnings: [],
  };

  const vehicles = toCatalogEntries(await api.getVehicles(), [
    "identification",
    "name",
    "description",
    "placa",
  ]);

  for (const vehicle of vehicles) {
    summary.vehiclesProcessed += 1;
    if (!vehicle.remoteId) {
      summary.vehiclesNotMatched += 1;
      continue;
    }

    const terms = buildVehicleTerms(vehicle.description);
    const id = await resolveEquipamentoByTerms(client, terms);
    if (!id) {
      summary.vehiclesNotMatched += 1;
      continue;
    }

    const updated = await client.query(
      `UPDATE frota.equipamento
          SET codigo_nuntec = $1,
              updated_on = now()
        WHERE id = $2
          AND (codigo_nuntec IS NULL OR codigo_nuntec <> $1)`,
      [vehicle.remoteId, id],
    );
    if ((updated.rowCount ?? 0) > 0) summary.vehiclesUpdated += 1;
  }

  const drivers = toCatalogEntries(await api.getDrivers(), ["name", "nome", "identification"]);
  for (const driver of drivers) {
    summary.driversProcessed += 1;
    if (!driver.remoteId) {
      summary.driversNotMatched += 1;
      continue;
    }

    const terms = buildDriverTerms(driver.description);
    const id = await resolveMotoristaByTerms(client, terms);
    if (!id) {
      summary.driversNotMatched += 1;
      continue;
    }

    const updated = await client.query(
      `UPDATE frota.motorista
          SET codigo_nuntec = $1,
              updated_on = now()
        WHERE id = $2
          AND (codigo_nuntec IS NULL OR codigo_nuntec <> $1)`,
      [driver.remoteId, id],
    );
    if ((updated.rowCount ?? 0) > 0) summary.driversUpdated += 1;
  }

  const fuels = toCatalogEntries(await api.getFuels(), ["name", "descricao", "description"]);
  if (!itemCtx.enabled || !itemCtx.table || !itemCtx.hasDescricao) {
    summary.warnings.push(
      itemCtx.warning ??
        "Sincronizacao de combustiveis ignorada: tabela de item sem suporte para descricao.",
    );
    summary.fuelsNotMatched = fuels.length;
    summary.fuelsProcessed = fuels.length;
    return summary;
  }

  for (const fuel of fuels) {
    summary.fuelsProcessed += 1;
    if (!fuel.description) {
      summary.fuelsNotMatched += 1;
      continue;
    }

    const terms = buildDriverTerms(fuel.description);
    const row = await client.query<{ id: number; codigo_nuntec: string | null }>(
      `SELECT id, ${itemCtx.hasCodigoNuntec ? "codigo_nuntec" : "NULL::text AS codigo_nuntec"}
         FROM ${itemCtx.table.sql}
        WHERE upper(coalesce(descricao, '')) = ANY($1)
        ORDER BY id
        LIMIT 1`,
      [terms],
    );
    const found = row.rows[0];
    if (!found) {
      try {
        if (itemCtx.hasItemId && itemCtx.itemIdRequired && !config.defaultItemId) {
          summary.fuelsNotMatched += 1;
          if (summary.warnings.length < 30) {
            summary.warnings.push(
              `Combustivel "${fuel.description}" ignorado: tabela ${itemCtx.table?.schema}.${itemCtx.table?.table} exige item_id e NUNTEC_DEFAULT_ITEM_ID nao foi configurado.`,
            );
          }
          continue;
        }

        if (itemCtx.hasCodigoNuntec && fuel.remoteId && itemCtx.hasItemId) {
          const inserted = await client.query(
            `INSERT INTO ${itemCtx.table.sql} (descricao, codigo_nuntec, item_id)
             VALUES ($1, $2, $3)`,
            [fuel.description, fuel.remoteId, config.defaultItemId],
          );
          if ((inserted.rowCount ?? 0) > 0) summary.fuelsUpdated += 1;
        } else if (itemCtx.hasCodigoNuntec && fuel.remoteId) {
          const inserted = await client.query(
            `INSERT INTO ${itemCtx.table.sql} (descricao, codigo_nuntec)
             VALUES ($1, $2)`,
            [fuel.description, fuel.remoteId],
          );
          if ((inserted.rowCount ?? 0) > 0) summary.fuelsUpdated += 1;
        } else if (itemCtx.hasItemId) {
          const inserted = await client.query(
            `INSERT INTO ${itemCtx.table.sql} (descricao, item_id)
             VALUES ($1, $2)`,
            [fuel.description, config.defaultItemId],
          );
          if ((inserted.rowCount ?? 0) > 0) summary.fuelsUpdated += 1;
        } else {
          const inserted = await client.query(
            `INSERT INTO ${itemCtx.table.sql} (descricao)
             VALUES ($1)`,
            [fuel.description],
          );
          if ((inserted.rowCount ?? 0) > 0) summary.fuelsUpdated += 1;
        }
      } catch (error) {
        summary.fuelsNotMatched += 1;
        if (summary.warnings.length < 30) {
          const message = error instanceof Error ? error.message : "Erro ao inserir combustivel.";
          summary.warnings.push(`Falha ao criar combustivel "${fuel.description}": ${message}`);
        }
      }
      continue;
    }

    if (itemCtx.hasCodigoNuntec && fuel.remoteId && found.codigo_nuntec !== fuel.remoteId) {
      const updated = await client.query(
        `UPDATE ${itemCtx.table.sql}
            SET codigo_nuntec = $1
          WHERE id = $2`,
        [fuel.remoteId, found.id],
      );
      if ((updated.rowCount ?? 0) > 0) summary.fuelsUpdated += 1;
    }
  }

  return summary;
}

async function importFuelings(
  client: PoolClient,
  api: NuntecApiClient,
  itemCtx: ItemLookupContext,
  config: NuntecConfig,
  startAt: string,
  endAt: string,
): Promise<NuntecFuelingImportSummary> {
  const summary: NuntecFuelingImportSummary = {
    processed: 0,
    inserted: 0,
    updated: 0,
    skippedMissingNuntecId: 0,
    skippedMissingItem: 0,
    skippedByError: 0,
    pointingsCreated: 0,
    pointingsUpdated: 0,
    warnings: [],
  };

  if (itemCtx.warning) {
    summary.warnings.push(itemCtx.warning);
  }

  const rows = await api.getFuelings(startAt, endAt);
  for (const raw of rows) {
    summary.processed += 1;

    const entry = normalizeFueling(raw);
    if (!entry.nuntecId) {
      summary.skippedMissingNuntecId += 1;
      continue;
    }

    try {
      const equipamentoId = await resolveEquipamentoId(client, entry.vehicleCode, entry.vehicleLabel);
      const motoristaId = await resolveMotoristaId(client, entry.driverCode, entry.driverLabel);
      const pointing = await ensurePointingId(client, entry.pointingCode, entry.pointingName);
      if (pointing.created) summary.pointingsCreated += 1;
      if (pointing.updated) summary.pointingsUpdated += 1;

      let itemId = await resolveItemId(client, itemCtx, entry.fuelCode, entry.fuelName);
      if (!itemId && config.defaultItemId) {
        itemId = config.defaultItemId;
      }
      if (!itemId) {
        summary.skippedMissingItem += 1;
        continue;
      }

      const qt = entry.quantity;
      const consumoMedio =
        entry.hourmeter != null &&
        entry.previousHourmeter != null &&
        qt != null &&
        qt > 0 &&
        entry.hourmeter >= entry.previousHourmeter
          ? (entry.hourmeter - entry.previousHourmeter) / qt
          : null;

      const status = await upsertAbastecimento(client, {
        codigoNuntec: entry.nuntecId,
        itemId,
        qt,
        vlUn: entry.unitValue,
        vl: entry.totalValue,
        motoristaId,
        equipamentoId,
        pontoAbastecimentoId: pointing.id,
        horimetro: entry.hourmeter,
        horimetroAnterior: entry.previousHourmeter,
        consumoMedio,
        dt: entry.dateTime,
        oldDate: entry.dateOnly,
      });

      if (status === "inserted") summary.inserted += 1;
      if (status === "updated") summary.updated += 1;
    } catch (error) {
      summary.skippedByError += 1;
      if (summary.warnings.length < 30) {
        const message = error instanceof Error ? error.message : "Erro desconhecido.";
        summary.warnings.push(`Falha no abastecimento ${entry.nuntecId}: ${message}`);
      }
    }
  }

  return summary;
}

function getRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} nao configurada.`);
  }
  return value;
}

function loadConfig(): NuntecConfig {
  const defaultItemIdRaw = process.env.NUNTEC_DEFAULT_ITEM_ID?.trim();
  const defaultItemId =
    defaultItemIdRaw && Number.isFinite(Number(defaultItemIdRaw))
      ? Number.parseInt(defaultItemIdRaw, 10)
      : null;
  const requestTimeoutMsRaw = Number.parseInt(process.env.NUNTEC_REQUEST_TIMEOUT_MS?.trim() ?? "", 10);
  const requestTimeoutMs = Number.isFinite(requestTimeoutMsRaw) && requestTimeoutMsRaw > 0 ? requestTimeoutMsRaw : 60_000;

  return {
    baseUrl: process.env.NUNTEC_BASE_URL?.trim() || DEFAULT_BASE_URL,
    username: getRequiredEnv("NUNTEC_USERNAME"),
    password: getRequiredEnv("NUNTEC_PASSWORD"),
    requestTimeoutMs,
    timezone: process.env.NUNTEC_TIMEZONE?.trim() || "America/Sao_Paulo",
    defaultItemId,
    defaultStartAt: process.env.NUNTEC_IMPORT_START_AT?.trim() || DEFAULT_START_AT,
    itemTable: process.env.NUNTEC_ITEM_TABLE?.trim() || "produto.item",
  };
}

function getDateInTimezone(timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  if (year && month && day) return `${year}-${month}-${day}`;
  return new Date().toISOString().slice(0, 10);
}

export async function runNuntecIntegration(input: NuntecRunInput = {}): Promise<NuntecRunSummary> {
  const config = loadConfig();
  const startAt = safeDateInput(input.startAt) ?? safeDateInput(config.defaultStartAt) ?? DEFAULT_START_AT;
  const endAt = safeDateInput(input.endAt) ?? getDateInTimezone(config.timezone);
  const syncCatalogsEnabled = input.syncCatalogs ?? true;
  const importFuelingsEnabled = input.importFuelings ?? true;

  const pool = getPgPool();
  const client = await pool.connect();
  const api = new NuntecApiClient(config);

  try {
    const itemCtx = await initItemLookup(client, config.itemTable);
    const response: NuntecRunSummary = {
      startAt,
      endAt,
      syncCatalogs: syncCatalogsEnabled,
      importFuelings: importFuelingsEnabled,
    };

    if (syncCatalogsEnabled) {
      response.catalogs = await syncCatalogs(client, api, itemCtx, config);
    }

    if (importFuelingsEnabled) {
      response.fuelings = await importFuelings(client, api, itemCtx, config, startAt, endAt);
    }

    return response;
  } finally {
    client.release();
  }
}
