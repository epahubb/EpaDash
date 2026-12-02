import { ApiService } from "../service.js";

export const productsApi = {
  list: (params) => ApiService.get("/products", { params }),
  detail: (id) => ApiService.get(`/products/${id}`),
  create: (payload) => ApiService.post("/products", payload),
  update: (id, payload) => ApiService.patch(`/products/${id}`, payload),
  remove: (id) => ApiService.delete(`/products/${id}`),
  updateAvailability: (id, payload) => ApiService.patch(`/products/${id}/availability`, payload),
};

