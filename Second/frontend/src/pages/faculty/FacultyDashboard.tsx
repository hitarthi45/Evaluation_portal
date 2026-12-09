import React from 'react';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { useAuth } from '../../context/AuthContext.js';
import { Link } from 'react-router-dom';
import { PlusCircle, FileText, CheckCircle2, AlertCircle, Clock } from 'lucide-react';

export const FacultyDashboard: React.FC = () => {
  const { user } = useAuth();

  return (
    <PageContainer
      title={`Welcome, ${user?.fullName}`}
      subtitle="Faculty Teaching Scheme Portal & Management"
      actions={
        <Link
          to="/faculty/schemes/new"
          className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-lg shadow-sm text-white bg-brand-600 hover:bg-brand-700"
        >
          <PlusCircle className="w-4 h-4 mr-2" /> Create New Teaching Scheme
        </Link>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Drafts</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">1</p>
          </div>
          <div className="bg-slate-100 p-3 rounded-lg text-slate-600">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-blue-600 uppercase tracking-wider">Submitted / Under Review</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">1</p>
          </div>
          <div className="bg-blue-50 p-3 rounded-lg text-blue-600">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-rose-600 uppercase tracking-wider">Returned For Correction</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">0</p>
          </div>
          <div className="bg-rose-50 p-3 rounded-lg text-rose-600">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">Approved Schemes</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">1</p>
          </div>
          <div className="bg-emerald-50 p-3 rounded-lg text-emerald-600">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold text-slate-900">Recent Teaching Schemes</h2>
          <Link to="/faculty/schemes" className="text-sm font-medium text-brand-600 hover:text-brand-700">
            View All &rarr;
          </Link>
        </div>
        <p className="text-sm text-slate-500">
          Schemes will appear here once created. Click "Create New Teaching Scheme" above to begin.
        </p>
      </div>
    </PageContainer>
  );
};
