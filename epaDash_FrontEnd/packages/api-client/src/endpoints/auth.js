import { ApiService } from "../service.js";

export const authApi = {
  login: (credentials) => ApiService.post("/auth/login", credentials),
  register: (payload) => ApiService.post("/auth/register", payload),
  refresh: () => ApiService.post("/auth/refresh", {}),
  logout: () => ApiService.post("/auth/logout", {}),
  me: () => ApiService.get("/auth/me"),
  forgotPassword: (payload) => ApiService.post("/auth/forgot-password", payload),
  resetPassword: (payload) => ApiService.post("/auth/reset-password", payload),
};

