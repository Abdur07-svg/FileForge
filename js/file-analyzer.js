const FileAnalyzer = (() => {
  let currentFile = null;
  let dom = {};

  function init() {
    dom = {
      container: document.getElementById('tool-file-analyzer'),
      dropzone: document.getElementById('fanz-dropzone'),
      fileInput: document.getElementById('fanz-file-input'),
      browseBtn: document.getElementById('fanz-browse-btn'),
      workspace: document.getElementById('fanz-workspace'),
      emptyState: document.getElementById('fanz-empty-state'),

      fileNameText: document.getElementById('fanz-file-name'),
      sizeFormattedText: document.getElementById('fanz-size-formatted'),
      sizeBytesText: document.getElementById('fanz-size-bytes'),
      sizeKbText: document.getElementById('fanz-size-kb'),
      sizeMbText: document.getElementById('fanz-size-mb'),
      mimeTypeText: document.getElementById('fanz-mime-type'),
      extText: document.getElementById('fanz-ext'),
      lastModifiedText: document.getElementById('fanz-last-modified'),
      sha256Text: document.getElementById('fanz-sha256'),
      copyHashBtn: document.getElementById('fanz-copy-hash-btn'),

      resetBtn: document.getElementById('fanz-reset-btn')
    };

    if (!dom.container) return;

    bindEvents();
  }

  function bindEvents() {
    Utils.setupDropZone(dom.dropzone, handleFiles);
    dom.browseBtn.addEventListener('click', () => dom.fileInput.click());
    dom.fileInput.addEventListener('change', (e) => {
      handleFiles(Array.from(e.target.files));
      dom.fileInput.value = '';
    });

    if (dom.copyHashBtn) {
      dom.copyHashBtn.addEventListener('click', () => {
        const hashVal = dom.sha256Text ? (dom.sha256Text.value || dom.sha256Text.textContent || '').trim() : '';
        if (!hashVal || hashVal === '-') return;
        copyHashText(hashVal, 'SHA-256 checksum copied!');
      });
    }

    if (dom.resetBtn) dom.resetBtn.addEventListener('click', resetTool);
  }

  async function handleFiles(files) {
    if (!files || files.length === 0) return;
    const file = files[0];
    currentFile = file;

    Utils.setProcessing(true);

    try {
      const ext = Utils.getExtension(file.name) || 'None';
      const bytes = file.size;
      const kb = (bytes / 1024).toFixed(2);
      const mb = (bytes / (1024 * 1024)).toFixed(3);
      const dateStr = file.lastModified ? new Date(file.lastModified).toLocaleString() : 'Unknown';

      let sha256 = 'Calculating...';
      if (window.crypto && window.crypto.subtle) {
        const arrayBuffer = await Utils.readFileAsArrayBuffer(file);
        const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        sha256 = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      } else {
        sha256 = 'Web Crypto API unavailable in this browser';
      }

      dom.emptyState.classList.add('hidden');
      dom.workspace.classList.remove('hidden');

      setFieldValue(dom.fileNameText, file.name);
      if (dom.sizeFormattedText) dom.sizeFormattedText.textContent = Utils.formatBytes(bytes);
      if (dom.sizeBytesText) dom.sizeBytesText.textContent = `${bytes.toLocaleString()} bytes`;
      if (dom.sizeKbText) dom.sizeKbText.textContent = `${kb} KB`;
      if (dom.sizeMbText) dom.sizeMbText.textContent = `${mb} MB`;
      if (dom.mimeTypeText) dom.mimeTypeText.textContent = file.type || 'application/octet-stream (Generic Binary)';
      if (dom.extText) dom.extText.textContent = `.${ext.toUpperCase()}`;
      setFieldValue(dom.lastModifiedText, dateStr);
      setFieldValue(dom.sha256Text, sha256);

      Utils.showToast(`Analyzed "${file.name}"`, 'success');
    } catch (err) {
      console.error(err);
      Utils.showToast('Analysis error: ' + err.message, 'error');
    } finally {
      Utils.setProcessing(false);
    }
  }

  function setFieldValue(el, value) {
    if (!el) return;
    const str = value == null ? '' : String(value);
    if ('value' in el) {
      el.value = str;
    } else {
      el.textContent = str;
    }
  }

  function copyHashText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        Utils.showToast(successMsg, 'success');
      }).catch(() => {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      Utils.showToast(successMsg, 'success');
    } catch (_) {
      Utils.showToast('Unable to copy checksum.', 'warning');
    }
  }

  function resetTool() {
    currentFile = null;
    setFieldValue(dom.fileNameText, '');
    setFieldValue(dom.lastModifiedText, '');
    setFieldValue(dom.sha256Text, '');
    if (dom.sizeFormattedText) dom.sizeFormattedText.textContent = '-';
    if (dom.sizeBytesText) dom.sizeBytesText.textContent = '-';
    if (dom.sizeKbText) dom.sizeKbText.textContent = '-';
    if (dom.sizeMbText) dom.sizeMbText.textContent = '-';
    if (dom.mimeTypeText) dom.mimeTypeText.textContent = '-';
    if (dom.extText) dom.extText.textContent = '-';
    if (dom.emptyState) dom.emptyState.classList.remove('hidden');
    if (dom.workspace) dom.workspace.classList.add('hidden');
  }

  return {
    init,
    handleFiles,
    reset: resetTool
  };
})();

window.FileAnalyzer = FileAnalyzer;
