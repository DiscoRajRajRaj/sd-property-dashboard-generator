import type { ReportSnapshot } from '../types/domain';

export async function checkPdfServerHealth(): Promise<boolean> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

export async function generatePdfBlob(
  snapshot: ReportSnapshot,
  filename: string
): Promise<Blob> {
  const res = await fetch('/api/generate-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ snapshot, filename }),
  });

  if (!res.ok) {
    let message = 'PDF generation failed on server.';
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson.error) message = errJson.error;
    } catch {
      // keep default
    }
    throw new Error(message);
  }

  return res.blob();
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
