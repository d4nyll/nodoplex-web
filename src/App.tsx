import { BrowserRouter, Routes, Route } from 'react-router';
import { AppShell } from './components/Layout/AppShell';
import { GraphPage } from './views/GraphPage';
import { TableView } from './views/TableView';
import { KanbanPage } from './views/KanbanPage';
import { ActivityPage } from './views/ActivityPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<GraphPage />} />
          <Route path="table" element={<TableView />} />
          <Route path="kanban" element={<KanbanPage />} />
          <Route path="activity" element={<ActivityPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
