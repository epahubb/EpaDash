import { create } from "zustand";
import { configureApiAuthBridge } from "@epadash/api-client";
import { SESSION_STATUSES } from "@epadash/types";
import { TokenManager } from "./token-manager.js";

/**
 * Auth Store (Section 9.2 & 10.2).
 * Holds transient session status, user summary, claims, and in-memory access token.
 * Never persists access tokens or sensitive personal data to browser storage.
 */
export const useAuthStore = create((set, get) => ({
  user: null,
  tokens: null,
  token: null,
  permissions: [],
  sessionStatus: SESSION_STATUSES.UNKNOWN,
  isAuthenticated: false,
  isLoading: false,
  error: null,

  login: (user, tokenInput) => {
    const tokens =
      typeof tokenInput === "string"
        ? {
            accessToken: tokenInput,
            expiresAt: Date.now() + 15 * 60 * 1000,
          }
        : tokenInput;

    TokenManager.setTokens(tokens);
    set({
      user,
      tokens,
      token: tokens?.accessToken ?? null,
      permissions: user?.permissions ?? [],
      sessionStatus: SESSION_STATUSES.AUTHENTICATED,
      isAuthenticated: true,
      isLoading: false,
      error: null,
    });
  },

  logout: () => {
    TokenManager.clearTokens();
    set({
      user: null,
      tokens: null,
      token: null,
      permissions: [],
      sessionStatus: SESSION_STATUSES.UNAUTHENTICATED,
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  },

  setSessionStatus: (sessionStatus) => set({ sessionStatus }),
  setUser: (user) =>
    set({
      user,
      permissions: user?.permissions ?? get().permissions,
    }),
  setTokens: (tokens) => {
    TokenManager.setTokens(tokens);
    set({ tokens, token: tokens?.accessToken ?? null });
  },
  setLoading: (isLoading) => set({ isLoading }),
  setError: (error) => set({ error }),

  hasRole: (roles) => {
    const user = get().user;
    if (!user) return false;
    const expected = Array.isArray(roles) ? roles : [roles];
    return expected.includes(user.role);
  },

  hasPermission: (permission) => {
    const perms = get().permissions;
    if (!permission) return true;
    return perms.includes(permission) || perms.includes("*");
  },
}));

configureApiAuthBridge({
  getAccessToken: () => TokenManager.getAccessToken(),
  setAccessToken: (accessToken, payload) => {
    TokenManager.setTokens({
      accessToken,
      expiresAt: payload?.expiresAt ?? Date.now() + 15 * 60 * 1000,
    });
    useAuthStore.setState((state) => ({
      token: accessToken,
      tokens: { ...state.tokens, accessToken },
      ...(payload?.user ? { user: payload.user } : {}),
    }));
  },
  onRefreshFailed: () => {
    useAuthStore.getState().logout();
  },
});

TokenManager.onAuthFailure(() => {
  const state = useAuthStore.getState();
  if (state.isAuthenticated || state.sessionStatus !== SESSION_STATUSES.UNAUTHENTICATED) {
    useAuthStore.setState({
      user: null,
      tokens: null,
      token: null,
      permissions: [],
      sessionStatus: SESSION_STATUSES.UNAUTHENTICATED,
      isAuthenticated: false,
      isLoading: false,
    });
  }
});

