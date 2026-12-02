class SecureStorage {
  inMemoryFallback = new Map();

  getItem(key) {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch {
      // Fallback to in-memory storage when localStorage is unavailable
    }
    return this.inMemoryFallback.get(key) ?? null;
  }

  setItem(key, value) {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(key, value);
        return;
      }
    } catch {
      // Fallback to in-memory storage when localStorage is unavailable
    }
    this.inMemoryFallback.set(key, value);
  }

  removeItem(key) {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(key);
        return;
      }
    } catch {
      // Fallback to in-memory storage when localStorage is unavailable
    }
    this.inMemoryFallback.delete(key);
  }

  clear() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.clear();
        return;
      }
    } catch {
      // Fallback to in-memory storage when localStorage is unavailable
    }
    this.inMemoryFallback.clear();
  }
}

export const secureStorage = new SecureStorage();
