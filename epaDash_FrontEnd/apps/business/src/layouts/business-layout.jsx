import { DashboardLayout } from "@epadash/shared";
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Boxes,
  BarChart3,
  Star,
  Settings,
} from "lucide-react";

/**
 * BusinessLayout — Business Client Portal dashboard shell (Section 6.3).
 * Responsive sidebar on desktop, collapsible on tablet, drawer navigation on mobile.
 */
export const businessSidebarItems = [
  { label: "Dashboard", path: "/dashboard", icon: LayoutDashboard },
  { label: "Orders", path: "/orders", icon: ShoppingBag, badge: 3 },
  { label: "Products", path: "/products", icon: Package },
  { label: "Inventory", path: "/inventory", icon: Boxes },
  { label: "Analytics", path: "/analytics", icon: BarChart3 },
  { label: "Reviews", path: "/reviews", icon: Star },
  { label: "Settings", path: "/settings", icon: Settings },
];

export function BusinessLayout() {
  return (
    <DashboardLayout
      appName="EpaDash Business"
      appBadge="Client Portal"
      sidebarItems={businessSidebarItems}
    />
  );
}

export default BusinessLayout;

