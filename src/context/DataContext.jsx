import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { adapter } from '../data/dataAdapter.js';
import { derive } from '../data/schema.js';

const Ctx = createContext(null);
export const useData = () => useContext(Ctx);

export function DataProvider({ children }) {
  const [raw, setRaw] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const refresh = useCallback(async () => {
    try {
      setRaw(await adapter.list());
      setError(null);
    } catch (e) {
      setError(e.message || 'Could not load data');
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const records = useMemo(() => raw.map(derive), [raw]);
  const medications = useMemo(() => [...new Set(records.map((r) => r.medication))].sort(), [records]);
  const indications = useMemo(() => [...new Set(records.map((r) => r.indication))].sort(), [records]);

  const notify = useCallback((message, kind = 'ok') => setToast({ message, kind, id: Date.now() }), []);

  const addRecord = useCallback(async (rec) => {
    await adapter.add(rec);
    await refresh();
  }, [refresh]);

  const resetData = useCallback(async () => {
    await adapter.reset();
    await refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({
      records, medications, indications, loading, error, toast, notify, addRecord, resetData,
      source: { label: adapter.label, isSynthetic: adapter.isSynthetic },
      submittedCount: records.filter((r) => r.dataSource === 'submitted-demo').length,
    }),
    [records, medications, indications, loading, error, toast, notify, addRecord, resetData]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
