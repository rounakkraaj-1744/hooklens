import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowUpRight, Check, Database, Plus, Webhook, Zap } from 'lucide-react';
import { useQuery as useProjectsQuery } from '@tanstack/react-query';
import { EventTable } from '../components/EventTable';
import { Header } from '../components/Layout';
import { api, getData } from '../services/api';
import type { Project } from '../types';

export default function Dashboard() {
  const { data } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => getData<any>(api.get('/dashboard')),
  });
  const stats = [
    ['Projects', data?.projects ?? '—', 'Database'],
    ['Endpoints', data?.endpoints ?? '—', 'Webhook'],
    ['Captured events', data?.events ?? '—', 'Activity'],
    ['Successful deliveries', data?.success ?? '—', 'Check'],
  ];

  return (
    <>
      <Header
        eyebrow="WORKSPACE / OVERVIEW"
        title="Overview"
        action={
          <Link className="button primary" to="/projects">
            <Plus size={15} />
            New project
          </Link>
        }
      />
      <div className="welcome">
        <div>
          <span className="live-pill">
            <i />
            LIVE INTAKE
          </span>
          <h2>Your webhooks, in focus.</h2>
          <p>A clear view of every request entering your workspace.</p>
        </div>
        <div className="welcome-art">
          <div className="art-ring r1" />
          <div className="art-ring r2" />
          <div className="art-core">
            <Webhook size={27} />
          </div>
          <span className="art-dot d1" />
          <span className="art-dot d2" />
          <span className="art-dot d3" />
        </div>
      </div>
      <section className="stat-grid">
        {stats.map(([label, value, icon]) => (
          <div className="stat-card" key={label}>
            <div className="stat-label">
              {label}
              <span>
                {icon === 'Webhook' ? (
                  <Webhook size={15} />
                ) : icon === 'Database' ? (
                  <Database size={15} />
                ) : icon === 'Check' ? (
                  <Check size={15} />
                ) : (
                  <Activity size={15} />
                )}
              </span>
            </div>
            <strong>{value}</strong>
            <small>
              {label === 'Successful deliveries'
                ? `${data?.failed ?? 0} failed`
                : 'Across your workspace'}
            </small>
          </div>
        ))}
      </section>
      <div className="section-row">
        <div>
          <h2>Recent activity</h2>
          <p>Latest requests received by your endpoints</p>
        </div>
        <Link className="text-link" to="/events">
          View all events <ArrowUpRight size={13} />
        </Link>
      </div>
      <EventTable items={data?.recent || []} />
      <div className="section-row projects-title">
        <div>
          <h2>Projects</h2>
          <p>Endpoints grouped by integration</p>
        </div>
        <Link className="text-link" to="/projects">
          Manage projects <ArrowUpRight size={13} />
        </Link>
      </div>
      <ProjectsList />
      {!data?.projects && (
        <div className="hint-card">
          <Zap size={18} />
          <div>
            <b>Start by creating a project</b>
            <span>Projects keep webhook endpoints organized by integration.</span>
          </div>
          <Link className="button" to="/projects">
            Create project
          </Link>
        </div>
      )}
    </>
  );
}

function ProjectsList() {
  const { data: projects = [] } = useProjectsQuery({
    queryKey: ['projects'],
    queryFn: () => getData<Project[]>(api.get('/projects')),
  });

  return (
    <div className="project-list">
      {projects.slice(0, 3).map((project) => (
        <Link to={`/projects/${project._id}`} key={project._id}>
          <span className="project-glyph">
            <Database size={16} />
          </span>
          <span>
            <b>{project.name}</b>
            <small>{project.description || 'No description'}</small>
          </span>
          <ArrowUpRight size={15} />
        </Link>
      ))}
      {!projects.length && (
        <div className="empty inline">Projects you create will show up here.</div>
      )}
    </div>
  );
}
