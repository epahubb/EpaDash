import { ApiService } from "../service.js";

export const deliveriesApi = {
  listAvailable: () => ApiService.get("/riders/deliveries/available"),
  list: (params) => ApiService.get("/deliveries", { params }),
  detail: (id) => ApiService.get(`/deliveries/${id}`),
  accept: (id) => ApiService.post(`/riders/deliveries/${id}/accept`, {}),
  updateStatus: (id, status) => ApiService.patch(`/deliveries/${id}/status`, { status }),
};

