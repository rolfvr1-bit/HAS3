import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { useAuth } from "@workspace/replit-auth-web";
import { Loader2 } from "lucide-react";

import { Layout } from "./components/layout/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import Biomarkers from "./pages/Biomarkers";
import Vitals from "./pages/Vitals";
import Medications from "./pages/Medications";
import Files from "./pages/Files";
import Notes from "./pages/Notes";
import Risk from "./pages/Risk";
import Dossier from "./pages/Dossier";
import DoctorSummary from "./pages/DoctorSummary";
import Supplements from "./pages/Supplements";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function AuthWrapper({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-background text-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-primary opacity-50" />
        <p className="mt-4 text-sm text-muted-foreground font-serif tracking-wide">Loading environment...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Login />;
  }

  return <>{children}</>;
}

function Router() {
  return (
    <Switch>
      <Route path="/">
        <Layout><Dashboard /></Layout>
      </Route>
      <Route path="/profile">
        <Layout><Profile /></Layout>
      </Route>
      <Route path="/biomarkers">
        <Layout><Biomarkers /></Layout>
      </Route>
      <Route path="/vitals">
        <Layout><Vitals /></Layout>
      </Route>
      <Route path="/medications">
        <Layout><Medications /></Layout>
      </Route>
      <Route path="/files">
        <Layout><Files /></Layout>
      </Route>
      <Route path="/notes">
        <Layout><Notes /></Layout>
      </Route>
      <Route path="/risk">
        <Layout><Risk /></Layout>
      </Route>
      <Route path="/dossier">
        <Layout><Dossier /></Layout>
      </Route>
      <Route path="/doctor-summary">
        <Layout><DoctorSummary /></Layout>
      </Route>
      <Route path="/supplements">
        <Layout><Supplements /></Layout>
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <AuthWrapper>
            <Router />
          </AuthWrapper>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
