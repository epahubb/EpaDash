import { createBrowserRouter } from "react-router-dom";
import { AuthLayout, ProtectedRoute, GuestOnlyRoute } from "@epadash/shared";
import RiderLayout from "@/layouts/rider-layout";
import LoginPage from "@/pages/auth/login";
import RegisterPage from "@/pages/auth/register";
import DashboardPage from "@/pages/dashboard";
import AvailabilityPage from "@/pages/availability";
import DeliveriesPage from "@/pages/deliveries";
import DeliveryDetailPage from "@/pages/delivery-detail";
import EarningsPage from "@/pages/earnings";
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
    element: <ProtectedRoute role="rider" forbiddenPath="/403" />,
    children: [
      {
        element: <RiderLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "/dashboard", element: <DashboardPage /> },
          { path: "/availability", element: <AvailabilityPage /> },
          { path: "/deliveries", element: <DeliveriesPage /> },
          { path: "/deliveries/:id", element: <DeliveryDetailPage /> },
          { path: "/delivery/:id", element: <DeliveryDetailPage /> },
          { path: "/earnings", element: <EarningsPage /> },
          { path: "/profile", element: <ProfilePage /> },
        ],
      },
    ],
  },
  { path: "/403", element: <ForbiddenPage /> },
  { path: "*", element: <NotFoundPage /> },
]);

