import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, setAuthToken } from "../api/adminClient";

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = "success") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const checkSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await apiRequest("/api/admin/auth/session");
      setAdmin(res?.authenticated ? res.admin : null);
      if (!res?.authenticated) setAuthToken("");
    } catch {
      setAdmin(null);
      setAuthToken("");
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const login = useCallback(async (email, password) => {
    const res = await apiRequest("/api/admin/auth/login", {
      method: "POST",
      body: { email, password },
    });
    setAuthToken(res.token);
    setAdmin(res.admin);
    return res.admin;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/api/admin/auth/logout", { method: "POST" });
    } catch {
      // Ignore network failures on logout cleanup
    } finally {
      setAuthToken("");
      setAdmin(null);
    }
  }, []);

  const updateAdminState = useCallback((nextAdmin) => {
    setAdmin(nextAdmin);
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{
        admin,
        checkingAuth,
        loading: checkingAuth,
        login,
        logout,
        checkSession,
        refreshUser: checkSession,
        updateAdminState,
        toasts,
        addToast,
        dismissToast,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error("useAdminAuth must be used inside AdminAuthProvider");
  }
  return ctx;
}
