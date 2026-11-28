import { useEffect, useState } from "react";
import api from "../../services/api";

export function useResidentAllocations(includeHistory = false) {
  const [result, setResult] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const read = path => api.get(path, { signal: controller.signal }).then(response => response.data);
    const requests = [read("/resident/schedule")];
    if (includeHistory) requests.push(read("/resident/history"));
    Promise.all(requests).then(([schedule, history]) => {
      setResult({ data: { ...schedule, history: history?.history ?? [] } });
    }).catch(() => { if (!controller.signal.aborted) setResult({ error: true }); });
    return () => controller.abort();
  }, [includeHistory, attempt]);
  return { ...result, retry: () => { setResult({}); setAttempt(count => count + 1); } };
}
