/**
 * VD Workforce - Candidate Screening, Trade Competency Assessment & Interview Evaluation
 * Day 13 Implementation: Assessment modal, competency scoring, interview scheduling,
 * feedback recording, and assessment/interview history components.
 */

import {
  CandidateRecord,
  CandidateAssessmentRecord,
  CandidateInterviewRecord,
  getTradeCompetencyCriteria,
} from "@vd/shared";
import { renderModal } from "./feedback";

/**
 * Renders the Trade Competency Assessment Form Modal for a Candidate.
 */
export function renderScreeningAssessmentModal(candidate: CandidateRecord): string {
  const modalId = `vd-assessment-modal-${candidate.id}`;
  const criteria = getTradeCompetencyCriteria(candidate.trade);

  const bodyHtml = `
    <form id="vd-assessment-form-${candidate.id}" onsubmit="event.preventDefault(); window.vdScreening && window.vdScreening.submitAssessment('${candidate.id}');">
      <div style="background: var(--bg-surface-secondary); padding: 12px; border-radius: 6px; margin-bottom: 16px; border: 1px solid var(--border-default);">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <strong style="color: var(--text-primary);">${candidate.fullName}</strong>
            <div style="font-size: 12px; color: var(--text-secondary);">Trade: <span class="vd-badge vd-badge-neutral">${candidate.trade}</span></div>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 11px; text-transform: uppercase; color: var(--text-secondary); font-weight: 600;">Standard Scoring</div>
            <div style="font-size: 12px; color: var(--text-primary);">4 Criteria &times; 25 pts = 100 Total</div>
          </div>
        </div>
      </div>

      <div class="vd-form-group" style="margin-bottom: 14px;">
        <label for="vd-assess-date-${candidate.id}" class="vd-form-label">Assessment Date <span style="color: var(--danger-base);">*</span></label>
        <input 
          type="date" 
          id="vd-assess-date-${candidate.id}" 
          class="vd-form-control" 
          required 
          value="${new Date().toISOString().split("T")[0]}" 
          style="width: 100%; box-sizing: border-box;"
        />
      </div>

      <div style="border-top: 1px solid var(--border-default); padding-top: 12px; margin-bottom: 12px;">
        <h4 style="font-size: 13px; font-weight: 700; margin: 0 0 10px; color: var(--text-primary); text-transform: uppercase; letter-spacing: 0.5px;">
          Competency Scoring Criteria
        </h4>
        
        <!-- Criterion 1: Technical Knowledge -->
        <div class="vd-criterion-block" style="margin-bottom: 12px; padding: 10px; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: 6px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <div>
              <strong style="font-size: 13px; color: var(--text-primary);">${criteria[0]?.name || "Technical Knowledge"}</strong>
              <div style="font-size: 11px; color: var(--text-secondary);">${criteria[0]?.description || "Domain standards, blueprints, tool usage"}</div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px;">
              <input 
                type="number" 
                id="vd-score-tech-${candidate.id}" 
                class="vd-form-control vd-score-input" 
                min="0" 
                max="25" 
                required 
                placeholder="0–25" 
                style="width: 70px; text-align: center; font-weight: 700;"
                oninput="window.vdScreening && window.vdScreening.updateLiveTotal('${candidate.id}')"
              />
              <span style="font-size: 12px; color: var(--text-secondary);">/ 25</span>
            </div>
          </div>
        </div>

        <!-- Criterion 2: Practical Skill -->
        <div class="vd-criterion-block" style="margin-bottom: 12px; padding: 10px; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: 6px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <div>
              <strong style="font-size: 13px; color: var(--text-primary);">${criteria[1]?.name || "Practical Skill"}</strong>
              <div style="font-size: 11px; color: var(--text-secondary);">${criteria[1]?.description || "Hands-on execution, accuracy, speed"}</div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px;">
              <input 
                type="number" 
                id="vd-score-prac-${candidate.id}" 
                class="vd-form-control vd-score-input" 
                min="0" 
                max="25" 
                required 
                placeholder="0–25" 
                style="width: 70px; text-align: center; font-weight: 700;"
                oninput="window.vdScreening && window.vdScreening.updateLiveTotal('${candidate.id}')"
              />
              <span style="font-size: 12px; color: var(--text-secondary);">/ 25</span>
            </div>
          </div>
        </div>

        <!-- Criterion 3: Safety Awareness -->
        <div class="vd-criterion-block" style="margin-bottom: 12px; padding: 10px; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: 6px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <div>
              <strong style="font-size: 13px; color: var(--text-primary);">${criteria[2]?.name || "Safety & PPE Awareness"}</strong>
              <div style="font-size: 11px; color: var(--text-secondary);">${criteria[2]?.description || "PPE protocols, hazard identification, cleanliness"}</div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px;">
              <input 
                type="number" 
                id="vd-score-safe-${candidate.id}" 
                class="vd-form-control vd-score-input" 
                min="0" 
                max="25" 
                required 
                placeholder="0–25" 
                style="width: 70px; text-align: center; font-weight: 700;"
                oninput="window.vdScreening && window.vdScreening.updateLiveTotal('${candidate.id}')"
              />
              <span style="font-size: 12px; color: var(--text-secondary);">/ 25</span>
            </div>
          </div>
        </div>

        <!-- Criterion 4: Reliability & Attitude -->
        <div class="vd-criterion-block" style="margin-bottom: 12px; padding: 10px; background: var(--bg-surface); border: 1px solid var(--border-default); border-radius: 6px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <div>
              <strong style="font-size: 13px; color: var(--text-primary);">${criteria[3]?.name || "Reliability & Discipline"}</strong>
              <div style="font-size: 11px; color: var(--text-secondary);">${criteria[3]?.description || "Punctuality, communication, teamwork"}</div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px;">
              <input 
                type="number" 
                id="vd-score-rel-${candidate.id}" 
                class="vd-form-control vd-score-input" 
                min="0" 
                max="25" 
                required 
                placeholder="0–25" 
                style="width: 70px; text-align: center; font-weight: 700;"
                oninput="window.vdScreening && window.vdScreening.updateLiveTotal('${candidate.id}')"
              />
              <span style="font-size: 12px; color: var(--text-secondary);">/ 25</span>
            </div>
          </div>
        </div>

        <!-- Live Total Score Display -->
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px; background: var(--bg-surface-secondary); border-radius: 6px; margin-top: 14px; border: 1px solid var(--border-default);">
          <strong style="font-size: 14px; color: var(--text-primary);">Total Competency Score:</strong>
          <div>
            <span id="vd-live-total-${candidate.id}" style="font-size: 20px; font-weight: 800; color: var(--brand-primary); font-family: monospace;">0</span>
            <span style="font-size: 14px; color: var(--text-secondary); font-weight: 600;">/ 100</span>
          </div>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr; gap: 12px; margin-top: 14px;">
        <div class="vd-form-group">
          <label for="vd-assess-outcome-${candidate.id}" class="vd-form-label">Assessment Outcome <span style="color: var(--danger-base);">*</span></label>
          <select id="vd-assess-outcome-${candidate.id}" class="vd-form-control" required style="width: 100%; box-sizing: border-box;">
            <option value="PASSED">PASSED (Eligible for Interview)</option>
            <option value="NEEDS_REVIEW">NEEDS_REVIEW (Further evaluation required)</option>
            <option value="FAILED">FAILED (Disqualified)</option>
          </select>
        </div>

        <div class="vd-form-group">
          <label for="vd-assess-notes-${candidate.id}" class="vd-form-label">Evaluation Remarks / Feedback</label>
          <textarea 
            id="vd-assess-notes-${candidate.id}" 
            class="vd-form-control" 
            rows="3" 
            maxlength="1000" 
            placeholder="Document observed practical skills, strengths, weaknesses, or safety observations..."
            style="width: 100%; box-sizing: border-box; resize: vertical;"
          ></textarea>
        </div>
      </div>

      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px;">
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
          id="vd-btn-submit-assessment-${candidate.id}"
        >
          <span>Save Assessment & Update Pipeline</span>
        </button>
      </div>
    </form>
  `;

  return renderModal({
    id: modalId,
    title: `Trade Assessment: ${candidate.fullName}`,
    bodyHtml,
    maxWidth: "560px",
  });
}

/**
 * Renders the Interview Scheduling Modal for an Assessed Candidate.
 */
export function renderInterviewSchedulingModal(
  candidate: CandidateRecord,
  interviewers: { id: string; email: string }[] = [],
): string {
  const modalId = `vd-schedule-interview-modal-${candidate.id}`;

  const interviewerOptions = interviewers.length > 0
    ? interviewers.map((i) => `<option value="${i.id}">${i.email}</option>`).join("")
    : `<option value="">No interviewers configured (Self will be assigned)</option>`;

  // Default to tomorrow at 10:00 AM
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(10, 0, 0, 0);
  const defaultIso = tomorrow.toISOString().slice(0, 16);

  const bodyHtml = `
    <form id="vd-interview-form-${candidate.id}" onsubmit="event.preventDefault(); window.vdScreening && window.vdScreening.submitScheduleInterview('${candidate.id}');">
      <div style="background: var(--bg-surface-secondary); padding: 12px; border-radius: 6px; margin-bottom: 16px; border: 1px solid var(--border-default);">
        <strong style="color: var(--text-primary); font-size: 14px;">${candidate.fullName}</strong>
        <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">
          Trade: <span class="vd-badge vd-badge-neutral">${candidate.trade}</span> &bull; Current Status: <strong>${candidate.status}</strong>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
        <div class="vd-form-group">
          <label for="vd-interview-type-${candidate.id}" class="vd-form-label">Interview Type <span style="color: var(--danger-base);">*</span></label>
          <select id="vd-interview-type-${candidate.id}" class="vd-form-control" required style="width: 100%; box-sizing: border-box;">
            <option value="TECHNICAL">Technical Round</option>
            <option value="HR">HR / Culture Fit</option>
            <option value="CLIENT_PREVIEW">Client Site Preview</option>
            <option value="FINAL">Final Selection Round</option>
          </select>
        </div>

        <div class="vd-form-group">
          <label for="vd-interview-time-${candidate.id}" class="vd-form-label">Scheduled Date & Time <span style="color: var(--danger-base);">*</span></label>
          <input 
            type="datetime-local" 
            id="vd-interview-time-${candidate.id}" 
            class="vd-form-control" 
            required 
            value="${defaultIso}" 
            style="width: 100%; box-sizing: border-box;"
          />
        </div>
      </div>

      <div class="vd-form-group" style="margin-bottom: 14px;">
        <label for="vd-interview-interviewer-${candidate.id}" class="vd-form-label">Assign Interviewer</label>
        <select id="vd-interview-interviewer-${candidate.id}" class="vd-form-control" style="width: 100%; box-sizing: border-box;">
          ${interviewerOptions}
        </select>
      </div>

      <div class="vd-form-group" style="margin-bottom: 16px;">
        <label for="vd-interview-notes-${candidate.id}" class="vd-form-label">Interview Focus / Preparation Instructions</label>
        <textarea 
          id="vd-interview-notes-${candidate.id}" 
          class="vd-form-control" 
          rows="3" 
          maxlength="500" 
          placeholder="E.g. verify machine calibration test, check physical drawing reading, evaluate safety mindset..."
          style="width: 100%; box-sizing: border-box; resize: vertical;"
        ></textarea>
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
          id="vd-btn-confirm-interview-${candidate.id}"
        >
          <span>Schedule & Move to Interview</span>
        </button>
      </div>
    </form>
  `;

  return renderModal({
    id: modalId,
    title: `Schedule Interview: ${candidate.fullName}`,
    bodyHtml,
    maxWidth: "520px",
  });
}

/**
 * Renders the Interview Feedback & Outcome Modal.
 */
export function renderInterviewFeedbackModal(
  candidateId: string,
  interview: CandidateInterviewRecord,
): string {
  const modalId = `vd-feedback-modal-${interview.id}`;

  const bodyHtml = `
    <form id="vd-feedback-form-${interview.id}" onsubmit="event.preventDefault(); window.vdScreening && window.vdScreening.submitFeedback('${candidateId}', '${interview.id}');">
      <div style="background: var(--bg-surface-secondary); padding: 12px; border-radius: 6px; margin-bottom: 16px; border: 1px solid var(--border-default);">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <strong>${interview.interviewType} Interview</strong>
            <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">
              Scheduled: ${new Date(interview.scheduledAt).toLocaleString("en-IN")}
            </div>
          </div>
          <div>
            <span class="vd-badge vd-badge-info">${interview.status}</span>
          </div>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
        <div class="vd-form-group">
          <label for="vd-fb-status-${interview.id}" class="vd-form-label">Interview Status <span style="color: var(--danger-base);">*</span></label>
          <select id="vd-fb-status-${interview.id}" class="vd-form-control" required style="width: 100%; box-sizing: border-box;">
            <option value="COMPLETED" ${interview.status === "COMPLETED" ? "selected" : ""}>Completed</option>
            <option value="NO_SHOW" ${interview.status === "NO_SHOW" ? "selected" : ""}>Candidate No-Show</option>
            <option value="CANCELLED" ${interview.status === "CANCELLED" ? "selected" : ""}>Cancelled</option>
          </select>
        </div>

        <div class="vd-form-group">
          <label for="vd-fb-outcome-${interview.id}" class="vd-form-label">Interview Outcome <span style="color: var(--danger-base);">*</span></label>
          <select id="vd-fb-outcome-${interview.id}" class="vd-form-control" required style="width: 100%; box-sizing: border-box;">
            <option value="SELECTED" ${interview.outcome === "SELECTED" ? "selected" : ""}>SELECTED (Advance to Pre-Onboarding)</option>
            <option value="REJECTED" ${interview.outcome === "REJECTED" ? "selected" : ""}>REJECTED (Disqualify candidate)</option>
            <option value="HOLD" ${interview.outcome === "HOLD" ? "selected" : ""}>HOLD (Reserve/Waitlist)</option>
            <option value="PENDING" ${interview.outcome === "PENDING" ? "selected" : ""}>Pending Decision</option>
          </select>
        </div>
      </div>

      <div class="vd-form-group" style="margin-bottom: 14px;">
        <label for="vd-fb-rating-${interview.id}" class="vd-form-label">Overall Rating (1 to 5 Stars)</label>
        <select id="vd-fb-rating-${interview.id}" class="vd-form-control" style="width: 100%; box-sizing: border-box;">
          <option value="">No Numerical Rating</option>
          <option value="5" ${interview.rating === 5 ? "selected" : ""}>★★★★★ 5 - Exceptional</option>
          <option value="4" ${interview.rating === 4 ? "selected" : ""}>★★★★☆ 4 - Strong Fit</option>
          <option value="3" ${interview.rating === 3 ? "selected" : ""}>★★★☆☆ 3 - Meets Standards</option>
          <option value="2" ${interview.rating === 2 ? "selected" : ""}>★★☆☆☆ 2 - Below Standards</option>
          <option value="1" ${interview.rating === 1 ? "selected" : ""}>★☆☆☆☆ 1 - Unqualified</option>
        </select>
      </div>

      <div class="vd-form-group" style="margin-bottom: 16px;">
        <label for="vd-fb-notes-${interview.id}" class="vd-form-label">Interviewer Assessment Feedback</label>
        <textarea 
          id="vd-fb-notes-${interview.id}" 
          class="vd-form-control" 
          rows="3" 
          maxlength="1000" 
          placeholder="Record detailed evaluation remarks, suitability for client sites, and technical feedback..."
          style="width: 100%; box-sizing: border-box; resize: vertical;"
        >${interview.feedback || ""}</textarea>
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
          id="vd-btn-submit-feedback-${interview.id}"
        >
          <span>Submit Feedback & Record Outcome</span>
        </button>
      </div>
    </form>
  `;

  return renderModal({
    id: modalId,
    title: `Record Interview Feedback`,
    bodyHtml,
    maxWidth: "520px",
  });
}

/**
 * Renders the Historical Assessments section for a Candidate Dossier.
 */
export function renderCandidateAssessmentsList(
  assessments: CandidateAssessmentRecord[],
): string {
  if (!assessments || assessments.length === 0) {
    return `
      <div style="padding: 16px; background: var(--bg-surface-secondary); border-radius: 6px; text-align: center; color: var(--text-secondary); font-size: 13px;">
        No trade competency assessments recorded yet for this candidate.
      </div>
    `;
  }

  const itemsHtml = assessments
    .map((a) => {
      let outcomeBadge = "vd-badge-neutral";
      if (a.outcome === "PASSED") outcomeBadge = "vd-badge-success";
      if (a.outcome === "FAILED") outcomeBadge = "vd-badge-danger";
      if (a.outcome === "NEEDS_REVIEW") outcomeBadge = "vd-badge-warning";

      return `
        <div style="padding: 12px; border: 1px solid var(--border-default); border-radius: 6px; margin-bottom: 10px; background: var(--bg-surface);">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
            <div>
              <span class="vd-badge ${outcomeBadge}" style="font-weight: 700;">${a.outcome}</span>
              <span style="font-size: 13px; font-weight: 600; margin-left: 6px; color: var(--text-primary);">${a.trade} Assessment</span>
            </div>
            <div style="text-align: right;">
              <span style="font-size: 18px; font-weight: 800; color: var(--brand-primary); font-family: monospace;">${a.totalScore}</span>
              <span style="font-size: 12px; color: var(--text-secondary);">/ 100</span>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; font-size: 11px; background: var(--bg-surface-secondary); padding: 8px; border-radius: 4px; margin-bottom: 8px;">
            <div><span style="color: var(--text-secondary);">Tech:</span> <strong>${a.technicalKnowledgeScore}/25</strong></div>
            <div><span style="color: var(--text-secondary);">Skill:</span> <strong>${a.practicalSkillScore}/25</strong></div>
            <div><span style="color: var(--text-secondary);">Safety:</span> <strong>${a.safetyAwarenessScore}/25</strong></div>
            <div><span style="color: var(--text-secondary);">Reliability:</span> <strong>${a.reliabilityAttitudeScore}/25</strong></div>
          </div>

          ${a.notes ? `<div style="font-size: 12px; color: var(--text-secondary); font-style: italic;">"${a.notes}"</div>` : ""}
          <div style="font-size: 11px; color: var(--text-secondary); margin-top: 6px;">
            Evaluated on ${a.assessmentDate}
          </div>
        </div>
      `;
    })
    .join("");

  return `<div>${itemsHtml}</div>`;
}

/**
 * Renders the Historical Interviews section for a Candidate Dossier.
 */
export function renderCandidateInterviewsList(
  interviews: CandidateInterviewRecord[],
): string {
  if (!interviews || interviews.length === 0) {
    return `
      <div style="padding: 16px; background: var(--bg-surface-secondary); border-radius: 6px; text-align: center; color: var(--text-secondary); font-size: 13px;">
        No interview rounds scheduled yet.
      </div>
    `;
  }

  const itemsHtml = interviews
    .map((iv) => {
      let outcomeBadge = "vd-badge-neutral";
      if (iv.outcome === "SELECTED") outcomeBadge = "vd-badge-success";
      if (iv.outcome === "REJECTED") outcomeBadge = "vd-badge-danger";
      if (iv.outcome === "HOLD") outcomeBadge = "vd-badge-warning";

      const formattedDate = new Date(iv.scheduledAt).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      return `
        <div style="padding: 12px; border: 1px solid var(--border-default); border-radius: 6px; margin-bottom: 10px; background: var(--bg-surface);">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
            <div>
              <span class="vd-badge vd-badge-info" style="font-weight: 600;">${iv.interviewType}</span>
              <span class="vd-badge ${outcomeBadge}" style="margin-left: 6px;">${iv.outcome}</span>
            </div>
            <div style="font-size: 12px; color: var(--text-secondary);">
              Status: <strong>${iv.status}</strong>
            </div>
          </div>

          <div style="font-size: 12px; color: var(--text-primary); margin-bottom: 4px;">
            Scheduled: <strong>${formattedDate}</strong>
          </div>

          ${iv.interviewerName ? `<div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">Interviewer: <code>${iv.interviewerName}</code></div>` : ""}
          ${iv.rating ? `<div style="font-size: 12px; color: #f59e0b; margin-bottom: 4px;">Rating: ${"★".repeat(iv.rating)}${"☆".repeat(5 - iv.rating)} (${iv.rating}/5)</div>` : ""}
          ${iv.feedback ? `<div style="font-size: 12px; color: var(--text-secondary); font-style: italic; margin-top: 4px;">"${iv.feedback}"</div>` : ""}
        </div>
      `;
    })
    .join("");

  return `<div>${itemsHtml}</div>`;
}

/**
 * Client Script for Assessment & Interview Interactivity.
 */
export function renderScreeningClientScript(): string {
  return `
<script>
(function() {
  window.vdScreening = {
    updateLiveTotal: function(candidateId) {
      var tech = parseInt(document.getElementById('vd-score-tech-' + candidateId)?.value || '0', 10);
      var prac = parseInt(document.getElementById('vd-score-prac-' + candidateId)?.value || '0', 10);
      var safe = parseInt(document.getElementById('vd-score-safe-' + candidateId)?.value || '0', 10);
      var rel = parseInt(document.getElementById('vd-score-rel-' + candidateId)?.value || '0', 10);
      
      tech = isNaN(tech) ? 0 : Math.min(25, Math.max(0, tech));
      prac = isNaN(prac) ? 0 : Math.min(25, Math.max(0, prac));
      safe = isNaN(safe) ? 0 : Math.min(25, Math.max(0, safe));
      rel = isNaN(rel) ? 0 : Math.min(25, Math.max(0, rel));

      var total = tech + prac + safe + rel;
      var totalEl = document.getElementById('vd-live-total-' + candidateId);
      if (totalEl) totalEl.textContent = total;
    },

    openAssessmentModal: function(candidateId) {
      var el = document.getElementById('vd-assessment-modal-' + candidateId);
      if (el) el.style.display = 'flex';
    },

    openScheduleInterviewModal: function(candidateId) {
      var el = document.getElementById('vd-schedule-interview-modal-' + candidateId);
      if (el) el.style.display = 'flex';
    },

    submitAssessment: function(candidateId) {
      var date = document.getElementById('vd-assess-date-' + candidateId)?.value;
      var tech = parseInt(document.getElementById('vd-score-tech-' + candidateId)?.value || '0', 10);
      var prac = parseInt(document.getElementById('vd-score-prac-' + candidateId)?.value || '0', 10);
      var safe = parseInt(document.getElementById('vd-score-safe-' + candidateId)?.value || '0', 10);
      var rel = parseInt(document.getElementById('vd-score-rel-' + candidateId)?.value || '0', 10);
      var outcome = document.getElementById('vd-assess-outcome-' + candidateId)?.value;
      var notes = document.getElementById('vd-assess-notes-' + candidateId)?.value;

      var payload = {
        trade: 'FITTER',
        assessmentDate: date,
        technicalKnowledgeScore: tech,
        practicalSkillScore: prac,
        safetyAwarenessScore: safe,
        reliabilityAttitudeScore: rel,
        outcome: outcome,
        notes: notes || null
      };

      var btn = document.getElementById('vd-btn-submit-assessment-' + candidateId);
      if (btn) btn.disabled = true;

      fetch('/api/v1/candidates/' + candidateId + '/assessments', {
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
          alert('Failed to save assessment: ' + (res.error?.message || 'Validation error'));
          if (btn) btn.disabled = false;
        }
      })
      .catch(function(err) {
        alert('Network error while saving assessment: ' + err.message);
        if (btn) btn.disabled = false;
      });
    },

    submitScheduleInterview: function(candidateId) {
      var type = document.getElementById('vd-interview-type-' + candidateId)?.value;
      var time = document.getElementById('vd-interview-time-' + candidateId)?.value;
      var interviewer = document.getElementById('vd-interview-interviewer-' + candidateId)?.value;
      var notes = document.getElementById('vd-interview-notes-' + candidateId)?.value;

      var isoTime = time ? new Date(time).toISOString() : new Date().toISOString();

      var payload = {
        interviewType: type,
        scheduledAt: isoTime,
        interviewerUserId: interviewer || null,
        feedback: notes || null
      };

      var btn = document.getElementById('vd-btn-confirm-interview-' + candidateId);
      if (btn) btn.disabled = true;

      fetch('/api/v1/candidates/' + candidateId + '/interviews', {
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
          alert('Failed to schedule interview: ' + (res.error?.message || 'Validation error'));
          if (btn) btn.disabled = false;
        }
      })
      .catch(function(err) {
        alert('Network error while scheduling interview: ' + err.message);
        if (btn) btn.disabled = false;
      });
    }
  };
})();
</script>
`;
}
