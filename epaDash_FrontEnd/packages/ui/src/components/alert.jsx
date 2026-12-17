import { AlertCircle, CheckCircle2, Info, AlertTriangle, WifiOff, X } from "lucide-react";
import { cn } from "../utils/cn.js";

/**
 * Alert — inline feedback banner for recoverable errors, warnings, and notices.
 */
export function Alert({
  variant = "info",
  title,
  message,
  children,
  onDismiss,
  action,
  className,
}) {
  const styles = {
    info: "bg-blue-50 border-blue-200 text-blue-900",
    success: "bg-emerald-50 border-emerald-200 text-emerald-900",
    warning: "bg-amber-50 border-amber-200 text-amber-900",
    error: "bg-red-50 border-red-200 text-red-900",
  };

  const icons = {
    info: <Info className="h-5 w-5 text-blue-600 shrink-0" />,
    success: <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />,
    warning: <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />,
    error: <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />,
  };

  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-3 rounded-xl border p-4 text-sm",
        styles[variant],
        className
      )}
    >
      {icons[variant]}
      <div className="flex-1 min-w-0">
        {title && <p className="font-semibold leading-snug">{title}</p>}
        {(message || children) && (
          <div className={cn("text-xs opacity-90 leading-relaxed", title && "mt-1")}>
            {message || children}
          </div>
        )}
        {action && <div className="mt-2.5">{action}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-lg opacity-60 hover:opacity-100 transition-opacity"
          aria-label="Dismiss alert"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/**
 * ConnectionBanner — displayed when the browser detects offline or network loss.
 */
export function ConnectionBanner({ isOnline = true, onRetry }) {
  if (isOnline) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-600 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>You appear to be offline. Some live updates may be delayed.</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="underline font-semibold ml-2 hover:text-amber-100"
        >
          Retry
        </button>
      )}
    </div>
  );
}

