import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, Compass, Home, RefreshCw, Search, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNotifications } from "@/hooks/useNotifications";
import { OpenAlexSyncDialog } from "@/components/OpenAlexSyncDialog";

export const Header: React.FC = () => {
  const location = useLocation();
  const { unreadCount } = useNotifications();
  const [syncOpen, setSyncOpen] = useState(false);

  const navLinkClass = (path: string) =>
    `flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors px-2 py-1.5 rounded-md ${
      location.pathname === path
        ? "text-primary bg-primary/10"
        : "text-muted-foreground hover:text-primary hover:bg-muted/60"
    }`;

  return (
    <>
      <header className="fixed top-0 left-0 right-0 h-16 glass border-b bg-white/85 backdrop-blur-md z-50">
        <div className="container h-full flex items-center justify-between gap-2 overflow-x-clip">
          <Link
            to="/dashboard"
            className="text-lg sm:text-xl font-bold gradient-text tracking-tight whitespace-nowrap shrink-0"
          >
            DiscoverScholars
          </Link>

          <nav className="flex items-center gap-1 shrink-0">
            <Link
              to="/dashboard"
              className={navLinkClass("/dashboard")}
              title="Dashboard"
              aria-label="Dashboard"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">Dashboard</span>
            </Link>
            <Link
              to="/search"
              className={navLinkClass("/search")}
              title="Semantic Search"
              aria-label="Semantic Search"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">Search</span>
            </Link>
            <Link
              to="/explore"
              className={navLinkClass("/explore")}
              title="Citation Landscape"
              aria-label="Citation Map"
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">Citation Map</span>
            </Link>
            <Link
              to="/notifications"
              className={`${navLinkClass("/notifications")} relative`}
              title="Research Updates"
              aria-label="Updates"
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">Updates</span>
              {unreadCount > 0 && (
                <span className="inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>

            <Button
              variant="outline"
              size="sm"
              className="ml-1 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 px-2.5"
              onClick={() => setSyncOpen(true)}
              title="OpenAlex Sync"
              aria-label="OpenAlex Sync"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">OpenAlex Sync</span>
              <span className="hidden sm:inline xl:hidden">Sync</span>
            </Button>

            <Link to="/profile" className="ml-0.5 shrink-0" title="Profile">
              <Button
                variant={location.pathname === "/profile" ? "secondary" : "ghost"}
                size="icon"
                aria-label="Profile"
              >
                <User className="w-5 h-5" />
              </Button>
            </Link>
          </nav>
        </div>
      </header>

      <OpenAlexSyncDialog open={syncOpen} onOpenChange={setSyncOpen} />
    </>
  );
};
