import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Check, Clock, FileText, Radio, TrendingUp } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Header } from "@/components/Header";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useNotifications } from "@/hooks/useNotifications";

const Notifications: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"all" | "trending" | "station_digest">("all");
  const navigate = useNavigate();
  const { notifications, isLoading, isError, markAsRead, markAllAsRead, unreadCount } =
    useNotifications();

  const filtered =
    activeTab === "all"
      ? notifications
      : notifications.filter((n) => n.type === activeTab);

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <main className="container pt-24 pb-12 max-w-4xl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2.5">
            <Bell className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold">Research Updates</h1>
            {unreadCount > 0 && (
              <span className="inline-flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-full bg-primary text-primary-foreground text-xs font-medium">
                {unreadCount}
              </span>
            )}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => markAllAsRead.mutate()}
            disabled={markAllAsRead.isPending || unreadCount === 0}
          >
            <Check className="w-4 h-4 mr-1.5" />
            Mark all as read
          </Button>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "all" | "trending" | "station_digest")}
          className="w-full"
        >
          <TabsList className="grid grid-cols-3 mb-6">
            <TabsTrigger value="all">All Updates ({notifications.length})</TabsTrigger>
            <TabsTrigger value="trending">Trending</TabsTrigger>
            <TabsTrigger value="station_digest">Station Digest</TabsTrigger>
          </TabsList>

          {isLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-36 w-full rounded-xl" />
              ))}
            </div>
          ) : isError ? (
            <div className="p-6 text-center text-destructive bg-white border rounded-xl">
              Failed to load research updates.
            </div>
          ) : (
            <TabsContent value={activeTab} className="mt-0">
              {filtered.length > 0 ? (
                <div className="space-y-4">
                  {filtered.map((notif) => (
                    <Card
                      key={notif.id}
                      className={`${
                        notif.is_read ? "bg-muted/35" : "bg-white border-l-4"
                      } ${
                        notif.type === "trending" ? "border-l-emerald-500" : "border-l-indigo-500"
                      }`}
                    >
                      <CardHeader className="pb-2">
                        <div className="flex items-center gap-2">
                          {notif.type === "trending" ? (
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-700">
                              <TrendingUp className="h-3 w-3 mr-1" />
                              Trending
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="bg-indigo-50 text-indigo-700">
                              <Radio className="h-3 w-3 mr-1" />
                              Station Digest
                            </Badge>
                          )}
                          {notif.metrics.domain && (
                            <Badge variant="secondary" className="text-[11px] font-normal">
                              {notif.metrics.domain}
                            </Badge>
                          )}
                          <span className="text-xs flex items-center text-muted-foreground ml-auto">
                            <Clock className="h-3 w-3 mr-1" />
                            {formatDistanceToNow(new Date(notif.created_at), { addSuffix: true })}
                          </span>
                        </div>
                        <CardTitle className="text-base mt-2">{notif.title}</CardTitle>
                      </CardHeader>

                      <CardContent className="pb-3">
                        <p className="text-sm text-muted-foreground">{notif.description}</p>
                        {notif.metrics.citation_count !== undefined && (
                          <p className="mt-2 text-xs font-semibold text-indigo-700">
                            Citations: {Number(notif.metrics.citation_count).toLocaleString()}
                            {notif.metrics.year ? ` • Published ${notif.metrics.year}` : ""}
                          </p>
                        )}
                      </CardContent>

                      <CardFooter className="flex justify-between items-center pt-0">
                        {notif.paper_id ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              navigate(`/paper/${encodeURIComponent(notif.paper_id ?? "")}`)
                            }
                            className="gap-1.5"
                          >
                            <FileText className="h-4 w-4" />
                            Inspect Paper
                          </Button>
                        ) : (
                          <span />
                        )}

                        {!notif.is_read && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => markAsRead.mutate(notif.id)}
                            disabled={markAsRead.isPending}
                          >
                            Mark as read
                          </Button>
                        )}
                      </CardFooter>
                    </Card>
                  ))}
                </div>
              ) : (
                <div className="p-10 text-center bg-white border rounded-xl text-muted-foreground text-sm">
                  No updates in this category yet. Sync new OpenAlex topics to receive Station
                  Digests.
                </div>
              )}
            </TabsContent>
          )}
        </Tabs>
      </main>
    </div>
  );
};

export default Notifications;
