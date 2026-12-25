import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus, Webhook, XCircle } from 'lucide-react';
import { Header } from '../components/Layout';
import { api, getData } from '../services/api';
import type { Endpoint, Project } from '../types';

export default function ProjectDetail() {
  const { projectId = '' } = useParams();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [created, setCreated] = useState<{ url: string; secret: string } | null>(null);
  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => getData<Project>(api.get(`/projects/${projectId}`)),
  });
  const { data: endpoints = [] } = useQuery({
    queryKey: ['endpoints', projectId],
    queryFn: () => getData<Endpoint[]>(api.get(`/projects/${projectId}/endpoints`)),
  });
  const create = useMutation({
    mutationFn: () =>
      api.post(`/projects/${projectId}/endpoints`, { name, destinationUrl: url || undefined }),
    onSuccess: (response) => {
      setCreated(response.data.data);
      queryClient.invalidateQueries({ queryKey: ['endpoints', projectId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setName('');
      setUrl('');
    },
  });
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: object }) => api.patch(`/endpoints/${id}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['endpoints', projectId] }),
  });

  return (
    <>
      <Header
        eyebrow={`PROJECTS / ${project?.name || '…'}`}
        title={project?.name || 'Project'}
        action={
          <button className="button primary" onClick={() => setOpen(true)}>
            <Plus size={15} />
            New endpoint
          </button>
        }
      />
      <p className="lede">{project?.description || 'Manage webhook endpoints for this project.'}</p>
      {created && (
        <div className="secret-note">
          <b>Endpoint created. Copy this URL now; the secret is shown only once.</b>
          <code>{created.url}</code>
          <button className="button" onClick={() => navigator.clipboard.writeText(created.url)}>
            <Copy size={14} />
            Copy URL
          </button>
          <button className="close" onClick={() => setCreated(null)}>
            <XCircle size={17} />
          </button>
        </div>
      )}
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
            <div className="eyebrow">NEW ENDPOINT</div>
            <h2>Configure endpoint</h2>
            <label>
              Name
              <input
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Stripe events"
              />
            </label>
            <label>
              Forward destination <span className="optional">optional</span>
              <input
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://your-service.com/webhooks"
              />
            </label>
            <p className="field-hint">Private and local network destinations are blocked.</p>
            <button className="button primary full" disabled={create.isPending}>
              {create.isPending ? 'Creating…' : 'Generate endpoint'}
            </button>
          </form>
        </div>
      )}
      <div className="section-row">
        <div>
          <h2>Endpoints</h2>
          <p>Each endpoint has a unique, private capture URL.</p>
        </div>
      </div>
      <div className="endpoint-list">
        {endpoints.map((endpoint) => (
          <div className="endpoint-row" key={endpoint._id}>
            <span className="endpoint-icon">
              <Webhook size={17} />
            </span>
            <div className="endpoint-main">
              <b>{endpoint.name}</b>
              <code>/api/webhooks/incoming/{endpoint.endpointId}/••••••••</code>
            </div>
            <span className={`toggle-state ${endpoint.isEnabled ? 'enabled' : ''}`}>
              {endpoint.isEnabled ? 'Enabled' : 'Disabled'}
            </span>
            <button
              className="button small"
              onClick={() =>
                patch.mutate({
                  id: endpoint._id,
                  body: { isEnabled: !endpoint.isEnabled },
                })
              }
            >
              {endpoint.isEnabled ? 'Disable' : 'Enable'}
            </button>
            <button
              className="button small"
              onClick={() => {
                navigator.clipboard.writeText(
                  `${import.meta.env.VITE_API_URL?.replace(/\/api$/, '') || 'http://localhost:4000'}/api/webhooks/incoming/${endpoint.endpointId}`,
                );
              }}
            >
              <Copy size={13} />
              Copy ID
            </button>
            <Link className="button small" to={`/events?endpointId=${endpoint._id}`}>
              Events
            </Link>
          </div>
        ))}
        {!endpoints.length && (
          <div className="empty">
            <span>
              <Webhook size={19} />
            </span>
            <b>No endpoints yet</b>
            <small>Create an endpoint to start capturing incoming requests.</small>
          </div>
        )}
      </div>
    </>
  );
}
