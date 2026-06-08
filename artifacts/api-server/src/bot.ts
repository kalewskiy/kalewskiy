import TelegramBot from "node-telegram-bot-api";
import cron from "node-cron";
import pg from "pg";
import { logger } from "./lib/logger";

const { Pool } = pg;

const TOKEN = process.env["TELEGRAM_BOT_TOKEN"];
if (!TOKEN) {
  throw new Error("TELEGRAM_BOT_TOKEN is required");
}

const pool = new Pool({ connectionString: process.env["DATABASE_URL"] });

async function initDatabase(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bot_users (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS cigarette_logs (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      smoked_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_cigarette_logs_date ON cigarette_logs (telegram_id, smoked_at);
    CREATE TABLE IF NOT EXISTS pack_purchases (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      purchased_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_pack_purchases_user ON pack_purchases (telegram_id, purchased_at);
  `);
  logger.info("Database tables initialized");
}

const DAILY_LIMIT = 20;
const NAMES = { sasha: "Саша", vera: "Вера" };

const CURRENCY = "₸";

const PACK_PRICE: Record<string, number> = {
  "Саша": 1250,
  "Вера": 1150,
};
const PACK_LABEL: Record<string, string> = {
  "Саша": "пачку сигарет",
  "Вера": "пачку стиков",
};
const PACK_LABEL_STATS: Record<string, string> = {
  "Саша": "пачек сигарет",
  "Вера": "пачек стиков",
};

type UserName = "Саша" | "Вера";

async function getUser(telegramId: number): Promise<{ telegram_id: number; name: string } | null> {
  const res = await pool.query<{ telegram_id: number; name: string }>(
    "SELECT telegram_id, name FROM bot_users WHERE telegram_id = $1",
    [telegramId]
  );
  return res.rows[0] ?? null;
}

async function getOtherUser(telegramId: number): Promise<{ telegram_id: number; name: string } | null> {
  const res = await pool.query<{ telegram_id: number; name: string }>(
    "SELECT telegram_id, name FROM bot_users WHERE telegram_id != $1 LIMIT 1",
    [telegramId]
  );
  return res.rows[0] ?? null;
}

async function getTodayCount(telegramId: number): Promise<number> {
  const res = await pool.query<{ count: string }>(
    "SELECT COUNT(*) as count FROM cigarette_logs WHERE telegram_id = $1 AND smoked_at::date = CURRENT_DATE",
    [telegramId]
  );
  return parseInt(res.rows[0]?.count ?? "0", 10);
}

type DayRow = { day: string; name: string; count: number };

async function get7DayHistory(): Promise<DayRow[]> {
  const res = await pool.query<{ day: string; name: string; count: string }>(
    `SELECT
       TO_CHAR(d.day, 'YYYY-MM-DD') as day,
       u.name,
       COALESCE(COUNT(l.id), 0) as count
     FROM generate_series(
       (CURRENT_DATE - INTERVAL '6 days')::date,
       CURRENT_DATE,
       '1 day'
     ) AS d(day)
     CROSS JOIN bot_users u
     LEFT JOIN cigarette_logs l
       ON l.telegram_id = u.telegram_id
      AND l.smoked_at::date = d.day
     GROUP BY d.day, u.telegram_id, u.name
     ORDER BY d.day ASC, u.name ASC`
  );
  return res.rows.map((r) => ({ day: r.day, name: r.name, count: parseInt(r.count, 10) }));
}

type MoneyStats = {
  telegram_id: number;
  name: string;
  total_packs: number;
  total_spent: number;
  today_packs: number;
  today_spent: number;
};

async function getMoneyStats(): Promise<MoneyStats[]> {
  const res = await pool.query<{
    telegram_id: number;
    name: string;
    total_packs: string;
    today_packs: string;
  }>(
    `SELECT u.telegram_id, u.name,
       COUNT(p.id) as total_packs,
       COUNT(p.id) FILTER (WHERE p.purchased_at::date = CURRENT_DATE) as today_packs
     FROM bot_users u
     LEFT JOIN pack_purchases p ON p.telegram_id = u.telegram_id
     GROUP BY u.telegram_id, u.name`
  );
  return res.rows.map((r) => {
    const price = PACK_PRICE[r.name] ?? 0;
    const totalPacks = parseInt(r.total_packs, 10);
    const todayPacks = parseInt(r.today_packs, 10);
    return {
      telegram_id: r.telegram_id,
      name: r.name,
      total_packs: totalPacks,
      total_spent: totalPacks * price,
      today_packs: todayPacks,
      today_spent: todayPacks * price,
    };
  });
}

async function getAllTodayCounts(): Promise<{ telegram_id: number; name: string; count: number }[]> {
  const res = await pool.query<{ telegram_id: number; name: string; count: string }>(
    `SELECT u.telegram_id, u.name, COUNT(l.id) as count
     FROM bot_users u
     LEFT JOIN cigarette_logs l 
       ON l.telegram_id = u.telegram_id AND l.smoked_at::date = CURRENT_DATE
     GROUP BY u.telegram_id, u.name
     ORDER BY count DESC`
  );
  return res.rows.map((r) => ({ ...r, count: parseInt(r.count, 10) }));
}

const DAYS_RU = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

function formatHistoryMessage(rows: DayRow[]): string {
  if (rows.length === 0) return "📅 Нет данных за последние 7 дней.";

  const byDay = new Map<string, Map<string, number>>();
  const names = new Set<string>();

  for (const r of rows) {
    names.add(r.name);
    if (!byDay.has(r.day)) byDay.set(r.day, new Map());
    byDay.get(r.day)!.set(r.name, r.count);
  }

  const nameList = Array.from(names).sort();
  let msg = "📅 История за 7 дней:\n\n";

  for (const [day, counts] of byDay) {
    const date = new Date(day + "T12:00:00Z");
    const dowRu = DAYS_RU[date.getUTCDay()];
    const dateLabel = `${date.getUTCDate().toString().padStart(2, "0")}.${(date.getUTCMonth() + 1).toString().padStart(2, "0")} (${dowRu})`;

    const parts = nameList.map((name) => {
      const cnt = counts.get(name) ?? 0;
      return `${name}: ${cnt}`;
    });

    const total = nameList.reduce((sum, n) => sum + (counts.get(n) ?? 0), 0);
    const bar = "🚬".repeat(Math.min(total, 10)) + (total > 10 ? `+${total - 10}` : "");
    msg += `${dateLabel}  ${parts.join("  |  ")}  ${bar || "—"}\n`;
  }

  const totals = nameList.map((name) => {
    const total = rows.filter((r) => r.name === name).reduce((s, r) => s + r.count, 0);
    return `${name}: ${total}`;
  });
  msg += `\n📦 Итого за 7 дней:\n${totals.join("\n")}`;

  return msg;
}

function mainKeyboard() {
  return {
    reply_markup: {
      keyboard: [
        [{ text: "🚬 Покурил(а)" }, { text: "👋 Го курить!" }],
        [{ text: "📊 Статистика сегодня" }, { text: "📅 История (7 дней)" }],
        [{ text: "💰 Купил(а) пачку" }, { text: "💵 Деньги" }],
        [{ text: "↩️ Отмена последней" }],
      ],
      resize_keyboard: true,
      persistent: true,
    },
  };
}

function registrationKeyboard() {
  return {
    reply_markup: {
      keyboard: [[{ text: "Я Саша" }, { text: "Я Вера" }]],
      resize_keyboard: true,
      one_time_keyboard: true,
    },
  };
}

function progressBar(count: number, limit: number): string {
  const filled = Math.min(count, limit);
  const empty = Math.max(0, limit - filled);
  return "🟥".repeat(filled) + "⬜".repeat(empty);
}

export async function startBot(): Promise<void> {
  await initDatabase();

  const bot = new TelegramBot(TOKEN!, { polling: true });

  logger.info("Telegram bot started with polling");

  bot.onText(/\/история/, async (msg) => {
    const chatId = msg.chat.id;
    const telegramId = msg.from?.id;
    if (!telegramId) return;
    const user = await getUser(telegramId);
    if (!user) {
      await bot.sendMessage(chatId, "Сначала нажми /start чтобы зарегистрироваться.");
      return;
    }
    const rows = await get7DayHistory();
    await bot.sendMessage(chatId, formatHistoryMessage(rows), mainKeyboard() as any);
  });

  bot.onText(/\/start/, async (msg) => {
    const chatId = msg.chat.id;
    const telegramId = msg.from?.id;
    if (!telegramId) return;

    const existing = await getUser(telegramId);
    if (existing) {
      await bot.sendMessage(
        chatId,
        `👋 Привет снова, ${existing.name}! Ты уже зарегистрирован(а).`,
        mainKeyboard()
      );
      return;
    }

    await bot.sendMessage(
      chatId,
      "👋 Привет! Кто ты?",
      registrationKeyboard()
    );
  });

  bot.on("message", async (msg) => {
    const chatId = msg.chat.id;
    const telegramId = msg.from?.id;
    const text = msg.text;
    if (!telegramId || !text) return;

    if (text === "/start") return;

    if (text === "Я Саша" || text === "Я Вера") {
      const existing = await getUser(telegramId);
      if (existing) {
        await bot.sendMessage(chatId, `Ты уже зарегистрирован(а) как ${existing.name}!`, mainKeyboard());
        return;
      }

      const name = text === "Я Саша" ? NAMES.sasha : NAMES.vera;

      const alreadyTaken = await pool.query("SELECT telegram_id FROM bot_users WHERE name = $1", [name]);
      if (alreadyTaken.rows.length > 0) {
        await bot.sendMessage(chatId, `❌ ${name} уже зарегистрирован(а). Выбери другое имя.`, registrationKeyboard());
        return;
      }

      await pool.query("INSERT INTO bot_users (telegram_id, name) VALUES ($1, $2)", [telegramId, name]);
      logger.info({ telegramId, name }, "User registered");

      await bot.sendMessage(chatId, `✅ Отлично, ${name}! Теперь ты в системе 🎉`, mainKeyboard());

      const other = await getOtherUser(telegramId);
      if (other) {
        await bot.sendMessage(
          other.telegram_id,
          `📣 ${name} только что подключился(ась) к боту!`
        );
      }
      return;
    }

    const user = await getUser(telegramId);
    if (!user) {
      await bot.sendMessage(chatId, "Сначала нажми /start чтобы зарегистрироваться.", registrationKeyboard());
      return;
    }

    if (text === "🚬 Покурил(а)") {
      const todayCount = await getTodayCount(telegramId);

      if (todayCount >= DAILY_LIMIT) {
        await bot.sendMessage(
          chatId,
          `🛑 ${user.name}, ты достиг(ла) лимита ${DAILY_LIMIT} сигарет на сегодня! Хватит курить 🙅`
        );
        return;
      }

      await pool.query("INSERT INTO cigarette_logs (telegram_id) VALUES ($1)", [telegramId]);
      const newCount = todayCount + 1;
      const remaining = DAILY_LIMIT - newCount;
      const bar = progressBar(newCount, DAILY_LIMIT);

      const selfMsg =
        `✅ Записано! Сегодня ты покурил(а) уже ${newCount} раз.\n` +
        `${bar}\n` +
        `Осталось: ${remaining} из ${DAILY_LIMIT}`;

      await bot.sendMessage(chatId, selfMsg, mainKeyboard() as any);

      const other = await getOtherUser(telegramId);
      if (other) {
        const otherMsg =
          `🚬 ${user.name} только что покурил(а)! (${newCount} за сегодня)\n${bar}`;
        await bot.sendMessage(other.telegram_id, otherMsg);
      }

      if (newCount >= DAILY_LIMIT) {
        await bot.sendMessage(chatId, `⚠️ Это была последняя сигарета на сегодня! Лимит ${DAILY_LIMIT} исчерпан.`);
        if (other) {
          await bot.sendMessage(
            other.telegram_id,
            `⚠️ ${user.name} достиг(ла) дневного лимита ${DAILY_LIMIT} сигарет!`
          );
        }
      }
      return;
    }

    if (text === "👋 Го курить!") {
      const other = await getOtherUser(telegramId);
      if (!other) {
        await bot.sendMessage(chatId, "😅 Второй пользователь ещё не зарегистрирован. Попроси его написать /start.");
        return;
      }

      const todayCount = await getTodayCount(telegramId);
      if (todayCount >= DAILY_LIMIT) {
        await bot.sendMessage(chatId, `🛑 У тебя лимит исчерпан — ${DAILY_LIMIT} сигарет! Тебе уже хватит 😅`);
        return;
      }

      await bot.sendMessage(chatId, `📨 Отправил(а) приглашение для ${other.name}!`);
      await bot.sendMessage(
        other.telegram_id,
        `👋 ${user.name} зовёт тебя покурить! Го? 🚬`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: "✅ Иду!", callback_data: "accept_smoke" },
                { text: "❌ Не могу", callback_data: "decline_smoke" },
              ],
            ],
          },
        }
      );
      return;
    }

    if (text === "📊 Статистика сегодня") {
      const stats = await getAllTodayCounts();
      let msg = "📊 Статистика за сегодня:\n\n";
      for (const s of stats) {
        const bar = progressBar(s.count, DAILY_LIMIT);
        msg += `${s.name}: ${s.count}/${DAILY_LIMIT} сигарет\n${bar}\n\n`;
      }
      if (stats.length === 0) {
        msg += "Пока никто не зарегистрирован.";
      }
      await bot.sendMessage(chatId, msg.trim(), mainKeyboard() as any);
      return;
    }

    if (text === "📅 История (7 дней)" || text === "/история") {
      const rows = await get7DayHistory();
      await bot.sendMessage(chatId, formatHistoryMessage(rows), mainKeyboard() as any);
      return;
    }

    if (text === "↩️ Отмена последней") {
      const res = await pool.query<{ id: number }>(
        `SELECT id FROM cigarette_logs
         WHERE telegram_id = $1 AND smoked_at::date = CURRENT_DATE
         ORDER BY smoked_at DESC LIMIT 1`,
        [telegramId]
      );
      const last = res.rows[0];
      if (!last) {
        await bot.sendMessage(chatId, "🤷 Нечего отменять — сегодня ты ещё не курил(а).", mainKeyboard() as any);
        return;
      }

      await pool.query("DELETE FROM cigarette_logs WHERE id = $1", [last.id]);
      const newCount = await getTodayCount(telegramId);
      const bar = progressBar(newCount, DAILY_LIMIT);

      await bot.sendMessage(
        chatId,
        `↩️ Последняя сигарета отменена!\n\nТеперь у тебя ${newCount}/${DAILY_LIMIT} за сегодня.\n${bar}`,
        mainKeyboard() as any
      );

      const other = await getOtherUser(telegramId);
      if (other) {
        await bot.sendMessage(
          other.telegram_id,
          `↩️ ${user.name} отменил(а) последнюю сигарету. Теперь у него/неё ${newCount}/${DAILY_LIMIT}.`
        );
      }
      return;
    }

    if (text === "💰 Купил(а) пачку") {
      const price = PACK_PRICE[user.name] ?? 0;
      const label = PACK_LABEL[user.name] ?? "пачку";

      await pool.query("INSERT INTO pack_purchases (telegram_id) VALUES ($1)", [telegramId]);

      const allStats = await getMoneyStats();
      const myStats = allStats.find((s) => s.telegram_id === telegramId);
      const totalPacks = myStats?.total_packs ?? 1;
      const totalSpent = myStats?.total_spent ?? price;

      const selfMsg =
        `🛒 Записал(а)! Ты купил(а) ${label} за ${price} ${CURRENCY}.\n\n` +
        `📦 Всего пачек куплено: ${totalPacks}\n` +
        `💸 Потрачено всего: ${totalSpent.toLocaleString("ru-RU")} ${CURRENCY}`;
      await bot.sendMessage(chatId, selfMsg, mainKeyboard() as any);

      const other = await getOtherUser(telegramId);
      if (other) {
        await bot.sendMessage(
          other.telegram_id,
          `🛒 ${user.name} купил(а) ${label} за ${price} ${CURRENCY}`
        );
      }
      return;
    }

    if (text === "💵 Деньги" || text === "/деньги") {
      const stats = await getMoneyStats();
      if (stats.length === 0) {
        await bot.sendMessage(chatId, "Нет данных — никто ещё не покупал пачки.");
        return;
      }

      let msg = "💵 Статистика по деньгам:\n\n";
      let grandTotal = 0;
      for (const s of stats) {
        const price = PACK_PRICE[s.name] ?? 0;
        const label = PACK_LABEL[s.name] ?? "пачка";
        grandTotal += s.total_spent;
        msg +=
          `👤 ${s.name} (${PACK_LABEL_STATS[s.name] ?? label}, ${price} ${CURRENCY}/шт.)\n` +
          `  Сегодня: ${s.today_packs} пач. = ${s.today_spent.toLocaleString("ru-RU")} ${CURRENCY}\n` +
          `  За всё время: ${s.total_packs} пач. = ${s.total_spent.toLocaleString("ru-RU")} ${CURRENCY}\n\n`;
      }
      msg += `💰 Итого потрачено на двоих: ${grandTotal.toLocaleString("ru-RU")} ${CURRENCY}`;
      await bot.sendMessage(chatId, msg.trim(), mainKeyboard() as any);
      return;
    }
  });

  bot.on("callback_query", async (query) => {
    const chatId = query.message?.chat.id;
    const telegramId = query.from?.id;
    if (!chatId || !telegramId) return;

    const user = await getUser(telegramId);
    const other = user ? await getOtherUser(telegramId) : null;

    if (query.data === "accept_smoke") {
      await bot.answerCallbackQuery(query.id, { text: "Идёшь курить! 🚬" });
      await bot.sendMessage(chatId, "✅ Отлично! Идёшь курить 🚬 Не забудь нажать 'Покурил(а)' когда закончишь!", mainKeyboard() as any);
      if (other) {
        await bot.sendMessage(other.telegram_id, `✅ ${user!.name} согласился(ась)! Идёт курить 🚬`);
      }
    } else if (query.data === "decline_smoke") {
      await bot.answerCallbackQuery(query.id, { text: "Отказался(ась)" });
      await bot.sendMessage(chatId, "❌ Ты отказался(ась) от приглашения.");
      if (other) {
        await bot.sendMessage(other.telegram_id, `❌ ${user!.name} не может сейчас покурить.`);
      }
    }
  });

  bot.on("polling_error", (err) => {
    logger.error({ err }, "Telegram polling error");
  });

  scheduleDailyStats(bot);
}

function scheduleDailyStats(bot: TelegramBot): void {
  cron.schedule("0 21 * * *", async () => {
    logger.info("Sending daily statistics");
    try {
      const stats = await getAllTodayCounts();
      if (stats.length === 0) return;

      let msg = "🌙 Итоги дня:\n\n";
      for (const s of stats) {
        const bar = progressBar(s.count, DAILY_LIMIT);
        msg += `${s.name}: ${s.count}/${DAILY_LIMIT} сигарет\n${bar}\n\n`;
      }

      const maxCount = Math.max(...stats.map((s) => s.count));
      const leader = stats.find((s) => s.count === maxCount);
      if (leader && stats.length > 1) {
        msg += `🏆 Сегодня больше всех курил(а): ${leader.name} (${leader.count} сиг.)`;
      }

      for (const s of stats) {
        await bot.sendMessage(s.telegram_id, msg.trim());
      }
    } catch (err) {
      logger.error({ err }, "Error sending daily stats");
    }
  }, {
    timezone: "Europe/Moscow"
  });

  logger.info("Daily stats cron scheduled at 21:00 Moscow time");

  cron.schedule("0 20 * * 0", async () => {
    logger.info("Sending weekly report");
    try {
      const rows = await get7DayHistory();
      const users = await pool.query<{ telegram_id: number; name: string }>(
        "SELECT telegram_id, name FROM bot_users"
      );
      if (users.rows.length === 0) return;

      const nameList = Array.from(new Set(rows.map((r) => r.name))).sort();
      const totalByCig: Record<string, number> = {};
      const totalByDay: Record<string, number[]> = {};

      for (const name of nameList) {
        totalByCig[name] = rows.filter((r) => r.name === name).reduce((s, r) => s + r.count, 0);
        totalByDay[name] = rows.filter((r) => r.name === name).map((r) => r.count);
      }

      const moneyStats = await getMoneyStats();

      let msg = "📊 Итоги недели:\n\n";

      for (const name of nameList) {
        const total = totalByCig[name] ?? 0;
        const dayArr = totalByDay[name] ?? [];
        const avg = dayArr.length > 0 ? (total / dayArr.length).toFixed(1) : "0";
        const maxDay = Math.max(...dayArr, 0);
        const money = moneyStats.find((s) => s.name === name);
        const spent = money ? money.total_spent : 0;
        const price = PACK_PRICE[name] ?? 0;
        const labelStats = PACK_LABEL_STATS[name] ?? "пачек";
        msg +=
          `👤 ${name}\n` +
          `  🚬 Сигарет за неделю: ${total}\n` +
          `  📈 В среднем в день: ${avg}\n` +
          `  🔺 Максимум за день: ${maxDay}\n` +
          `  💰 Куплено ${labelStats}: ${money?.total_packs ?? 0} = ${spent.toLocaleString("ru-RU")} ${CURRENCY}\n\n`;
      }

      const grandTotal = nameList.reduce((s, n) => s + (totalByCig[n] ?? 0), 0);
      const grandSpent = moneyStats.reduce((s, m) => s + m.total_spent, 0);
      msg +=
        `🏁 Итого на двоих за неделю: ${grandTotal} сиг.\n` +
        `💸 Потрачено на двоих всего: ${grandSpent.toLocaleString("ru-RU")} ${CURRENCY}`;

      for (const u of users.rows) {
        await bot.sendMessage(u.telegram_id, msg.trim());
      }
    } catch (err) {
      logger.error({ err }, "Error sending weekly report");
    }
  }, {
    timezone: "Europe/Moscow"
  });

  logger.info("Weekly report cron scheduled at 20:00 Sunday Moscow time");
}
