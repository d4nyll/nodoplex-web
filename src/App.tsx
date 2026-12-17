import { BrowserRouter, Routes, Route } from 'react-router';
import { AppShell } from './components/Layout/AppShell';
import { GraphPage } from './views/GraphPage';
import { TableView } from './views/TableView';
import { KanbanPage } from './views/KanbanPage';
import { ActivityPage } from './views/ActivityPage';
import { ReadsPage } from './views/ReadsPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<GraphPage dimensions={2} />} />
          <Route path="3d" element={<GraphPage dimensions={3} />} />
          <Route path="table" element={<TableView />} />
          <Route path="kanban" element={<KanbanPage />} />
          <Route path="activity" element={<ActivityPage />} />
          <Route path="reads" element={<ReadsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
