import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  Database,
  Globe2,
  Webhook,
} from 'lucide-react';
import { api, getData } from '../services/api';
import type { Project } from '../types';

export function Shell({ children }: { children: ReactNode }) {
  const location = useLocation();

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: () => getData<Project[]>(api.get('/projects')),
  });

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link className="brand" to="/">
          <span className="brand-icon">
            <Webhook size={18} />
          </span>
          hooklens<span className="beta">DEV</span>
        </Link>
        <div className="workspace-label">
          WORKSPACE <ChevronDown size={12} />
        </div>
        <nav>
          <Link className={location.pathname === '/' ? 'active' : ''} to="/">
            <Activity size={16} />
            Overview
          </Link>
          <Link className={location.pathname.startsWith('/events') ? 'active' : ''} to="/events">
            <ArrowDownLeft size={16} />
            Events <span className="nav-count">{projects.length ? '·' : ''}</span>
          </Link>
          <Link to="/projects">
            <Database size={16} />
            Projects
          </Link>
        </nav>
        <div className="side-bottom">
          <div className="status">
            <i />
            All systems operational
          </div>
          <a href="http://localhost:4000/api/docs" target="_blank">
            <Globe2 size={15} />
            API reference <ArrowUpRight size={12} />
          </a>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}

export function Header({
  eyebrow,
  title,
  action,
}: {
  eyebrow: string;
  title: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
      </div>
      {action}
    </header>
  );
}
