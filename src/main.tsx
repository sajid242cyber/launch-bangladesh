import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1 } },
});

// Pause decorative CSS animations while the tab is in the background
// (theme.css .lb-tab-hidden) so returning to the page is instant and smooth.
const syncTabVisibility = () => {
  document.documentElement.classList.toggle("lb-tab-hidden", document.hidden);
};
document.addEventListener("visibilitychange", syncTabVisibility);
syncTabVisibility();

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("missing root element");

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
