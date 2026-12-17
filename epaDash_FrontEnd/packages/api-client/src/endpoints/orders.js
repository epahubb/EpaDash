import { ApiService } from "../service.js";

export const ordersApi = {
  list: (params) => ApiService.get("/orders", { params }),
  detail: (id) => ApiService.get(`/orders/${id}`),
  create: (payload) => ApiService.post("/orders", payload),
  updateStatus: (id, status) => ApiService.patch(`/orders/${id}/status`, { status }),
  cancel: (id, reason) => ApiService.post(`/orders/${id}/cancel`, { reason }),
  track: (id) => ApiService.get(`/orders/${id}/tracking`),
};

