function esc(val) {
  return String(val ?? '').replace(/[&<>"]/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
  }[c]));
}

function formatINR(amount) {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const rounded = Math.round(safe);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}₹${Math.abs(rounded).toLocaleString('en-IN')}`;
}

/**
 * Generates self-contained, sharp-edged official SD Consulting A4 HTML for Playwright HTML-to-PDF.
 * Strict 0px sharp geometry, architectural double-rules, tabular numerals, and official signatory seal
 * in #173F35 (Forest Green), #F4F0E6 (Ivory), and #A77B4F (Bronze).
 */
export function buildReportHtml(snapshot) {
  const { customer, statement, properties, expenses, maintenance_requests, action_items, financials } =
    snapshot;
  const firstName = (customer.name || 'Owner').trim().split(/\s+/)[0];
  const openActions = (action_items || []).filter((a) => a.status === 'pending');
  const completedActions = (action_items || []).filter((a) => a.status === 'completed');
  const stmtRef = `SDC-${statement.report_year}${String(statement.report_month).padStart(2, '0')}-${(
    customer.customer_code || '001'
  ).replace(/[^A-Z0-9]/gi, '')}`;
  const advisorName = snapshot.advisor_name || 'SD Consulting Advisory Desk';

  const actionsHtml =
    openActions.length > 0
      ? openActions
          .map(
            (a) => `
          <div class="row">
            <div>
              <p class="row-title">${esc(a.description)}</p>
              ${a.due_date ? `<span class="meta">Action due by ${esc(a.due_date)}</span>` : ''}
            </div>
            <span class="action-stamp">${esc(a.button_label || 'Action')}</span>
          </div>`
          )
          .join('')
      : `<p class="empty">Nothing needs your action right now.</p>`;

  const completedHtml =
    completedActions.length > 0
      ? `<div class="completed-box">
          <div class="completed-label">Completed This Cycle</div>
          ${completedActions
            .map(
              (a) =>
                `<div class="completed-row"><span>✓ ${esc(a.description)}</span><span>COMPLETED</span></div>`
            )
            .join('')}
        </div>`
      : '';

  const maintHtml =
    maintenance_requests && maintenance_requests.length > 0
      ? maintenance_requests
          .map((m) => {
            const costBits = [];
            if (m.estimated_cost != null && m.estimated_cost > 0) {
              costBits.push(`Est: ${formatINR(m.estimated_cost)}`);
            }
            if (m.actual_cost != null && m.actual_cost > 0) {
              costBits.push(`Actual: ${formatINR(m.actual_cost)}`);
            }
            if (m.completion_date) {
              costBits.push(`Completed: ${esc(m.completion_date)}`);
            }
            return `
          <div class="row">
            <div>
              <p class="row-title">${esc(m.issue_description)}</p>
              <div class="meta">${esc(m.property_name)} · <strong>${esc(m.current_status)}</strong>${
              costBits.length ? ` · ${costBits.join(' · ')}` : ''
            }</div>
              ${m.notes ? `<div class="meta">${esc(m.notes)}</div>` : ''}
            </div>
          </div>`;
          })
          .join('')
      : `<p class="empty">No open requests for this month.</p>`;

  const propsHtml =
    properties && properties.length > 0
      ? properties
          .map((p) => {
            const pct = Math.max(0, Math.min(100, Math.round(p.collection_pct || 0)));
            const cls =
              p.payment_status === 'Paid'
                ? 'paid'
                : p.payment_status === 'Partially Paid'
                  ? 'part'
                  : 'due';
            const lbl =
              p.payment_status === 'Paid'
                ? 'PAID'
                : p.payment_status === 'Partially Paid'
                  ? 'PART PAID'
                  : 'UNPAID';
            const extraBits = [];
            if (p.advance_applied > 0) extraBits.push(`Advance applied: ${formatINR(p.advance_applied)}`);
            if (p.outstanding_balance > 0) extraBits.push(`Outstanding: ${formatINR(p.outstanding_balance)}`);
            if (p.overpayment_amount > 0) extraBits.push(`Advance/Overpaid: ${formatINR(p.overpayment_amount)}`);

            return `
          <div class="prop">
            <div class="prop-top">
              <div>
                <div class="prop-name">${esc(p.property_name)}</div>
                <div class="meta num">Tenant: <strong>${esc(p.tenant_name)}</strong> · ${formatINR(
              p.amount_collected
            )} of ${formatINR(p.rent_due)} (${pct}%)${
              extraBits.length ? ` · ${extraBits.join(' · ')}` : ''
            }</div>
              </div>
              <span class="tag ${cls}">${lbl}</span>
            </div>
            <div class="bar"><i style="width:${pct}%"></i></div>
          </div>`;
          })
          .join('')
      : `<p class="empty">No properties recorded for this period.</p>`;

  const expRowsHtml =
    expenses && expenses.length > 0
      ? expenses
          .map(
            (e) => `
          <tr>
            <td><strong>${esc(e.property_name)}</strong></td>
            <td>
              <div>${esc(e.description)}</div>
              <div class="meta">${esc(e.category)}${e.expense_date ? ` · ${esc(e.expense_date)}` : ''}</div>
            </td>
            <td><span class="exp-status ${e.payment_status === 'Paid' ? 'exp-paid' : 'exp-pend'}">${esc(
              e.payment_status.toUpperCase()
            )}</span></td>
            <td class="num">${formatINR(e.amount)}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="4" class="empty-cell">No expenses recorded for this month.</td></tr>`;

  const notesHtml = statement.additional_notes?.trim()
    ? `<section class="card full notes-card">
        <h2><span class="h2-sq"></span>Additional Notes &amp; Advisory Remarks</h2>
        <p class="notes-text">${esc(statement.additional_notes).replace(/\n/g, '<br/>')}</p>
      </section>`
    : '';

  const issueDate = new Date(snapshot.generated_at).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(customer.name)} · ${esc(statement.period_label)} · SD Consulting</title>
<style>
  :root {
    --forest: #173F35;
    --forest-dark: #102D26;
    --ivory: #F4F0E6;
    --ivory-soft: #FAF8F3;
    --bronze: #A77B4F;
    --bronze-soft: #EDE4D6;
    --border: #D5CCB9;
    --ink: #141E1B;
    --muted: #5A6762;
    --ok: #173F35;
    --warn: #8B5E2B;
    --bad: #8E2A2B;
  }
  * { box-sizing: border-box; border-radius: 0px !important; }
  @page {
    size: A4;
    margin: 12mm 13mm 16mm 13mm;
  }
  body {
    margin: 0;
    background: #ffffff;
    color: var(--ink);
    font: 400 12.5px/1.48 "IBM Plex Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .num {
    font-variant-numeric: tabular-nums;
  }
  .letterhead {
    background: var(--forest);
    color: var(--ivory);
    padding: 16px 20px 14px;
    border-bottom: 2px solid var(--forest-dark);
    margin-bottom: 14px;
  }
  .letterhead-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
  }
  .brand-left {
    display: flex;
    align-items: center;
    gap: 13px;
  }
  .crest {
    width: 44px;
    height: 44px;
    border: 1.5px solid rgba(244, 240, 230, 0.5);
    background: var(--forest-dark);
    color: var(--ivory);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 17px;
    letter-spacing: 0.1em;
  }
  .brand-name {
    font-size: 17px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .brand-tag {
    font-size: 10.5px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #DFD5C3;
    margin-top: 2px;
  }
  .doc-meta {
    text-align: right;
    font-size: 10.5px;
    line-height: 1.5;
    color: #EAE3D5;
  }
  .doc-badge {
    display: inline-block;
    border: 1px solid rgba(244, 240, 230, 0.45);
    background: var(--forest-dark);
    color: #F4F0E6;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    padding: 2px 8px;
    margin-bottom: 4px;
  }
  .owner-panel {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    background: var(--ivory-soft);
    border: 1px solid var(--border);
    border-left: 4px solid var(--forest);
    padding: 13px 16px;
    margin-bottom: 14px;
    break-inside: avoid;
  }
  h1 {
    margin: 0 0 3px;
    font-size: 24px;
    line-height: 1.12;
    color: var(--forest);
    letter-spacing: -0.02em;
  }
  .sub {
    margin: 0;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 500;
  }
  .owner-contact {
    text-align: right;
    font-size: 11.5px;
    color: var(--muted);
    line-height: 1.45;
  }
  .owner-contact strong {
    color: var(--forest);
    font-size: 12.5px;
  }
  .kpis {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    background: #ffffff;
    border: 1px solid var(--border);
    border-top: 3px solid var(--forest);
    margin-bottom: 14px;
    break-inside: avoid;
  }
  .kpi {
    padding: 13px 14px;
    border-left: 1px solid var(--border);
  }
  .kpi:first-child {
    border-left: 0;
  }
  .kpi small {
    display: block;
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    margin-bottom: 5px;
  }
  .kpi b {
    display: block;
    font-size: 20px;
    line-height: 1.15;
    color: var(--ink);
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
  .kpi.net {
    background: var(--forest);
    color: var(--ivory);
  }
  .kpi.net small {
    color: #C6D5CF;
  }
  .kpi.net b {
    color: #ffffff;
  }
  .kpi.net span {
    color: #C6D5CF;
  }
  .kpi span {
    display: block;
    margin-top: 4px;
    font-size: 10.5px;
    color: var(--muted);
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 13px;
  }
  .card {
    background: #ffffff;
    border: 1px solid var(--border);
    padding: 14px 16px;
    break-inside: avoid;
  }
  .card.full {
    grid-column: 1 / -1;
    break-inside: auto;
  }
  h2 {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--forest);
    border-bottom: 1.5px solid var(--ivory);
    padding-bottom: 7px;
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .h2-sq {
    width: 7px;
    height: 7px;
    background: var(--forest);
    display: inline-block;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
    border-top: 1px solid #EFEAE0;
    break-inside: avoid;
  }
  .row:first-of-type {
    border-top: 0;
    padding-top: 2px;
  }
  .row-title {
    margin: 0;
    font-weight: 600;
    color: var(--ink);
  }
  .meta {
    color: var(--muted);
    font-size: 11px;
  }
  .action-stamp {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--forest);
    border: 1px solid var(--forest);
    background: var(--ivory-soft);
    padding: 4px 10px;
    white-space: nowrap;
  }
  .completed-box {
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px dashed var(--border);
  }
  .completed-label {
    font-size: 10px;
    font-weight: 700;
    color: var(--muted);
    margin-bottom: 4px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .completed-row {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: var(--muted);
    padding: 2px 0;
  }
  .prop {
    padding: 10px 0;
    border-top: 1px solid #EFEAE0;
    break-inside: avoid;
  }
  .prop:first-of-type {
    border-top: 0;
    padding-top: 2px;
  }
  .prop-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 7px;
  }
  .prop-name {
    font-weight: 600;
    color: var(--ink);
    font-size: 13px;
  }
  .bar {
    height: 8px;
    background: var(--ivory);
    border: 1px solid var(--border);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--forest);
  }
  .tag {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    padding: 2px 8px;
    border: 1px solid currentColor;
    white-space: nowrap;
  }
  .paid { color: var(--ok); background: #EDF5F1; }
  .part { color: var(--warn); background: #FBF4EA; }
  .due { color: var(--bad); background: #FDF0F0; }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  thead {
    display: table-header-group;
  }
  tr {
    break-inside: avoid;
  }
  th {
    text-align: left;
    font-weight: 700;
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--forest);
    background: var(--ivory-soft);
    padding: 8px;
    border-bottom: 2px solid var(--forest);
  }
  td {
    padding: 8px;
    border-top: 1px solid #EFEAE0;
    vertical-align: top;
  }
  tbody tr:nth-child(even) {
    background: #FCFBF8;
  }
  th.num, td.num {
    text-align: right;
    white-space: nowrap;
  }
  tfoot td {
    font-weight: 700;
    color: var(--forest);
    background: var(--ivory-soft);
    border-top: 2px solid var(--forest);
  }
  .exp-status {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    padding: 2px 7px;
    border: 1px solid currentColor;
  }
  .exp-paid { background: #EDF5F1; color: var(--forest); border-color: var(--forest); }
  .exp-pend { background: var(--bronze-soft); color: #7C552C; border-color: var(--bronze); }
  .reconcile-strip {
    margin-top: 12px;
    background: var(--ivory-soft);
    border: 1px solid var(--border);
    border-left: 4px solid var(--forest);
    padding: 9px 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11.5px;
    color: var(--forest);
    break-inside: avoid;
  }
  .notes-text {
    margin: 0;
    color: var(--ink);
    font-size: 12px;
    line-height: 1.55;
  }
  .empty, .empty-cell {
    color: var(--muted);
    margin: 0;
    font-style: italic;
  }
  .official-footer {
    margin-top: 16px;
    padding-top: 10px;
    border-top: 2px solid var(--forest);
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    font-size: 10.5px;
    color: var(--muted);
    break-inside: avoid;
  }
  .signoff {
    border: 1px solid var(--forest);
    background: var(--ivory-soft);
    padding: 6px 12px;
    text-align: right;
  }
  .signoff .seal-lbl {
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .signoff strong {
    color: var(--forest);
    display: block;
    font-size: 11px;
    margin-top: 2px;
  }
</style>
</head>
<body>
  <div class="letterhead">
    <div class="letterhead-top">
      <div class="brand-left">
        <div class="crest">SD</div>
        <div>
          <div class="brand-name">SD Consulting</div>
          <div class="brand-tag">Property Portfolio Advisory &amp; Asset Management</div>
        </div>
      </div>
      <div class="doc-meta">
        <div class="doc-badge">Official Monthly Owner Statement</div>
        <div>Ref: <strong>${esc(stmtRef)}</strong> · Client: <strong>${esc(customer.customer_code)}</strong></div>
        <div>Statement Period: <strong>${esc(statement.period_label)}</strong> · Issued ${esc(issueDate)}</div>
      </div>
    </div>
  </div>

  <div class="owner-panel">
    <div>
      <h1>Hello, ${esc(firstName)}</h1>
      <p class="sub">${esc(statement.period_label)} · ${properties.length} ${
        properties.length === 1 ? 'property' : 'properties'
      } under management</p>
    </div>
    <div class="owner-contact">
      <div><strong>${esc(customer.name)}</strong></div>
      ${customer.address ? `<div>${esc(customer.address)}</div>` : ''}
      ${customer.email || customer.phone ? `<div>${[customer.email, customer.phone].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
      ${customer.notes ? `<div><em>${esc(customer.notes)}</em></div>` : ''}
    </div>
  </div>

  <div class="kpis">
    <div class="kpi">
      <small>Rent Collected</small>
      <b>${formatINR(financials.totalRentCollected)}</b>
      <span>${financials.collectionPercentage}% of ${formatINR(financials.totalRentDue)} due</span>
    </div>
    <div class="kpi">
      <small>Expenses</small>
      <b>${formatINR(financials.totalPaidExpenses)}</b>
      <span>${financials.paidExpenseCount} paid item${financials.paidExpenseCount === 1 ? '' : 's'}${
        financials.totalPendingExpenses > 0
          ? ` (${formatINR(financials.totalPendingExpenses)} pending)`
          : ''
      }</span>
    </div>
    <div class="kpi">
      <small>Management Fee</small>
      <b>${formatINR(financials.managementFee)}</b>
      <span>Configured monthly fee</span>
    </div>
    <div class="kpi net">
      <small>Payout to You</small>
      <b>${formatINR(financials.ownerPayout)}</b>
      <span>Collected − fee − expenses</span>
    </div>
  </div>

  <div class="grid">
    <section class="card">
      <h2><span class="h2-sq"></span>Needs your action</h2>
      ${actionsHtml}
      ${completedHtml}
    </section>
    <section class="card">
      <h2><span class="h2-sq"></span>Maintenance requests</h2>
      ${maintHtml}
    </section>
    <section class="card full">
      <h2><span class="h2-sq"></span>Rent by property</h2>
      ${propsHtml}
    </section>
    <section class="card full">
      <h2><span class="h2-sq"></span>Expenses this month</h2>
      <table>
        <thead>
          <tr>
            <th>Property</th>
            <th>Description</th>
            <th>Status</th>
            <th class="num">Cost</th>
          </tr>
        </thead>
        <tbody>
          ${expRowsHtml}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="3">Total paid expenses</td>
            <td class="num">${formatINR(financials.totalPaidExpenses)}</td>
          </tr>
        </tfoot>
      </table>
      <div class="reconcile-strip">
        <span><strong>Net Payout Reconciliation:</strong> ${formatINR(financials.totalRentCollected)} (Collected) − ${formatINR(financials.totalPaidExpenses)} (Expenses) − ${formatINR(financials.managementFee)} (Fee)</span>
        <strong class="num">${formatINR(financials.ownerPayout)}</strong>
      </div>
    </section>
    ${notesHtml}
  </div>

  <div class="official-footer">
    <div>
      <strong style="color:#173F35;text-transform:uppercase;letter-spacing:0.06em;">SD Consulting · Private &amp; Confidential</strong><br/>
      Prepared exclusively for ${esc(customer.name)} (${esc(customer.customer_code)}) for ${esc(statement.period_label)}.
    </div>
    <div class="signoff">
      <div class="seal-lbl">Certified Portfolio Statement</div>
      <strong>${esc(advisorName)}</strong>
      <span>Issued ${esc(issueDate)}</span>
    </div>
  </div>
</body>
</html>`;
}
