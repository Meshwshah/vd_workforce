/**
 * VD Workforce - Reusable Form Component System
 * Day 8 Implementation: Standardized inputs, +91 phone input, file upload, switches, and validation messages
 */

export interface TextInputProps {
  id: string;
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "search" | "url";
  value?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  readonly?: boolean;
  error?: string;
  helperText?: string;
  autocomplete?: string;
}

export interface PhoneInputProps {
  id: string;
  name: string;
  label: string;
  value?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectInputProps {
  id: string;
  name: string;
  label: string;
  options: SelectOption[];
  selectedValue?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
}

export interface DateInputProps {
  id: string;
  name: string;
  label: string;
  value?: string;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
}

export interface NumberInputProps {
  id: string;
  name: string;
  label: string;
  value?: number | string;
  min?: number;
  max?: number;
  step?: number | string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
}

export interface CheckboxProps {
  id: string;
  name: string;
  label: string;
  checked?: boolean;
  disabled?: boolean;
  error?: string;
}

export interface RadioOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name: string;
  label: string;
  options: RadioOption[];
  selectedValue?: string;
  error?: string;
}

export interface ToggleProps {
  id: string;
  name: string;
  label: string;
  checked?: boolean;
  disabled?: boolean;
  description?: string;
}

export interface FileUploadProps {
  id: string;
  name: string;
  label: string;
  accept?: string;
  maxSizeMb?: number;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
}

/**
 * Render Accessible Text Input
 */
export function renderTextInput(props: TextInputProps): string {
  const {
    id,
    name,
    label,
    type = "text",
    value = "",
    placeholder = "",
    required = false,
    disabled = false,
    readonly = false,
    error,
    helperText,
    autocomplete,
  } = props;

  const describedBy = error ? `${id}-error` : helperText ? `${id}-helper` : "";

  return `
<div class="vd-form-group">
  <label for="${id}" class="vd-label">
    ${label}${required ? `<span class="vd-required-indicator" aria-hidden="true">*</span>` : ""}
  </label>
  <input 
    type="${type}" 
    id="${id}" 
    name="${name}" 
    class="vd-input ${error ? "has-error" : ""}" 
    value="${value}"
    placeholder="${placeholder}"
    ${required ? "required" : ""}
    ${disabled ? "disabled" : ""}
    ${readonly ? "readonly" : ""}
    ${autocomplete ? `autocomplete="${autocomplete}"` : ""}
    ${describedBy ? `aria-describedby="${describedBy}"` : ""}
    ${error ? 'aria-invalid="true"' : ""}
  />
  ${error ? renderValidationMessage(`${id}-error`, error) : ""}
  ${!error && helperText ? `<p id="${id}-helper" class="vd-form-helper">${helperText}</p>` : ""}
</div>
`;
}

/**
 * Render Indian Mobile Phone Input with +91 Country Code Badge
 */
export function renderPhoneInput(props: PhoneInputProps): string {
  const {
    id,
    name,
    label,
    value = "",
    placeholder = "9876543210",
    required = false,
    disabled = false,
    error,
    helperText = "10-digit Indian mobile number",
  } = props;

  const describedBy = error ? `${id}-error` : helperText ? `${id}-helper` : "";

  return `
<div class="vd-form-group">
  <label for="${id}" class="vd-label">
    ${label}${required ? `<span class="vd-required-indicator" aria-hidden="true">*</span>` : ""}
  </label>
  <div class="vd-phone-input-group">
    <span class="vd-phone-prefix" aria-label="Country Code">+91</span>
    <input 
      type="tel" 
      id="${id}" 
      name="${name}" 
      class="vd-input ${error ? "has-error" : ""}" 
      value="${value}"
      placeholder="${placeholder}"
      inputmode="numeric"
      maxlength="10"
      pattern="[6-9][0-9]{9}"
      ${required ? "required" : ""}
      ${disabled ? "disabled" : ""}
      ${describedBy ? `aria-describedby="${describedBy}"` : ""}
      ${error ? 'aria-invalid="true"' : ""}
    />
  </div>
  ${error ? renderValidationMessage(`${id}-error`, error) : ""}
  ${!error && helperText ? `<p id="${id}-helper" class="vd-form-helper">${helperText}</p>` : ""}
</div>
`;
}

/**
 * Render Select Dropdown Input
 */
export function renderSelect(props: SelectInputProps): string {
  const {
    id,
    name,
    label,
    options,
    selectedValue = "",
    placeholder = "Select an option...",
    required = false,
    disabled = false,
    error,
    helperText,
  } = props;

  const describedBy = error ? `${id}-error` : helperText ? `${id}-helper` : "";

  const optionsHtml = options
    .map((opt) => {
      const selectedAttr = opt.value === selectedValue ? " selected" : "";
      const disabledAttr = opt.disabled ? " disabled" : "";
      return `<option value="${opt.value}"${selectedAttr}${disabledAttr}>${opt.label}</option>`;
    })
    .join("");

  return `
<div class="vd-form-group">
  <label for="${id}" class="vd-label">
    ${label}${required ? `<span class="vd-required-indicator" aria-hidden="true">*</span>` : ""}
  </label>
  <select 
    id="${id}" 
    name="${name}" 
    class="vd-select ${error ? "has-error" : ""}"
    ${required ? "required" : ""}
    ${disabled ? "disabled" : ""}
    ${describedBy ? `aria-describedby="${describedBy}"` : ""}
    ${error ? 'aria-invalid="true"' : ""}
  >
    ${placeholder ? `<option value="" disabled ${!selectedValue ? "selected" : ""}>${placeholder}</option>` : ""}
    ${optionsHtml}
  </select>
  ${error ? renderValidationMessage(`${id}-error`, error) : ""}
  ${!error && helperText ? `<p id="${id}-helper" class="vd-form-helper">${helperText}</p>` : ""}
</div>
`;
}

/**
 * Render Date Input (ISO 8601 YYYY-MM-DD)
 */
export function renderDateInput(props: DateInputProps): string {
  const {
    id,
    name,
    label,
    value = "",
    min,
    max,
    required = false,
    disabled = false,
    error,
    helperText,
  } = props;

  const describedBy = error ? `${id}-error` : helperText ? `${id}-helper` : "";

  return `
<div class="vd-form-group">
  <label for="${id}" class="vd-label">
    ${label}${required ? `<span class="vd-required-indicator" aria-hidden="true">*</span>` : ""}
  </label>
  <input 
    type="date" 
    id="${id}" 
    name="${name}" 
    class="vd-input ${error ? "has-error" : ""}" 
    value="${value}"
    ${min ? `min="${min}"` : ""}
    ${max ? `max="${max}"` : ""}
    ${required ? "required" : ""}
    ${disabled ? "disabled" : ""}
    ${describedBy ? `aria-describedby="${describedBy}"` : ""}
    ${error ? 'aria-invalid="true"' : ""}
  />
  ${error ? renderValidationMessage(`${id}-error`, error) : ""}
  ${!error && helperText ? `<p id="${id}-helper" class="vd-form-helper">${helperText}</p>` : ""}
</div>
`;
}

/**
 * Render Number Input
 */
export function renderNumberInput(props: NumberInputProps): string {
  const {
    id,
    name,
    label,
    value = "",
    min,
    max,
    step,
    placeholder = "",
    required = false,
    disabled = false,
    error,
    helperText,
  } = props;

  const describedBy = error ? `${id}-error` : helperText ? `${id}-helper` : "";

  return `
<div class="vd-form-group">
  <label for="${id}" class="vd-label">
    ${label}${required ? `<span class="vd-required-indicator" aria-hidden="true">*</span>` : ""}
  </label>
  <input 
    type="number" 
    id="${id}" 
    name="${name}" 
    class="vd-input ${error ? "has-error" : ""}" 
    value="${value}"
    placeholder="${placeholder}"
    ${min !== undefined ? `min="${min}"` : ""}
    ${max !== undefined ? `max="${max}"` : ""}
    ${step !== undefined ? `step="${step}"` : ""}
    ${required ? "required" : ""}
    ${disabled ? "disabled" : ""}
    ${describedBy ? `aria-describedby="${describedBy}"` : ""}
    ${error ? 'aria-invalid="true"' : ""}
  />
  ${error ? renderValidationMessage(`${id}-error`, error) : ""}
  ${!error && helperText ? `<p id="${id}-helper" class="vd-form-helper">${helperText}</p>` : ""}
</div>
`;
}

/**
 * Render Accessible Checkbox
 */
export function renderCheckbox(props: CheckboxProps): string {
  const { id, name, label, checked = false, disabled = false, error } = props;

  return `
<div class="vd-form-group">
  <label class="vd-choice-label" for="${id}">
    <input 
      type="checkbox" 
      id="${id}" 
      name="${name}" 
      class="vd-choice-input" 
      ${checked ? "checked" : ""}
      ${disabled ? "disabled" : ""}
      ${error ? 'aria-invalid="true"' : ""}
    />
    <span>${label}</span>
  </label>
  ${error ? renderValidationMessage(`${id}-error`, error) : ""}
</div>
`;
}

/**
 * Render Radio Group
 */
export function renderRadioGroup(props: RadioGroupProps): string {
  const { name, label, options, selectedValue = "", error } = props;

  const optionsHtml = options
    .map(
      (opt, i) => `
    <label class="vd-choice-label" for="${name}-${i}">
      <input 
        type="radio" 
        id="${name}-${i}" 
        name="${name}" 
        value="${opt.value}"
        class="vd-choice-input" 
        ${opt.value === selectedValue ? "checked" : ""}
        ${opt.disabled ? "disabled" : ""}
      />
      <span>${opt.label}</span>
    </label>`,
    )
    .join("");

  return `
<fieldset class="vd-form-group">
  <legend class="vd-label">${label}</legend>
  <div class="vd-choice-group">
    ${optionsHtml}
  </div>
  ${error ? renderValidationMessage(`${name}-error`, error) : ""}
</fieldset>
`;
}

/**
 * Render Accessible Toggle Switch
 */
export function renderToggle(props: ToggleProps): string {
  const { id, name, label, checked = false, disabled = false, description } = props;

  return `
<div class="vd-form-group">
  <label class="vd-toggle-wrapper" for="${id}">
    <input 
      type="checkbox" 
      id="${id}" 
      name="${name}" 
      class="vd-toggle-input sr-only" 
      role="switch"
      aria-checked="${checked ? "true" : "false"}"
      ${checked ? "checked" : ""}
      ${disabled ? "disabled" : ""}
    />
    <span class="vd-toggle-switch" aria-hidden="true"></span>
    <div>
      <span class="vd-label">${label}</span>
      ${description ? `<p class="vd-form-helper">${description}</p>` : ""}
    </div>
  </label>
</div>
`;
}

/**
 * Render File Upload Dropzone
 */
export function renderFileUpload(props: FileUploadProps): string {
  const {
    id,
    name,
    label,
    accept = ".pdf,.jpg,.jpeg,.png",
    maxSizeMb = 10,
    required = false,
    disabled = false,
    error,
    helperText,
  } = props;

  return `
<div class="vd-form-group">
  <label for="${id}" class="vd-label">
    ${label}${required ? `<span class="vd-required-indicator" aria-hidden="true">*</span>` : ""}
  </label>
  <div class="vd-file-dropzone" onclick="document.getElementById('${id}').click()">
    <div class="vd-dropzone-icon" aria-hidden="true">📄</div>
    <p class="vd-dropzone-prompt"><strong>Click to select file</strong> or drag & drop</p>
    <p class="vd-dropzone-types">Accepted: <code>${accept}</code> (Max ${maxSizeMb}MB)</p>
    <input 
      type="file" 
      id="${id}" 
      name="${name}" 
      class="sr-only" 
      accept="${accept}"
      ${required ? "required" : ""}
      ${disabled ? "disabled" : ""}
      ${error ? 'aria-invalid="true"' : ""}
    />
  </div>
  ${error ? renderValidationMessage(`${id}-error`, error) : ""}
  ${!error && helperText ? `<p class="vd-form-helper">${helperText}</p>` : ""}
</div>
`;
}

/**
 * Render Form Section Wrapper
 */
export function renderFormSection(
  title: string,
  description?: string,
  fieldsHtml = "",
): string {
  return `
<fieldset class="vd-form-section">
  <legend class="vd-section-title">${title}</legend>
  ${description ? `<p class="vd-section-desc">${description}</p>` : ""}
  <div class="vd-form-section-body">
    ${fieldsHtml}
  </div>
</fieldset>
`;
}

/**
 * Render Accessible Form Validation Error Message
 */
export function renderValidationMessage(id: string, error?: string): string {
  if (!error) return "";
  return `
<div id="${id}" class="vd-validation-error" role="alert">
  <span aria-hidden="true">⚠️</span>
  <span>${error}</span>
</div>
`;
}
