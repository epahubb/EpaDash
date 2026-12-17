import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@epadash/auth";
import { ErrorBoundary, ConnectionBanner } from "@epadash/ui";
import { useOnlineStatus } from "@epadash/hooks";
import { NotificationContainer } from "@epadash/shared";
import { createAppQueryClient } from "./query-client.js";
import "@/lib/env.js";

const queryClient = createAppQueryClient();

export function AppProviders({ children }) {
  const isOnline = useOnlineStatus();

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider onSessionCleared={() => queryClient.clear()}>
          <ConnectionBanner isOnline={isOnline} />
          {children}
          <NotificationContainer />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

