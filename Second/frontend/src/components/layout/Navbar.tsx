import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { LogOut, GraduationCap } from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  if (!user) return null;

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'ADMIN':
        return <span className="bg-purple-100 text-purple-700 text-xs px-2 py-0.5 rounded font-semibold border border-purple-200">Admin</span>;
      case 'FACULTY':
        return <span className="bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded font-semibold border border-blue-200">Faculty</span>;
      case 'STUDENT':
        return <span className="bg-emerald-100 text-emerald-700 text-xs px-2 py-0.5 rounded font-semibold border border-emerald-200">Student</span>;
      default:
        return null;
    }
  };

  const getHomeLink = () => {
    if (user.role === 'ADMIN') return '/admin/dashboard';
    if (user.role === 'FACULTY' && user.isHod) return '/hod/dashboard';
    if (user.role === 'STUDENT') return '/student/dashboard';
    return '/faculty/dashboard';
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16 items-center">
          <div className="flex items-center space-x-6">
            <Link to={getHomeLink()} className="flex items-center space-x-3 text-brand-700 font-bold text-lg hover:opacity-90">
              <div className="bg-brand-600 text-white p-2 rounded-lg shadow-sm">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <span className="block font-extrabold text-slate-900 tracking-tight">EVALUATION PORTAL</span>
                <span className="block text-xs font-medium text-slate-500">Academic Teaching Scheme LMS</span>
              </div>
            </Link>

            {/* Navigation links based on role */}
            <nav className="hidden md:flex space-x-1 pl-4 border-l border-slate-200">
              {user.role === 'FACULTY' && !user.isHod && (
                <>
                  <Link
                    to="/faculty/dashboard"
                    className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50"
                  >
                    Dashboard
                  </Link>
                  <Link
                    to="/faculty/schemes"
                    className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50"
                  >
                    My Schemes
                  </Link>
                  <Link
                    to="/faculty/schemes/new"
                    className="px-3 py-2 rounded-md text-sm font-medium text-brand-600 bg-brand-50 hover:bg-brand-100"
                  >
                    + New Scheme
                  </Link>
                  <Link to="/documents" className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50">Documents</Link>
                </>
              )}

              {user.role === 'FACULTY' && user.isHod && (
                <>
                  <Link to="/faculty/dashboard" className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50">Faculty Dashboard</Link>
                  <Link to="/faculty/schemes" className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50">My Schemes</Link>
                  <Link to="/faculty/schemes/new" className="px-3 py-2 rounded-md text-sm font-medium text-brand-600 bg-brand-50 hover:bg-brand-100">+ New Scheme</Link>
                  <Link
                    to="/hod/dashboard"
                    className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50"
                  >
                    Dashboard
                  </Link>
                  <Link
                    to="/hod/review-queue"
                    className="px-3 py-2 rounded-md text-sm font-medium text-amber-700 bg-amber-50 hover:bg-amber-100"
                  >
                    Pending Approvals
                  </Link>
                  <Link
                    to="/hod/academics"
                    className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50"
                  >
                    Academic Setup
                  </Link>
                  <Link to="/documents" className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50">Documents</Link>
                </>
              )}

              {user.role === 'ADMIN' && (
                <>
                  <Link
                    to="/admin/dashboard"
                    className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50"
                  >
                    Dashboard
                  </Link>
                  <Link
                    to="/admin/users"
                    className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50"
                  >
                    Users & Roles
                  </Link>
                  <Link
                    to="/admin/academics"
                    className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50"
                  >
                    Academics
                  </Link>
                  <Link
                    to="/admin/audit-logs"
                    className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50"
                  >
                    Audit Logs
                  </Link>
                  <Link to="/documents" className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50">Documents</Link>
                </>
              )}

              {user.role === 'STUDENT' && (
                <Link
                  to="/documents"
                  className="px-3 py-2 rounded-md text-sm font-medium text-slate-700 hover:text-brand-600 hover:bg-slate-50"
                >
                  Approved Documents
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-3 text-right">
              <div>
                <div className="text-sm font-semibold text-slate-800 leading-none">{user.fullName}</div>
                <div className="text-xs text-slate-500 mt-0.5">{user.email}</div>
              </div>
              {getRoleBadge(user.role)}
              {user.role === 'FACULTY' && user.isHod && <span className="bg-amber-100 text-amber-800 text-xs px-2 py-0.5 rounded font-semibold border border-amber-200">Department HOD</span>}
            </div>

            <button
              onClick={logout}
              title="Sign out"
              className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors border border-transparent hover:border-rose-100"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
