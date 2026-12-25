import { Link } from 'react-router-dom';
import { ArrowDownLeft } from 'lucide-react';
import type { EventRow } from '../types';

export function Badge({ status }: { status: string }) {
  return (
    <span
      className={`badge ${status === 'success' ? 'ok' : status === 'failed' ? 'bad' : 'waiting'}`}
    >
      <i />
      {status === 'not_configured' ? 'Captured' : status}
    </span>
  );
}

export function EventTable({ items }: { items: EventRow[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>METHOD</th>
            <th>EVENT</th>
            <th>ENDPOINT</th>
            <th>RECEIVED</th>
            <th>STATUS</th>
          </tr>
        </thead>
        <tbody>
          {items.map((event) => (
            <tr key={event._id}>
              <td>
                <span className={`method ${event.method === 'POST' ? 'post' : 'other'}`}>
                  {event.method}
                </span>
              </td>
              <td>
                <Link to={`/events/${event._id}`} className="event-id">
                  evt_{event._id.slice(-8)}
                </Link>
              </td>
              <td>{typeof event.endpointId === 'object' ? event.endpointId.name : 'Endpoint'}</td>
              <td>{new Date(event.receivedAt).toLocaleString()}</td>
              <td>
                <Badge status={event.deliveryStatus} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!items.length && (
        <div className="empty">
          <span>
            <ArrowDownLeft size={19} />
          </span>
          <b>No webhook events yet</b>
          <small>Send a request to one of your endpoint URLs and it will appear here.</small>
        </div>
      )}
    </div>
  );
}
