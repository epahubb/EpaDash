import { useState } from "react";
import { Outlet, NavLink, useLocation } from "react-router-dom";
import { Home, Package, Wallet, User, Bike, Power, Radio } from "lucide-react";
import { useAuthStore, cn } from "@epadash/shared";

const riderNavItems = [
  { to: "/dashboard", icon: Home, label: "Dashboard" },
  { to: "/availability", icon: Radio, label: "Availability" },
  { to: "/deliveries", icon: Package, label: "Deliveries" },
  { to: "/earnings", icon: Wallet, label: "Earnings" },
  { to: "/profile", icon: User, label: "Profile" },
];

export default function RiderLayout() {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const [isOnline, setIsOnline] = useState(true);

  const isActiveRoute = (path) => {
    if (path === "/dashboard") {
      return location.pathname === "/" || location.pathname.startsWith("/dashboard");
    }
    return location.pathname.startsWith(path);
  };

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-md">
              <Bike className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-gray-900 tracking-tight">
                  EpaDash
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                  Rider
                </span>
              </div>
              <p className="text-xs text-gray-500 font-medium">
                {user?.name || "Rider Partner"}
              </p>
            </div>
          </div>

          {/* Desktop/Tablet Navigation */}
          <nav className="hidden sm:flex items-center gap-1" aria-label="Rider Navigation">
            {riderNavItems.map((item) => {
              const active = isActiveRoute(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "min-h-[48px] flex items-center gap-2 px-3 rounded-lg text-sm font-medium transition-colors",
                    active
                      ? "bg-emerald-50 text-emerald-700"
                      : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Online/Offline status switch (>=48px touch target) */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsOnline(!isOnline)}
              className={cn(
                "min-h-[48px] flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all shadow-sm",
                isOnline
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-gray-100 text-gray-600 border border-gray-200"
              )}
            >
              <span
                className={cn(
                  "h-2.5 w-2.5 rounded-full",
                  isOnline ? "bg-emerald-500 animate-pulse" : "bg-gray-400"
                )}
              />
              <span>{isOnline ? "ONLINE" : "OFFLINE"}</span>
              <Power className="h-3.5 w-3.5 ml-1" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-4 sm:px-6 sm:pb-8 sm:pt-6">
        <Outlet context={{ isOnline, setIsOnline }} />
      </main>

      {/* Bottom Navigation Tabs (Mobile, >=48px touch targets) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 backdrop-blur-md sm:hidden"
        aria-label="Mobile Rider Navigation"
      >
        <div className="mx-auto flex h-16 max-w-lg items-center justify-around px-1">
          {riderNavItems.map((item) => {
            const active = isActiveRoute(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className="min-h-[48px] min-w-[48px] flex flex-col items-center justify-center gap-0.5 px-2 py-1"
              >
                <div
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-200",
                    active ? "bg-emerald-100 text-emerald-700 scale-110" : "text-gray-400"
                  )}
                >
                  <item.icon className={cn("h-5 w-5", active && "stroke-[2.5px]")} />
                </div>
                <span
                  className={cn(
                    "text-[10px] font-medium transition-colors",
                    active ? "text-emerald-700 font-bold" : "text-gray-400"
                  )}
                >
                  {item.label}
                </span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
