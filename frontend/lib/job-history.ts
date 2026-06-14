// localStorage-backed job history. Drives /dashboard/jobs and persists each
// completed inference (local or delegated) so the user can browse it later.

export type JobRecord = {
  request_id: string;
  pool: string;
  model: string;
  prompt: string;
  status: "complete" | "error";
  tokens?: number;
  duration_s?: number;
  tokens_per_sec?: number;
  /** Routing decision: "local" or "delegate". */
  target?: string;
  output?: string;
  error?: string;
  ts: number; // ms epoch when it finished
};

const KEY = "cp_job_history_v1";
const MAX = 100;

export function listJobs(): JobRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr;
  } catch {
    return [];
  }
}

export function saveJob(j: JobRecord): void {
  if (typeof window === "undefined") return;
  const all = listJobs();
  const next = [j, ...all.filter((x) => x.request_id !== j.request_id)].slice(0, MAX);
  window.localStorage.setItem(KEY, JSON.stringify(next));
}

export function clearJobs(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
}

export function ago(ts: number): string {
  const diff = Date.now() - ts;
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}
