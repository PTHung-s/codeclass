import { useState, useEffect, useCallback } from "react";
import api, { onUnauthorized } from "../lib/api";
import { resetRealtimeState } from "../lib/centrifugo";
import { clearNavigationState } from "../lib/navigationState";

export interface AuthUser {
  id: string;
  fullName: string;
  nickname?: string | null;
  email: string;
  role: string;
  avatarUrl?: string;
  phone?: string | null;
  bio?: string | null;
  unlockedEmojis?: string;
  selectedMascot?: string;
  selectedFrame?: string;
  selectedFrameRim?: string;
  selectedFrameMood?: string;
  unlockedMascots?: string;
  unlockedFrames?: string;
  mustChangePassword?: boolean;
}

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
}

function clearSharedMascotPrefs() {
  try {
    localStorage.removeItem("codeclass.mascotMode");
    localStorage.removeItem("codeclass.mascotAiEnabled");
    sessionStorage.removeItem("codeclass.mascotWelcomed");
  } catch { /* ignore storage restrictions */ }
}

export function useAuth() {
  const [state, setState] = useState<AuthState>({
    user: null,
    token: localStorage.getItem("token"),
    loading: true,
  });

  useEffect(() => {
    if (state.token) {
      api
        .get("/auth/me")
        .then((res) => {
          setState((prev) => ({ ...prev, user: res.data, loading: false }));
        })
        .catch(() => {
          localStorage.removeItem("token");
          setState({ user: null, token: null, loading: false });
        });
    } else {
      setState((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  // Any API call returning 401 (expired/revoked token) clears the session in
  // the UI too — ProtectedRoute then redirects to /login automatically.
  useEffect(() => {
    return onUnauthorized(() => {
      clearSharedMascotPrefs();
      clearNavigationState();
      setState({ user: null, token: null, loading: false });
    });
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post("/auth/login", { email, password });
    const { user, token } = res.data;
    localStorage.setItem("token", token);
    setState({ user, token, loading: false });
    return user;
  };

  const register = async (fullName: string, email: string, password: string) => {
    const res = await api.post("/auth/register", { fullName, email, password });
    const { user, token } = res.data;
    localStorage.setItem("token", token);
    setState({ user, token, loading: false });
    return user;
  };

  const logout = () => {
    localStorage.removeItem("token");
    clearSharedMascotPrefs();
    resetRealtimeState();
    clearNavigationState();
    setState({ user: null, token: null, loading: false });
  };

  const refreshUser = useCallback(async () => {
    if (!localStorage.getItem("token")) return null;
    try {
      const res = await api.get<AuthUser>("/auth/me");
      setState((prev) => ({ ...prev, user: res.data }));
      return res.data;
    } catch {
      return null;
    }
  }, []);

  const patchUser = useCallback((partial: Partial<AuthUser>) => {
    setState((prev) => (prev.user ? { ...prev, user: { ...prev.user, ...partial } } : prev));
  }, []);

  return { ...state, login, register, logout, refreshUser, patchUser };
}
