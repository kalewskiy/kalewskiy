import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useContext, useEffect, useState } from "react";

export type UserKey = "sasha" | "vera";

const USER_NAMES: Record<UserKey, string> = {
  sasha: "Саша",
  vera: "Вера",
};

interface UserContextType {
  user: UserKey | null;
  loading: boolean;
  setUser: (key: UserKey) => Promise<void>;
  clearUser: () => Promise<void>;
  userName: string;
  partnerKey: UserKey;
  partnerName: string;
}

const UserContext = createContext<UserContextType | null>(null);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<UserKey | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem("user_key")
      .then((val) => {
        if (val === "sasha" || val === "vera") setUserState(val);
      })
      .finally(() => setLoading(false));
  }, []);

  const setUser = async (key: UserKey) => {
    await AsyncStorage.setItem("user_key", key);
    setUserState(key);
  };

  const clearUser = async () => {
    await AsyncStorage.removeItem("user_key");
    setUserState(null);
  };

  const partnerKey: UserKey = user === "sasha" ? "vera" : "sasha";

  return (
    <UserContext.Provider
      value={{
        user,
        loading,
        setUser,
        clearUser,
        userName: user ? USER_NAMES[user] : "",
        partnerKey,
        partnerName: USER_NAMES[partnerKey],
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser must be inside UserProvider");
  return ctx;
}
