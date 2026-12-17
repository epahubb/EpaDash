import { createContext, useContext, useEffect } from "react";
import { authApi } from "@epadash/api-client";
import { SESSION_STATUSES } from "@epadash/types";
import { useAuthStore } from "./auth-store.js";
import { TokenManager } from "./token-manager.js";

const AuthContext = createContext({
  isInitialized: false,
  sessionStatus: SESSION_STATUSES.UNKNOWN,
});

/**
 * AuthProvider (Section 7.3 & 10.2).
 * - Starts with sessionStatus = "unknown"
 * - Attempts silent cookie-backed session restoration when `restoreOnMount` is enabled
 * - Renders neutral loading shell while restoration is pending so protected content never flashes
 */
export function AuthProvider({ children, restoreOnMount = false, onSessionCleared }) {
  const sessionStatus = useAuthStore((s) => s.sessionStatus);
  const setSessionStatus = useAuthStore((s) => s.setSessionStatus);
  const setLoading = useAuthStore((s) => s.setLoading);
  const login = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    let active = true;

    const initializeAuth = async () => {
      const existingToken = TokenManager.getAccessToken();
      if (existingToken && !TokenManager.isTokenExpired()) {
        if (active) setSessionStatus(SESSION_STATUSES.AUTHENTICATED);
        return;
      }

      if (!restoreOnMount) {
        if (active) {
          setSessionStatus(SESSION_STATUSES.UNAUTHENTICATED);
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      try {
        const res = await authApi.refresh();
        const data = res?.data;
        if (active && data?.accessToken && data?.user) {
          login(data.user, data);
        } else if (active) {
          logout();
          onSessionCleared?.();
        }
      } catch {
        if (active) {
          logout();
          onSessionCleared?.();
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    initializeAuth();
    return () => {
      active = false;
    };
  }, [restoreOnMount, login, logout, setLoading, setSessionStatus, onSessionCleared]);

  const isInitialized = sessionStatus !== SESSION_STATUSES.UNKNOWN;

  if (!isInitialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent" />
          <p className="text-sm font-medium text-gray-500">
            Initializing EpaDash Platform...
          </p>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ isInitialized, sessionStatus }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
