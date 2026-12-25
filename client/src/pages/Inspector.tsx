import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Zap, XCircle } from 'lucide-react';
import { Badge } from '../components/EventTable';
import { Header } from '../components/Layout';
import { JsonBlock } from '../components/JsonBlock';
import { api, getData } from '../services/api';

export default function Inspector() {
  const { eventId = '' } = useParams();
  const [tab, setTab] = useState('Overview');
  const [confirm, setConfirm] = useState(false);
  const queryClient = useQueryClient();
  const { data: event, isLoading } = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => getData<any>(api.get(`/events/${eventId}`)),
  });
  const { data: attempts = [] } = useQuery({
    queryKey: ['attempts', eventId],
    queryFn: () => getData<any[]>(api.get(`/events/${eventId}/attempts`)),
  });
  const replay = useMutation({
    mutationFn: () => api.post(`/events/${eventId}/replay`),
    onSuccess: () => {
      setConfirm(false);
      queryClient.invalidateQueries({ queryKey: ['attempts', eventId] });
      queryClient.invalidateQueries({ queryKey: ['event', eventId] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
    },
  });

  if (isLoading) return <div className="loading">Loading event…</div>;
  if (!event) return <div className="empty">Event not found.</div>;

  const endpoint = event.endpointId?.name || 'Endpoint';
  const rawBody = BufferText(event.rawBody);
  let payload: string;

  try {
    payload = JSON.stringify(JSON.parse(rawBody), null, 2);
  } catch {
    payload = rawBody;
  }

  const tabs = ['Overview', 'Headers', 'Query Parameters', 'Payload', 'Delivery Attempts'];

  return (
    <>
      <div className="crumb">
        <Link to="/events">Events</Link>
        <span>/</span>evt_{eventId.slice(-8)}
      </div>
      <Header
        eyebrow="EVENT INSPECTOR"
        title={
          <>
            Event <code className="title-code">evt_{eventId.slice(-8)}</code>
          </>
        }
        action={
          event.deliveryStatus !== 'not_configured' && (
            <button className="button primary" onClick={() => setConfirm(true)}>
              <Zap size={14} />
              Replay event
            </button>
          )
        }
      />

      <div className="inspector-meta">
        <span className={`method ${event.method === 'POST' ? 'post' : 'other'}`}>
          {event.method}
        </span>
        <b>{endpoint}</b>
        <span>{new Date(event.receivedAt).toLocaleString()}</span>
        <Badge status={event.deliveryStatus} />
      </div>
      <div className="tabs">
        {tabs.map((value) => (
          <button
            key={value}
            className={tab === value ? 'selected' : ''}
            onClick={() => setTab(value)}
          >
            {value}
            {value === 'Delivery Attempts' && <span className="tab-count">{attempts.length}</span>}
          </button>
        ))}
      </div>

      <div className="inspector-panel">
        {tab === 'Overview' && (
          <div className="overview-grid">
            {[
              ['Event ID', event._id],
              ['Endpoint', endpoint],
              ['Method', event.method],
              ['Received', new Date(event.receivedAt).toLocaleString()],
              ['Content type', event.contentType || 'Not specified'],
              ['Payload size', `${event.payloadSize} bytes`],
            ].map(([label, value]) => (
              <div className="detail-cell" key={label}>
                <small>{label}</small>
                <b>{value}</b>
              </div>
            ))}
            <div className="payload-preview">
              <div className="code-head">
                REQUEST PAYLOAD <span>{event.contentType || 'raw'}</span>
              </div>
              <pre>{payload || '(empty body)'}</pre>
            </div>
          </div>
        )}

        {tab === 'Headers' && <JsonBlock value={event.headers} />}
        {tab === 'Query Parameters' && <JsonBlock value={event.query} />}
        {tab === 'Payload' && (
          <div className="payload-preview standalone">
            <div className="code-head">
              ORIGINAL PAYLOAD <span>{event.payloadSize} bytes</span>
            </div>
            <pre>{payload || '(empty body)'}</pre>
          </div>
        )}
        {tab === 'Delivery Attempts' && (
          <div className="attempt-list">
            {attempts.map((attempt) => (
              <Link to={`/attempts/${attempt._id}`} className="attempt-row" key={attempt._id}>
                <span className="attempt-number">#{attempt.attemptNumber}</span>
                <span>
                  <b>{attempt.destinationUrl}</b>
                  <small>
                    {new Date(attempt.startedAt).toLocaleString()} · {attempt.durationMs ?? 0} ms
                  </small>
                </span>
                <Badge status={attempt.status === 'success' ? 'success' : 'failed'} />
                <ArrowUpRight size={14} />
              </Link>
            ))}
            {!attempts.length && (
              <div className="empty">
                <span>
                  <ArrowUpRight size={18} />
                </span>
                <b>No delivery attempts</b>
                <small>Configure a destination on this endpoint to replay events.</small>
              </div>
            )}
          </div>
        )}
      </div>
      {confirm && (
        <div className="modal-backdrop">
          <div className="modal">
            <button className="close" onClick={() => setConfirm(false)}>
              <XCircle size={18} />
            </button>
            <div className="eyebrow">REPLAY EVENT</div>
            <h2>Send this event again?</h2>
            <p className="modal-copy">
              HookLens will send the original request body and headers to the endpoint’s configured
              destination. A separate attempt will be recorded.
            </p>
            {replay.isError && (
              <div className="error">
                {(replay.error as any)?.response?.data?.error?.message || 'Replay failed.'}
              </div>
            )}
            <div className="modal-actions">
              <button className="button" onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button
                className="button primary"
                onClick={() => replay.mutate()}
                disabled={replay.isPending}
              >
                {replay.isPending ? 'Sending…' : 'Replay event'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function BufferText(value: unknown) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'data' in value)
    return new TextDecoder().decode(new Uint8Array((value as { data: number[] }).data));
  return '';
}
