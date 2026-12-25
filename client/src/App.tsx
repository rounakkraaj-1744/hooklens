import { useLocation } from 'react-router-dom';
import { Shell } from './components/Layout';
import AttemptDetail from './pages/AttemptDetail';
import Dashboard from './pages/Dashboard';
import Events from './pages/Events';
import Inspector from './pages/Inspector';
import ProjectDetail from './pages/ProjectDetail';
import Projects from './pages/Projects';

export default function App() {
  return (
    <Shell>
      <RoutesView />
    </Shell>
  );
}

function RoutesView() {
  const location = useLocation();

  if (location.pathname.startsWith('/projects/')) return <ProjectDetail />;
  if (location.pathname === '/projects') return <Projects />;
  if (location.pathname === '/events') return <Events />;
  if (location.pathname.startsWith('/events/')) return <Inspector />;
  if (location.pathname.startsWith('/attempts/')) return <AttemptDetail />;
  return <Dashboard />;
}
