import { DashboardLayout } from "@epadash/shared";
import {
  LayoutDashboard,
  Users,
  Store,
  Bike,
  ShoppingBag,
  CreditCard,
  BarChart3,
  Settings,
} from "lucide-react";

/**
 * AdminLayout — Administrator Dashboard shell (Section 6.4).
 * Grouped operational navigation with responsive sidebar, top bar, and breadcrumbs support.
 */
export const adminSidebarItems = [
  { label: "Dashboard", path: "/dashboard", icon: LayoutDashboard },
  { label: "Users", path: "/users", icon: Users },
  { label: "Businesses", path: "/businesses", icon: Store },
  { label: "Riders", path: "/riders", icon: Bike },
  { label: "Orders", path: "/orders", icon: ShoppingBag },
  { label: "Payments", path: "/payments", icon: CreditCard },
  { label: "Reports", path: "/reports", icon: BarChart3 },
  { label: "Settings", path: "/settings", icon: Settings },
];

export function AdminLayout() {
  return (
    <DashboardLayout
      appName="EpaDash Admin"
      appBadge="Operations Console"
      sidebarItems={adminSidebarItems}
    />
  );
}

export default AdminLayout;

