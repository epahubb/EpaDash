import { createBrowserRouter } from "react-router-dom";
import { AuthLayout, ProtectedRoute, GuestOnlyRoute } from "@epadash/shared";
import { BUSINESS_ROLES } from "@epadash/types";
import BusinessLayout from "@/layouts/business-layout";
import LoginPage from "@/pages/auth/login";
import RegisterPage from "@/pages/auth/register";
import DashboardPage from "@/pages/dashboard";
import OrdersPage from "@/pages/orders";
import OrderDetailPage from "@/pages/order-detail";
import MenuPage from "@/pages/menu";
import MenuItemFormPage from "@/pages/menu-item-form";
import InventoryPage from "@/pages/inventory";
import AnalyticsPage from "@/pages/analytics";
import ReviewsPage from "@/pages/reviews";
import SettingsPage from "@/pages/settings";
import ProfilePage from "@/pages/profile";
import ForbiddenPage from "@/pages/forbidden";
import NotFoundPage from "@/pages/not-found";

export const router = createBrowserRouter([
  {
    element: <GuestOnlyRoute fallbackPath="/dashboard" />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: "/login", element: <LoginPage /> },
          { path: "/register", element: <RegisterPage /> },
        ],
      },
    ],
  },
  {
    element: <ProtectedRoute allowedRoles={BUSINESS_ROLES} forbiddenPath="/403" />,
    children: [
      {
        element: <BusinessLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "/dashboard", element: <DashboardPage /> },
          { path: "/products", element: <MenuPage /> },
          { path: "/products/new", element: <MenuItemFormPage mode="create" /> },
          { path: "/products/:id/edit", element: <MenuItemFormPage mode="edit" /> },
          { path: "/menu", element: <MenuPage /> },
          { path: "/menu/new", element: <MenuItemFormPage mode="create" /> },
          { path: "/menu/:id/edit", element: <MenuItemFormPage mode="edit" /> },
          { path: "/inventory", element: <InventoryPage /> },
          { path: "/orders", element: <OrdersPage /> },
          { path: "/orders/:id", element: <OrderDetailPage /> },
          { path: "/analytics", element: <AnalyticsPage /> },
          { path: "/reviews", element: <ReviewsPage /> },
          { path: "/settings", element: <SettingsPage /> },
          { path: "/profile", element: <ProfilePage /> },
        ],
      },
    ],
  },
  { path: "/403", element: <ForbiddenPage /> },
  { path: "*", element: <NotFoundPage /> },
]);

