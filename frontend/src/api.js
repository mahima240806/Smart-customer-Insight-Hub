import axios from "axios";
import { toast } from "react-toastify";
const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api" });
api.interceptors.request.use((c) => {
  const t = localStorage.getItem("token");
  if (t) c.headers.Authorization = `Bearer ${t}`;
  return c;
});
api.interceptors.response.use((r) => r.data, (e) => {
  if (e.response?.status === 401 || e.response?.status === 422) {
    localStorage.clear(); if (location.pathname !== "/login") location.href = "/login";
  }
  toast.error(e.response?.data?.message || "Can't reach the server. Check that the backend is running.");
  return Promise.reject(e);
});
export default api;
