(() => {
  const EMAIL_KEY = "family_vault_email_v1";

  const loginView = document.getElementById("loginView");
  const vaultApp = document.getElementById("vaultApp");
  const loginForm = document.getElementById("loginForm");
  const emailInput = document.getElementById("emailInput");
  const passwordInput = document.getElementById("passwordInput");
  const togglePwBtn = document.getElementById("togglePwBtn");
  const loginError = document.getElementById("loginError");
  const loginBtn = document.getElementById("loginBtn");

  const userBadge = document.getElementById("userBadge");
  const logoutBtn = document.getElementById("logoutBtn");
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const memberTabs = document.getElementById("memberTabs");
  const loadingState = document.getElementById("loadingState");
  const membersContainer = document.getElementById("membersContainer");

  // Preview Modal
  const previewModal = document.getElementById("previewModal");
  const previewBackdrop = document.getElementById("previewBackdrop");
  const pvCloseBtn = document.getElementById("pvCloseBtn");
  const pvTypeBadge = document.getElementById("pvTypeBadge");
  const pvTitle = document.getElementById("pvTitle");
  const pvMember = document.getElementById("pvMember");
  const pvMedia = document.getElementById("pvMedia");
  const pvNumberRow = document.getElementById("pvNumberRow");
  const pvNumberVal = document.getElementById("pvNumberVal");
  const pvCopyNumberBtn = document.getElementById("pvCopyNumberBtn");
  const pvTextWrap = document.getElementById("pvTextWrap");
  const pvTextVal = document.getElementById("pvTextVal");
  const pvCopyTextBtn = document.getElementById("pvCopyTextBtn");
  const pvNotes = document.getElementById("pvNotes");
  const pvDownloadBtn = document.getElementById("pvDownloadBtn");
  const pvShareBtn = document.getElementById("pvShareBtn");

  const toastEl = document.getElementById("toast");

  const sb = window.VaultBackend.getClient();
  const bucket = window.VaultBackend.bucket;

  let members = [];
  let documents = [];
  let signedUrlCache = new Map();
  let pdfThumbCache = new Map();
  let selectedMemberId = "all";
  let searchQuery = "";
  let activePreviewDoc = null;
  let toastTimer = null;

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2600);
  }

  async function copyToClipboard(text, btnEl, labelAfter = "Copied ✓") {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    if (btnEl) {
      const prev = btnEl.textContent;
      btnEl.textContent = labelAfter;
      btnEl.classList.add("copied");
      setTimeout(() => {
        btnEl.textContent = prev;
        btnEl.classList.remove("copied");
      }, 1600);
    }
    showToast("Copied to clipboard!");
  }

  // -------------------- Auth --------------------
  async function boot() {
    if (!sb) {
      loginView.classList.remove("hidden");
      loginError.textContent = "Supabase config missing.";
      loginError.classList.remove("hidden");
      return;
    }

    const savedEmail = localStorage.getItem(EMAIL_KEY);
    if (savedEmail) emailInput.value = savedEmail;

    const { data } = await sb.auth.getSession();
    if (data && data.session) {
      enterVault(data.session.user);
    } else {
      loginView.classList.remove("hidden");
      vaultApp.classList.add("hidden");
    }
  }

  togglePwBtn.addEventListener("click", () => {
    const hidden = passwordInput.type === "password";
    passwordInput.type = hidden ? "text" : "password";
    togglePwBtn.textContent = hidden ? "Hide" : "Show";
  });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.classList.add("hidden");
    loginBtn.disabled = true;
    loginBtn.textContent = "Unlocking...";

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    localStorage.setItem(EMAIL_KEY, email);

    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    loginBtn.disabled = false;
    loginBtn.textContent = "Unlock Vault";

    if (error) {
      loginError.textContent = error.message || "Incorrect email or password.";
      loginError.classList.remove("hidden");
      return;
    }

    passwordInput.value = "";
    enterVault(data.user);
  });

  logoutBtn.addEventListener("click", async () => {
    await sb.auth.signOut();
    signedUrlCache.clear();
    vaultApp.classList.add("hidden");
    loginView.classList.remove("hidden");
  });

  async function enterVault(user) {
    loginView.classList.add("hidden");
    vaultApp.classList.remove("hidden");
    userBadge.textContent = user?.email || "Family Member";
    await loadVaultData();
  }

  // -------------------- Load Data & Signed URLs --------------------
  async function loadVaultData() {
    loadingState.classList.remove("hidden");
    membersContainer.innerHTML = "";

    const [memRes, docRes] = await Promise.all([
      sb.from("family_members").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true }),
      sb.from("documents").select("*").order("sort_order", { ascending: true }).order("id", { ascending: false }),
    ]);

    loadingState.classList.add("hidden");

    if (memRes.error || docRes.error) {
      membersContainer.innerHTML = `<div class="state-card">Could not load documents. Please refresh.</div>`;
      return;
    }

    members = memRes.data || [];
    documents = docRes.data || [];

    // Batch generate signed URLs for thumbnails and files (valid 15 mins)
    const paths = [];
    documents.forEach((d) => {
      if (d.thumb_path) paths.push(d.thumb_path);
      if (d.storage_path) paths.push(d.storage_path);
    });
    const uniquePaths = Array.from(new Set(paths));
    if (uniquePaths.length > 0) {
      const { data: signedList } = await sb.storage.from(bucket).createSignedUrls(uniquePaths, 900);
      (signedList || []).forEach((item) => {
        if (item.path && item.signedUrl) {
          signedUrlCache.set(item.path, item.signedUrl);
        }
      });
    }

    renderMemberTabs();
    renderVaultSections();
  }

  function getDocMatchesSearch(doc, memberName) {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return [doc.title, doc.doc_type, doc.doc_number, doc.extracted_text, doc.notes, memberName]
      .filter(Boolean)
      .some((val) => val.toLowerCase().includes(q));
  }

  function renderMemberTabs() {
    memberTabs.innerHTML = "";

    const totalCount = documents.length;
    const allTab = document.createElement("button");
    allTab.type = "button";
    allTab.className = "member-tab" + (selectedMemberId === "all" ? " active" : "");
    allTab.innerHTML = `<span>All Family</span> <span class="tab-count">(${totalCount})</span>`;
    allTab.addEventListener("click", () => {
      selectedMemberId = "all";
      renderMemberTabs();
      renderVaultSections();
    });
    memberTabs.appendChild(allTab);

    members.forEach((m) => {
      const count = documents.filter((d) => d.member_id === m.id).length;
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "member-tab" + (selectedMemberId === m.id ? " active" : "");
      tab.innerHTML = `<span>${escapeHtml(m.avatar_emoji || "👤")} ${escapeHtml(m.name)}</span> <span class="tab-count">(${count})</span>`;
      tab.addEventListener("click", () => {
        selectedMemberId = m.id;
        renderMemberTabs();
        renderVaultSections();
      });
      memberTabs.appendChild(tab);
    });
  }

  function renderVaultSections() {
    membersContainer.innerHTML = "";
    const visibleMembers =
      selectedMemberId === "all" ? members : members.filter((m) => m.id === selectedMemberId);

    let totalRenderedDocs = 0;

    visibleMembers.forEach((member) => {
      const memberDocs = documents
        .filter((d) => d.member_id === member.id)
        .filter((d) => getDocMatchesSearch(d, member.name));

      if (searchQuery && memberDocs.length === 0) return;

      totalRenderedDocs += memberDocs.length;

      const sec = document.createElement("section");
      sec.className = "member-section";
      sec.innerHTML = `
        <div class="member-section-head">
          <div class="member-title-wrap">
            <div class="member-avatar">${escapeHtml(member.avatar_emoji || "👤")}</div>
            <div>
              <h2 class="member-name">${escapeHtml(member.name)}</h2>
              <div class="member-doc-count">${memberDocs.length} ${memberDocs.length === 1 ? "document" : "documents"}</div>
            </div>
          </div>
          <a href="admin.html?member=${member.id}" class="member-add-link">+ Add</a>
        </div>
      `;

      if (memberDocs.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-member-box";
        empty.innerHTML = `No documents saved for <strong>${escapeHtml(member.name)}</strong> yet. <a href="admin.html?member=${member.id}" style="color:#0f4c3a;font-weight:700;">Add one now &rarr;</a>`;
        sec.appendChild(empty);
      } else {
        const grid = document.createElement("div");
        grid.className = "docs-grid";
        memberDocs.forEach((doc) => {
          grid.appendChild(buildDocCard(doc, member));
        });
        sec.appendChild(grid);
      }

      membersContainer.appendChild(sec);
    });

    if (searchQuery && totalRenderedDocs === 0) {
      membersContainer.innerHTML = `<div class="state-card">No documents matched "<strong>${escapeHtml(searchQuery)}</strong>".</div>`;
    }
  }

  function buildDocCard(doc, member) {
    const card = document.createElement("article");
    card.className = "doc-card";

    const isPdf = (doc.mime_type || "").includes("pdf") || (doc.file_name || "").toLowerCase().endsWith(".pdf");
    const thumbUrl = signedUrlCache.get(doc.thumb_path || doc.storage_path) || "";

    card.innerHTML = `
      <div class="doc-card-top">
        <div>
          <span class="badge-doc">${escapeHtml(doc.doc_type || "Document")}</span>
          <h3 class="doc-title">${escapeHtml(doc.title)}</h3>
        </div>
      </div>

      <button type="button" class="doc-thumb-btn" aria-label="Open ${escapeHtml(doc.title)}">
        ${
          thumbUrl && (!isPdf || doc.thumb_path)
            ? `<img src="${thumbUrl}" alt="${escapeHtml(doc.title)}" loading="lazy" />`
            : isPdf
              ? `<div class="doc-pdf-badge">
                   <span style="font-size:32px;">📄</span>
                   <span>Loading PDF preview...</span>
                 </div>`
              : `<div class="doc-pdf-badge"><span>🖼️ Preview</span></div>`
        }
        <span class="doc-tap-pill">${isPdf ? "PDF • Tap to Enlarge" : "Tap to Enlarge"}</span>
      </button>

      ${
        doc.doc_number
          ? `<div class="copy-id-box">
               <div>
                 <span class="copy-label">ID / Number</span>
                 <div class="copy-value">${escapeHtml(doc.doc_number)}</div>
               </div>
               <button type="button" class="btn-copy card-copy-id">Copy ID</button>
             </div>`
          : ""
      }

      ${
        doc.extracted_text
          ? `<div class="doc-text-box">
               <div class="doc-text-head">
                 <span class="copy-label">Document Text</span>
                 <button type="button" class="btn-copy card-copy-text">Copy Text</button>
               </div>
               <p class="doc-text-preview">${escapeHtml(doc.extracted_text)}</p>
               ${
                 doc.extracted_text.length > 110
                   ? `<button type="button" class="toggle-text-btn">Show full text</button>`
                   : ""
               }
             </div>`
          : ""
      }

      ${doc.notes ? `<p class="doc-notes">Note: ${escapeHtml(doc.notes)}</p>` : ""}

      <div class="doc-actions-row">
        <button type="button" class="btn-outline card-download">Download</button>
        <button type="button" class="btn-primary card-share">Share</button>
      </div>
    `;

    card.querySelector(".doc-thumb-btn").addEventListener("click", () => openPreview(doc, member));

    if (isPdf && !doc.thumb_path) {
      renderPdfThumbInto(card.querySelector(".doc-thumb-btn"), doc);
    }

    const copyIdBtn = card.querySelector(".card-copy-id");
    if (copyIdBtn) {
      copyIdBtn.addEventListener("click", () => copyToClipboard(doc.doc_number, copyIdBtn));
    }

    const copyTextBtn = card.querySelector(".card-copy-text");
    if (copyTextBtn) {
      copyTextBtn.addEventListener("click", () => copyToClipboard(doc.extracted_text, copyTextBtn));
    }

    const toggleTextBtn = card.querySelector(".toggle-text-btn");
    if (toggleTextBtn) {
      const pre = card.querySelector(".doc-text-preview");
      toggleTextBtn.addEventListener("click", () => {
        const expanded = pre.classList.toggle("expanded");
        toggleTextBtn.textContent = expanded ? "Show less" : "Show full text";
      });
    }

    card.querySelector(".card-download").addEventListener("click", () => downloadDocument(doc));
    card.querySelector(".card-share").addEventListener("click", () => shareDocument(doc, member));

    return card;
  }

  // -------------------- Secure Download & Native Phone Share --------------------
  async function fetchDocumentBlob(doc) {
    const { data, error } = await sb.storage.from(bucket).download(doc.storage_path);
    if (error || !data) throw error || new Error("Download failed");
    return data;
  }

  async function downloadDocument(doc) {
    showToast("Downloading...");
    try {
      const blob = await fetchDocumentBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.file_name || `${doc.title.replace(/\s+/g, "_")}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast("Download started!");
    } catch (err) {
      showToast("Could not download file.");
    }
  }

  async function shareDocument(doc, member) {
    const shareTitle = `${member?.name || "Family"} — ${doc.title}`;
    const summaryText = [
      shareTitle,
      doc.doc_number ? `ID: ${doc.doc_number}` : "",
      doc.extracted_text ? `\n${doc.extracted_text}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    // Prefer native file share (works on iOS Safari & Android Chrome for WhatsApp/Messages/Mail)
    if (navigator.share) {
      try {
        showToast("Preparing file to share...");
        const blob = await fetchDocumentBlob(doc);
        const filename = doc.file_name || `${doc.title.replace(/\s+/g, "_")}.jpg`;
        const file = new File([blob], filename, { type: doc.mime_type || blob.type || "image/jpeg" });

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: shareTitle,
            text: doc.doc_number ? `${shareTitle} (${doc.doc_number})` : shareTitle,
            files: [file],
          });
          return;
        }
        // Fallback: share text via native share sheet
        await navigator.share({ title: shareTitle, text: summaryText });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    // Desktop fallback: copy details & download file
    if (summaryText) {
      await copyToClipboard(summaryText, null);
    }
    await downloadDocument(doc);
    showToast("File downloaded & details copied to share!");
  }

  async function renderPdfThumbInto(containerBtn, doc) {
    const cachedUrl = pdfThumbCache.get(doc.storage_path);
    if (cachedUrl) {
      containerBtn.innerHTML = `<img src="${cachedUrl}" alt="${escapeHtml(doc.title)}" /><span class="doc-tap-pill">PDF &bull; Tap to Enlarge</span>`;
      return;
    }

    if (!window.VaultPdf) {
      containerBtn.innerHTML = `<div class="doc-pdf-badge"><span style="font-size:32px;">📄</span><span>${escapeHtml(doc.file_name || "PDF Document")}</span></div><span class="doc-tap-pill">Tap to Open</span>`;
      return;
    }

    try {
      const { dataUrl } = await window.VaultPdf.renderFirstPageFromSupabase(sb, bucket, doc.storage_path);
      pdfThumbCache.set(doc.storage_path, dataUrl);
      containerBtn.innerHTML = `<img src="${dataUrl}" alt="${escapeHtml(doc.title)}" /><span class="doc-tap-pill">PDF &bull; Tap to Enlarge</span>`;
    } catch (err) {
      if (err && err.name === "PasswordException") {
        containerBtn.innerHTML = `<div class="doc-pdf-badge"><span style="font-size:30px;">🔐</span><span>Password-Protected PDF</span></div><span class="doc-tap-pill">Tap to Unlock</span>`;
      } else {
        containerBtn.innerHTML = `<div class="doc-pdf-badge"><span style="font-size:32px;">📄</span><span>${escapeHtml(doc.file_name || "PDF Document")}</span></div><span class="doc-tap-pill">Tap to Open</span>`;
      }
    }
  }

  async function renderPdfModalPages(doc, signedUrl, password) {
    pvMedia.innerHTML = `<div class="preview-pdf-box">Rendering PDF pages...</div>`;
    try {
      const { data, error } = await sb.storage.from(bucket).download(doc.storage_path);
      if (error || !data) throw error || new Error("Download failed");
      const buf = new Uint8Array(await data.arrayBuffer());
      const pdf = await window.VaultPdf.openPdfDocument(buf, password);
      pvMedia.innerHTML = "";
      const total = Math.min(pdf.numPages || 1, 5);
      for (let p = 1; p <= total; p++) {
        const canvas = await window.VaultPdf.renderPageToCanvas(pdf, p, 1.5);
        pvMedia.appendChild(canvas);
      }
      const openLink = document.createElement("a");
      openLink.href = signedUrl;
      openLink.target = "_blank";
      openLink.rel = "noopener";
      openLink.className = "btn-primary btn-sm";
      openLink.textContent = "Open Full PDF";
      pvMedia.appendChild(openLink);
    } catch (err) {
      if (err && err.name === "PasswordException") {
        pvMedia.innerHTML = `
          <div class="preview-pdf-box">
            <div style="font-size:32px;margin-bottom:8px;">🔐</div>
            <p style="margin:0 0 10px;">This PDF is password-protected (e.g. e-Aadhaar / e-PAN).</p>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
              <input type="password" id="pdfPwInput" placeholder="Enter PDF password" style="padding:8px 12px;border-radius:8px;border:none;min-width:190px;" />
              <button type="button" id="pdfUnlockBtn" class="btn-primary btn-sm">Unlock PDF</button>
            </div>
          </div>
        `;
        const pwIn = document.getElementById("pdfPwInput");
        const unlockBtn = document.getElementById("pdfUnlockBtn");
        unlockBtn.addEventListener("click", () => renderPdfModalPages(doc, signedUrl, pwIn.value));
      } else {
        pvMedia.innerHTML = `
          <div class="preview-pdf-box">
            <div style="font-size:40px;margin-bottom:8px;">📄</div>
            <p style="margin:0 0 12px;">${escapeHtml(doc.file_name || doc.title)}</p>
            <a href="${signedUrl}" target="_blank" rel="noopener" class="btn-primary btn-sm">Open PDF</a>
          </div>
        `;
      }
    }
  }

  // -------------------- Full-Screen Preview Modal --------------------
  async function openPreview(doc, member) {
    activePreviewDoc = { doc, member };
    pvTypeBadge.textContent = doc.doc_type || "Document";
    pvTitle.textContent = doc.title;
    pvMember.textContent = `${member?.avatar_emoji || ""} ${member?.name || "Family"}`;

    if (doc.doc_number) {
      pvNumberRow.classList.remove("hidden");
      pvNumberVal.textContent = doc.doc_number;
    } else {
      pvNumberRow.classList.add("hidden");
    }

    if (doc.extracted_text) {
      pvTextWrap.classList.remove("hidden");
      pvTextVal.textContent = doc.extracted_text;
    } else {
      pvTextWrap.classList.add("hidden");
    }

    if (doc.notes) {
      pvNotes.classList.remove("hidden");
      pvNotes.textContent = `Note: ${doc.notes}`;
    } else {
      pvNotes.classList.add("hidden");
    }

    pvMedia.innerHTML = `<div class="preview-pdf-box">Loading secure preview...</div>`;
    previewModal.classList.remove("hidden");

    const { data, error } = await sb.storage.from(bucket).createSignedUrl(doc.storage_path, 300);
    if (error || !data?.signedUrl) {
      pvMedia.innerHTML = `<div class="preview-pdf-box">Could not load preview. Use Download below.</div>`;
      return;
    }

    const isPdf = (doc.mime_type || "").includes("pdf") || (doc.file_name || "").toLowerCase().endsWith(".pdf");
    if (isPdf) {
      await renderPdfModalPages(doc, data.signedUrl);
    } else {
      pvMedia.innerHTML = `<img src="${data.signedUrl}" alt="${escapeHtml(doc.title)}" />`;
    }
  }

  function closePreview() {
    previewModal.classList.add("hidden");
    pvMedia.innerHTML = "";
    activePreviewDoc = null;
  }

  pvCloseBtn.addEventListener("click", closePreview);
  previewBackdrop.addEventListener("click", closePreview);
  pvCopyNumberBtn.addEventListener("click", () => {
    if (activePreviewDoc) copyToClipboard(activePreviewDoc.doc.doc_number, pvCopyNumberBtn);
  });
  pvCopyTextBtn.addEventListener("click", () => {
    if (activePreviewDoc) copyToClipboard(activePreviewDoc.doc.extracted_text, pvCopyTextBtn);
  });
  pvDownloadBtn.addEventListener("click", () => {
    if (activePreviewDoc) downloadDocument(activePreviewDoc.doc);
  });
  pvShareBtn.addEventListener("click", () => {
    if (activePreviewDoc) shareDocument(activePreviewDoc.doc, activePreviewDoc.member);
  });

  // Search
  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim();
    clearSearchBtn.classList.toggle("hidden", !searchQuery);
    renderVaultSections();
  });

  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    clearSearchBtn.classList.add("hidden");
    renderVaultSections();
  });

  boot();
})();
