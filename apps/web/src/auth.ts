import { SafeUser } from "@vd/shared";

export interface AuthState {
  user: SafeUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
}

export class WebAuthClient {
  private apiBaseUrl: string;
  private tokenKey: string = "vd_session_token";
  private userKey: string = "vd_session_user";
  private cachedUser: SafeUser | null = null;

  constructor(apiBaseUrl = "/api/v1") {
    this.apiBaseUrl = apiBaseUrl;
  }

  /**
   * Retrieve cached user details.
   */
  getCachedUser(): SafeUser | null {
    if (this.cachedUser) return this.cachedUser;
    if (typeof window !== "undefined" && window.sessionStorage) {
      try {
        const raw = window.sessionStorage.getItem(this.userKey);
        if (raw) {
          this.cachedUser = JSON.parse(raw);
          return this.cachedUser;
        }
      } catch {}
    }
    return null;
  }

  /**
   * Retrieve stored session token from localStorage (fallback to memory if not browser).
   */
  getToken(): string | null {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(this.tokenKey);
    }
    return null;
  }

  /**
   * Persist session token and optionally cached user details.
   */
  setToken(token: string, user?: SafeUser): void {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(this.tokenKey, token);
    }
    if (user) {
      this.cachedUser = user;
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.setItem(this.userKey, JSON.stringify(user));
      }
    }
  }

  /**
   * Clear session token.
   */
  clearToken(): void {
    this.cachedUser = null;
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(this.tokenKey);
    }
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem(this.userKey);
    }
  }

  /**
   * Resolve current authenticated session via GET /api/v1/auth/me.
   * Uses cached session for instant SPA navigation with safe fail-closed fallback.
   */
  async resolveSession(providedToken?: string | null, forceRefresh = false): Promise<{
    user: SafeUser | null;
    error: string | null;
  }> {
    const token = providedToken !== undefined ? providedToken : this.getToken();
    if (!token) {
      return { user: null, error: null };
    }

    if (!forceRefresh) {
      const cached = this.getCachedUser();
      if (cached) {
        return { user: cached, error: null };
      }
    }

    try {
      const response = await fetch(`${this.apiBaseUrl}/auth/me`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        // Token is invalid, expired, or revoked
        this.clearToken();
        return { user: null, error: "Session expired or invalid" };
      }

      const body = (await response.json()) as any;
      if (body.success && body.data) {
        this.setToken(token, body.data);
        return { user: body.data, error: null };
      }

      this.clearToken();
      return { user: null, error: "Malformed user session response" };
    } catch (err: unknown) {
      // Network or offline error: fail safely
      return {
        user: null,
        error: err instanceof Error ? err.message : "Authentication service unreachable",
      };
    }
  }

  /**
   * Terminate session via POST /api/v1/auth/logout.
   */
  async logout(): Promise<void> {
    const token = this.getToken();
    if (token) {
      try {
        await fetch(`${this.apiBaseUrl}/auth/logout`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        });
      } catch {
        // Silent ignore of logout network errors; local token clear is authoritative for UX
      }
    }
    this.clearToken();
  }
}
