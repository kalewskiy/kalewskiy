import { useRouter } from "expo-router";
import React from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { useUser, type UserKey } from "@/context/UserContext";
import colors from "@/constants/colors";

const C = colors.light;

export default function SelectUserScreen() {
  const { setUser } = useUser();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const handleSelect = async (key: UserKey) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await setUser(key);
    router.replace("/(tabs)");
  };

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 },
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.emoji}>🚬</Text>
        <Text style={styles.title}>Трекер</Text>
        <Text style={styles.subtitle}>Кто ты?</Text>
      </View>

      <View style={styles.buttons}>
        <TouchableOpacity
          style={styles.userButton}
          onPress={() => handleSelect("sasha")}
          activeOpacity={0.7}
        >
          <Text style={styles.userEmoji}>👨</Text>
          <Text style={styles.userName}>Саша</Text>
          <Text style={styles.userSub}>сигареты · 1250₸</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.userButton}
          onPress={() => handleSelect("vera")}
          activeOpacity={0.7}
        >
          <Text style={styles.userEmoji}>👩</Text>
          <Text style={styles.userName}>Вера</Text>
          <Text style={styles.userSub}>стики · 1150₸</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.hint}>Выбор сохранится в приложении</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.background,
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
  },
  header: {
    alignItems: "center",
    marginTop: 40,
    gap: 8,
  },
  emoji: {
    fontSize: 64,
    marginBottom: 8,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 36,
    color: C.primary,
    letterSpacing: -1,
  },
  subtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 18,
    color: C.mutedForeground,
  },
  buttons: {
    width: "100%",
    gap: 16,
  },
  userButton: {
    backgroundColor: C.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: C.border,
    padding: 28,
    alignItems: "center",
    gap: 8,
  },
  userEmoji: {
    fontSize: 48,
  },
  userName: {
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    color: C.foreground,
  },
  userSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: C.mutedForeground,
  },
  hint: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: C.mutedForeground,
    textAlign: "center",
  },
});
