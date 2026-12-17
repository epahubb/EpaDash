import { ApiService } from "./service.js";
import { API_ENDPOINTS } from "./endpoints/index.js";

export class TestBackendService {
  static async checkHealth() {
    return ApiService.get(API_ENDPOINTS.HEALTH);
  }
  static async testEcho(payload) {
    return ApiService.post(API_ENDPOINTS.TEST.ECHO, payload);
  }
  static async testProtected() {
    return ApiService.get(API_ENDPOINTS.TEST.PROTECTED);
  }
  static async testErrorSimulation(statusCode = 422) {
    return ApiService.get(`${API_ENDPOINTS.TEST.ERROR}?status=${statusCode}`);
  }
}

export * from "./client.js";
export * from "./interceptors.js";
export * from "./errors.js";
export * from "./service.js";
export * from "./endpoints/index.js";
export * from "./query-keys/index.js";

