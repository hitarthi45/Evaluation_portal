import React, { useEffect, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { apiClient } from '../../services/api.client.js';

interface ApprovedScheme {
  id: string;
  course: {
    code: string;
    title: string;
    program: string;
    academicYear: string;
    semester: number;
  };
  currentVersion: number;
  documentId?: string | null;
  approvedAt?: string | null;
}

export const StudentDashboard: React.FC = () => {
  const [schemes, setSchemes] = useState<ApprovedScheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.get<{ items: ApprovedScheme[] }>('/schemes', { params: { status: 'APPROVED' } })
      .then((response) => setSchemes(response.data.items))
      .catch(() => setError('Approved course documents could not be loaded. Please try again.'))
      .finally(() => setLoading(false));
  }, []);

  const downloadFinal = async (scheme: ApprovedScheme) => {
    try {
      const response = await apiClient.get(`/schemes/${scheme.id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${scheme.documentId ?? scheme.course.code}-final.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('The approved PDF could not be downloaded. Please try again.');
    }
  };

  return (
    <PageContainer title="Approved Course Documents" subtitle="Read-only final teaching schemes for your enrolled courses">
      {error && <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {loading ? (
        <p className="text-sm text-slate-500">Loading approved documents...</p>
      ) : schemes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No approved documents are available for your current enrollments.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {schemes.map((scheme) => (
            <article key={scheme.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{scheme.course.code}</p>
                  <h2 className="mt-1 text-lg font-semibold text-slate-900">{scheme.course.title}</h2>
                  <p className="mt-1 text-sm text-slate-600">{scheme.course.program}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    {scheme.course.academicYear} · Semester {scheme.course.semester} · Final v{scheme.currentVersion}
                  </p>
                </div>
                <FileText className="h-5 w-5 shrink-0 text-emerald-600" />
              </div>
              <button
                type="button"
                onClick={() => void downloadFinal(scheme)}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800"
              >
                <Download className="h-4 w-4" /> Download final PDF
              </button>
            </article>
          ))}
        </div>
      )}
    </PageContainer>
  );
};
