import { Router } from "express";
import pg from "pg";
import { logger } from "../lib/logger";

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env["DATABASE_URL"] });

const MOBILE_USERS = {
  sasha: { id: 100001, name: "Саша", packPrice: 1250, itemLabel: "пачек сигарет" },
  vera: { id: 100002, name: "Вера", packPrice: 1150, itemLabel: "пачек стиков" },
} as const;
type UserKey = keyof typeof MOBILE_USERS;

const DAILY_LIMIT = 20;

async function ensureUser(key: UserKey): Promise<void> {
  const u = MOBILE_USERS[key];
  await pool.query(
    `INSERT INTO bot_users (telegram_id, name) VALUES ($1, $2) ON CONFLICT (telegram_id) DO NOTHING`,
    [u.id, u.name],
  );
}

function mskDate(): string {
  return `(CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Moscow')::date`;
}

const router = Router();

router.get("/mobile/stats", async (req, res) => {
  const userKey = req.query["user"] as UserKey;
  if (!MOBILE_USERS[userKey]) {
    res.status(400).json({ error: "Invalid user" });
    return;
  }
  const user = MOBILE_USERS[userKey];
  const partnerKey: UserKey = userKey === "sasha" ? "vera" : "sasha";
  const partner = MOBILE_USERS[partnerKey];

  await Promise.all([ensureUser(userKey), ensureUser(partnerKey)]);

  const todayRes = await pool.query<{ count: string }>(
    `SELECT COUNT(*) as count FROM cigarette_logs WHERE telegram_id = $1 AND smoked_at::date = ${mskDate()}`,
    [user.id],
  );
  const todayCount = parseInt(todayRes.rows[0]?.count ?? "0", 10);

  const historyRes = await pool.query<{ day: string; count: string }>(
    `SELECT TO_CHAR(d.day, 'YYYY-MM-DD') as day, COALESCE(COUNT(l.id), 0) as count
     FROM generate_series(
       (${mskDate()} - INTERVAL '6 days')::date,
       ${mskDate()},
       '1 day'
     ) AS d(day)
     LEFT JOIN cigarette_logs l ON l.telegram_id = $1 AND l.smoked_at::date = d.day
     GROUP BY d.day ORDER BY d.day ASC`,
    [user.id],
  );
  const history = historyRes.rows.map((r) => ({
    day: r.day,
    count: parseInt(r.count, 10),
  }));

  const packRes = await pool.query<{ total: string }>(
    "SELECT COUNT(*) as total FROM pack_purchases WHERE telegram_id = $1",
    [user.id],
  );
  const totalPacks = parseInt(packRes.rows[0]?.total ?? "0", 10);

  const partnerTodayRes = await pool.query<{ count: string }>(
    `SELECT COUNT(*) as count FROM cigarette_logs WHERE telegram_id = $1 AND smoked_at::date = ${mskDate()}`,
    [partner.id],
  );
  const partnerCount = parseInt(partnerTodayRes.rows[0]?.count ?? "0", 10);

  res.json({
    user: user.name,
    todayCount,
    dailyLimit: DAILY_LIMIT,
    history,
    totalPacks,
    totalSpent: totalPacks * user.packPrice,
    packPrice: user.packPrice,
    itemLabel: user.itemLabel,
    partnerName: partner.name,
    partnerCount,
  });
});

router.post("/mobile/smoke", async (req, res) => {
  const { user: userKey } = req.body as { user: UserKey };
  if (!MOBILE_USERS[userKey]) {
    res.status(400).json({ error: "Invalid user" });
    return;
  }
  const user = MOBILE_USERS[userKey];
  await ensureUser(userKey);

  const todayRes = await pool.query<{ count: string }>(
    `SELECT COUNT(*) as count FROM cigarette_logs WHERE telegram_id = $1 AND smoked_at::date = ${mskDate()}`,
    [user.id],
  );
  const todayCount = parseInt(todayRes.rows[0]?.count ?? "0", 10);

  if (todayCount >= DAILY_LIMIT) {
    res.status(400).json({ error: "daily_limit", message: "Лимит на сегодня исчерпан!" });
    return;
  }

  await pool.query("INSERT INTO cigarette_logs (telegram_id) VALUES ($1)", [user.id]);
  logger.info({ user: user.name, newCount: todayCount + 1 }, "Mobile smoke logged");
  res.json({ success: true, newCount: todayCount + 1 });
});

router.post("/mobile/undo", async (req, res) => {
  const { user: userKey } = req.body as { user: UserKey };
  if (!MOBILE_USERS[userKey]) {
    res.status(400).json({ error: "Invalid user" });
    return;
  }
  const user = MOBILE_USERS[userKey];

  const lastRes = await pool.query<{ id: number }>(
    "SELECT id FROM cigarette_logs WHERE telegram_id = $1 ORDER BY smoked_at DESC LIMIT 1",
    [user.id],
  );
  if (!lastRes.rows[0]) {
    res.status(400).json({ error: "nothing_to_undo" });
    return;
  }

  await pool.query("DELETE FROM cigarette_logs WHERE id = $1", [lastRes.rows[0].id]);
  logger.info({ user: user.name }, "Mobile smoke undone");
  res.json({ success: true });
});

router.post("/mobile/pack", async (req, res) => {
  const { user: userKey } = req.body as { user: UserKey };
  if (!MOBILE_USERS[userKey]) {
    res.status(400).json({ error: "Invalid user" });
    return;
  }
  const user = MOBILE_USERS[userKey];
  await ensureUser(userKey);
  await pool.query("INSERT INTO pack_purchases (telegram_id) VALUES ($1)", [user.id]);
  logger.info({ user: user.name }, "Mobile pack logged");
  res.json({ success: true });
});

export default router;
