import { createBrowserRouter } from "react-router-dom";
import { AuthLayout, ProtectedRoute, GuestOnlyRoute } from "@epadash/shared";
import CustomerLayout from "@/layouts/customer-layout";
import CheckoutLayout from "@/layouts/checkout-layout";
import HomePage from "@/pages/home";
import SearchPage from "@/pages/search";
import BusinessesPage from "@/pages/businesses";
import MerchantPage from "@/pages/merchant";
import ProductDetailPage from "@/pages/product-detail";
import CartPage from "@/pages/cart";
import CheckoutPage from "@/pages/checkout";
import OrdersPage from "@/pages/orders";
import OrderDetailPage from "@/pages/order-detail";
import TrackOrderPage from "@/pages/track-order";
import ProfilePage from "@/pages/profile";
import SettingsPage from "@/pages/settings";
import LoginPage from "@/pages/auth/login";
import RegisterPage from "@/pages/auth/register";
import ForgotPasswordPage from "@/pages/auth/forgot-password";
import ForbiddenPage from "@/pages/forbidden";
import NotFoundPage from "@/pages/not-found";

export const router = createBrowserRouter([
  {
    element: <GuestOnlyRoute fallbackPath="/" />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: "/login", element: <LoginPage /> },
          { path: "/register", element: <RegisterPage /> },
          { path: "/forgot-password", element: <ForgotPasswordPage /> },
        ],
      },
    ],
  },
  {
    element: <CustomerLayout />,
    children: [
      // Public discovery & guest cart routes (Section 6.1 & 7.2)
      { index: true, element: <HomePage /> },
      { path: "/search", element: <SearchPage /> },
      { path: "/businesses", element: <BusinessesPage /> },
      { path: "/businesses/:id", element: <MerchantPage /> },
      { path: "/merchant/:id", element: <MerchantPage /> },
      { path: "/products/:id", element: <ProductDetailPage /> },
      { path: "/cart", element: <CartPage /> },
      // Authenticated customer routes
      {
        element: <ProtectedRoute role="customer" forbiddenPath="/403" />,
        children: [
          { path: "/orders", element: <OrdersPage /> },
          { path: "/orders/:id", element: <OrderDetailPage /> },
          { path: "/track/:id", element: <TrackOrderPage /> },
          { path: "/account", element: <ProfilePage /> },
          { path: "/profile", element: <ProfilePage /> },
          { path: "/settings", element: <SettingsPage /> },
        ],
      },
    ],
  },
  {
    element: <ProtectedRoute role="customer" forbiddenPath="/403" />,
    children: [
      {
        element: <CheckoutLayout />,
        children: [{ path: "/checkout", element: <CheckoutPage /> }],
      },
    ],
  },
  { path: "/403", element: <ForbiddenPage /> },
  { path: "*", element: <NotFoundPage /> },
]);

