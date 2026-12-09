import React from 'react';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { useAuth } from '../../context/AuthContext.js';
import { Link } from 'react-router-dom';
import { CheckSquare, Clock, Users, BookOpen } from 'lucide-react';

export const HodDashboard: React.FC = () => {
  const { user } = useAuth();

  return (
    <PageContainer
      title={`HOD Dashboard - ${user?.department?.name || 'Department'}`}
      subtitle="Overview of department teaching schemes and approval workflow"
      actions={
        <Link
          to="/hod/review-queue"
          className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-lg shadow-sm text-white bg-amber-600 hover:bg-amber-700"
        >
          <CheckSquare className="w-4 h-4 mr-2" /> Open Pending Review Queue
        </Link>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-amber-600 uppercase tracking-wider">Pending Review</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">1</p>
          </div>
          <div className="bg-amber-50 p-3 rounded-lg text-amber-600">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">Approved</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">1</p>
          </div>
          <div className="bg-emerald-50 p-3 rounded-lg text-emerald-600">
            <CheckSquare className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Courses</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">5</p>
          </div>
          <div className="bg-slate-100 p-3 rounded-lg text-slate-600">
            <BookOpen className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-blue-600 uppercase tracking-wider">Department Faculty</p>
            <p className="text-2xl font-bold text-slate-800 mt-1">3</p>
          </div>
          <div className="bg-blue-50 p-3 rounded-lg text-blue-600">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 mb-2">Department Schemes Quick Actions</h2>
        <p className="text-sm text-slate-500 mb-4">
          Review summary reports, inspect unit breakdowns, and approve or return schemes for faculty correction.
        </p>
        <Link
          to="/hod/review-queue"
          className="text-sm font-semibold text-amber-700 hover:text-amber-800"
        >
          View Pending Submissions &rarr;
        </Link>
      </div>
    </PageContainer>
  );
};
