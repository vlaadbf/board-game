// Bucăți de pagină folosite de toate jocurile.
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const button = (act, text, { cls = 'main', arg = '', disabled = false } = {}) =>
  `<button class="${cls}" data-act="${act}" data-arg="${esc(arg)}" data-key="${act}${esc(arg)}" ${disabled ? 'disabled' : ''}>${text}</button>`;
// „s-au” nu se rupe la capăt de rând
export const taleText = (text) => `<p class="tale">${text.replace(/\S+-\S+/g, '<span class="nb">$&</span>')}</p>`;
export const stepper = (act, label, value, less, more) =>
  `<div class="setting"><span>${label}</span><span class="step"><button data-act="${act}" data-arg="-1" data-key="${act}-1" aria-label="${less}">−</button><output>${value}</output><button data-act="${act}" data-arg="1" data-key="${act}1" aria-label="${more}">+</button></span></div>`;
export const toggle = (arg, label, on, yes, no) =>
  `<div class="setting"><span>${label}</span><button class="switch" data-act="toggle" data-arg="${arg}" data-key="toggle${arg}" aria-pressed="${on}">${on ? yes : no}</button></div>`;
