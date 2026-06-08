import { Redirect } from "expo-router";
import { View } from "react-native";

import { useUser } from "@/context/UserContext";
import colors from "@/constants/colors";

export default function Index() {
  const { user, loading } = useUser();

  if (loading) {
    return <View style={{ flex: 1, backgroundColor: colors.light.background }} />;
  }

  if (!user) {
    return <Redirect href="/select-user" />;
  }

  return <Redirect href="/(tabs)" />;
}
