
import React, { useState } from 'react';
import { Bell, Filter, Check, Clock, FileText, TrendingUp, Link } from 'lucide-react';
import { Header } from '@/components/Header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useNotifications } from '@/hooks/useNotifications';
import { useNavigate } from 'react-router-dom';

const Notifications = () => {
  const [activeTab, setActiveTab] = useState<string>("all");
  const navigate = useNavigate();
  const { 
    notifications, 
    isLoading, 
    isError, 
    markAsRead, 
    markAllAsRead,
    unreadCount
  } = useNotifications();

  const handleMarkAsRead = (notificationId: string | number) => {
    markAsRead.mutate(notificationId);
  };

  const handleMarkAllAsRead = () => {
    markAllAsRead.mutate();
  };

  const navigateToPaper = (paperId: string | undefined) => {
    if (paperId) {
      navigate(`/paper/${paperId}`);
    }
  };

  const filteredNotifications = activeTab === "all" 
    ? notifications 
    : notifications?.filter(notification => notification.type === activeTab);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container pt-24">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Bell className="h-6 w-6" />
            <h1 className="text-2xl font-bold">Research Updates</h1>
            {unreadCount > 0 && (
              <span className="inline-flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-full bg-primary text-primary-foreground text-xs font-medium">
                {unreadCount}
              </span>
            )}
          </div>
          <Button 
            variant="outline" 
            onClick={handleMarkAllAsRead}
            disabled={markAllAsRead.isPending || unreadCount === 0}
          >
            <Check className="w-4 h-4 mr-2" />
            Mark all as read
            {markAllAsRead.isPending && (
              <span className="ml-2 h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            )}
          </Button>
        </div>

        <Tabs defaultValue="all" className="w-full" onValueChange={setActiveTab}>
          <TabsList className="grid grid-cols-3 mb-6">
            <TabsTrigger value="all">All Updates</TabsTrigger>
            <TabsTrigger value="citation">
              Citations
            </TabsTrigger>
            <TabsTrigger value="trending">
              Trending Papers
            </TabsTrigger>
          </TabsList>

          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map(i => (
                <Card key={i}>
                  <CardHeader>
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-1/4" />
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-4 w-full" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : isError ? (
            <div className="p-6 text-center text-red-500">
              Failed to load notifications. Please try again later.
            </div>
          ) : (
            <TabsContent value={activeTab} className="mt-0">
              {filteredNotifications && filteredNotifications.length > 0 ? (
                <div className="space-y-4">
                  {filteredNotifications.map((notification) => (
                    <Card 
                      key={notification.id} 
                      className={`${notification.read ? 'bg-muted/50' : 'bg-background border-l-4'} 
                                ${notification.type === 'citation' ? 'border-l-blue-500' : 'border-l-green-500'}
                                hover:shadow-md transition-shadow duration-200`}
                    >
                      <CardHeader className="pb-2">
                        <div className="flex items-center gap-2">
                          {notification.type === 'citation' ? (
                            <Badge variant="outline" className="bg-blue-50 text-blue-700">
                              <Link className="h-3 w-3 mr-1" />
                              Citation
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="bg-green-50 text-green-700">
                              <TrendingUp className="h-3 w-3 mr-1" />
                              Trending
                            </Badge>
                          )}
                          <span className="text-xs flex items-center text-muted-foreground ml-auto">
                            <Clock className="h-3 w-3 mr-1" />
                            {notification.date}
                          </span>
                        </div>
                        <CardTitle className="text-lg mt-2">{notification.title}</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm text-muted-foreground">{notification.description}</p>
                        
                        {notification.type === 'citation' && notification.citationCount && (
                          <div className="mt-2 text-sm">
                            <span className="font-semibold text-blue-600">Total citations: {notification.citationCount}</span>
                          </div>
                        )}
                        
                        {notification.type === 'trending' && notification.trendingScore && (
                          <div className="mt-2 text-sm">
                            <span className="font-semibold text-green-600">
                              +{notification.trendingScore}% increase in activity
                            </span>
                          </div>
                        )}
                      </CardContent>
                      <CardFooter className="flex justify-between items-center">
                        <Button 
                          size="sm" 
                          variant="secondary" 
                          onClick={() => navigateToPaper(notification.paperId)}
                          className="flex items-center gap-1"
                        >
                          <FileText className="h-4 w-4 mr-1" />
                          View Paper
                        </Button>
                        
                        {!notification.read && (
                          <Button 
                            size="sm" 
                            variant="ghost" 
                            onClick={() => handleMarkAsRead(notification.id)}
                            disabled={markAsRead.isPending}
                          >
                            {markAsRead.isPending ? (
                              <>
                                <span className="mr-2 h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                                Processing...
                              </>
                            ) : (
                              'Mark as read'
                            )}
                          </Button>
                        )}
                      </CardFooter>
                    </Card>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center bg-muted/50 rounded-lg">
                  <p className="text-muted-foreground">No notifications found.</p>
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
