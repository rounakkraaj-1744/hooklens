import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { EventTable } from '../components/EventTable';
import { Header } from '../components/Layout';
import { api } from '../services/api';

export default function Events() {
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [status, setStatus] = useState('');
  const location = useLocation();
  const endpointId = new URLSearchParams(location.search).get('endpointId') || '';
  const { data: result, isLoading } = useQuery({
    queryKey: ['events', search, method, status, endpointId],
    queryFn: () =>
      api
        .get('/events', {
          params: {
            search: search || undefined,
            method: method || undefined,
            status: status || undefined,
            endpointId: endpointId || undefined,
            limit: 50,
          },
        })
        .then((response) => response.data),
  });

  return (
    <>
      <Header eyebrow="WORKSPACE / INCOMING" title="Events" />
      <p className="lede">Inspect every request captured by your webhook endpoints.</p>
      <div className="filters">
        <label className="search">
          <Search size={15} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search event ID or content type"
          />
        </label>
        <select value={method} onChange={(event) => setMethod(event.target.value)}>
          <option value="">All methods</option>
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {['success', 'failed', 'pending', 'not_configured'].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
      {isLoading ? (
        <div className="loading">Loading events…</div>
      ) : (
        <EventTable items={result?.data || []} />
      )}
    </>
  );
}
