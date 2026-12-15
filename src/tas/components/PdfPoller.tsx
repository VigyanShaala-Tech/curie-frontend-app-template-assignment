/**
 * PdfPoller
 * After submit, polls GET /submissions/{id}/pdf/ until the backend-generated PDF is ready.
 */

import React, { useEffect, useState } from 'react';
import { submissionsApi } from '../services/api';
import { useTasStore } from '../store/tasStore';
import { downloadPdf } from '../utils/downloadPdf';
import type { Submission, SubmissionVersion } from '../types';

const MAX_POLLS = 15; // 15 × 2s = 30s

interface Props {
  submissionOverride?: Submission | null;
  submittedVersion?: Pick<SubmissionVersion, 'version_number' | 'pdf_url' | 'download_url'>;
  compact?: boolean;
}

export const PdfPoller: React.FC<Props> = ({ submissionOverride, submittedVersion, compact }) => {
  const storeSubmission = useTasStore((state) => state.submission);
  const setSubmission = useTasStore((state) => state.setSubmission);
  const submission = submittedVersion ? null : submissionOverride ?? storeSubmission;
  const submissionId = submission?.id;
  const submissionPdfUrl = submission?.pdf_url;
  const submissionStatus = submission?.status;
  const [currentPdfUrl, setCurrentPdfUrl] = useState<string | null>(submission?.pdf_url || null);
  const [timedOut, setTimedOut] = useState(false);
  const pdfUrl = submittedVersion
    ? submittedVersion.pdf_url || submittedVersion.download_url
    : currentPdfUrl;

  useEffect(() => {
    setCurrentPdfUrl(submissionPdfUrl || null);
    setTimedOut(false);
    if (!submissionId || submissionStatus === 'draft' || submissionPdfUrl) {
      return undefined;
    }

    let polls = 0;
    let cancelled = false;
    let interval: ReturnType<typeof setInterval> | null = null;
    const checkPdf = async () => {
      polls += 1;
      let resolved = false;
      try {
        const res = await submissionsApi.getPdf(submissionId);
        if (!cancelled && res.pdf_url) {
          resolved = true;
          setCurrentPdfUrl(res.pdf_url);
          const currentSubmission = useTasStore.getState().submission;
          if (currentSubmission?.id === submissionId) {
            setSubmission({ ...currentSubmission, pdf_url: res.pdf_url });
          }
          if (interval) { clearInterval(interval); }
        }
      } catch { /* ignore */ }
      if (!cancelled && polls >= MAX_POLLS && !resolved) {
        setTimedOut(true);
        if (interval) { clearInterval(interval); }
      }
    };

    checkPdf();
    interval = setInterval(checkPdf, 2000);

    return () => {
      cancelled = true;
      if (interval) { clearInterval(interval); }
    };
  }, [
    setSubmission,
    submissionId,
    submissionPdfUrl,
    submissionStatus,
  ]);

  if (submittedVersion ? !pdfUrl : !submission || submission.status === 'draft') { return null; }

  const filename = `submission_v${submittedVersion?.version_number ?? submission?.version_number}.pdf`;
  const actions = pdfUrl && (
    <div className="tas-pdf-status-actions">
      <a className="tas-pdf-button" href={pdfUrl} target="_blank" rel="noreferrer">View PDF</a>
      <button
        type="button"
        className="tas-pdf-button tas-pdf-button--primary"
        onClick={() => { void downloadPdf(pdfUrl, filename); }}
      >
        Download PDF
      </button>
    </div>
  );

  if (compact && actions) {
    return <div className="d-flex flex-shrink-0 py-2 px-3 bg-white border-bottom">{actions}</div>;
  }

  let statusLabel = 'Generating PDF…';
  if (pdfUrl) {
    statusLabel = 'PDF ready';
  } else if (timedOut) {
    statusLabel = 'PDF is taking longer than expected';
  }

  return (
    <div className={`tas-pdf-status-banner ${pdfUrl ? 'is-ready' : 'is-generating'}`}>
      <div className="tas-pdf-status-copy" role="status">
        <span className="tas-pdf-status-icon" aria-hidden="true">{pdfUrl ? '✓' : '…'}</span>
        <span>
          <strong>{statusLabel}</strong>
          <small>{pdfUrl ? 'Generated from this submitted version' : 'This usually takes a moment.'}</small>
        </span>
      </div>
      {actions}
    </div>
  );
};
