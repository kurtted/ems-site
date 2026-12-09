// ============================================================
// EMS Order Generator — State, Persistence, Preview & Export
// ============================================================

const STORAGE_KEY = 'ems_order_generator_v5';
const COOKIE_KEY = 'ems_signer_profile_v5';

const POSITIONS = [
  'Заведующего отделением',
  'Зам. Заведующего отделением',
];

const DEPARTMENTS = [
  'Hospital Administration (HA)',
  'Medical Education Department (MED)',
  'Personnel Supply and Inspection Department (PSID)',
  'Paramedical (PRMD)',
  'Medical Supply Division (MSD)',
  'Event',
];

const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const SIGNATURE_STYLES = [
  { name: 'Классика', font: 'Great Vibes', size: 44, slant: -4, color: '#542125', flourishType: 0 },
  { name: 'Размашистая', font: 'Alex Brush', size: 46, slant: -6, color: '#471d20', flourishType: 1 },
  { name: 'Элегантная', font: 'Parisienne', size: 40, slant: -3, color: '#5a2327', flourishType: 2 },
  { name: 'Рукописная', font: 'Marck Script', size: 40, slant: -5, color: '#3e1b1e', flourishType: 0 },
  { name: 'Деловая', font: 'Bad Script', size: 34, slant: -6, color: '#2b181a', flourishType: 1 },
  { name: 'Быстрая', font: 'Caveat', size: 46, slant: -4, color: '#4d1f23', flourishType: 2 },
];

// ---------- Utilities ----------

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatRussianDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return '«30» ноября 2026 года';
  }
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const monthIdx = Math.max(0, Math.min(11, parseInt(monthStr, 10) - 1));
  return `«${dayStr}» ${MONTHS_GENITIVE[monthIdx]} ${yearStr} года`;
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function formatSignatureName(fullName, useInitials) {
  const cleaned = (fullName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'E. Undertaker';
  if (!useInitials) return cleaned;
  const parts = cleaned.split(' ');
  if (parts.length === 1) return parts[0];
  const firstInitial = parts[0].charAt(0).toUpperCase();
  const surname = parts.slice(1).join(' ');
  return `${firstInitial}. ${surname}`;
}

function setCookie(name, value, days = 365) {
  try {
    const expires = new Date(Date.now() + days * 864e5).toUTCString();
    document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
  } catch {
    // Ignore cookie errors on restricted origins
  }
}

function getCookie(name) {
  try {
    const prefix = `${name}=`;
    const parts = document.cookie.split('; ');
    for (const part of parts) {
      if (part.startsWith(prefix)) {
        return decodeURIComponent(part.slice(prefix.length));
      }
    }
  } catch {
    // Ignore cookie errors
  }
  return null;
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.remove('show');
  }, 2600);
}

function createItem(overrides = {}) {
  return {
    id: Math.random().toString(36).slice(2, 9),
    action: 'appoint', // 'appoint' | 'dismiss'
    fullName: '',
    passport: '',
    position: '',
    department: '',
    ...overrides,
  };
}

// ---------- State Initialization & Persistence ----------

const DEFAULT_PROFILE = {
  orderNumber: '0',
  orderDate: getTodayISO(),
  city: 'г. Лос-Сантос',
  signerName: '',
  signerTitle: 'Заместитель Главного врача',
  signatureMode: 'auto', // 'auto' | 'upload' | 'draw'
  signatureStyleIndex: 0,
  signatureSeed: Math.floor(Math.random() * 1000000),
  useInitials: true,
  uploadedSignatureRaw: '',
  uploadedSignatureClean: '',
  removeWhiteBg: true,
  uploadScale: 100,
  drawnSignature: '',
  drawColor: '#5a2327',
};

let state = {
  ...DEFAULT_PROFILE,
  items: [createItem()],
  zoomMode: 'fit',
};

function loadPersistedState() {
  let saved = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) saved = JSON.parse(raw);
  } catch {
    // Fallback to cookie below
  }

  if (!saved) {
    const cookieRaw = getCookie(COOKIE_KEY);
    if (cookieRaw) {
      try {
        saved = JSON.parse(cookieRaw);
      } catch {
        saved = null;
      }
    }
  }

  if (saved && typeof saved === 'object') {
    state = {
      ...state,
      ...saved,
      orderDate: saved.orderDate || getTodayISO(),
      items: Array.isArray(saved.items) && saved.items.length > 0 ? saved.items : [createItem()],
    };
  } else {
    // Persist initial generated signatureSeed immediately so it stays fixed for this user
    savePersistedState();
  }
}

function savePersistedState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // If localStorage quota exceeded, save without large raw image
    try {
      const compact = { ...state, uploadedSignatureRaw: '' };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore
    }
  }

  // Mirror lightweight signer profile in cookie as requested
  const cookieProfile = {
    orderNumber: state.orderNumber,
    city: state.city,
    signerName: state.signerName,
    signerTitle: state.signerTitle,
    signatureMode: state.signatureMode,
    signatureStyleIndex: state.signatureStyleIndex,
    signatureSeed: state.signatureSeed,
    useInitials: state.useInitials,
  };
  setCookie(COOKIE_KEY, JSON.stringify(cookieProfile));
}

// ---------- DOM Elements ----------

const els = {
  mainMenuScreen: document.getElementById('mainMenuScreen'),
  appShell: document.getElementById('appShell'),
  enterEditorBtn: document.getElementById('enterEditorBtn'),
  backToMenuBtn: document.getElementById('backToMenuBtn'),
  orderNumber: document.getElementById('orderNumber'),
  incOrderBtn: document.getElementById('incOrderBtn'),
  orderDate: document.getElementById('orderDate'),
  todayBtn: document.getElementById('todayBtn'),
  itemsContainer: document.getElementById('itemsContainer'),
  addItemBtn: document.getElementById('addItemBtn'),
  signerName: document.getElementById('signerName'),
  signerRoleGroup: document.getElementById('signerRoleGroup'),
  useInitials: document.getElementById('useInitials'),
  regenSigBtn: document.getElementById('regenSigBtn'),
  resetAllBtn: document.getElementById('resetAllBtn'),
  sigUploadInput: document.getElementById('sigUploadInput'),
  uploadLabelText: document.getElementById('uploadLabelText'),
  uploadOptions: document.getElementById('uploadOptions'),
  removeWhiteBg: document.getElementById('removeWhiteBg'),
  uploadScale: document.getElementById('uploadScale'),
  uploadScaleVal: document.getElementById('uploadScaleVal'),
  clearUploadBtn: document.getElementById('clearUploadBtn'),
  drawCanvas: document.getElementById('drawCanvas'),
  clearDrawBtn: document.getElementById('clearDrawBtn'),
  downloadPngBtn: document.getElementById('downloadPngBtn'),
  copyPngBtn: document.getElementById('copyPngBtn'),
  printBtn: document.getElementById('printBtn'),
  previewStage: document.getElementById('previewStage'),
  sheetWrapper: document.getElementById('sheetWrapper'),
  emsSheet: document.getElementById('emsSheet'),
  previewOrderNum: document.getElementById('previewOrderNum'),
  previewDate: document.getElementById('previewDate'),
  previewCity: document.getElementById('previewCity'),
  previewItems: document.getElementById('previewItems'),
  previewSignerTitle: document.getElementById('previewSignerTitle'),
  previewSignatureSlot: document.getElementById('previewSignatureSlot'),
  previewSignerName: document.getElementById('previewSignerName'),
};

// ---------- Text Builder ----------

function buildItemText(item) {
  const rawName = (item.fullName || '').trim();
  const rawPassport = (item.passport || '').trim();
  const rawPosition = (item.position || '').trim();
  const rawDept = (item.department || '').trim().replace(/\.+$/, '');
  const isUntouched = !rawName && !rawPassport && !rawPosition && !rawDept;

  const name = isUntouched ? 'Excite Undertaker' : rawName || '...';
  const passport = isUntouched ? '2066943' : rawPassport || '...';
  const position = isUntouched ? 'Зам. Заведующего отделением' : rawPosition || '...';
  const dept = isUntouched ? 'Paramedical (PRMD)' : rawDept;
  const deptPart = dept ? ` ${dept}` : '';

  if (item.action === 'dismiss') {
    return `Освободить ${name} (паспорт № ${passport}) от должности ${position}${deptPart}.`;
  }
  return `Назначить ${name} (паспорт № ${passport}) на должность ${position}${deptPart}.`;
}

function buildSignerTitleText() {
  const role = (state.signerTitle || '').trim() || 'Заместитель Главного врача';
  if (/экстренной\s+медицинской\s+службы\s+штата\s+сан-андреас$/i.test(role)) {
    return role;
  }
  return `${role} Экстренной медицинской службы штата Сан-Андреас`;
}

// ---------- Deterministic Calligraphic Flourish ----------

function getSignatureParams() {
  const style = SIGNATURE_STYLES[state.signatureStyleIndex % SIGNATURE_STYLES.length];
  const sigText = formatSignatureName(state.signerName, state.useInitials);
  const hash = hashString(`${sigText}:${state.signatureSeed}:${state.signatureStyleIndex}`);
  const tailSlope = ((hash % 15) - 7) * 0.5;
  const loopHeight = 8 + ((hash >> 4) % 9);
  const swashWidth = 0.68 + ((hash >> 8) % 24) / 100;
  return { style, sigText, hash, tailSlope, loopHeight, swashWidth };
}

function buildAutoSignatureSVG() {
  const { style, sigText, tailSlope, loopHeight, swashWidth } = getSignatureParams();
  const safeText = sigText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const estWidth = Math.max(190, Math.min(340, sigText.length * 19 + 44));
  const swashStartX = Math.max(24, estWidth * (1 - swashWidth) * 0.65);
  const swashEndX = estWidth - 10;
  const midX = (swashStartX + swashEndX) / 2;
  const baseY = 55;

  return `
    <svg viewBox="0 0 ${estWidth} 68" width="${estWidth}" height="68" xmlns="http://www.w3.org/2000/svg">
      <g transform="skewX(${style.slant})">
        <text
          x="${estWidth - 16}"
          y="42"
          text-anchor="end"
          fill="${style.color}"
          font-family="'${style.font}', 'Brush Script MT', cursive"
          font-size="${style.size}"
        >${safeText}</text>
      </g>
      <path
        d="M ${swashStartX} ${baseY + 2}
           Q ${midX} ${baseY - loopHeight * 0.35} ${swashEndX} ${baseY + tailSlope * 0.7}"
        fill="none"
        stroke="${style.color}"
        stroke-width="1.4"
        stroke-linecap="round"
        opacity="0.65"
      />
    </svg>
  `;
}

// ---------- Render Editor Items ----------

function renderCheckboxGroup(options, className, selectedValue) {
  return options
    .map(
      (opt) => `
        <label class="choice-check">
          <input
            type="checkbox"
            class="${className}"
            value="${escapeAttr(opt)}"
            ${selectedValue === opt ? 'checked' : ''}
          />
          <span>${escapeAttr(opt)}</span>
        </label>
      `
    )
    .join('');
}

function bindSingleCheckboxGroup(checkboxes, onChange, allowUncheck = true) {
  checkboxes.forEach((cb) => {
    cb.addEventListener('change', (e) => {
      if (e.target.checked) {
        checkboxes.forEach((other) => {
          if (other !== e.target) other.checked = false;
        });
        onChange(e.target.value);
      } else if (!allowUncheck) {
        e.target.checked = true;
        return;
      } else {
        onChange('');
      }
      savePersistedState();
      renderPreview();
    });
  });
}

function renderItemsEditor() {
  els.itemsContainer.innerHTML = '';

  state.items.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'item-card';

    card.innerHTML = `
      <div class="item-card-top">
        <span class="item-num-label">Пункт № ${index + 1}</span>
        <div class="action-toggle">
          <button type="button" data-type="appoint" class="${item.action === 'appoint' ? 'active' : ''}">Назначить</button>
          <button type="button" data-type="dismiss" class="${item.action === 'dismiss' ? 'active' : ''}">Освободить</button>
        </div>
        ${
          state.items.length > 1
            ? `<button type="button" class="text-btn danger remove-item-btn" title="Удалить пункт">✕</button>`
            : ''
        }
      </div>

      <div class="grid-2">
        <div class="field">
          <label>Имя Фамилия (EN)</label>
          <input type="text" class="item-fullname" value="${escapeAttr(item.fullName)}" placeholder="Excite Undertaker" />
        </div>
        <div class="field">
          <label>Номер паспорта</label>
          <input type="text" class="item-passport" value="${escapeAttr(item.passport)}" placeholder="2066943" />
        </div>
      </div>

      <div class="field">
        <label>Должность</label>
        <div class="role-checkbox-grid">
          ${renderCheckboxGroup(POSITIONS, 'item-pos-cb', item.position)}
        </div>
      </div>

      <div class="field">
        <label>Отдел</label>
        <div class="dept-checkbox-grid">
          ${renderCheckboxGroup(DEPARTMENTS, 'item-dept-cb', item.department)}
        </div>
      </div>
    `;

    // Action toggle
    card.querySelectorAll('.action-toggle button').forEach((btn) => {
      btn.addEventListener('click', () => {
        item.action = btn.dataset.type;
        savePersistedState();
        renderItemsEditor();
        renderPreview();
      });
    });

    // Remove button
    const removeBtn = card.querySelector('.remove-item-btn');
    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        state.items = state.items.filter((i) => i.id !== item.id);
        savePersistedState();
        renderItemsEditor();
        renderPreview();
      });
    }

    // Input listeners
    card.querySelector('.item-fullname').addEventListener('input', (e) => {
      item.fullName = e.target.value;
      savePersistedState();
      renderPreview();
    });
    card.querySelector('.item-passport').addEventListener('input', (e) => {
      item.passport = e.target.value;
      savePersistedState();
      renderPreview();
    });
    bindSingleCheckboxGroup(card.querySelectorAll('.item-pos-cb'), (val) => {
      item.position = val;
    });
    bindSingleCheckboxGroup(card.querySelectorAll('.item-dept-cb'), (val) => {
      item.department = val;
    });

    els.itemsContainer.appendChild(card);
  });
}

function escapeAttr(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ---------- Render Document Preview ----------

function renderPreview() {
  const num = (state.orderNumber || '').trim() || '0';
  els.previewOrderNum.textContent = `№ ${num}/EMS`;
  els.previewDate.textContent = formatRussianDate(state.orderDate);
  els.previewCity.textContent = 'г. Лос-Сантос';

  // Items
  els.previewItems.innerHTML = '';
  state.items.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'doc-item';

    const badge = document.createElement('span');
    badge.className = 'doc-item-badge';
    badge.textContent = String(idx + 1);

    const text = document.createElement('div');
    text.className = 'doc-item-text';
    text.textContent = buildItemText(item);

    row.appendChild(badge);
    row.appendChild(text);
    els.previewItems.appendChild(row);
  });

  // Signer
  els.previewSignerTitle.textContent = buildSignerTitleText();
  els.previewSignerName.textContent = (state.signerName || '').trim() || 'Excite Undertaker';

  // Signature Slot
  renderSignaturePreview();
}

function renderSignaturePreview() {
  const slot = els.previewSignatureSlot;
  slot.innerHTML = '';

  if (state.signatureMode === 'upload' && (state.uploadedSignatureClean || state.uploadedSignatureRaw)) {
    const src = state.removeWhiteBg && state.uploadedSignatureClean
      ? state.uploadedSignatureClean
      : state.uploadedSignatureRaw;
    const img = document.createElement('img');
    img.src = src;
    img.alt = 'Подпись';
    const scale = (state.uploadScale || 100) / 100;
    img.style.transform = `scale(${scale})`;
    img.style.transformOrigin = 'bottom right';
    slot.appendChild(img);
    return;
  }

  if (state.signatureMode === 'draw' && state.drawnSignature) {
    const img = document.createElement('img');
    img.src = state.drawnSignature;
    img.alt = 'Нарисованная подпись';
    slot.appendChild(img);
    return;
  }

  // Default: Auto-generated SVG signature
  slot.innerHTML = buildAutoSignatureSVG();
}

// ---------- Responsive Preview Scaling ----------

function updatePreviewScale() {
  const stageWidth = els.previewStage.clientWidth - 56;
  const stageHeight = els.previewStage.clientHeight - 56;
  const sheetWidth = 794;
  const sheetHeight = els.emsSheet.offsetHeight || 1123;

  if (state.zoomMode === '1') {
    els.emsSheet.style.position = 'relative';
    els.emsSheet.style.transform = 'none';
    els.sheetWrapper.style.width = `${sheetWidth}px`;
    els.sheetWrapper.style.height = `${sheetHeight}px`;
  } else {
    const scale = Math.max(0.35, Math.min(1, stageWidth / sheetWidth, stageHeight / sheetHeight));
    els.emsSheet.style.position = 'absolute';
    els.emsSheet.style.top = '0';
    els.emsSheet.style.left = '0';
    els.emsSheet.style.transform = `scale(${scale})`;
    els.sheetWrapper.style.width = `${Math.round(sheetWidth * scale)}px`;
    els.sheetWrapper.style.height = `${Math.round(sheetHeight * scale)}px`;
  }
}

// ---------- Signature Upload & White Background Removal ----------

function processUploadedImage(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 600;
      const maxH = 240;
      const ratio = Math.min(1, maxW / img.width, maxH / img.height);
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      const rawResized = canvas.toDataURL('image/png');

      // Remove white/light paper background cleanly
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        // Near-white low-saturation background -> transparent
        if (lum > 228 && maxC - minC < 32) {
          data[i + 3] = 0;
        } else if (lum > 185 && maxC - minC < 35) {
          const factor = Math.max(0, Math.min(1, (228 - lum) / 43));
          data[i + 3] = Math.round(data[i + 3] * factor);
        }
      }
      ctx.putImageData(imgData, 0, 0);
      const cleanPng = canvas.toDataURL('image/png');
      resolve({ rawResized, cleanPng });
    };
    img.src = dataUrl;
  });
}

function updateUploadUI() {
  const hasUpload = Boolean(state.uploadedSignatureRaw || state.uploadedSignatureClean);
  els.uploadOptions.style.display = hasUpload ? 'flex' : 'none';
  els.uploadLabelText.textContent = hasUpload
    ? 'Подпись загружена (нажмите, чтобы заменить)'
    : 'Нажмите, чтобы выбрать изображение подписи';
  els.removeWhiteBg.checked = Boolean(state.removeWhiteBg);
  els.uploadScale.value = state.uploadScale || 100;
  els.uploadScaleVal.textContent = `${state.uploadScale || 100}%`;
}

// ---------- Signature Draw Pad ----------

function setupDrawPad() {
  const canvas = els.drawCanvas;
  const ctx = canvas.getContext('2d');
  let drawing = false;
  let lastPt = null;

  // Restore existing drawn signature on pad if any
  if (state.drawnSignature) {
    const img = new Image();
    img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.src = state.drawnSignature;
  }

  function getPos(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    drawing = true;
    canvas.setPointerCapture(e.pointerId);
    lastPt = getPos(e);
    ctx.beginPath();
    ctx.arc(lastPt.x, lastPt.y, 1.3, 0, Math.PI * 2);
    ctx.fillStyle = state.drawColor;
    ctx.fill();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const pt = getPos(e);
    ctx.beginPath();
    ctx.moveTo(lastPt.x, lastPt.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = state.drawColor;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastPt = pt;
  });

  const finishStroke = () => {
    if (!drawing) return;
    drawing = false;
    state.drawnSignature = canvas.toDataURL('image/png');
    state.signatureMode = 'draw';
    syncSignatureTabs();
    savePersistedState();
    renderPreview();
  };

  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);

  els.clearDrawBtn.addEventListener('click', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    state.drawnSignature = '';
    savePersistedState();
    renderPreview();
  });

  document.querySelectorAll('.ink-btn').forEach((btn) => {
    if (btn.dataset.color === state.drawColor) btn.classList.add('active');
    else btn.classList.remove('active');

    btn.addEventListener('click', () => {
      document.querySelectorAll('.ink-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.drawColor = btn.dataset.color;
      savePersistedState();
    });
  });
}

function syncSignatureTabs() {
  document.querySelectorAll('.sig-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.mode === state.signatureMode);
  });
  document.querySelectorAll('.sig-pane').forEach((pane) => {
    pane.classList.toggle('active', pane.id === `pane-${state.signatureMode}`);
  });
}

// ---------- High-DPI 2x Canvas Exporter (PNG & Clipboard) ----------

function drawShieldCanvas(ctx, x, y, width, height) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / 100, height / 116);

  // Outer shield
  ctx.beginPath();
  ctx.moveTo(50, 4);
  ctx.lineTo(92, 12);
  ctx.lineTo(92, 58);
  ctx.bezierCurveTo(92, 84, 72, 103, 50, 112);
  ctx.bezierCurveTo(28, 103, 8, 84, 8, 58);
  ctx.lineTo(8, 12);
  ctx.closePath();
  ctx.fillStyle = '#161618';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#d8dce3';
  ctx.stroke();

  // Inner shield border
  ctx.beginPath();
  ctx.moveTo(50, 10);
  ctx.lineTo(86, 17);
  ctx.lineTo(86, 57);
  ctx.bezierCurveTo(86, 79, 69, 96, 50, 105);
  ctx.bezierCurveTo(31, 96, 14, 79, 14, 57);
  ctx.lineTo(14, 17);
  ctx.closePath();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#4b4f58';
  ctx.stroke();

  // Silver Star of Life
  ctx.save();
  ctx.translate(50, 55);
  ctx.fillStyle = '#8e949e';
  for (const deg of [0, 60, 120]) {
    ctx.save();
    ctx.rotate((deg * Math.PI) / 180);
    ctx.beginPath();
    ctx.roundRect(-7, -29, 14, 58, 1.5);
    ctx.fill();
    ctx.restore();
  }

  // Rod of Asclepius
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(0, 23);
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -23, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#e5e7eb';
  ctx.fill();

  const drawSnake = (stroke, lineWidth) => {
    ctx.beginPath();
    ctx.moveTo(-3, -17);
    ctx.bezierCurveTo(-10, -15, -9, -8, 0, -6);
    ctx.bezierCurveTo(9, -4, 9, 3, 0, 6);
    ctx.bezierCurveTo(-8, 8, -7, 15, 1, 18);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  drawSnake('#161618', 4.5);
  drawSnake('#e5e7eb', 2.4);
  ctx.restore();

  ctx.restore();
}

function drawStarOfLifeCanvas(ctx, x, y, size, color = '#9e1c20') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, size / 100);
  ctx.translate(50, 50);

  ctx.fillStyle = color;
  for (const deg of [0, 60, 120]) {
    ctx.save();
    ctx.rotate((deg * Math.PI) / 180);
    ctx.beginPath();
    ctx.roundRect(-10, -44, 20, 88, 2);
    ctx.fill();
    ctx.restore();
  }

  // Staff + serpent
  ctx.beginPath();
  ctx.moveTo(0, -31);
  ctx.lineTo(0, 33);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -32, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const drawSnake = (stroke, lineWidth) => {
    ctx.beginPath();
    ctx.moveTo(-4, -24);
    ctx.bezierCurveTo(-14, -21, -12, -11, 0, -8);
    ctx.bezierCurveTo(12, -5, 12, 4, 0, 8);
    ctx.bezierCurveTo(-11, 11, -9, 20, 2, 25);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  drawSnake(color, 6.5);
  drawSnake('#ffffff', 3.2);

  ctx.restore();
}

function drawCircularStampCanvas(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer & inner rings
  ctx.strokeStyle = '#8e1b22';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();

  // Curved circular text around r=53
  const ringText = 'EMERGENCY MEDICAL SERVICE ★ STATE OF SAN ANDREAS ★';
  const radius = 53;
  ctx.font = '700 8.5px Montserrat, Inter, sans-serif';
  ctx.fillStyle = '#8e1b22';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const totalAngle = Math.PI * 2;
  const step = totalAngle / (ringText.length + 1);
  for (let i = 0; i < ringText.length; i++) {
    const angle = -Math.PI + i * step;
    ctx.save();
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillText(ringText[i], 0, -radius);
    ctx.restore();
  }

  // Center shield
  drawShieldCanvas(ctx, -30, -35, 60, 70);

  ctx.restore();
}

function wrapTextLines(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawSpacedText(ctx, text, x, y, spacing) {
  let cursorX = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + spacing;
  }
}

function loadImageAsync(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function renderDocumentToCanvas() {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const logicalW = 794;
  // Estimate height dynamically if many items are added
  const extraHeight = Math.max(0, state.items.length - 3) * 65;
  const logicalH = Math.max(1123, 1123 + extraHeight);
  const dpr = 2; // Crisp 1588 x 2246 retina PNG

  const canvas = document.createElement('canvas');
  canvas.width = logicalW * dpr;
  canvas.height = logicalH * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // White paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, logicalW, logicalH);

  // Watermark
  ctx.save();
  ctx.globalAlpha = 0.045;
  drawStarOfLifeCanvas(ctx, logicalW - 434, logicalH - 625, 470, '#9e1c20');
  ctx.restore();

  // Header Left Shield
  drawShieldCanvas(ctx, 54, 36, 58, 67);

  // Header Titles
  ctx.fillStyle = '#1c1e22';
  ctx.font = '800 16.5px Montserrat, Inter, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('ЭКСТРЕННАЯ МЕДИЦИНСКАЯ СЛУЖБА ШТАТА', 130, 40);
  ctx.fillText('САН-АНДРЕАС', 130, 61);

  ctx.fillStyle = '#888f99';
  ctx.font = '600 9.2px Montserrat, Inter, sans-serif';
  drawSpacedText(ctx, 'EMERGENCY MEDICAL SERVICE · STATE OF SAN ANDREAS', 130, 86, 1.45);

  // Header Right Red Star
  drawStarOfLifeCanvas(ctx, logicalW - 54 - 58, 40, 58, '#9e1c20');

  // ECG Heartbeat Divider
  const ecgY = 119;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, ecgY + 20);
  const segments = [0, 140, 280, 420, 560, 700];
  for (const s of segments) {
    ctx.lineTo(s + 55, ecgY + 20);
    ctx.lineTo(s + 62, ecgY + 17);
    ctx.lineTo(s + 68, ecgY + 20);
    ctx.lineTo(s + 74, ecgY + 20);
    ctx.lineTo(s + 77, ecgY + 25);
    ctx.lineTo(s + 82, ecgY + 4);
    ctx.lineTo(s + 87, ecgY + 33);
    ctx.lineTo(s + 91, ecgY + 20);
    ctx.lineTo(s + 98, ecgY + 20);
    ctx.lineTo(s + 105, ecgY + 14);
    ctx.lineTo(s + 112, ecgY + 20);
  }
  ctx.lineTo(logicalW, ecgY + 20);
  ctx.strokeStyle = '#8e1b22';
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  // Pills Row
  const num = (state.orderNumber || '').trim() || '0';
  const pills = [
    `№ ${num}/EMS`,
    formatRussianDate(state.orderDate),
    'г. Лос-Сантос',
  ];
  let pillX = 56;
  const pillY = 167;
  ctx.font = '500 12px Inter, sans-serif';
  ctx.textBaseline = 'middle';

  for (const label of pills) {
    const textW = ctx.measureText(label).width;
    const pillW = textW + 30;
    const pillH = 27;

    ctx.fillStyle = '#f6ecec';
    ctx.strokeStyle = '#e6d4d4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#464950';
    ctx.fillText(label, pillX + 15, pillY + pillH / 2 + 0.5);
    pillX += pillW + 10;
  }

  // Body Text
  let curY = 224;
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#9e1c20';
  ctx.font = '700 17px Montserrat, Inter, sans-serif';
  drawSpacedText(ctx, 'ПРИКАЗ', 56, curY, 4.7);
  curY += 30;

  ctx.fillStyle = '#141518';
  ctx.font = '700 18px Inter, sans-serif';
  ctx.fillText('О кадровых изменениях', 56, curY);
  curY += 42;

  ctx.fillStyle = '#2c2f36';
  ctx.font = '400 13.5px Inter, sans-serif';
  const preamble =
    'Руководствуясь Трудовым кодексом штата Сан-Андреас, Законом «О деятельности Экстренной Медицинской Службы штата Сан-Андреас» и Уставом Emergency Medical Service,';
  const preambleLines = wrapTextLines(ctx, preamble, logicalW - 112);
  for (const line of preambleLines) {
    ctx.fillText(line, 56, curY);
    curY += 21;
  }
  curY += 22;

  ctx.fillStyle = '#9e1c20';
  ctx.font = '700 12.5px Montserrat, Inter, sans-serif';
  drawSpacedText(ctx, 'ПРИКАЗЫВАЮ:', 56, curY, 2.5);
  curY += 31;

  // Items
  for (let idx = 0; idx < state.items.length; idx++) {
    const item = state.items[idx];
    // Badge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.strokeStyle = '#cba0a2';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(56, curY + 1, 24, 24, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#9e1c20';
    ctx.font = '600 12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(idx + 1), 56 + 12, curY + 13.5);

    // Item text
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#202227';
    ctx.font = '400 13.5px Inter, sans-serif';
    const itemLines = wrapTextLines(ctx, buildItemText(item), logicalW - 112 - 38);
    let lineY = curY;
    for (const line of itemLines) {
      ctx.fillText(line, 56 + 38, lineY);
      lineY += 21;
    }
    curY = Math.max(curY + 30, lineY + 12);
  }

  curY += 12;
  ctx.fillStyle = '#2c2f36';
  ctx.font = '400 13.5px Inter, sans-serif';
  ctx.fillText('Контроль за исполнением настоящего приказа оставляю за собой.', 56, curY);
  curY += 29;
  ctx.fillText('Приказ вступает в силу с момента его подписания.', 56, curY);

  // Footer: Circular Stamp (Bottom Left)
  const footerBaseY = logicalH - 44;
  drawCircularStampCanvas(ctx, 52 + 76, footerBaseY - 70);

  // Footer: Signer Block (Bottom Right)
  const rightX = logicalW - 56;
  const signerTitle = buildSignerTitleText();
  const signerName = (state.signerName || '').trim() || 'Excite Undertaker';

  ctx.font = '400 13px Inter, sans-serif';
  const titleLines = wrapTextLines(ctx, signerTitle, 410);
  const titleBlockH = titleLines.length * 19;

  const nameY = footerBaseY - 18;
  const lineY = nameY - 12;
  const sigBottomY = lineY - 6;
  const titleStartY = sigBottomY - 72 - titleBlockH;

  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#6b7280';
  titleLines.forEach((line, i) => {
    ctx.fillText(line, rightX, titleStartY + i * 19);
  });

  // Draw Signature onto Canvas
  if (state.signatureMode === 'upload' && (state.uploadedSignatureClean || state.uploadedSignatureRaw)) {
    const src = state.removeWhiteBg && state.uploadedSignatureClean
      ? state.uploadedSignatureClean
      : state.uploadedSignatureRaw;
    try {
      const img = await loadImageAsync(src);
      const scale = (state.uploadScale || 100) / 100;
      const fit = Math.min(250 / img.width, 64 / img.height);
      const drawW = img.width * fit * scale;
      const drawH = img.height * fit * scale;
      ctx.drawImage(img, rightX - drawW, sigBottomY - drawH, drawW, drawH);
    } catch {
      // fallback
    }
  } else if (state.signatureMode === 'draw' && state.drawnSignature) {
    try {
      const img = await loadImageAsync(state.drawnSignature);
      const fit = Math.min(240 / img.width, 64 / img.height);
      const drawW = img.width * fit;
      const drawH = img.height * fit;
      ctx.drawImage(img, rightX - drawW, sigBottomY - drawH, drawW, drawH);
    } catch {
      // fallback
    }
  } else {
    // Auto calligraphic signature on Canvas
    const { style, sigText, tailSlope, loopHeight, swashWidth } = getSignatureParams();
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = style.color;
    ctx.font = `${style.size}px '${style.font}', 'Brush Script MT', cursive`;

    const textW = ctx.measureText(sigText).width;
    const estWidth = Math.max(190, Math.min(340, textW + 40));

    // Apply slant transform anchored at bottom-right
    ctx.save();
    ctx.translate(rightX - 10, sigBottomY - 16);
    ctx.transform(1, 0, Math.tan((style.slant * Math.PI) / 180), 1, 0, 0);
    ctx.fillText(sigText, 0, 0);
    ctx.restore();

    // Swash underline
    const swashStartX = rightX - estWidth + Math.max(24, estWidth * (1 - swashWidth) * 0.65);
    const swashEndX = rightX - 6;
    const midX = (swashStartX + swashEndX) / 2;
    const baseY = sigBottomY - 6;

    ctx.beginPath();
    ctx.moveTo(swashStartX, baseY + 2);
    ctx.quadraticCurveTo(midX, baseY - loopHeight * 0.35, swashEndX, baseY + tailSlope * 0.7);
    ctx.strokeStyle = style.color;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.65;
    ctx.stroke();
    ctx.restore();
  }

  // Signature crimson line
  ctx.fillStyle = '#8e1b22';
  ctx.fillRect(rightX - 268, lineY, 268, 2);

  // Signer Name below line
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#141518';
  ctx.font = '700 14.5px Inter, sans-serif';
  ctx.fillText(signerName, rightX, nameY);

  return canvas;
}

// ---------- Bind Events & Boot ----------

function syncSignerRoleCheckboxes() {
  const current = state.signerTitle || 'Заместитель Главного врача';
  els.signerRoleGroup.querySelectorAll('.signer-role-cb').forEach((cb) => {
    cb.checked = cb.value === current;
  });
}

function syncInputsFromState() {
  els.orderNumber.value = state.orderNumber;
  els.orderDate.value = state.orderDate;
  els.signerName.value = state.signerName;
  syncSignerRoleCheckboxes();
  els.useInitials.checked = Boolean(state.useInitials);
  syncSignatureTabs();
  updateUploadUI();
}

function openEditorView() {
  els.mainMenuScreen.classList.remove('is-active');
  els.appShell.classList.remove('is-hidden');
  requestAnimationFrame(() => {
    updatePreviewScale();
    setTimeout(updatePreviewScale, 250);
  });
}

function openMainMenuView() {
  els.appShell.classList.add('is-hidden');
  // Reset menu animation cleanly so it replays smoothly on return
  els.mainMenuScreen.classList.remove('is-active');
  void els.mainMenuScreen.offsetWidth;
  els.mainMenuScreen.classList.add('is-active');
}

function bindEvents() {
  els.enterEditorBtn.addEventListener('click', openEditorView);
  els.backToMenuBtn.addEventListener('click', openMainMenuView);

  els.orderNumber.addEventListener('input', (e) => {
    state.orderNumber = e.target.value;
    savePersistedState();
    renderPreview();
  });

  els.incOrderBtn.addEventListener('click', () => {
    const parsed = parseInt(state.orderNumber, 10);
    state.orderNumber = String(Number.isNaN(parsed) ? 1 : parsed + 1);
    els.orderNumber.value = state.orderNumber;
    savePersistedState();
    renderPreview();
  });

  els.orderDate.addEventListener('change', (e) => {
    state.orderDate = e.target.value;
    savePersistedState();
    renderPreview();
  });

  els.todayBtn.addEventListener('click', () => {
    state.orderDate = getTodayISO();
    els.orderDate.value = state.orderDate;
    savePersistedState();
    renderPreview();
  });

  els.addItemBtn.addEventListener('click', () => {
    const nextAction = state.items.length === 1 && state.items[0].action === 'appoint' ? 'dismiss' : 'appoint';
    state.items.push(createItem({ action: nextAction }));
    savePersistedState();
    renderItemsEditor();
    renderPreview();
    updatePreviewScale();
  });

  els.signerName.addEventListener('input', (e) => {
    state.signerName = e.target.value;
    savePersistedState();
    renderPreview();
  });

  bindSingleCheckboxGroup(
    els.signerRoleGroup.querySelectorAll('.signer-role-cb'),
    (val) => {
      state.signerTitle = val;
    },
    false
  );

  els.useInitials.addEventListener('change', (e) => {
    state.useInitials = e.target.checked;
    savePersistedState();
    renderPreview();
  });

  els.regenSigBtn.addEventListener('click', () => {
    state.signatureStyleIndex = (state.signatureStyleIndex + 1) % SIGNATURE_STYLES.length;
    state.signatureSeed = Math.floor(Math.random() * 1000000);
    savePersistedState();
    renderPreview();
    const styleName = SIGNATURE_STYLES[state.signatureStyleIndex].name;
    showToast(`Почерк обновлён и запомнен: ${styleName}`);
  });

  els.resetAllBtn.addEventListener('click', () => {
    state = {
      ...DEFAULT_PROFILE,
      orderDate: getTodayISO(),
      signatureSeed: Math.floor(Math.random() * 1000000),
      items: [createItem()],
      zoomMode: state.zoomMode,
    };
    const ctx = els.drawCanvas.getContext('2d');
    ctx.clearRect(0, 0, els.drawCanvas.width, els.drawCanvas.height);
    savePersistedState();
    syncInputsFromState();
    renderItemsEditor();
    renderPreview();
    updatePreviewScale();
    showToast('Вся форма сброшена');
  });

  // Signature Tabs
  document.querySelectorAll('.sig-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.signatureMode = tab.dataset.mode;
      syncSignatureTabs();
      savePersistedState();
      renderPreview();
    });
  });

  // Upload signature
  els.sigUploadInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const { rawResized, cleanPng } = await processUploadedImage(ev.target.result);
      state.uploadedSignatureRaw = rawResized;
      state.uploadedSignatureClean = cleanPng;
      state.signatureMode = 'upload';
      syncSignatureTabs();
      updateUploadUI();
      savePersistedState();
      renderPreview();
      showToast('Своя подпись загружена и сохранена');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  });

  els.removeWhiteBg.addEventListener('change', (e) => {
    state.removeWhiteBg = e.target.checked;
    savePersistedState();
    renderPreview();
  });

  els.uploadScale.addEventListener('input', (e) => {
    state.uploadScale = parseInt(e.target.value, 10) || 100;
    els.uploadScaleVal.textContent = `${state.uploadScale}%`;
    savePersistedState();
    renderPreview();
  });

  els.clearUploadBtn.addEventListener('click', () => {
    state.uploadedSignatureRaw = '';
    state.uploadedSignatureClean = '';
    state.signatureMode = 'auto';
    syncSignatureTabs();
    updateUploadUI();
    savePersistedState();
    renderPreview();
  });

  // Zoom controls
  document.querySelectorAll('.zoom-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.zoom-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.zoomMode = btn.dataset.zoom;
      updatePreviewScale();
    });
  });

  window.addEventListener('resize', updatePreviewScale);

  // Export PNG
  els.downloadPngBtn.addEventListener('click', async () => {
    try {
      els.downloadPngBtn.disabled = true;
      const canvas = await renderDocumentToCanvas();
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      const safeNum = ((state.orderNumber || '0').trim() || '0').replace(/[^\wа-яА-ЯёЁ-]+/g, '_');
      a.download = `Приказ_${safeNum}_EMS.png`;
      a.href = url;
      a.click();
      showToast('PNG документ скачан');
    } catch (err) {
      console.error(err);
      showToast('Ошибка при экспорте PNG');
    } finally {
      els.downloadPngBtn.disabled = false;
    }
  });

  // Copy PNG to Clipboard
  els.copyPngBtn.addEventListener('click', async () => {
    try {
      els.copyPngBtn.disabled = true;
      const canvas = await renderDocumentToCanvas();
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast('Картинка скопирована — можно вставить в Discord (Ctrl+V)');
      } else {
        showToast('Копирование картинок не поддерживается браузером, используйте «Скачать PNG»');
      }
    } catch (err) {
      console.error(err);
      showToast('Не удалось скопировать в буфер (используйте «Скачать PNG»)');
    } finally {
      els.copyPngBtn.disabled = false;
    }
  });

  // Print / PDF (clear inline scale before printing so A4 fills 100% page)
  const resetForPrint = () => {
    els.emsSheet.style.position = 'relative';
    els.emsSheet.style.top = '0';
    els.emsSheet.style.left = '0';
    els.emsSheet.style.transform = 'none';
    els.sheetWrapper.style.width = '210mm';
    els.sheetWrapper.style.height = '297mm';
  };
  window.addEventListener('beforeprint', resetForPrint);
  window.addEventListener('afterprint', updatePreviewScale);

  els.printBtn.addEventListener('click', () => {
    resetForPrint();
    window.print();
    setTimeout(updatePreviewScale, 250);
  });
}

// ---------- Init ----------

loadPersistedState();
syncInputsFromState();
renderItemsEditor();
setupDrawPad();
bindEvents();
renderPreview();
updatePreviewScale();

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    renderPreview();
    updatePreviewScale();
  });
}
