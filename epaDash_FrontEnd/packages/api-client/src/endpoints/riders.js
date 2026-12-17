import { ApiService } from "../service.js";

export const ridersApi = {
  list: (params) => ApiService.get("/riders", { params }),
  detail: (id) => ApiService.get(`/riders/${id}`),
  updateAvailability: (status) => ApiService.patch("/riders/status", { status }),
  updateLocation: (coords) => ApiService.post("/riders/location", coords),
  getEarnings: (params) => ApiService.get("/riders/earnings", { params }),
};

