import { ApiService } from "../service.js";

export const paymentsApi = {
  list: (params) => ApiService.get("/payments", { params }),
  detail: (id) => ApiService.get(`/payments/${id}`),
  initiate: (payload) => ApiService.post("/payments/initiate", payload),
  verify: (reference) => ApiService.get(`/payments/verify/${reference}`),
};

