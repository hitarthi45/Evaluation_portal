import React, { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { apiClient } from '../../services/api.client.js';
import { SchemeStatus } from '../../types/index.js';

interface PendingScheme {
  id: string;
  status: SchemeStatus;
  currentVersion: number;
  course: { code: string; title: string; program: string; academicYear: string; semester: number };
  faculty: { fullName: string };
  courseOutcomes: Array<{ code: string; description: string }>;
  units: Array<{ unitNumber: number; title: string; topics: Array<{ title: string; plannedHours: number }> }>;
}
interface ApprovedScheme {
  id: string;
  documentId: string | null;
  currentVersion: number;
  course: { code: string; title: string; program: string; academicYear: string; semester: number };
  faculty: { fullName: string };
  signatures: Array<{ role: 'FACULTY' | 'HOD'; signerName: string; signedAt: string }>;
}

export const HodReviewQueuePage: React.FC = () => {
  const [schemes, setSchemes] = useState<PendingScheme[]>([]);
  const [approvedSchemes, setApprovedSchemes] = useState<ApprovedScheme[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busyId, setBusyId] = useState('');

  const loadQueue = async () => {
    setError('');
    const errors: string[] = [];
    try {
      const response = await apiClient.get<{ pendingSchemes: PendingScheme[] }>('/dashboards/hod');
      setSchemes(response.data.pendingSchemes);
    } catch {
      errors.push('The department review queue could not be loaded.');
    }
    try {
      const response = await apiClient.get<{ items: ApprovedScheme[] }>('/schemes', {
        params: { status: 'APPROVED', pageSize: 100 },
      });
      setApprovedSchemes(response.data.items);
    } catch {
      errors.push('Approved schemes for HOD signatures could not be loaded.');
    } finally {
      setLoading(false);
    }
    if (errors.length) setError(errors.join(' '));
  };
  useEffect(() => { void loadQueue(); }, []);

  const perform = async (scheme: PendingScheme, action: 'start-review' | 'return' | 'approve') => {
    setBusyId(scheme.id);
    setError('');
    setInfo('');
    try {
      if (action === 'return' && !remarks[scheme.id]?.trim()) {
        setError('A remark is required when returning a scheme.');
        return;
      }
      await apiClient.post(`/schemes/${scheme.id}/${action}`, {
        ...(action === 'return' || action === 'approve' ? { comment: remarks[scheme.id] ?? '' } : {}),
      });
      setInfo(action === 'start-review' ? 'Review started.' : action === 'approve' ? 'Scheme approved and locked.' : 'Scheme returned to faculty with your remark.');
      await loadQueue();
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'The review action could not be completed.');
    } finally {
      setBusyId('');
    }
  };

  const uploadHodSignature = async (scheme: ApprovedScheme, file?: File) => {
    if (!file) return;
    setBusyId(scheme.id);
    setError('');
    setInfo('');
    const formData = new FormData();
    formData.append('file', file);
    try {
      const response = await apiClient.post<{ signature: ApprovedScheme['signatures'][number] }>(
        `/schemes/${scheme.id}/signatures/hod`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      setApprovedSchemes((current) => current.map((item) => item.id !== scheme.id ? item : {
        ...item,
        signatures: [...item.signatures.filter((signature) => signature.role !== 'HOD'), response.data.signature],
      }));
      setInfo(`HOD signature saved for ${scheme.course.code}. The next PDF preview or download will include it.`);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'The HOD signature could not be saved.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <PageContainer title="Department Review Queue" subtitle="Review schemes and add the assigned HOD signature to approved documents">
      {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {info && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{info}</p>}
      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Schemes awaiting review</h2>
        {loading ? <p className="text-sm text-slate-500">Loading review queue...</p> : schemes.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No schemes are awaiting review.</div>
        ) : (
          <div className="space-y-4">
          {schemes.map((scheme) => (
            <article key={scheme.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <button type="button" className="w-full text-left" onClick={() => setSelectedId(selectedId === scheme.id ? '' : scheme.id)}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-slate-900">{scheme.course.code} — {scheme.course.title}</h2>
                    <p className="mt-1 text-sm text-slate-600">{scheme.faculty.fullName} · {scheme.course.program} · {scheme.course.academicYear} · Semester {scheme.course.semester}</p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">{scheme.status.replace(/_/g, ' ')} · v{scheme.currentVersion}</span>
                </div>
              </button>
              {selectedId === scheme.id && <div className="mt-4 border-t border-slate-100 pt-4">
                <h3 className="text-sm font-semibold text-slate-800">Course outcomes</h3>
                <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate-600">{scheme.courseOutcomes.map((outcome) => <li key={outcome.code}><b>{outcome.code}</b>: {outcome.description}</li>)}</ul>
                <h3 className="mt-4 text-sm font-semibold text-slate-800">Unit summary</h3>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">{scheme.units.map((unit) => <div key={unit.unitNumber} className="rounded-lg bg-slate-50 p-3 text-sm"><b>Unit {unit.unitNumber}: {unit.title}</b><p className="mt-1 text-xs text-slate-500">{unit.topics.map((topic) => topic.title).join(' · ')}</p></div>)}</div>
                {scheme.status === 'UNDER_REVIEW' && <label className="mt-4 block text-xs font-semibold text-slate-700">Remark (required to return; saved as an immutable record)
                  <textarea className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm" rows={3} value={remarks[scheme.id] ?? ''} onChange={(event) => setRemarks({ ...remarks, [scheme.id]: event.target.value })} />
                </label>}
                <div className="mt-4 flex flex-wrap gap-2">
                  {scheme.status === 'SUBMITTED' && <button type="button" disabled={busyId === scheme.id} onClick={() => void perform(scheme, 'start-review')} className="rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Start review</button>}
                  {scheme.status === 'UNDER_REVIEW' && <>
                    <button type="button" disabled={busyId === scheme.id} onClick={() => void perform(scheme, 'return')} className="inline-flex items-center gap-2 rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50"><RotateCcw className="h-4 w-4" /> Return with remark</button>
                    <button type="button" disabled={busyId === scheme.id} onClick={() => void perform(scheme, 'approve')} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"><CheckCircle2 className="h-4 w-4" /> Approve</button>
                  </>}
                </div>
              </div>}
            </article>
          ))}
          </div>
        )}
      </section>
      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Approved schemes and HOD signatures</h2>
        {loading ? <p className="text-sm text-slate-500">Loading approved schemes...</p> : approvedSchemes.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No approved schemes are available for signature.</div>
        ) : <div className="space-y-3">{approvedSchemes.map((scheme) => {
          const signature = scheme.signatures.find((item) => item.role === 'HOD');
          return <article key={scheme.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <h3 className="font-semibold text-slate-900">{scheme.course.code} — {scheme.course.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{scheme.faculty.fullName} · {scheme.course.program} · {scheme.course.academicYear} · Semester {scheme.course.semester} · v{scheme.currentVersion}</p>
              <p className="mt-1 text-xs text-slate-500">{signature ? `HOD signature on file: ${signature.signerName} · ${new Date(signature.signedAt).toLocaleDateString()}` : 'No HOD signature uploaded yet.'}</p>
            </div>
            <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              {signature ? 'Replace HOD signature' : 'Upload HOD signature'}
              <input
                className="sr-only"
                type="file"
                accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                disabled={busyId === scheme.id}
                onChange={(event) => {
                  void uploadHodSignature(scheme, event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }}
              />
            </label>
          </article>;
        })}</div>}
      </section>
    </PageContainer>
  );
};
