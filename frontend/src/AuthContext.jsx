import { createContext, useContext, useEffect, useState } from "react";
import api from "./api";
const Ctx = createContext();
export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("user") || "null"); }
    catch { localStorage.removeItem("user"); return null; }
  });
  useEffect(() => {
    if (!localStorage.getItem("token")) return;
    api.get("/auth/me").then((r) => {
      if (r.data) {
        localStorage.setItem("user", JSON.stringify(r.data));
        setUser(r.data);
      }
    }).catch(() => {});
  }, []);
  const login = async (email, password) => {
    const r = await api.post("/auth/login", { email, password });
    localStorage.setItem("token", r.data.token); localStorage.setItem("user", JSON.stringify(r.data.user));
    setUser(r.data.user);
  };
  const logout = () => { localStorage.clear(); setUser(null); };
  return <Ctx.Provider value={{ user, login, logout, isAdmin: user?.role === "admin" }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
