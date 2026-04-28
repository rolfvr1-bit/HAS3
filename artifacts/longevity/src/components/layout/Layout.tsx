import { Link, useLocation } from "wouter";
import { useAuth } from "@workspace/replit-auth-web";
import { 
  Activity, 
  Beaker, 
  Clipboard, 
  FileText, 
  Heart, 
  LayoutDashboard, 
  Leaf,
  LogOut, 
  Pill, 
  ShieldAlert, 
  UserCircle 
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/profile", label: "Profile", icon: UserCircle },
  { href: "/biomarkers", label: "Biomarkers", icon: Beaker },
  { href: "/vitals", label: "Vitals", icon: Activity },
  { href: "/medications", label: "Meds & Supps", icon: Pill },
  { href: "/files", label: "Files", icon: Clipboard },
  { href: "/notes", label: "Notes", icon: FileText },
  { href: "/risk", label: "Risk Model", icon: ShieldAlert },
  { href: "/dossier", label: "Dossier", icon: FileText },
  { href: "/doctor-summary", label: "Doctor Summary", icon: Heart },
  { href: "/supplements", label: "Supplements", icon: Leaf },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { user, logout } = useAuth();

  return (
    <div className="flex min-h-screen w-full flex-col bg-background">
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-border/40 bg-background/95 px-6 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Heart className="h-4 w-4" />
          </div>
          <span className="font-serif text-lg font-medium text-foreground tracking-tight">
            Longevity Analyst
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-foreground">
              {user?.firstName ? `${user.firstName} ${user.lastName || ''}` : "Patient"}
            </span>
            <Avatar className="h-8 w-8 border border-border">
              <AvatarImage src={user?.profileImageUrl || ""} alt={user?.firstName || "User"} />
              <AvatarFallback className="bg-muted text-muted-foreground text-xs">
                {user?.firstName?.[0] || "P"}
              </AvatarFallback>
            </Avatar>
          </div>
          <Button variant="ghost" size="icon" onClick={() => logout()} title="Sign out" className="text-muted-foreground hover:text-foreground">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <div className="flex flex-1">
        <aside className="w-64 flex-col border-r border-border/40 bg-sidebar hidden md:flex">
          <nav className="flex-1 space-y-1 p-4">
            <div className="mb-4 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
              Overview
            </div>
            {NAV_ITEMS.slice(0, 2).map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href;
              return (
                <Link key={item.href} href={item.href} className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive 
                    ? "bg-sidebar-accent text-sidebar-accent-foreground" 
                    : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                )}>
                  <Icon className={cn("h-4 w-4", isActive ? "text-primary" : "text-muted-foreground")} />
                  {item.label}
                </Link>
              );
            })}

            <div className="mt-8 mb-4 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
              Clinical Data
            </div>
            {NAV_ITEMS.slice(2, 7).map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href;
              return (
                <Link key={item.href} href={item.href} className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive 
                    ? "bg-sidebar-accent text-sidebar-accent-foreground" 
                    : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                )}>
                  <Icon className={cn("h-4 w-4", isActive ? "text-primary" : "text-muted-foreground")} />
                  {item.label}
                </Link>
              );
            })}

            <div className="mt-8 mb-4 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
              Outputs & Analysis
            </div>
            {NAV_ITEMS.slice(7).map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href;
              return (
                <Link key={item.href} href={item.href} className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive 
                    ? "bg-sidebar-accent text-sidebar-accent-foreground" 
                    : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                )}>
                  <Icon className={cn("h-4 w-4", isActive ? "text-primary" : "text-muted-foreground")} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </aside>
        <main className="flex-1 overflow-y-auto bg-background/50 p-6 md:p-10">
          <div className="mx-auto max-w-6xl">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
