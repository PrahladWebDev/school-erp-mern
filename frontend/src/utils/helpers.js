// Small shared helpers for pages

export const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

// Day values are stored as UTC midnight, so show them in UTC to keep the right date
export const fmtDate = (d) => (d
  ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
  : '—');
export const fmtDateTime = (d) => (d
  ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
  : '—');

// Today in the user's own timezone (toISOString gives yesterday before 5:30 AM in India)
export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const monthStr = () => todayStr().slice(0, 7);
export const dateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

export const nextYear = (y) => (y ? y.split('-').map(n => Number(n) + 1).join('-') : '');
export const titleCase = (s) => String(s || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
export const nameOf = (p) => `${p?.firstName || ''} ${p?.lastName || ''}`.trim();
export const errMsg = (err, fallback = 'Something went wrong') => err?.response?.data?.message || fallback;

const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

// Download the PDF returned by an API call
export const downloadPdf = async (request, filename) => {
  const { data } = await request;
  saveBlob(new Blob([data], { type: 'application/pdf' }), filename);
};

// rows: array of arrays. A leading quote stops Excel from running cell text as a formula.
export const downloadCsv = (filename, rows) => {
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (typeof v !== 'number' && /^[=+\-@\t]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  saveBlob(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), filename);
};

// CSV text → array of arrays (handles quotes, commas and line breaks inside quotes)
export const parseCsv = (text) => {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const src = text.replace(/^\ufeff/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim()));
};
