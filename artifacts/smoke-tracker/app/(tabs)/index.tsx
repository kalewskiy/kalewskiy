import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useCallback } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import colors from "@/constants/colors";
import { useUser } from "@/context/UserContext";
import { api } from "@/utils/api";

const C = colors.light;

export default function HomeScreen() {
  const { user, userName, partnerName, clearUser } = useUser();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();

  const { data: stats, isLoading } = useQuery({
    queryKey: ["stats", user],
    queryFn: () => api.getStats(user!),
    enabled: !!user,
    refetchInterval: 30_000,
  });

  const smokeMutation = useMutation({
    mutationFn: () => api.smoke(user!),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["stats", user] });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    },
    onError: (err: { message?: string }) => {
      Alert.alert("Стоп!", err.message ?? "Ошибка");
    },
  });

  const undoMutation = useMutation({
    mutationFn: () => api.undo(user!),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["stats", user] });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    onError: () => Alert.alert("Нечего отменять"),
  });

  const packMutation = useMutation({
    mutationFn: () => api.logPack(user!),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["stats", user] });
      Alert.alert("✅", "Пачка записана!");
    },
  });

  const handleSmoke = useCallback(() => {
    smokeMutation.mutate();
  }, [smokeMutation]);

  const handleUndo = useCallback(() => {
    Alert.alert("Отмена", "Убрать последнюю сигарету?", [
      { text: "Нет", style: "cancel" },
      { text: "Да", onPress: () => undoMutation.mutate() },
    ]);
  }, [undoMutation]);

  const handlePack = useCallback(() => {
    Alert.alert("Пачка", "Записать покупку пачки?", [
      { text: "Нет", style: "cancel" },
      { text: "Да", onPress: () => packMutation.mutate() },
    ]);
  }, [packMutation]);

  const handleSwitchUser = useCallback(() => {
    Alert.alert("Сменить пользователя?", "", [
      { text: "Отмена", style: "cancel" },
      {
        text: "Сменить",
        onPress: async () => {
          await clearUser();
          router.replace("/select-user");
        },
      },
    ]);
  }, [clearUser, router]);

  const topPad = insets.top + (Platform.OS === "web" ? 67 : 0);
  const botPad = insets.bottom + (Platform.OS === "web" ? 34 : 60);

  const todayCount = stats?.todayCount ?? 0;
  const dailyLimit = stats?.dailyLimit ?? 20;
  const progress = Math.min(todayCount / dailyLimit, 1);
  const remaining = dailyLimit - todayCount;
  const atLimit = todayCount >= dailyLimit;

  return (
    <View style={[styles.container, { paddingTop: topPad, paddingBottom: botPad }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleSwitchUser}>
          <Text style={styles.greeting}>Привет, {userName}!</Text>
        </TouchableOpacity>
        <View style={styles.partnerBadge}>
          <Text style={styles.partnerText}>
            {stats?.partnerName ?? partnerName}: {stats?.partnerCount ?? "—"}
          </Text>
        </View>
      </View>

      {/* Counter */}
      <View style={styles.counterSection}>
        <Text style={styles.countNumber}>{isLoading ? "—" : todayCount}</Text>
        <Text style={styles.countLabel}>из {dailyLimit} сегодня</Text>

        {/* Progress bar */}
        <View style={styles.progressBg}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${progress * 100}%` as `${number}%`,
                backgroundColor: atLimit ? C.destructive : C.primary,
              },
            ]}
          />
        </View>

        <Text style={[styles.remainingText, atLimit && { color: C.destructive }]}>
          {atLimit ? "Лимит исчерпан!" : `Ещё ${remaining} шт.`}
        </Text>
      </View>

      {/* Big smoke button */}
      <TouchableOpacity
        style={[
          styles.smokeButton,
          atLimit && styles.smokeButtonDisabled,
          smokeMutation.isPending && styles.smokeButtonPending,
        ]}
        onPress={handleSmoke}
        activeOpacity={0.7}
        disabled={atLimit || smokeMutation.isPending}
      >
        {smokeMutation.isPending ? (
          <ActivityIndicator color={C.primaryForeground} size="large" />
        ) : (
          <>
            <Text style={styles.smokeButtonEmoji}>🚬</Text>
            <Text style={styles.smokeButtonText}>
              {atLimit ? "Стоп!" : "Закурил(а)"}
            </Text>
          </>
        )}
      </TouchableOpacity>

      {/* Action buttons */}
      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.actionBtn}
          onPress={handleUndo}
          disabled={undoMutation.isPending}
          activeOpacity={0.7}
        >
          <Text style={styles.actionBtnText}>↩️ Отмена</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionBtn}
          onPress={handlePack}
          disabled={packMutation.isPending}
          activeOpacity={0.7}
        >
          <Text style={styles.actionBtnText}>📦 Пачка</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.background,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "space-between",
  },
  header: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 8,
  },
  greeting: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 22,
    color: C.foreground,
  },
  partnerBadge: {
    backgroundColor: C.card,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: C.border,
  },
  partnerText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: C.mutedForeground,
  },
  counterSection: {
    alignItems: "center",
    width: "100%",
    gap: 10,
  },
  countNumber: {
    fontFamily: "Inter_700Bold",
    fontSize: 88,
    color: C.primary,
    lineHeight: 96,
  },
  countLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    color: C.mutedForeground,
  },
  progressBg: {
    width: "100%",
    height: 8,
    backgroundColor: C.secondary,
    borderRadius: 4,
    overflow: "hidden",
    marginTop: 4,
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
  },
  remainingText: {
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    color: C.mutedForeground,
  },
  smokeButton: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    shadowColor: C.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 32,
    elevation: 12,
  },
  smokeButtonDisabled: {
    backgroundColor: C.secondary,
    shadowOpacity: 0,
  },
  smokeButtonPending: {
    opacity: 0.7,
  },
  smokeButtonEmoji: {
    fontSize: 52,
  },
  smokeButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    color: C.primaryForeground,
  },
  actions: {
    flexDirection: "row",
    gap: 16,
    width: "100%",
  },
  actionBtn: {
    flex: 1,
    backgroundColor: C.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: C.border,
    paddingVertical: 14,
    alignItems: "center",
  },
  actionBtnText: {
    fontFamily: "Inter_500Medium",
    fontSize: 15,
    color: C.foreground,
  },
});
