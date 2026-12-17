import { QueryClient } from "@tanstack/react-query";
import { QUERY_STALE_TIMES } from "@epadash/config";

export function createAppQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: QUERY_STALE_TIMES.ORDER_STATUS,
        retry: 1,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

