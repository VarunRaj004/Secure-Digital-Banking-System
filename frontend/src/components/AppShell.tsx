import type { ReactNode } from "react";
import { Landmark, LayoutDashboard, LogOut, ShieldCheck } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { cn } from "../lib/utils";

const roleBadgeVariant = { customer: "secondary", teller: "info", admin: "warning" } as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { role, logout } = useAuth();
  const location = useLocation();

  const navItems = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    ...(role === "admin" ? [{ to: "/admin", label: "Admin", icon: ShieldCheck }] : []),
  ];

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-60 flex-col border-r border-border bg-card sm:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <Landmark className="h-5 w-5 shrink-0 text-primary" />
          <span className="font-semibold tracking-tight">Secure Bank</span>
        </div>
        <nav className="flex flex-col gap-1 px-3">
          {navItems.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                location.pathname === to
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-border bg-card px-3 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:hidden">
            <Landmark className="h-5 w-5 shrink-0 text-primary" />
            <span className="truncate font-semibold tracking-tight">Secure Bank</span>
          </div>
          <div className="hidden sm:block" />

          {/* Mobile-only nav (the sidebar is hidden below sm), icon-only
              to stay compact next to the role badge and logout button. */}
          <nav className="flex items-center gap-1 sm:hidden">
            {navItems.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                aria-label={label}
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-md",
                  location.pathname === to
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                <Icon className="h-4 w-4" />
              </Link>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {role && <Badge variant={roleBadgeVariant[role]}>{role}</Badge>}
            <Button variant="outline" size="sm" onClick={logout}>
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <div className="mx-auto flex max-w-5xl flex-col gap-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
