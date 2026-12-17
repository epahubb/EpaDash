import { createBrowserRouter } from "react-router-dom";
import { AuthLayout, ProtectedRoute, GuestOnlyRoute } from "@epadash/shared";
import AdminLayout from "@/layouts/admin-layout";
import LoginPage from "@/pages/auth/login";
import DashboardPage from "@/pages/dashboard";
import UsersPage from "@/pages/users";
import UserDetailPage from "@/pages/user-detail";
import MerchantsPage from "@/pages/merchants";
import MerchantDetailPage from "@/pages/merchant-detail";
import RidersPage from "@/pages/riders";
import RiderDetailPage from "@/pages/rider-detail";
import OrdersPage from "@/pages/orders";
import OrderDetailPage from "@/pages/order-detail";
import PaymentsPage from "@/pages/payments";
import AnalyticsPage from "@/pages/analytics";
import SettingsPage from "@/pages/settings";
import ForbiddenPage from "@/pages/forbidden";
import NotFoundPage from "@/pages/not-found";

export const router = createBrowserRouter([
  {
    element: <GuestOnlyRoute fallbackPath="/dashboard" />,
    children: [
      {
        element: <AuthLayout />,
        children: [{ path: "/login", element: <LoginPage /> }],
      },
    ],
  },
  {
    element: <ProtectedRoute role="admin" forbiddenPath="/403" />,
    children: [
      {
        element: <AdminLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "/dashboard", element: <DashboardPage /> },
          { path: "/users", element: <UsersPage /> },
          { path: "/users/:id", element: <UserDetailPage /> },
          { path: "/businesses", element: <MerchantsPage /> },
          { path: "/businesses/:id", element: <MerchantDetailPage /> },
          { path: "/merchants", element: <MerchantsPage /> },
          { path: "/merchants/:id", element: <MerchantDetailPage /> },
          { path: "/riders", element: <RidersPage /> },
          { path: "/riders/:id", element: <RiderDetailPage /> },
          { path: "/orders", element: <OrdersPage /> },
          { path: "/orders/:id", element: <OrderDetailPage /> },
          { path: "/payments", element: <PaymentsPage /> },
          { path: "/reports", element: <AnalyticsPage /> },
          { path: "/analytics", element: <AnalyticsPage /> },
          { path: "/settings", element: <SettingsPage /> },
        ],
      },
    ],
  },
  { path: "/403", element: <ForbiddenPage /> },
  { path: "*", element: <NotFoundPage /> },
]);

