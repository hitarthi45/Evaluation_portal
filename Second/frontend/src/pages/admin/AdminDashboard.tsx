import React from 'react';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { useAuth } from '../../context/AuthContext.js';
import { Link } from 'react-router-dom';
import { Users, Building2, BookOpen, ShieldAlert } from 'lucide-react';

export const AdminDashboard: React.FC = () => {
  const { user } = useAuth();

  return (
    <PageContainer
      title="System Administration Dashboard"
      subtitle="Manage users, academic structures, curriculum catalogs, and audit logs"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <Link
          to="/admin/users"
          className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:border-purple-300 transition-all flex items-center justify-between group"
        >
          <div>
            <p className="text-xs font-semibold text-purple-600 uppercase tracking-wider">User Accounts</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">Manage Users</p>
          </div>
          <div className="bg-purple-50 p-3 rounded-lg text-purple-600 group-hover:scale-105 transition-transform">
            <Users className="w-5 h-5" />
          </div>
        </Link>

        <Link
          to="/admin/academics"
          className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:border-blue-300 transition-all flex items-center justify-between group"
        >
          <div>
            <p className="text-xs font-semibold text-blue-600 uppercase tracking-wider">Departments & HODs</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">Academics</p>
          </div>
          <div className="bg-blue-50 p-3 rounded-lg text-blue-600 group-hover:scale-105 transition-transform">
            <Building2 className="w-5 h-5" />
          </div>
        </Link>

        <Link
          to="/admin/academics"
          className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:border-emerald-300 transition-all flex items-center justify-between group"
        >
          <div>
            <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">Course Allocations</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">Curriculum</p>
          </div>
          <div className="bg-emerald-50 p-3 rounded-lg text-emerald-600 group-hover:scale-105 transition-transform">
            <BookOpen className="w-5 h-5" />
          </div>
        </Link>

        <Link
          to="/admin/audit-logs"
          className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:border-amber-300 transition-all flex items-center justify-between group"
        >
          <div>
            <p className="text-xs font-semibold text-amber-600 uppercase tracking-wider">System Audit Trail</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">Audit Logs</p>
          </div>
          <div className="bg-amber-50 p-3 rounded-lg text-amber-600 group-hover:scale-105 transition-transform">
            <ShieldAlert className="w-5 h-5" />
          </div>
        </Link>
      </div>
    </PageContainer>
  );
};
