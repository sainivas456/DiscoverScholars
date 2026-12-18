
import React from 'react';
import { Link } from 'react-router-dom';
import { Home, Search, User, Bell } from 'lucide-react';
import { Button } from './ui/button';

export const Header = () => {
  return (
    <header className="fixed top-0 left-0 right-0 h-16 glass z-50">
      <div className="container h-full flex items-center justify-between">
        <Link to="/" className="text-xl font-bold gradient-text">
          DiscoverScholars
        </Link>
        
        <nav className="flex items-center gap-6">
          <Link to="/" className="hover:text-primary transition-colors">
            <Home className="w-5 h-5" />
          </Link>
          <Link to="/search" className="hover:text-primary transition-colors">
            <Search className="w-5 h-5" />
          </Link>
          <Link to="/notifications" className="hover:text-primary transition-colors">
            <Bell className="w-5 h-5" />
          </Link>
          <Link to="/profile">
            <Button variant="ghost" size="icon">
              <User className="w-5 h-5" />
            </Button>
          </Link>
        </nav>
      </div>
    </header>
  );
};
