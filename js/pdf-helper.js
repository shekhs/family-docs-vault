// Shared Same-Origin PDF Renderer & Password Handler
window.VaultPdf = (() => {
  function configureWorker() {
    if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "js/pdf.worker.min.js";
    }
  }

  async function openPdfDocument(uint8Array, password) {
    configureWorker();
    if (!window.pdfjsLib) throw new Error("PDF.js not loaded");
    const opts = { data: uint8Array };
    if (password) opts.password = password;
    return await window.pdfjsLib.getDocument(opts).promise;
  }

  async function renderPageToCanvas(pdf, pageNum, scale = 1.1) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    return canvas;
  }

  async function renderFirstPageBlobFromFile(file, scale = 1.1) {
    const buf = await file.arrayBuffer();
    const pdf = await openPdfDocument(new Uint8Array(buf));
    const canvas = await renderPageToCanvas(pdf, 1, scale);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.84));
    return { dataUrl, blob, pdf };
  }

  async function renderFirstPageFromSupabase(sb, bucket, storagePath, password) {
    const { data, error } = await sb.storage.from(bucket).download(storagePath);
    if (error || !data) throw error || new Error("PDF download failed");
    const buf = await data.arrayBuffer();
    const pdf = await openPdfDocument(new Uint8Array(buf), password);
    const canvas = await renderPageToCanvas(pdf, 1, 1.0);
    return {
      dataUrl: canvas.toDataURL("image/jpeg", 0.84),
      pdf,
      bytes: new Uint8Array(buf),
    };
  }

  return {
    configureWorker,
    openPdfDocument,
    renderPageToCanvas,
    renderFirstPageBlobFromFile,
    renderFirstPageFromSupabase,
  };
})();
