"use client";

import { QueryClient, QueryClientProvider, HydrationBoundary } from "@tanstack/react-query";
import type { DehydratedState } from "@tanstack/react-query";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
} from "@tanstack/react-query-persist-client";
import { useState, useEffect, useRef } from "react";

export type { DehydratedState };

const PERSIST_KEY = "starboard-cache";
const MAX_AGE = 1000 * 60 * 30; // 30 minutes
const STALE_TIME = 1000 * 60 * 5; // 5 minutes
const GC_TIME = 1000 * 60 * 60 * 24; // 24 hours

export function QueryProvider({
  children,
  dehydratedState,
}: {
  children: React.ReactNode;
  dehydratedState?: DehydratedState;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: STALE_TIME,
            gcTime: GC_TIME,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  const restoredRef = useRef(false);

  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;

    let persister: ReturnType<typeof createAsyncStoragePersister> | null = null;
    try {
      persister = createAsyncStoragePersister({
        storage: window.localStorage,
        key: PERSIST_KEY,
        throttleTime: 500,
      });
    } catch {
      return;
    }
    if (!persister) return;

    persistQueryClientRestore({
      queryClient,
      persister,
      maxAge: MAX_AGE,
    })
      .then(() => {
        persistQueryClientSubscribe({ queryClient, persister });
      })
      .catch(() => {});
  }, [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <HydrationBoundary state={dehydratedState}>{children}</HydrationBoundary>
    </QueryClientProvider>
  );
}
