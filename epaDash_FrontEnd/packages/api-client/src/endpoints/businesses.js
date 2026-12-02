import { ApiService } from "../service.js";

export const businessesApi = {
  list: (params) => ApiService.get("/businesses", { params }),
  detail: (id) => ApiService.get(`/businesses/${id}`),
  getCatalogue: (id) => ApiService.get(`/businesses/${id}/products`),
  getInventory: (id) => ApiService.get(`/businesses/${id}/inventory`),
  getAnalytics: (id, params) => ApiService.get(`/businesses/${id}/analytics`, { params }),
  updateSettings: (id, payload) => ApiService.patch(`/businesses/${id}`, payload),
};

