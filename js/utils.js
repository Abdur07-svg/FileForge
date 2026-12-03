const Utils = (() => {

  const activeObjectUrls = new Set();

  function trackUrl(url) {
    if (url && typeof url === 'string' && url.startsWith('blob:')) {
      activeObjectUrls.add(url);
    }
    return url;
  }

  function revokeUrl(url) {
    if (url && activeObjectUrls.has(url)) {
      try {
        URL.revokeObjectURL(url);
      } catch (e) {}
      activeObjectUrls.delete(url);
    }
  }

  function resetAllUrls() {
    activeObjectUrls.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch (e) {}
    });
    activeObjectUrls.clear();
  }

  let activeProcessesCount = 0;

  window.addEventListener('beforeunload', (e) => {
    if (activeProcessesCount > 0) {
      e.preventDefault();
      e.returnValue = 'You have files being processed. Are you sure you want to leave?';
      return e.returnValue;
    }
  });

  function setProcessing(isProcessing) {
    if (isProcessing) {
      activeProcessesCount++;
    } else {
      activeProcessesCount = Math.max(0, activeProcessesCount - 1);
    }
  }

  function formatBytes(bytes, decimals = 1) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  function calculateReduction(originalSize, newSize) {
    if (!originalSize || originalSize <= 0) return 0;
    const diff = originalSize - newSize;
    const pct = Math.round((diff / originalSize) * 100);
    return pct;
  }

  function showToast(message, type = 'info', duration = 3500) {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast-message toast-${type}`;

    let iconSvg = '';
    if (type === 'success') {
      iconSvg = '<svg class="toast-icon" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"/></svg>';
    } else if (type === 'error') {
      iconSvg = '<svg class="toast-icon" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd"/></svg>';
    } else if (type === 'warning') {
      iconSvg = '<svg class="toast-icon" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd"/></svg>';
    } else {
      iconSvg = '<svg class="toast-icon" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd"/></svg>';
    }

    toast.innerHTML = `
      ${iconSvg}
      <span class="toast-text">${escapeHtml(message)}</span>
      <button class="toast-close" aria-label="Close notification">&times;</button>
    `;

    toast.querySelector('.toast-close').addEventListener('click', () => {
      toast.classList.add('toast-dismissing');
      setTimeout(() => toast.remove(), 250);
    });

    container.appendChild(toast);

    setTimeout(() => {
      if (toast.parentElement) {
        toast.classList.add('toast-dismissing');
        setTimeout(() => toast.remove(), 250);
      }
    }, duration);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  const FileForgeDownloadManager = (() => {
    let activeBlob = null;
    let activeFilename = 'fileforge-output';
    let activeMimeType = 'application/octet-stream';
    let initialized = false;

    function initModal() {
      if (initialized) return;
      initialized = true;

      const modal = document.getElementById('save-file-modal');
      if (!modal) return;

      const closeBtn = document.getElementById('save-modal-close-btn');
      const completeCloseBtn = document.getElementById('save-modal-complete-close-btn');
      const cancelBtn = document.getElementById('save-modal-cancel-btn');
      const doneBtn = document.getElementById('save-modal-done-btn');
      const saveAgainBtn = document.getElementById('save-modal-save-again-btn');
      const shareBtn = document.getElementById('save-modal-share-btn');
      const backdrop = modal.querySelector('.modal-backdrop');

      const closeModalFn = () => {
        modal.classList.add('hidden');
      };

      if (closeBtn) closeBtn.addEventListener('click', closeModalFn);
      if (completeCloseBtn) completeCloseBtn.addEventListener('click', closeModalFn);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModalFn);
      if (doneBtn) doneBtn.addEventListener('click', closeModalFn);
      if (backdrop) backdrop.addEventListener('click', closeModalFn);

      if (saveAgainBtn) {
        saveAgainBtn.addEventListener('click', () => {
          if (activeBlob) {
            triggerBrowserDownload(activeBlob, activeFilename);
            showToast('Downloading again...', 'info');
          }
        });
      }

      if (shareBtn) {
        shareBtn.addEventListener('click', async () => {
          if (!activeBlob) return;
          try {
            if (navigator.canShare) {
              const file = new File([activeBlob], activeFilename, { type: activeBlob.type || activeMimeType });
              if (navigator.canShare({ files: [file] })) {
                await navigator.share({
                  title: activeFilename,
                  text: `Processed with FileForge: ${activeFilename}`,
                  files: [file]
                });
                showToast('Shared successfully!', 'success');
              }
            }
          } catch (err) {
            if (err.name !== 'AbortError') {
              showToast('Sharing not supported or cancelled', 'info');
            }
          }
        });
      }
    }

    function triggerBrowserDownload(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        if (a.parentElement) a.parentElement.removeChild(a);
        URL.revokeObjectURL(url);
      }, 2000);
    }

    function showDownloadComplete(blob, filename, mimeType) {
      const modal = document.getElementById('save-file-modal');
      if (!modal) return;

      const stepForm = document.getElementById('save-modal-step-form');
      const stepSaving = document.getElementById('save-modal-step-saving');
      const stepComplete = document.getElementById('save-modal-step-complete');
      const compFilename = document.getElementById('save-modal-complete-filename');
      const compMeta = document.getElementById('save-modal-complete-meta');
      const compLocation = document.getElementById('save-modal-complete-location');
      const shareBtn = document.getElementById('save-modal-share-btn');

      if (stepForm) stepForm.classList.add('hidden');
      if (stepSaving) stepSaving.classList.add('hidden');
      if (stepComplete) stepComplete.classList.remove('hidden');

      if (compFilename) compFilename.textContent = filename;
      if (compMeta && blob) compMeta.textContent = `${formatBytes(blob.size)} • ${mimeType || blob.type || 'File'}`;
      if (compLocation) {
        compLocation.textContent = 'Your file has been downloaded successfully.';
      }

      if (shareBtn) {
        shareBtn.classList.toggle('hidden', typeof navigator.canShare !== 'function');
      }

      modal.classList.remove('hidden');
    }

    function openSaveDialog({ blob, filename, mimeType = 'application/octet-stream' }) {
      if (!blob) {
        showToast('No file data available to download', 'warning');
        return;
      }

      initModal();
      activeBlob = blob;
      activeFilename = sanitizeFilename(filename || 'fileforge-download', 'download');
      activeMimeType = mimeType || blob.type || 'application/octet-stream';

      triggerBrowserDownload(activeBlob, activeFilename);
      showDownloadComplete(activeBlob, activeFilename, activeMimeType);
    }

    return {
      save: openSaveDialog,
      directDownload: triggerBrowserDownload
    };
  })();

  window.FileForgeDownloadManager = FileForgeDownloadManager;

  function downloadBlob(blob, filename, mimeType = null) {
    FileForgeDownloadManager.save({
      blob: blob,
      filename: filename,
      mimeType: mimeType || (blob ? blob.type : 'application/octet-stream')
    });
  }

  async function downloadAsZip(files, zipFilename = 'fileforge-archive.zip', onProgress = null) {
    if (!window.JSZip) {
      showToast('JSZip library is not loaded', 'error');
      return;
    }

    try {
      const zip = new JSZip();
      for (let i = 0; i < files.length; i++) {
        const item = files[i];
        zip.file(item.name, item.blob);
      }

      if (onProgress) onProgress(30, 'Compressing archive...');

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 }
      }, (metadata) => {
        if (onProgress) {
          onProgress(Math.round(metadata.percent), `Packaging ZIP: ${Math.round(metadata.percent)}%`);
        }
      });

      downloadBlob(zipBlob, zipFilename);
      showToast(`ZIP package downloaded successfully!`, 'success');
    } catch (err) {
      console.error('ZIP generation error:', err);
      showToast('Failed to create ZIP package: ' + err.message, 'error');
    }
  }

  function readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read file: ' + reader.error));
      reader.readAsArrayBuffer(file);
    });
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read file: ' + reader.error));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode image'));
      img.src = src;
    });
  }

  function canvasToBlob(canvas, mimeType = 'image/jpeg', quality = 0.85) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        resolve(blob);
      }, mimeType, quality);
    });
  }

  function setupDropZone(zoneElement, onFilesSelected, acceptMimes = []) {
    if (!zoneElement) return;

    ['dragenter', 'dragover'].forEach(eventName => {
      zoneElement.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        zoneElement.classList.add('drag-active');
      }, false);
    });

    zoneElement.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!e.relatedTarget || !zoneElement.contains(e.relatedTarget)) {
        zoneElement.classList.remove('drag-active');
      }
    }, false);

    zoneElement.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      zoneElement.classList.remove('drag-active');
      const dt = e.dataTransfer;
      const files = Array.from(dt.files || []);
      if (files.length === 0) return;

      const filtered = acceptMimes.length > 0
        ? files.filter(f => acceptMimes.some(mime => f.type.includes(mime) || f.name.toLowerCase().endsWith(mime)))
        : files;

      if (filtered.length === 0) {
        showToast(`Please upload supported file types (${acceptMimes.join(', ')})`, 'warning');
        return;
      }

      onFilesSelected(filtered);
    });
  }

  function getBaseName(filename) {
    return filename.substring(0, filename.lastIndexOf('.')) || filename;
  }

  function getExtension(filename) {
    return (filename.split('.').pop() || '').toLowerCase();
  }

  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result || '');
      reader.onerror = () => reject(new Error('Failed to read file as text: ' + (reader.error ? reader.error.message : 'Unknown error')));
      reader.readAsText(file);
    });
  }

  function sanitizeFilename(filename, fallbackName = 'downloaded_file') {
    if (!filename || typeof filename !== 'string') return fallbackName;

    let safe = filename.normalize('NFC');

    safe = safe.replace(/^.*[\\\/]/, '');

    safe = safe.replace(/[\x00-\x1f\x7f]/g, '');

    safe = safe.replace(/[<>:"/\\|?*]/g, '_');

    safe = safe.trim().replace(/^\.+/, '').replace(/\.+$/, '');

    const baseNameWithoutExt = getBaseName(safe);
    const reservedNames = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
    if (reservedNames.test(baseNameWithoutExt)) {
      safe = `safe_${safe}`;
    }

    if (safe.length > 200) {
      const ext = getExtension(safe);
      const extPart = ext ? `.${ext}` : '';
      safe = safe.substring(0, 195 - extPart.length) + extPart;
    }

    return safe || fallbackName;
  }

  function isPasswordError(err) {
    if (!err) return false;
    if (err.name === 'PasswordException' || err.code === 'PASSWORD_REQUIRED') return true;
    const msg = (err.message || '').toLowerCase();
    return msg.includes('password') || msg.includes('encrypted');
  }

  function promptPdfPassword(filename, errorMessage = '') {
    return new Promise((resolve) => {
      const modal = document.getElementById('ff-pdf-password-modal');
      const nameEl = document.getElementById('ff-pdf-pwd-filename');
      const inputEl = document.getElementById('ff-pdf-pwd-input');
      const toggleBtn = document.getElementById('ff-pdf-pwd-toggle');
      const errEl = document.getElementById('ff-pdf-pwd-error');
      const submitBtn = document.getElementById('ff-pdf-pwd-submit');
      const cancelBtn = document.getElementById('ff-pdf-pwd-cancel');
      const closeBtn = document.getElementById('ff-pdf-pwd-close');
      const backdrop = modal ? modal.querySelector('.modal-backdrop') : null;

      if (!modal || !inputEl || !submitBtn) {
        resolve(null);
        return;
      }

      if (nameEl) nameEl.textContent = filename || 'document.pdf';
      inputEl.value = '';
      inputEl.type = 'password';
      if (toggleBtn) toggleBtn.textContent = 'Show';

      if (errEl) {
        if (errorMessage) {
          errEl.textContent = errorMessage;
          errEl.classList.remove('hidden');
          inputEl.classList.add('input-error');
        } else {
          errEl.textContent = '';
          errEl.classList.add('hidden');
          inputEl.classList.remove('input-error');
        }
      }

      let settled = false;

      const cleanup = () => {
        submitBtn.removeEventListener('click', onSubmit);
        if (cancelBtn) cancelBtn.removeEventListener('click', onCancel);
        if (closeBtn) closeBtn.removeEventListener('click', onCancel);
        if (backdrop) backdrop.removeEventListener('click', onCancel);
        if (toggleBtn) toggleBtn.removeEventListener('click', onToggle);
        inputEl.removeEventListener('keydown', onKeydown);
        window.removeEventListener('keydown', onEscape);
      };

      const closeModal = () => {
        modal.classList.add('hidden');
        document.body.style.overflow = '';
      };

      const onSubmit = (e) => {
        if (e) e.preventDefault();
        if (settled) return;
        const val = inputEl.value;
        if (!val) {
          if (errEl) {
            errEl.textContent = 'Please enter the PDF password.';
            errEl.classList.remove('hidden');
          }
          inputEl.classList.add('input-error');
          inputEl.focus();
          return;
        }
        settled = true;
        cleanup();
        closeModal();
        resolve(val);
      };

      const onCancel = (e) => {
        if (e) e.preventDefault();
        if (settled) return;
        settled = true;
        cleanup();
        closeModal();
        resolve(null);
      };

      const onToggle = () => {
        const isPwd = inputEl.type === 'password';
        inputEl.type = isPwd ? 'text' : 'password';
        if (toggleBtn) toggleBtn.textContent = isPwd ? 'Hide' : 'Show';
        inputEl.focus();
      };

      const onKeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onSubmit();
        }
      };

      const onEscape = (e) => {
        if (e.key === 'Escape') {
          onCancel();
        }
      };

      submitBtn.addEventListener('click', onSubmit);
      if (cancelBtn) cancelBtn.addEventListener('click', onCancel);
      if (closeBtn) closeBtn.addEventListener('click', onCancel);
      if (backdrop) backdrop.addEventListener('click', onCancel);
      if (toggleBtn) toggleBtn.addEventListener('click', onToggle);
      inputEl.addEventListener('keydown', onKeydown);
      window.addEventListener('keydown', onEscape);

      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => {
        if (typeof inputEl.focus === 'function') inputEl.focus();
      }, 40);
    });
  }

  async function rebuildUnlockedPdfBuffer(pdfDoc, onStatus = null) {
    if (!window.PDFLib || !pdfDoc) {
      throw new Error('PDF engine unavailable to unlock document.');
    }
    const unlockedDoc = await PDFLib.PDFDocument.create();
    const total = pdfDoc.numPages;

    for (let i = 1; i <= total; i++) {
      if (typeof onStatus === 'function') {
        onStatus(`Unlocking encrypted page ${i} of ${total}...`);
      }
      const page = await pdfDoc.getPage(i);
      const baseVp = page.getViewport({ scale: 1.0 });
      const maxDim = Math.max(baseVp.width, baseVp.height, 1);
      const renderScale = Math.min(2.0, 2600 / maxDim);
      const vp = page.getViewport({ scale: Math.max(1.0, renderScale) });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: vp }).promise;

      const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
      canvas.width = 0;
      canvas.height = 0;
      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      const embeddedImg = await unlockedDoc.embedJpg(jpgBytes);
      const outPage = unlockedDoc.addPage([baseVp.width, baseVp.height]);
      outPage.drawImage(embeddedImg, {
        x: 0,
        y: 0,
        width: baseVp.width,
        height: baseVp.height
      });
    }

    const savedBytes = await unlockedDoc.save();
    return savedBytes.buffer.slice(savedBytes.byteOffset, savedBytes.byteOffset + savedBytes.byteLength);
  }

  async function openPdfJsWithPrompt(buffer, filename) {
    if (!window.pdfjsLib) {
      throw new Error('PDF.js library is not loaded.');
    }

    const attemptOpen = (pwd) => window.pdfjsLib.getDocument({
      data: new Uint8Array(buffer.slice(0)),
      password: pwd || undefined,
      cMapUrl: './vendor/cmaps/',
      cMapPacked: true
    }).promise;

    try {
      const pdfDoc = await attemptOpen('');
      return { pdfDoc, password: '', requiredPassword: false };
    } catch (err) {
      if (!isPasswordError(err)) throw err;

      let errMsg = '';
      while (true) {
        const pwd = await promptPdfPassword(filename, errMsg);
        if (pwd === null) {
          const cancelErr = new Error('Password entry cancelled.');
          cancelErr.code = 'PASSWORD_CANCELLED';
          throw cancelErr;
        }
        try {
          const pdfDoc = await attemptOpen(pwd);
          return { pdfDoc, password: pwd, requiredPassword: true };
        } catch (retryErr) {
          if (isPasswordError(retryErr)) {
            errMsg = 'Incorrect password. Please try again.';
            continue;
          }
          throw retryErr;
        }
      }
    }
  }

  async function loadPdfWithPassword(source, options = {}) {
    const filename = (source && source.name) || options.filename || 'document.pdf';
    const needWritableBuffer = Boolean(options.needWritableBuffer);
    const needPdfJs = options.needPdfJs !== false;
    const onStatus = typeof options.onStatus === 'function' ? options.onStatus : null;

    const buffer = (source && typeof source.byteLength === 'number' && !source.name)
      ? source
      : await readFileAsArrayBuffer(source);

    if (!needWritableBuffer) {
      const { pdfDoc, password, requiredPassword } = await openPdfJsWithPrompt(buffer, filename);
      return { pdfDoc, buffer, password, wasEncrypted: requiredPassword };
    }

    if (window.PDFLib) {
      try {
        const pdfLibDoc = await PDFLib.PDFDocument.load(buffer);
        const pdfDoc = needPdfJs && window.pdfjsLib
          ? (await openPdfJsWithPrompt(buffer, filename)).pdfDoc
          : null;
        return { pdfDoc, pdfLibDoc, buffer, password: '', wasEncrypted: false };
      } catch (loadErr) {
        if (!isPasswordError(loadErr)) {
          throw loadErr;
        }
      }
    }

    const { pdfDoc, password, requiredPassword } = await openPdfJsWithPrompt(buffer, filename);
    if (onStatus) onStatus('Unlocking encrypted PDF...');
    const unlockedBuffer = await rebuildUnlockedPdfBuffer(pdfDoc, onStatus);
    const pdfLibDoc = window.PDFLib ? await PDFLib.PDFDocument.load(unlockedBuffer) : null;
    const unlockedPdfDoc = needPdfJs && window.pdfjsLib
      ? await window.pdfjsLib.getDocument({
          data: new Uint8Array(unlockedBuffer.slice(0)),
          cMapUrl: './vendor/cmaps/',
          cMapPacked: true
        }).promise
      : null;

    return {
      pdfDoc: unlockedPdfDoc || pdfDoc,
      pdfLibDoc,
      buffer: unlockedBuffer,
      password,
      wasEncrypted: true,
      requiredPassword
    };
  }

  return {
    formatBytes,
    calculateReduction,
    showToast,
    escapeHtml,
    downloadBlob,
    downloadAsZip,
    downloadManager: FileForgeDownloadManager,
    readFileAsArrayBuffer,
    readFileAsDataURL,
    readFileAsText,
    sanitizeFilename,
    loadImage,
    canvasToBlob,
    setupDropZone,
    getBaseName,
    getExtension,
    setProcessing,
    trackUrl,
    revokeUrl,
    resetAllUrls,
    promptPdfPassword,
    loadPdfWithPassword,
    rebuildUnlockedPdfBuffer
  };
})();

window.Utils = Utils;
