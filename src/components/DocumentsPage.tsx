import { useMemo, useState } from 'react';
import { ExternalLink, FileUp, FolderOpen, Trash2 } from 'lucide-react';
import type { Customer, DocumentType, Property, PropertyDocument } from '../types/domain';
import { ConfirmDialog } from './ConfirmDialog';

interface DocumentsPageProps {
  customers: Customer[];
  properties: Property[];
  documents: PropertyDocument[];
  service: import('../services/dataService').DashboardDataService;
  onRefreshPortfolio: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function DocumentsPage({
  customers,
  properties,
  documents,
  service,
  onRefreshPortfolio,
  onToast,
}: DocumentsPageProps) {
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? '');
  const [propertyId, setPropertyId] = useState('');
  const [docType, setDocType] = useState<DocumentType>('Rental Agreement');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmDoc, setConfirmDoc] = useState<PropertyDocument | null>(null);

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const propMap = useMemo(() => new Map(properties.map((p) => [p.id, p])), [properties]);
  const customerProps = useMemo(
    () => properties.filter((p) => p.customer_id === (customerId || customers[0]?.id)),
    [properties, customerId, customers]
  );

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    const targetCustId = customerId || customers[0]?.id;
    if (!targetCustId || !file) return;
    setUploading(true);
    try {
      await service.uploadDocument({
        customer_id: targetCustId,
        property_id: propertyId || null,
        statement_id: null,
        expense_id: null,
        document_type: docType,
        file,
        notes,
      });
      setFile(null);
      setNotes('');
      await onRefreshPortfolio();
      onToast('success', `Uploaded "${file.name}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Document upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function handleOpenDoc(doc: PropertyDocument) {
    try {
      const url = await service.getDocumentSignedUrl(doc);
      if (!url) {
        onToast(
          'error',
          'Signed file downloads require live Supabase Storage. Connect Supabase to open stored files.'
        );
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not open document');
    }
  }

  async function handleDeleteDoc() {
    if (!confirmDoc) return;
    try {
      await service.deleteDocument(confirmDoc);
      setConfirmDoc(null);
      await onRefreshPortfolio();
      onToast('success', 'Document removed.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to delete document');
    }
  }

  return (
    <div className="space-y-6">
      <div className="sd-card-accent sd-corner-brackets p-5">
        <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-sd-muted">
          Asset Vault · Deeds &amp; Bills
        </div>
        <h1 className="mt-0.5 font-display text-2xl font-bold text-sd-forest">Property Documents</h1>
        <p className="mt-0.5 text-sm text-sd-muted">
          Lightweight storage for rental agreements, expense receipts, and maintenance bills.
        </p>
      </div>

      <form onSubmit={handleUpload} className="sd-card grid gap-3 p-5 sm:grid-cols-6">
        <div className="sm:col-span-2">
          <label htmlFor="doc-cust" className="mb-1 block text-xs font-semibold text-sd-forest">
            Customer *
          </label>
          <select
            id="doc-cust"
            required
            className="sd-input text-xs"
            value={customerId || customers[0]?.id || ''}
            onChange={(e) => {
              setCustomerId(e.target.value);
              setPropertyId('');
            }}
          >
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.customer_code})
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="doc-prop" className="mb-1 block text-xs font-semibold text-sd-forest">
            Property (Optional)
          </label>
          <select
            id="doc-prop"
            className="sd-input text-xs"
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
          >
            <option value="">All / Owner-level</option>
            {customerProps.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="doc-type" className="mb-1 block text-xs font-semibold text-sd-forest">
            Document Type
          </label>
          <select
            id="doc-type"
            className="sd-input text-xs"
            value={docType}
            onChange={(e) => setDocType(e.target.value as DocumentType)}
          >
            <option value="Rental Agreement">Rental Agreement</option>
            <option value="Expense Receipt">Expense Receipt</option>
            <option value="Maintenance Bill">Maintenance Bill</option>
            <option value="Other">Other</option>
          </select>
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="doc-file" className="mb-1 block text-xs font-semibold text-sd-forest">
            File *
          </label>
          <input
            id="doc-file"
            type="file"
            required
            className="block w-full text-xs text-sd-muted file:mr-3 file:rounded-md file:border file:border-sd-border file:bg-sd-ivory-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-sd-forest"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="doc-notes" className="mb-1 block text-xs font-semibold text-sd-forest">
            Notes
          </label>
          <input
            id="doc-notes"
            className="sd-input text-xs"
            placeholder="Optional description"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={uploading || !file || customers.length === 0}
            className="sd-btn-primary w-full text-xs"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </div>
      </form>

      <section className="sd-card sd-scroll-reveal p-5">
        {documents.length === 0 ? (
          <div className="py-8 text-center text-sm text-sd-muted">
            <FolderOpen className="mx-auto mb-2 h-6 w-6 text-sd-bronze" aria-hidden="true" />
            No property documents uploaded yet.
          </div>
        ) : (
          <ul className="divide-y divide-sd-ivory text-xs">
            {documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="font-semibold text-sd-forest">{doc.file_name}</div>
                  <div className="text-sd-muted">
                    {doc.document_type} · {customerMap.get(doc.customer_id)?.name ?? 'Customer'}
                    {doc.property_id ? ` · ${propMap.get(doc.property_id)?.name ?? ''}` : ''}
                    {doc.notes ? ` · ${doc.notes}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenDoc(doc)}
                    className="sd-btn-secondary px-2.5 py-1 text-xs"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Open
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${doc.file_name}`}
                    onClick={() => setConfirmDoc(doc)}
                    className="rounded p-1.5 text-[#8E2A2B] hover:bg-[#FDF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirmDoc)}
        title="Delete Document?"
        description={`Remove "${confirmDoc?.file_name}" permanently?`}
        confirmLabel="Delete"
        onConfirm={handleDeleteDoc}
        onCancel={() => setConfirmDoc(null)}
      />
    </div>
  );
}
