import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "./components/ui/tooltip";
import { Toaster } from "./components/ui/toaster";
import { Toaster as Sonner } from "./components/ui/sonner";
import LandingPage from "./pages/LandingPage";

const PracticePage = lazy(() => import("./pages/PracticePage"));
const InterviewPage = lazy(() => import("./pages/InterviewPage"));
const ResultsPage = lazy(() => import("./pages/ResultsPage"));
const HistoryPage = lazy(() => import("./pages/HistoryPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const RouteFallback = () => (
  <div className="min-h-screen bg-background text-muted-foreground flex items-center justify-center text-sm font-mono">
    Loading studio...
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/practice" element={<PracticePage />} />
            <Route path="/interview/:id" element={<InterviewPage />} />
            <Route path="/results/:id" element={<ResultsPage />} />
            <Route path="/history" element={<HistoryPage />} />

            {/* Legacy job-board/auth paths redirect straight to Practice Studio */}
            <Route path="/login" element={<Navigate to="/practice" replace />} />
            <Route path="/dashboard" element={<Navigate to="/practice" replace />} />
            <Route path="/jobs" element={<Navigate to="/practice" replace />} />
            <Route path="/jobs/*" element={<Navigate to="/practice" replace />} />
            <Route path="/apply/*" element={<Navigate to="/practice" replace />} />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;