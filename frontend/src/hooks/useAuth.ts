import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

export function useAuth() {
  const [apiKey, setApiKey] = useState<string | null>(
    () => localStorage.getItem("api_key")
  );
  const navigate = useNavigate();

  const login = useCallback(
    async (key: string): Promise<boolean> => {
      // Verify the key against the backend before storing
      try {
        const res = await fetch("/api/files/quota/usage", {
          headers: { "x-api-key": key },
        });
        if (!res.ok) return false;
      } catch {
        return false;
      }

      localStorage.setItem("api_key", key);
      setApiKey(key);
      navigate("/");
      return true;
    },
    [navigate]
  );

  const logout = useCallback(() => {
    localStorage.removeItem("api_key");
    setApiKey(null);
    navigate("/login");
  }, [navigate]);

  useEffect(() => {
    if (!apiKey) navigate("/login");
  }, [apiKey, navigate]);

  return { apiKey, login, logout, isAuthenticated: !!apiKey };
}
