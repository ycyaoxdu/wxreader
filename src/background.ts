import { invoke } from '@tauri-apps/api/core';

const panel = document.querySelector<HTMLDialogElement>('#background-settings')!;
const enabled = document.querySelector<HTMLInputElement>('#chameleon')!;
const slider = document.querySelector<HTMLInputElement>('#transparency')!;
const amount = document.querySelector<HTMLOutputElement>('#amount')!;
const blurSetting = document.querySelector<HTMLElement>('#blur-setting')!;
const blurSlider = document.querySelector<HTMLInputElement>('#blur')!;
const blurAmount = document.querySelector<HTMLOutputElement>('#blur-amount')!;
const protect = document.querySelector<HTMLInputElement>('#protect-text')!;
const triggers = document.querySelectorAll<HTMLButtonElement>('.appearance');
const root = document.documentElement;

// Retain the last nonzero value when the mode is switched off.
slider.value = localStorage.getItem('transparency') ?? '25';
blurSlider.value = localStorage.getItem('blur-strength') ?? blurSlider.defaultValue;
let lastValue = slider.valueAsNumber || 25;
enabled.checked = localStorage.getItem('chameleon') === 'true';
protect.checked = localStorage.getItem('protect-text') !== 'false';

function apply() {
  const transparency = enabled.checked ? lastValue : 0;
  const protection = protect.checked ? 70 : 0;
  slider.value = String(transparency);
  amount.value = transparency + '%';
  slider.setAttribute('aria-valuetext', amount.value);
  blurSlider.disabled = !enabled.checked;
  blurAmount.value = blurSlider.value + '%';
  blurSlider.setAttribute('aria-valuetext', blurAmount.value);
  root.classList.toggle('chameleon', enabled.checked);
  root.style.setProperty('--transparency', amount.value);
  root.style.setProperty('--protection', protection + '%');
  invoke<boolean>('set_background', { transparency, protection, blur: blurSlider.valueAsNumber })
    .then((available) => (blurSetting.hidden = !available))
    .catch(console.error);
}

function save() {
  localStorage.setItem('transparency', String(lastValue));
  localStorage.setItem('blur-strength', blurSlider.value);
  localStorage.setItem('chameleon', String(enabled.checked));
  localStorage.setItem('protect-text', String(protect.checked));
  apply();
}

export function toggleChameleon() {
  enabled.checked = !enabled.checked;
  save();
}

export function openBackgroundSettings() {
  const trigger = Array.from(triggers).find((button) => button.getClientRects().length);
  if (!trigger || panel.open) return;
  const anchor = trigger.getBoundingClientRect();
  panel.style.top = anchor.bottom + 8 + 'px';
  panel.style.setProperty('--anchor', window.innerWidth - anchor.right + 'px');
  panel.showModal();
}

for (const trigger of triggers) trigger.onclick = openBackgroundSettings;
panel.onclick = (event) => {
  if (event.target !== panel) return;
  const box = panel.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
    panel.close();
};
panel.onkeydown = (event) => event.stopPropagation();
enabled.onchange = protect.onchange = save;
blurSlider.oninput = save;
slider.oninput = () => {
  enabled.checked = slider.valueAsNumber > 0;
  if (enabled.checked) lastValue = slider.valueAsNumber;
  save();
};
apply();
