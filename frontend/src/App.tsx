import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CockpitPage } from './pages/CockpitPage';
import { IncidentPage } from './pages/IncidentPage';
import { JoinPage } from './pages/JoinPage';
import { LobbyPage } from './pages/LobbyPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<CockpitPage />} />
        <Route path="/lobby" element={<LobbyPage />} />
        <Route path="/join/:token" element={<JoinPage />} />
        <Route path="/incident/:id" element={<IncidentPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
