/**
 * Data adapter: the ONE place the app touches storage.
 *
 * To integrate a real patient response dataset:
 *   1. Set VITE_DATA_SOURCE=api and VITE_API_URL in .env
 *   2. Make your service return rows for GET {VITE_API_URL}/responses
 *      (adjust COLUMN_MAP below to your column names)
 *   3. Optionally accept POST {VITE_API_URL}/responses for the entry form
 * No page or chart code needs to change.
 */
import { generateSyntheticRecords } from './syntheticData.js';
import { normalizeRecord } from './schema.js';

const STORAGE_KEY = 'pharmapredict.submitted.v1';

function readSubmitted() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
function writeSubmitted(rows) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
  } catch {
    /* storage unavailable: submissions last for this session only */
    memoryFallback = rows;
  }
}
let memoryFallback = [];

/** Local demo adapter: synthetic seed + responses saved in this browser. */
export const localAdapter = {
  id: 'local',
  label: 'Synthetic demo dataset + browser storage',
  isSynthetic: true,
  async list() {
    const submitted = readSubmitted();
    return [...generateSyntheticRecords(), ...(submitted.length ? submitted : memoryFallback)];
  },
  async add(record) {
    const rows = [...readSubmitted(), { ...record, dataSource: 'submitted-demo' }];
    writeSubmitted(rows);
  },
  async reset() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    memoryFallback = [];
  },
};

/** Map OUR field names -> YOUR column names when integrating a real dataset. */
const COLUMN_MAP = {
  // id: 'participant_code',
  // medication: 'drug_name',
};

/** REST adapter for a real dataset service. */
export function createApiAdapter(baseUrl) {
  return {
    id: 'api',
    label: `External dataset (${baseUrl})`,
    isSynthetic: false,
    async list() {
      const res = await fetch(`${baseUrl}/responses`);
      if (!res.ok) throw new Error(`Dataset request failed (${res.status})`);
      const rows = await res.json();
      return rows.map((r) => normalizeRecord(r, COLUMN_MAP));
    },
    async add(record) {
      const res = await fetch(`${baseUrl}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
      if (!res.ok) throw new Error(`Submit failed (${res.status})`);
    },
    async reset() {
      /* not supported on a real dataset */
    },
  };
}

export const adapter =
  import.meta.env.VITE_DATA_SOURCE === 'api' && import.meta.env.VITE_API_URL
    ? createApiAdapter(import.meta.env.VITE_API_URL)
    : localAdapter;
