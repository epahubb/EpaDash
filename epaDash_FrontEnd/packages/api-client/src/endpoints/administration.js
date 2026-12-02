import { ApiService } from "../service.js";

export const administrationApi = {
  getMetrics: () => ApiService.get("/admin/metrics"),
  listUsers: (params) => ApiService.get("/admin/users", { params }),
  updateUser: (id, payload) => ApiService.patch(`/admin/users/${id}`, payload),
  listBusinessApprovals: () => ApiService.get("/admin/businesses/approvals"),
  getReports: (params) => ApiService.get("/admin/reports", { params }),
  getSettings: () => ApiService.get("/admin/config"),
  updateSettings: (payload) => ApiService.patch("/admin/config", payload),
};

