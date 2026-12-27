import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import ShopDashboard from './pages/ShopDashboard.jsx';
import AppDashboard from './pages/Dashboard.jsx';
import Products from './pages/Products.jsx';
import Orders from './pages/Orders.jsx';
import Customers from './pages/Customers.jsx';
import Discounts from './pages/Discounts.jsx';
import Loyalty from './pages/Loyalty.jsx';
import Users from './pages/Users.jsx';
import TaskTemplates from './pages/TaskTemplates.jsx';
import Rooms from './pages/Rooms.jsx';
import Settings from './pages/Settings.jsx';
import BlogManager from './pages/BlogManager.jsx';
import NotFound from './pages/NotFound.jsx';
import Newsletter from './pages/Newsletter.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      {/* Everything under here requires an authenticated admin. */}
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<ShopDashboard />} />
        <Route path="/products" element={<Products />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/discounts" element={<Discounts />} />
        <Route path="/loyalty" element={<Loyalty />} />
        <Route path="/app" element={<AppDashboard />} />
        <Route path="/users" element={<Users />} />
        <Route path="/templates" element={<TaskTemplates />} />
        <Route path="/rooms" element={<Rooms />} />
        <Route path="/blog" element={<BlogManager />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/newsletter" element={<Newsletter />} />
      </Route>

      <Route path="/404" element={<NotFound />} />
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  );
}
