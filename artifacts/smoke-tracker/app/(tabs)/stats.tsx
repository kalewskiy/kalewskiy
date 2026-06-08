import React from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";

import colors from "@/constants/colors";
import { useUser } from "@/context/UserContext";
import { api } from "@/utils/api";

const C = colors.light;

const DAYS_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

function dayLabel(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00Z");
  const dow = DAYS_SHORT[d.getUTCDay()];
  const day = d.getUTCDate().toString().padStart(2, "0");
  const mon = (d.getUTCMonth() + 1).toString().padStart(2, "0");
  return `${day}.${mon}\n${dow}`;
}

export default function StatsScreen() {
  const { user } = useUser();
  const insets = useSafeAreaInsets();

  const { data: stats, isLoading } = useQuery({
    queryKey: ["stats", user],
    queryFn: () => api.getStats(user!),
    enabled: !!user,
    refetchInterval: 30_000,
  });

  const topPad = insets.top + (Platform.OS === "web" ? 67 : 0);
  const botPad = insets.bottom + (Platform.OS === "web" ? 34 : 80);

  if (isLoading || !stats) {
    return (
      <View style={[styles.container, { paddingTop: topPad }]}>
        <ActivityIndicator color={C.primary} size="large" />
      </View>
    );
  }

  const maxCount = Math.max(...stats.history.map((h) => h.count), 1);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingTop: topPad, paddingBottom: botPad }]}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <Text style={styles.screenTitle}>Статистика</Text>

      {/* Chart */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>7 дней</Text>
        <View style={styles.chart}>
          {stats.history.map((item) => {
            const ratio = item.count / maxCount;
            const barH = Math.max(ratio * 120, item.count > 0 ? 4 : 0);
            const isToday =
              item.day ===
              new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" });
            return (
              <View key={item.day} style={styles.barWrapper}>
                <Text style={styles.barCount}>{item.count > 0 ? item.count : ""}</Text>
                <View style={styles.barBg}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: barH,
                        backgroundColor: isToday ? C.primary : "#3A3A3A",
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.barLabel, isToday && { color: C.primary }]}>
                  {dayLabel(item.day)}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Chart legend */}
        <View style={styles.chartLegend}>
          <View style={[styles.legendDot, { backgroundColor: C.primary }]} />
          <Text style={styles.legendText}>сегодня</Text>
          <View style={[styles.legendDot, { backgroundColor: "#3A3A3A", marginLeft: 12 }]} />
          <Text style={styles.legendText}>другие дни</Text>
        </View>
      </View>

      {/* Money card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Деньги</Text>
        <View style={styles.moneyRow}>
          <View style={styles.moneyItem}>
            <Text style={styles.moneyValue}>{stats.totalPacks}</Text>
            <Text style={styles.moneyLabel}>{stats.itemLabel}</Text>
          </View>
          <View style={styles.moneySep} />
          <View style={styles.moneyItem}>
            <Text style={styles.moneyValue}>{stats.totalSpent.toLocaleString("ru-RU")}₸</Text>
            <Text style={styles.moneyLabel}>потрачено</Text>
          </View>
          <View style={styles.moneySep} />
          <View style={styles.moneyItem}>
            <Text style={styles.moneyValue}>{stats.packPrice}₸</Text>
            <Text style={styles.moneyLabel}>за пачку</Text>
          </View>
        </View>
      </View>

      {/* Today summary */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Сегодня</Text>
        <View style={styles.todayRow}>
          <View style={styles.todayItem}>
            <Text style={styles.todayValue}>{stats.todayCount}</Text>
            <Text style={styles.moneyLabel}>твоих</Text>
          </View>
          <View style={styles.moneySep} />
          <View style={styles.todayItem}>
            <Text style={styles.todayValue}>{stats.partnerCount}</Text>
            <Text style={styles.moneyLabel}>{stats.partnerName}</Text>
          </View>
          <View style={styles.moneySep} />
          <View style={styles.todayItem}>
            <Text style={styles.todayValue}>{stats.todayCount + stats.partnerCount}</Text>
            <Text style={styles.moneyLabel}>итого</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: C.background,
  },
  container: {
    flex: 1,
    backgroundColor: C.background,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 20,
    gap: 16,
  },
  screenTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    color: C.foreground,
    marginBottom: 4,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: colors.radius,
    padding: 20,
    borderWidth: 1,
    borderColor: C.border,
    gap: 16,
  },
  cardTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: C.mutedForeground,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    height: 140,
    gap: 4,
  },
  barWrapper: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
  },
  barCount: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    color: C.mutedForeground,
  },
  barBg: {
    width: "100%",
    height: 120,
    justifyContent: "flex-end",
    backgroundColor: "#111111",
    borderRadius: 4,
    overflow: "hidden",
  },
  barFill: {
    width: "100%",
    borderRadius: 4,
  },
  barLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 10,
    color: C.mutedForeground,
    textAlign: "center",
  },
  chartLegend: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: C.mutedForeground,
  },
  moneyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  moneyItem: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  moneyValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    color: C.primary,
  },
  moneyLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: C.mutedForeground,
    textAlign: "center",
  },
  moneySep: {
    width: 1,
    height: 40,
    backgroundColor: C.border,
  },
  todayRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  todayItem: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  todayValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 32,
    color: C.foreground,
  },
});
