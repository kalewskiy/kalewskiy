const DOMAIN = process.env["EXPO_PUBLIC_DOMAIN"];
const API_BASE = DOMAIN ? `https://${DOMAIN}/api/mobile` : "/api/mobile";

export interface StatsResponse {
  user: string;
  todayCount: number;
  dailyLimit: number;
  history: { day: string; count: number }[];
  totalPacks: number;
  totalSpent: number;
  packPrice: number;
  itemLabel: string;
  partnerName: string;
  partnerCount: number;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = (await res.json()) as T;
  if (!res.ok) throw data;
  return data;
}

export const api = {
  getStats: (user: string): Promise<StatsResponse> =>
    request(`/stats?user=${user}`),

  smoke: (user: string): Promise<{ success: boolean; newCount: number }> =>
    request("/smoke", {
      method: "POST",
      body: JSON.stringify({ user }),
    }),

  undo: (user: string): Promise<{ success: boolean }> =>
    request("/undo", {
      method: "POST",
      body: JSON.stringify({ user }),
    }),

  logPack: (user: string): Promise<{ success: boolean }> =>
    request("/pack", {
      method: "POST",
      body: JSON.stringify({ user }),
    }),
};
