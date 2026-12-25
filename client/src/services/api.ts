import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api',
});

export const getData = <T>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);
