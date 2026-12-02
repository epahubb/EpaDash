import { ApiService } from "../service.js";

export const customersApi = {
  getProfile: () => ApiService.get("/customers/profile"),
  updateProfile: (payload) => ApiService.patch("/customers/profile", payload),
  listAddresses: () => ApiService.get("/customers/addresses"),
  addAddress: (payload) => ApiService.post("/customers/addresses", payload),
};

