import { ApiService } from "../service.js";

export const healthApi = {
  check: () => ApiService.get("/health"),
  testEcho: (payload) => ApiService.post("/test/echo", payload),
  testProtected: () => ApiService.get("/test/protected"),
  testError: (status = 422) => ApiService.get(`/test/error?status=${status}`),
};

