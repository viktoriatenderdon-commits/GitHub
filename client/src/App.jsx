import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ToastContainer from './components/Toast.jsx';
import HomePage from './pages/HomePage.jsx';
import TemplatePage from './pages/TemplatePage.jsx';
import DocumentsPage from './pages/DocumentsPage.jsx';

export default function App() {
  return (
    <>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/templates/:id" element={<TemplatePage />} />
          <Route path="/documents" element={<DocumentsPage />} />
        </Routes>
      </Layout>
      <ToastContainer />
    </>
  );
}
