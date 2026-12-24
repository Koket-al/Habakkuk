import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { WorkspaceProvider } from './context/WorkspaceContext.jsx';
import Navbar from './components/Navbar.jsx';
import LandingPage from './pages/LandingPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import BookBackgroundPage from './pages/BookBackgroundPage.jsx';
import StudyWorkspacePage from './pages/StudyWorkspacePage.jsx';
import BibleReaderPage from './pages/BibleReaderPage.jsx';
import IbsAnalysisPage from './pages/IbsAnalysisPage.jsx';
import HistorySettingsPage from './pages/HistorySettingsPage.jsx';

export default function App() {
  return (
    <WorkspaceProvider>
      <Navbar />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/read" element={<BibleReaderPage />} />
        <Route path="/read/:bookId" element={<BibleReaderPage />} />
        <Route path="/read/:bookId/:chapter" element={<BibleReaderPage />} />
        <Route path="/background/:bookId" element={<BookBackgroundPage />} />
        <Route path="/study" element={<StudyWorkspacePage />} />
        <Route path="/study/:bookId" element={<StudyWorkspacePage />} />
        <Route path="/analysis/:id" element={<IbsAnalysisPage />} />
        <Route path="/history" element={<HistorySettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </WorkspaceProvider>
  );
}
