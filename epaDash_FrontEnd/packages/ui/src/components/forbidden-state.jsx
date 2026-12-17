import { Link } from "react-router-dom";
import { ShieldAlert, ArrowLeft } from "lucide-react";

/**
 * Reusable 403 Forbidden state for all four applications (Section 7.1 & Appendix A).
 */
export function ForbiddenState({
  title = "Access Forbidden",
  description = "You do not have the required permissions to view this page.",
  homePath = "/",
  loginPath = "/login",
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border border-gray-200 p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-600 mb-4">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <p className="text-xs font-bold uppercase tracking-wider text-red-600 mb-1">
          Error 403
        </p>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">{title}</h1>
        <p className="text-sm text-gray-600 mb-6 leading-relaxed">{description}</p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            to={homePath}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Return Home
          </Link>
          <Link
            to={loginPath}
            className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            Switch Account
          </Link>
        </div>
      </div>
    </div>
  );
}

