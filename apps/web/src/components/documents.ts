/**
 * Secure Document Management UI Components
 * Day 5: Private Document Storage Foundation
 */

export interface DocumentRow {
  id: string;
  documentType: string;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadStatus: string;
  createdAt: string;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Render Document Upload Modal / Form
 */
export function renderDocumentUploadForm(options: {
  ownerType: string;
  ownerId: string;
}): string {
  return `
<div class="vd-card vd-doc-upload-card">
  <div class="vd-card-header">
    <h3 class="vd-card-title">Upload Workforce Document</h3>
    <p class="vd-card-desc">Uploaded documents are encrypted and stored in private Cloudflare R2 storage.</p>
  </div>

  <form id="vd-doc-upload-form" class="vd-doc-form" enctype="multipart/form-data">
    <input type="hidden" name="ownerType" value="${options.ownerType}" />
    <input type="hidden" name="ownerId" value="${options.ownerId}" />

    <div class="vd-form-group">
      <label for="documentType" class="vd-label">Document Classification</label>
      <select id="documentType" name="documentType" class="vd-select" required>
        <option value="AADHAAR">Aadhaar Card (KYC)</option>
        <option value="PAN">PAN Card (KYC)</option>
        <option value="BANK_PASSBOOK">Bank Passbook / Cancelled Cheque</option>
        <option value="PASSPORT_PHOTO">Passport Size Photograph</option>
        <option value="RESUME">Candidate Resume</option>
        <option value="CLIENT_CONTRACT">Corporate Client Master Contract</option>
        <option value="ESTABLISHMENT_LICENSE">Establishment / Factory License</option>
        <option value="OTHER">Other Official Document</option>
      </select>
    </div>

    <div class="vd-form-group">
      <label for="doc-file" class="vd-label">Select File (.pdf, .jpg, .jpeg, .png — max 10MB)</label>
      <input 
        type="file" 
        id="doc-file" 
        name="file" 
        class="vd-file-input" 
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" 
        required 
      />
    </div>

    <div class="vd-form-actions">
      <button type="submit" class="vd-btn vd-btn-primary">
        Securely Upload to Private R2
      </button>
    </div>
  </form>
</div>
`;
}

/**
 * Render Document List Table
 */
export function renderDocumentTable(docs: DocumentRow[]): string {
  if (docs.length === 0) {
    return `
      <div class="vd-empty-box">
        <p>No documents uploaded yet.</p>
      </div>
    `;
  }

  const rows = docs
    .map(
      (d) => `
    <tr>
      <td><code>${d.documentType}</code></td>
      <td>${d.originalFilename}</td>
      <td>${formatFileSize(d.fileSizeBytes)}</td>
      <td><span class="vd-badge vd-badge-success">${d.uploadStatus}</span></td>
      <td>${d.createdAt.substring(0, 10)}</td>
      <td>
        <a href="/api/v1/documents/${d.id}" target="_blank" class="vd-btn-link" rel="noopener">
          View Secure Stream
        </a>
      </td>
    </tr>
  `,
    )
    .join("");

  return `
<table class="vd-table">
  <thead>
    <tr>
      <th>Type</th>
      <th>Filename</th>
      <th>Size</th>
      <th>Status</th>
      <th>Uploaded</th>
      <th>Action</th>
    </tr>
  </thead>
  <tbody>
    ${rows}
  </tbody>
</table>
`;
}
