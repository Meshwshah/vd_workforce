/**
 * VD Workforce - Feedback & Dialog Component System
 * Day 8 Implementation: Semantic alerts, accessible modals, confirmation dialogs, and toast notifications
 */

export type FeedbackVariant = "info" | "success" | "warning" | "danger";

export interface AlertProps {
  variant: FeedbackVariant;
  title: string;
  message: string;
  dismissible?: boolean;
}

export interface ConfirmationDialogProps {
  id: string;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  onConfirmScript?: string;
}

export interface ModalProps {
  id: string;
  title: string;
  bodyHtml: string;
  footerHtml?: string;
  maxWidth?: string;
}

export interface ToastProps {
  id?: string;
  variant: FeedbackVariant;
  title?: string;
  message: string;
}

const VARIANT_ICONS: Record<FeedbackVariant, string> = {
  info: "ℹ️",
  success: "✅",
  warning: "⚠️",
  danger: "🛑",
};

/**
 * Render Semantic Banner Alert
 */
export function renderAlert(props: AlertProps): string {
  const { variant, title, message, dismissible = false } = props;
  const icon = VARIANT_ICONS[variant] || "ℹ️";

  return `
<div class="vd-alert vd-alert-${variant}" role="alert">
  <span class="vd-alert-icon" aria-hidden="true">${icon}</span>
  <div class="vd-alert-content">
    <strong class="vd-alert-title">${title}</strong>
    <p class="vd-alert-message">${message}</p>
  </div>
  ${
    dismissible
      ? `<button type="button" class="vd-alert-close" aria-label="Dismiss alert" onclick="this.parentElement.remove()">✕</button>`
      : ""
  }
</div>
`;
}

/**
 * Render Accessible Modal Dialog
 */
export function renderModal(props: ModalProps): string {
  const { id, title, bodyHtml, footerHtml, maxWidth = "540px" } = props;

  return `
<div id="${id}" class="vd-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="${id}-title" style="display: none;">
  <div class="vd-modal" style="max-width: ${maxWidth};">
    <div class="vd-modal-header">
      <h2 id="${id}-title" class="vd-modal-title">${title}</h2>
      <button 
        type="button" 
        class="vd-modal-close-btn" 
        aria-label="Close dialog"
        onclick="document.getElementById('${id}').style.display='none'"
      >✕</button>
    </div>
    <div class="vd-modal-body">
      ${bodyHtml}
    </div>
    ${
      footerHtml
        ? `<div class="vd-modal-footer">${footerHtml}</div>`
        : ""
    }
  </div>
</div>
`;
}

/**
 * Render Destructive Confirmation Dialog
 */
export function renderConfirmationDialog(props: ConfirmationDialogProps): string {
  const {
    id,
    title,
    message,
    confirmText = "Confirm",
    cancelText = "Cancel",
    isDestructive = false,
    onConfirmScript = "",
  } = props;

  const confirmBtnClass = isDestructive ? "vd-btn vd-btn-danger" : "vd-btn vd-btn-primary";

  const footer = `
    <button 
      type="button" 
      class="vd-btn vd-btn-secondary" 
      onclick="document.getElementById('${id}').style.display='none'"
    >${cancelText}</button>
    <button 
      type="button" 
      class="${confirmBtnClass}" 
      onclick="${onConfirmScript || `document.getElementById('${id}').style.display='none'`}"
    >${confirmText}</button>
  `;

  return renderModal({
    id,
    title,
    bodyHtml: `<p class="vd-dialog-message">${message}</p>`,
    footerHtml: footer,
    maxWidth: "460px",
  });
}

/**
 * Render Floating Toast Container
 */
export function renderToastContainer(): string {
  return `<div id="vd-toast-container" class="vd-toast-container" aria-live="polite" aria-atomic="true"></div>`;
}

/**
 * Render Toast Item
 */
export function renderToast(props: ToastProps): string {
  const { id = `toast-${Date.now()}`, variant, title, message } = props;
  const icon = VARIANT_ICONS[variant] || "ℹ️";

  return `
<div id="${id}" class="vd-toast vd-toast-${variant}" role="status">
  <span class="vd-toast-icon" aria-hidden="true">${icon}</span>
  <div class="vd-toast-body">
    ${title ? `<strong class="vd-toast-title">${title}</strong>` : ""}
    <p class="vd-toast-message">${message}</p>
  </div>
  <button type="button" class="vd-toast-close" aria-label="Close notification" onclick="this.parentElement.remove()">✕</button>
</div>
`;
}
