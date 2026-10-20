/**
 * VD Workforce - Candidate Onboarding, Joining Kit & Employee Master Creation
 * Day 14 Implementation: Onboarding workspace, checklist tracking, joining kit materials,
 * approval review, and Employee Master creation dialogs.
 */

import {
  CandidateRecord,
  CandidateOnboardingRecord,
  EmployeeMasterCreationResult,
} from "@vd/shared";
import { renderModal } from "./feedback";

/**
 * Renders the Candidate Onboarding Initiation Modal (for SELECTED candidates).
 */
export function renderStartOnboardingModal(candidate: CandidateRecord): string {
  const modalId = `vd-start-onboarding-modal-${candidate.id}`;

  const defaultJoiningDate = new Date();
  defaultJoiningDate.setDate(defaultJoiningDate.getDate() + 7);
  const defaultDateStr = defaultJoiningDate.toISOString().split("T")[0];

  const bodyHtml = `
    <form id="vd-start-onboarding-form-${candidate.id}" onsubmit="event.preventDefault(); window.vdOnboarding && window.vdOnboarding.submitStartOnboarding('${candidate.id}');">
      <div style="background: var(--bg-surface-secondary); padding: 12px; border-radius: 6px; margin-bottom: 16px; border: 1px solid var(--border-default);">
        <strong style="color: var(--text-primary); font-size: 14px;">${candidate.fullName}</strong>
        <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">
          Trade: <span class="vd-badge vd-badge-neutral">${candidate.trade}</span> &bull; Status: <span class="vd-badge vd-badge-success">${candidate.status}</span>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
        <div class="vd-form-group">
          <label for="vd-ob-date-${candidate.id}" class="vd-form-label">Anticipated Joining Date <span style="color: var(--danger-base);">*</span></label>
          <input 
            type="date" 
            id="vd-ob-date-${candidate.id}" 
            class="vd-form-control" 
            required 
            value="${defaultDateStr}" 
            style="width: 100%; box-sizing: border-box;"
          />
        </div>

        <div class="vd-form-group">
          <label for="vd-ob-location-${candidate.id}" class="vd-form-label">Reporting Location / Facility <span style="color: var(--danger-base);">*</span></label>
          <input 
            type="text" 
            id="vd-ob-location-${candidate.id}" 
            class="vd-form-control" 
            required 
            placeholder="e.g. Pune Central Induction Centre" 
            style="width: 100%; box-sizing: border-box;"
          />
        </div>
      </div>

      <div style="border-top: 1px solid var(--border-default); padding-top: 12px; margin-bottom: 14px;">
        <h4 style="font-size: 13px; font-weight: 700; margin: 0 0 10px; color: var(--text-primary); text-transform: uppercase;">
          Emergency Contact Details
        </h4>
        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px;">
          <div class="vd-form-group">
            <label for="vd-ob-em-name-${candidate.id}" class="vd-form-label">Contact Name</label>
            <input type="text" id="vd-ob-em-name-${candidate.id}" class="vd-form-control" placeholder="Contact person" style="width: 100%; box-sizing: border-box;" />
          </div>
          <div class="vd-form-group">
            <label for="vd-ob-em-phone-${candidate.id}" class="vd-form-label">Mobile Number</label>
            <input type="tel" id="vd-ob-em-phone-${candidate.id}" class="vd-form-control" placeholder="10-digit mobile" maxlength="10" style="width: 100%; box-sizing: border-box;" />
          </div>
          <div class="vd-form-group">
            <label for="vd-ob-em-rel-${candidate.id}" class="vd-form-label">Relationship</label>
            <input type="text" id="vd-ob-em-rel-${candidate.id}" class="vd-form-control" placeholder="e.g. Spouse, Father" style="width: 100%; box-sizing: border-box;" />
          </div>
        </div>
      </div>

      <div style="border-top: 1px solid var(--border-default); padding-top: 12px; margin-bottom: 16px;">
        <h4 style="font-size: 13px; font-weight: 700; margin: 0 0 10px; color: var(--text-primary); text-transform: uppercase;">
          Statutory Bank & PF/ESIC Details
        </h4>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
          <div class="vd-form-group">
            <label for="vd-ob-bank-acc-${candidate.id}" class="vd-form-label">Bank Account Number</label>
            <input type="password" id="vd-ob-bank-acc-${candidate.id}" class="vd-form-control" placeholder="Account Number" maxlength="18" style="width: 100%; box-sizing: border-box;" />
          </div>
          <div class="vd-form-group">
            <label for="vd-ob-bank-ifsc-${candidate.id}" class="vd-form-label">Bank IFSC Code</label>
            <input type="text" id="vd-ob-bank-ifsc-${candidate.id}" class="vd-form-control" placeholder="11-character IFSC" maxlength="11" style="width: 100%; box-sizing: border-box; text-transform: uppercase;" />
          </div>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
          <div class="vd-form-group">
            <label for="vd-ob-uan-${candidate.id}" class="vd-form-label">Universal Account Number (UAN)</label>
            <input type="text" id="vd-ob-uan-${candidate.id}" class="vd-form-control" placeholder="12-digit UAN" maxlength="12" style="width: 100%; box-sizing: border-box;" />
          </div>
          <div class="vd-form-group">
            <label for="vd-ob-esic-${candidate.id}" class="vd-form-label">ESIC Insurance Number</label>
            <input type="text" id="vd-ob-esic-${candidate.id}" class="vd-form-control" placeholder="17-digit ESIC" maxlength="17" style="width: 100%; box-sizing: border-box;" />
          </div>
        </div>
      </div>

      <div style="display: flex; justify-content: flex-end; gap: 8px;">
        <button 
          type="button" 
          class="vd-btn vd-btn-secondary" 
          onclick="document.getElementById('${modalId}').style.display='none'"
        >
          Cancel
        </button>
        <button 
          type="submit" 
          class="vd-btn vd-btn-primary" 
          id="vd-btn-confirm-start-ob-${candidate.id}"
        >
          <span>Initiate Pre-Onboarding</span>
        </button>
      </div>
    </form>
  `;

  return renderModal({
    id: modalId,
    title: `Initiate Onboarding: ${candidate.fullName}`,
    bodyHtml,
    maxWidth: "580px",
  });
}

/**
 * Renders the Candidate Onboarding Detail & Verification Checklist View.
 */
export function renderCandidateOnboardingDetailView(
  onboarding: CandidateOnboardingRecord,
): string {
  const checklist = onboarding.checklist;
  const isApproved = onboarding.status === "APPROVED";
  const isCompleted = onboarding.status === "COMPLETED";

  const checklistItems = [
    { key: "identityVerified", label: "Aadhaar / Photo Identity Verified", status: checklist.identityVerified },
    { key: "addressProofVerified", label: "Address Proof Verification Completed", status: checklist.addressProofVerified },
    { key: "bankDetailsVerified", label: "Bank Passbook / Cancelled Cheque Verified", status: checklist.bankDetailsVerified },
    { key: "statutoryFormsSigned", label: "EPF Form 11 & Gratuity Form F Executed", status: checklist.statutoryFormsSigned },
    { key: "medicalFitnessVerified", label: "Medical Fitness Certificate Approved", status: checklist.medicalFitnessVerified },
    { key: "joiningKitIssued", label: "Joining Kit Issued & Safety Guidelines Acknowledged", status: checklist.joiningKitIssued },
  ];

  const allVerified = checklistItems.every((item) => item.status);

  const checklistHtml = checklistItems
    .map(
      (item) => `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 12px; border-bottom: 1px solid var(--border-default); background: ${item.status ? "rgba(34, 197, 94, 0.05)" : "transparent"};">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="font-size: 16px;">${item.status ? "✅" : "⏳"}</span>
          <span style="font-size: 13px; color: var(--text-primary); font-weight: ${item.status ? "600" : "400"};">${item.label}</span>
        </div>
        <div>
          ${
            isCompleted
              ? `<span class="vd-badge ${item.status ? "vd-badge-success" : "vd-badge-neutral"}">${item.status ? "Verified" : "Pending"}</span>`
              : `<button 
                   type="button" 
                   class="vd-btn ${item.status ? "vd-btn-outline" : "vd-btn-secondary"}" 
                   style="font-size: 11px; padding: 4px 8px;"
                   onclick="window.vdOnboarding && window.vdOnboarding.toggleChecklist('${onboarding.candidateId}', '${item.key}', ${!item.status})"
                 >
                   ${item.status ? "Mark Pending" : "Mark Verified"}
                 </button>`
          }
        </div>
      </div>
    `,
    )
    .join("");

  return `
    <div class="vd-onboarding-dossier" style="display: flex; flex-direction: column; gap: 16px;">
      <!-- Header Summary Card -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; padding: 16px; background: var(--bg-surface-secondary); border-radius: 8px; border: 1px solid var(--border-default);">
        <div>
          <h3 style="font-size: 18px; font-weight: 700; margin: 0 0 4px; color: var(--text-primary);">
            Pre-Onboarding: ${onboarding.candidateName || "Candidate"}
          </h3>
          <div style="font-size: 12px; color: var(--text-secondary);">
            Joining Date: <strong>${onboarding.joiningDate}</strong> &bull; Location: <strong>${onboarding.reportingLocation}</strong>
          </div>
        </div>
        <div>
          <span class="vd-badge ${isCompleted ? "vd-badge-success" : isApproved ? "vd-badge-info" : "vd-badge-warning"}" style="font-size: 12px; padding: 6px 12px;">
            ${onboarding.status}
          </span>
        </div>
      </div>

      <!-- Statutory Verification Checklist -->
      <div class="vd-card" style="padding: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid var(--border-default); padding-bottom: 8px;">
          <h4 style="font-size: 14px; font-weight: 700; margin: 0; color: var(--text-primary);">
            Statutory Joining Checklist & Verification Gates
          </h4>
          <span style="font-size: 12px; color: var(--text-secondary);">
            ${checklistItems.filter((i) => i.status).length} of 6 Completed
          </span>
        </div>

        <div style="border: 1px solid var(--border-default); border-radius: 6px; overflow: hidden; margin-bottom: 16px;">
          ${checklistHtml}
        </div>

        <!-- Joining Kit Materials Section -->
        <div style="background: var(--bg-surface-secondary); padding: 12px; border-radius: 6px; border: 1px solid var(--border-default); margin-bottom: 16px;">
          <h5 style="font-size: 12px; font-weight: 700; text-transform: uppercase; margin: 0 0 8px; color: var(--text-secondary);">
            Joining Kit Materials
          </h5>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <a href="#joining-instructions" class="vd-btn vd-btn-outline" style="font-size: 11px;">📄 Joining Instructions</a>
            <a href="#code-of-conduct" class="vd-btn vd-btn-outline" style="font-size: 11px;">🛡️ Safety & Conduct Code</a>
            <a href="#statutory-forms" class="vd-btn vd-btn-outline" style="font-size: 11px;">📝 EPF Form 11 / Gratuity</a>
          </div>
        </div>

        <!-- Consequential Action Buttons -->
        <div style="display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid var(--border-default); padding-top: 14px;">
          ${
            !isApproved && !isCompleted
              ? `
                <button 
                  type="button" 
                  class="vd-btn vd-btn-primary" 
                  id="vd-btn-approve-onboarding-${onboarding.candidateId}"
                  ${allVerified ? "" : "disabled"}
                  title="${allVerified ? 'Approve candidate onboarding' : 'All 6 checklist items must be verified first'}"
                  onclick="window.vdOnboarding && window.vdOnboarding.approveOnboarding('${onboarding.candidateId}')"
                >
                  <span>Approve Onboarding (Checklist Complete)</span>
                </button>
              `
              : ""
          }

          ${
            isApproved && !isCompleted
              ? `
                <button 
                  type="button" 
                  class="vd-btn vd-btn-success" 
                  id="vd-btn-create-employee-${onboarding.candidateId}"
                  onclick="window.vdOnboarding && window.vdOnboarding.convertToEmployee('${onboarding.candidateId}')"
                >
                  <span>Create Lifelong Employee Master</span>
                </button>
              `
              : ""
          }

          ${
            isCompleted
              ? `
                <div style="font-size: 13px; color: var(--success-base); font-weight: 600; display: flex; align-items: center; gap: 6px;">
                  <span>🎉 Employee Master Created & Active</span>
                </div>
              `
              : ""
          }
        </div>
      </div>
    </div>
  `;
}

/**
 * Renders the Confirmation Dialog for Employee Master Creation.
 */
export function renderEmployeeCreationResultModal(
  result: EmployeeMasterCreationResult,
): string {
  const modalId = `vd-emp-result-modal-${result.candidateId}`;

  const bodyHtml = `
    <div style="text-align: center; padding: 20px 0;">
      <div style="font-size: 40px; margin-bottom: 12px;">🎉</div>
      <h3 style="font-size: 20px; font-weight: 700; color: var(--text-primary); margin: 0 0 8px;">
        Employee Master Created Successfully!
      </h3>
      <p style="font-size: 13px; color: var(--text-secondary); margin: 0 0 20px;">
        Candidate has been formally converted into a lifelong VD Workforce Employee.
      </p>

      <div style="background: var(--bg-surface-secondary); padding: 16px; border-radius: 8px; border: 1px solid var(--border-default); text-align: left; margin-bottom: 20px;">
        <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
          <span style="color: var(--text-secondary); font-size: 13px;">Employee Code:</span>
          <strong class="vd-mono" style="font-size: 15px; color: var(--brand-primary);">${result.employeeCode}</strong>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
          <span style="color: var(--text-secondary); font-size: 13px;">Full Name:</span>
          <strong style="font-size: 13px; color: var(--text-primary);">${result.fullName}</strong>
        </div>
        <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
          <span style="color: var(--text-secondary); font-size: 13px;">Trade:</span>
          <span class="vd-badge vd-badge-neutral">${result.trade}</span>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span style="color: var(--text-secondary); font-size: 13px;">Status:</span>
          <span class="vd-badge vd-badge-success">${result.employmentStatus}</span>
        </div>
      </div>

      <div style="display: flex; justify-content: center;">
        <button 
          type="button" 
          class="vd-btn vd-btn-primary" 
          onclick="document.getElementById('${modalId}').style.display='none'; window.location.reload();"
        >
          Close & Refresh Workspace
        </button>
      </div>
    </div>
  `;

  return renderModal({
    id: modalId,
    title: "Employee Master Conversion Complete",
    bodyHtml,
    maxWidth: "480px",
  });
}

/**
 * Client Script for Onboarding Interactivity.
 */
export function renderOnboardingClientScript(): string {
  return `
<script>
(function() {
  window.vdOnboarding = {
    openStartModal: function(candidateId) {
      var el = document.getElementById('vd-start-onboarding-modal-' + candidateId);
      if (el) el.style.display = 'flex';
    },

    submitStartOnboarding: function(candidateId) {
      var date = document.getElementById('vd-ob-date-' + candidateId)?.value;
      var loc = document.getElementById('vd-ob-location-' + candidateId)?.value;
      var emName = document.getElementById('vd-ob-em-name-' + candidateId)?.value;
      var emPhone = document.getElementById('vd-ob-em-phone-' + candidateId)?.value;
      var emRel = document.getElementById('vd-ob-em-rel-' + candidateId)?.value;
      var bankAcc = document.getElementById('vd-ob-bank-acc-' + candidateId)?.value;
      var bankIfsc = document.getElementById('vd-ob-bank-ifsc-' + candidateId)?.value;
      var uan = document.getElementById('vd-ob-uan-' + candidateId)?.value;
      var esic = document.getElementById('vd-ob-esic-' + candidateId)?.value;

      var payload = {
        joiningDate: date,
        reportingLocation: loc,
        emergencyContactName: emName || null,
        emergencyContactPhone: emPhone || null,
        emergencyContactRelation: emRel || null,
        bankAccountNumber: bankAcc || null,
        bankIfscCode: bankIfsc ? bankIfsc.toUpperCase() : null,
        uanNumber: uan || null,
        esicNumber: esic || null
      };

      var btn = document.getElementById('vd-btn-confirm-start-ob-' + candidateId);
      if (btn) btn.disabled = true;

      fetch('/api/v1/candidates/' + candidateId + '/onboarding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + (localStorage.getItem('token') || '')
        },
        body: JSON.stringify(payload)
      })
      .then(function(res) { return res.json(); })
      .then(function(res) {
        if (res.success) {
          window.location.reload();
        } else {
          alert('Failed to initiate onboarding: ' + (res.error?.message || 'Validation error'));
          if (btn) btn.disabled = false;
        }
      })
      .catch(function(err) {
        alert('Network error while initiating onboarding: ' + err.message);
        if (btn) btn.disabled = false;
      });
    },

    toggleChecklist: function(candidateId, key, value) {
      var payload = {};
      payload[key] = value;

      fetch('/api/v1/candidates/' + candidateId + '/onboarding/checklist', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + (localStorage.getItem('token') || '')
        },
        body: JSON.stringify(payload)
      })
      .then(function(res) { return res.json(); })
      .then(function(res) {
        if (res.success) {
          window.location.reload();
        } else {
          alert('Failed to update checklist: ' + (res.error?.message || 'Error'));
        }
      })
      .catch(function(err) {
        alert('Network error: ' + err.message);
      });
    },

    approveOnboarding: function(candidateId) {
      if (!confirm('Are you sure you want to approve this candidate for Employee Master conversion?')) return;

      var btn = document.getElementById('vd-btn-approve-onboarding-' + candidateId);
      if (btn) btn.disabled = true;

      fetch('/api/v1/candidates/' + candidateId + '/onboarding/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + (localStorage.getItem('token') || '')
        },
        body: JSON.stringify({ reviewNotes: 'Approved by OPS verification officer' })
      })
      .then(function(res) { return res.json(); })
      .then(function(res) {
        if (res.success) {
          window.location.reload();
        } else {
          alert('Failed to approve onboarding: ' + (res.error?.message || 'Error'));
          if (btn) btn.disabled = false;
        }
      })
      .catch(function(err) {
        alert('Network error: ' + err.message);
        if (btn) btn.disabled = false;
      });
    },

    convertToEmployee: function(candidateId) {
      if (!confirm('CONFIRM: Create lifelong Employee Master record for this candidate?')) return;

      var btn = document.getElementById('vd-btn-create-employee-' + candidateId);
      if (btn) btn.disabled = true;

      fetch('/api/v1/candidates/' + candidateId + '/onboarding/convert-to-employee', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + (localStorage.getItem('token') || '')
        }
      })
      .then(function(res) { return res.json(); })
      .then(function(res) {
        if (res.success) {
          alert('Employee Master Created: ' + res.data.employeeCode);
          window.location.reload();
        } else {
          alert('Failed to create Employee Master: ' + (res.error?.message || 'Error'));
          if (btn) btn.disabled = false;
        }
      })
      .catch(function(err) {
        alert('Network error: ' + err.message);
        if (btn) btn.disabled = false;
      });
    }
  };
})();
</script>
`;
}
