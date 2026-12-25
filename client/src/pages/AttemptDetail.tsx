import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '../components/EventTable';
import { Header } from '../components/Layout';
import { JsonBlock } from '../components/JsonBlock';
import { api, getData } from '../services/api';

export default function AttemptDetail() {
  const { attemptId = '' } = useParams();
  const { data: attempt, isLoading } = useQuery({
    queryKey: ['attempt', attemptId],
    queryFn: () => getData<any>(api.get(`/attempts/${attemptId}`)),
  });

  if (isLoading) return <div className="loading">Loading attempt…</div>;
  if (!attempt) return <div className="empty">Attempt not found.</div>;

  return (
    <>
      <div className="crumb">
        <Link to="/events">Events</Link>
        <span>/</span>Attempt #{attempt.attemptNumber}
      </div>
      <Header eyebrow="DELIVERY ATTEMPT" title={`Attempt #${attempt.attemptNumber}`} />
      <div className="inspector-meta">
        <Badge status={attempt.status === 'success' ? 'success' : 'failed'} />
        <span>
          {attempt.responseStatus ? `HTTP ${attempt.responseStatus}` : attempt.errorMessage}
        </span>
        <span>{attempt.durationMs} ms</span>
        <span>{new Date(attempt.startedAt).toLocaleString()}</span>
      </div>
      <div className="attempt-details">
        <h2>Outbound request</h2>
        <div className="detail-line">
          <b>Destination</b>
          <code>{attempt.destinationUrl}</code>
        </div>
        <div className="detail-line">
          <b>Method</b>
          <code>{attempt.requestMethod}</code>
        </div>
        <JsonBlock value={attempt.requestHeaders} />
        <h2>Destination response</h2>
        <div className="detail-line">
          <b>Status</b>
          <code>{attempt.responseStatus || 'No response'}</code>
        </div>
        {attempt.errorMessage && <div className="error">{attempt.errorMessage}</div>}
        <JsonBlock value={attempt.responseHeaders} />
        <div className="payload-preview standalone">
          <div className="code-head">RESPONSE BODY</div>
          <pre>{attempt.responseBody || '(empty response)'}</pre>
        </div>
      </div>
    </>
  );
}
