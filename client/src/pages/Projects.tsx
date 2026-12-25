import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Database, Plus, XCircle } from 'lucide-react';
import { Header } from '../components/Layout';
import { api, getData } from '../services/api';
import type { Endpoint, Project } from '../types';

export default function Projects() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: () => getData<Project[]>(api.get('/projects')),
  });
  const create = useMutation({
    mutationFn: () => api.post('/projects', { name, description }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setOpen(false);
      setName('');
      setDescription('');
    },
  });

  return (
    <>
      <Header
        eyebrow="WORKSPACE / PROJECTS"
        title="Projects"
        action={
          <button className="button primary" onClick={() => setOpen(true)}>
            <Plus size={15} />
            Create project
          </button>
        }
      />
      <p className="lede">Group endpoints by integration, product, or environment.</p>
      {open && (
        <div className="modal-backdrop">
          <form
            className="modal"
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate();
            }}
          >
            <button type="button" className="close" onClick={() => setOpen(false)}>
              <XCircle size={18} />
            </button>
            <div className="eyebrow">NEW PROJECT</div>
            <h2>Create a project</h2>
            <label>
              Project name
              <input
                required
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Payments API"
              />
            </label>
            <label>
              Description <span className="optional">optional</span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What integrations belong here?"
              />
            </label>
            {create.isError && <div className="error">Could not create project.</div>}
            <button className="button primary full" disabled={create.isPending}>
              {create.isPending ? 'Creating…' : 'Create project'}
            </button>
          </form>
        </div>
      )}
      <div className="project-grid">
        {projects.map((project) => (
          <ProjectCard key={project._id} project={project} />
        ))}
        {!projects.length && (
          <div className="large-empty">
            <Database size={22} />
            <h3>No projects yet</h3>
            <p>Create your first project to generate a webhook endpoint.</p>
            <button className="button primary" onClick={() => setOpen(true)}>
              <Plus size={14} />
              Create project
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function ProjectCard({ project }: { project: Project }) {
  const { data: endpoints = [] } = useQuery({
    queryKey: ['endpoints', project._id],
    queryFn: () => getData<Endpoint[]>(api.get(`/projects/${project._id}/endpoints`)),
  });

  return (
    <Link className="project-card" to={`/projects/${project._id}`}>
      <div className="project-card-top">
        <span className="project-glyph">
          <Database size={17} />
        </span>
        <ArrowUpRight size={16} />
      </div>
      <h3>{project.name}</h3>
      <p>{project.description || 'No description provided.'}</p>
      <div className="project-card-foot">
        <span>
          {endpoints.length} endpoint{endpoints.length === 1 ? '' : 's'}
        </span>
        <span>
          View project <ArrowUpRight size={12} />
        </span>
      </div>
    </Link>
  );
}
