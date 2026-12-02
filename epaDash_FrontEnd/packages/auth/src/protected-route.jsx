import { Navigate, Outlet, useLocation, Link } from "react-router-dom";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { SESSION_STATUSES } from "@epadash/types";
import { getSafeRedirectPath } from "@epadash/validation";
import { useAuthStore } from "./auth-store.js";

/**
 * Route guard enforcing authenticated session, role, and optional permission checks (Section 7.2 & 7.3).
 * - Renders neutral loading spinner while sessionStatus is unknown
 * - Redirects anonymous users to login with a validated same-origin redirectTo target
 * - Renders a 403 Forbidden view (or redirects to /403) when authenticated without required claims
 */
export function ProtectedRoute({
  role,
  allowedRoles,
  permission,
  redirectPath = "/login",
  forbiddenPath,
  children,
}) {
  const location = useLocation();
  const { isAuthenticated, user, isLoading, sessionStatus, hasPermission } = useAuthStore();

  if (sessionStatus === SESSION_STATUSES.UNKNOWN || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent" />
          <p className="text-sm font-medium text-gray-600">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    const targetPath = getSafeRedirectPath(
      `${location.pathname}${location.search}`,
      "/"
    );
    return (
      <Navigate
        to={redirectPath}
        state={{ from: location, redirectTo: targetPath }}
        replace
      />
    );
  }

  const expectedRoles = allowedRoles || (role ? [role] : undefined);
  const roleAuthorized = !expectedRoles || expectedRoles.includes(user.role);
  const permissionAuthorized = !permission || hasPermission(permission);

  if (!roleAuthorized || !permissionAuthorized) {
    if (forbiddenPath) {
      return <Navigate to={forbiddenPath} replace />;
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border border-gray-200 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-600 mb-4">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">403 — Access Restricted</h2>
          <p className="text-sm text-gray-600 mb-6 leading-relaxed">
            Your current account ({user.email}) has the role{" "}
            <strong className="font-semibold text-gray-800">{user.role}</strong> and does not
            have permission to access this area.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              to={redirectPath}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Switch Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return children ? <>{children}</> : <Outlet />;
}

export const RequireSession = ProtectedRoute;

/**
 * GuestOnlyRoute (Section 7.2) — restricts login/register views to anonymous visitors.
 */
export function GuestOnlyRoute({ fallbackPath = "/", children }) {
  const location = useLocation();
  const { isAuthenticated, sessionStatus } = useAuthStore();

  if (sessionStatus === SESSION_STATUSES.UNKNOWN) {
    return null;
  }

  if (isAuthenticated) {
    const redirectTo = getSafeRedirectPath(
      location.state?.redirectTo || location.state?.from?.pathname,
      fallbackPath
    );
    return <Navigate to={redirectTo} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

