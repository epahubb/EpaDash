/**
 * In-Memory Token Manager (Section 10.1 & 10.4).
 *
 * Security rule: Access tokens are stored strictly in JavaScript memory
 * and never written to localStorage or sessionStorage. Refresh tokens are
 * expected to reside in an HttpOnly, Secure, SameSite cookie managed by the backend.
 */
class TokenManager {
  static accessToken = null;
  static expiresAt = null;
  static listeners = new Set();

  static getAccessToken() {
    return this.accessToken;
  }

  /**
   * Maintained for backward compatibility with callers checking refresh presence;
   * HttpOnly cookies are invisible to JS, so this returns null in cookie mode.
   */
  static getRefreshToken() {
    return null;
  }

  static setTokens(tokens) {
    if (!tokens) return;
    if (typeof tokens === "string") {
      this.accessToken = tokens;
      this.expiresAt = Date.now() + 15 * 60 * 1000;
      return;
    }
    if (tokens.accessToken) {
      this.accessToken = tokens.accessToken;
    }
    if (tokens.expiresAt) {
      this.expiresAt = Number(tokens.expiresAt);
    }
  }

  static clearTokens() {
    this.accessToken = null;
    this.expiresAt = null;
    this.notifyAuthFailure();
  }

  static isTokenExpired() {
    if (!this.accessToken) return true;
    if (!this.expiresAt) return false;
    // 30-second anticipatory clock-skew buffer
    return Date.now() >= this.expiresAt - 30_000;
  }

  static onAuthFailure(callback) {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  static notifyAuthFailure() {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch (e) {
        console.error("Error in auth failure listener", e);
      }
    });
  }
}

export { TokenManager };

