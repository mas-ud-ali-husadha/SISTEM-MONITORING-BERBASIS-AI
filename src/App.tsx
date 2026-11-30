import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router/dom';
import { router } from './router/routes';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* NotifikasiProvider dipasang di router/routes.tsx, bukan di sini:
          kartunya memakai <Link> sehingga harus berada di dalam konteks router. */}
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
