// Ikony liniowe (Lucide, licencja ISC) – wzorce są w index.html w <svg id="sprite">
export const ic = (name, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
