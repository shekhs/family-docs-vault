(() => {
  const EMAIL_KEY = "family_vault_email_v1";
  const NEW_PERSON_SENTINEL = "__NEW_PERSON__";
  const CUSTOM_TYPE_SENTINEL = "__CUSTOM_TYPE__";

  const loginView = document.getElementById("loginView");
  const adminApp = document.getElementById("adminApp");
  const loginForm = document.getElementById("loginForm");
  const emailInput = document.getElementById("emailInput");
  const passwordInput = document.getElementById("passwordInput");
  const togglePwBtn = document.getElementById("togglePwBtn");
  const loginError = document.getElementById("loginError");
  const loginBtn = document.getElementById("loginBtn");
  const logoutBtn = document.getElementById("logoutBtn");

  const membersList = document.getElementById("membersList");
  const addMemberBtn = document.getElementById("addMemberBtn");
  const emptyState = document.getElementById("emptyState");
  const memberWorkspace = document.getElementById("memberWorkspace");
  const activeMemberEmoji = document.getElementById("activeMemberEmoji");
  const activeMemberName = document.getElementById("activeMemberName");
  const activeMemberSub = document.getElementById("activeMemberSub");
  const activeMemberKeywords = document.getElementById("activeMemberKeywords");
  const editMemberBtn = document.getElementById("editMemberBtn");
  const deleteMemberBtn = document.getElementById("deleteMemberBtn");

  // Smart Batch Upload Elements
  const smartDropZone = document.getElementById("smartDropZone");
  const batchFileInput = document.getElementById("batchFileInput");
  const chooseBatchBtn = document.getElementById("chooseBatchBtn");
  const smartQueueSection = document.getElementById("smartQueueSection");
  const queueSummaryTitle = document.getElementById("queueSummaryTitle");
  const queueSummarySub = document.getElementById("queueSummarySub");
  const clearQueueBtn = document.getElementById("clearQueueBtn");
  const saveAllQueueBtn = document.getElementById("saveAllQueueBtn");
  const smartQueueList = document.getElementById("smartQueueList");

  // Saved Docs
  const savedDocsMemberTitle = document.getElementById("savedDocsMemberTitle");
  const savedDocsCount = document.getElementById("savedDocsCount");
  const savedDocsList = document.getElementById("savedDocsList");

  // Member Modal
  const memberModal = document.getElementById("memberModal");
  const memberModalBackdrop = document.getElementById("memberModalBackdrop");
  const memberModalTitle = document.getElementById("memberModalTitle");
  const closeMemberModalBtn = document.getElementById("closeMemberModalBtn");
  const cancelMemberModalBtn = document.getElementById("cancelMemberModalBtn");
  const memberModalForm = document.getElementById("memberModalForm");
  const modalMemberId = document.getElementById("modalMemberId");
  const modalMemberName = document.getElementById("modalMemberName");
  const modalMemberRelation = document.getElementById("modalMemberRelation");
  const modalMemberEmoji = document.getElementById("modalMemberEmoji");
  const modalMemberKeywords = document.getElementById("modalMemberKeywords");

  const toastEl = document.getElementById("toast");

  const sb = window.VaultBackend.getClient();
  const bucket = window.VaultBackend.bucket;

  let members = [];
  let documents = [];
  let signedUrlCache = new Map();
  let pdfThumbCache = new Map();
  let selectedMemberId = null;
  let currentUserEmail = "Family";
  let smartQueue = [];
  let isSavingBatch = false;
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
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 3200);
  }

  function slugify(text) {
    const clean = text.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return clean || "member-" + Math.random().toString(36).slice(2, 6);
  }

  function uid() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  // -------------------- Auth --------------------
  async function boot() {
    const savedEmail = localStorage.getItem(EMAIL_KEY);
    if (savedEmail) emailInput.value = savedEmail;

    const params = new URLSearchParams(window.location.search);
    const paramMember = Number(params.get("member"));
    if (paramMember) selectedMemberId = paramMember;

    const { data } = await sb.auth.getSession();
    if (data && data.session) {
      enterAdmin(data.session.user);
    } else {
      loginView.classList.remove("hidden");
      adminApp.classList.add("hidden");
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
    loginBtn.textContent = "Signing in...";

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    localStorage.setItem(EMAIL_KEY, email);

    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    loginBtn.disabled = false;
    loginBtn.textContent = "Sign In to Admin";

    if (error) {
      loginError.textContent = error.message || "Sign in failed";
      loginError.classList.remove("hidden");
      return;
    }

    passwordInput.value = "";
    enterAdmin(data.user);
  });

  logoutBtn.addEventListener("click", async () => {
    await sb.auth.signOut();
    adminApp.classList.add("hidden");
    loginView.classList.remove("hidden");
  });

  async function enterAdmin(user) {
    currentUserEmail = user?.email || "Family";
    loginView.classList.add("hidden");
    adminApp.classList.remove("hidden");
    await loadAll();
  }

  // -------------------- Load Members & Docs --------------------
  async function loadAll() {
    const [memRes, docRes] = await Promise.all([
      sb.from("family_members").select("*").order("sort_order", { ascending: true }).order("id", { ascending: true }),
      sb.from("documents").select("*").order("id", { ascending: false }),
    ]);

    if (memRes.error || docRes.error) {
      showToast("Could not load vault data");
      return;
    }

    members = memRes.data || [];
    documents = docRes.data || [];

    const paths = [];
    documents.forEach((d) => {
      if (d.thumb_path) paths.push(d.thumb_path);
      if (d.storage_path) paths.push(d.storage_path);
    });
    const uniquePaths = Array.from(new Set(paths));
    if (uniquePaths.length > 0) {
      const { data: signedList } = await sb.storage.from(bucket).createSignedUrls(uniquePaths, 900);
      (signedList || []).forEach((item) => {
        if (item.path && item.signedUrl) signedUrlCache.set(item.path, item.signedUrl);
      });
    }

    if (!selectedMemberId || !members.some((m) => m.id === selectedMemberId)) {
      selectedMemberId = members.length ? members[0].id : null;
    }

    renderMembersList();
    renderWorkspace();
    if (smartQueue.length) renderSmartQueue();
  }

  function renderMembersList() {
    membersList.innerHTML = "";
    members.forEach((m) => {
      const count = documents.filter((d) => d.member_id === m.id).length;
      const item = document.createElement("div");
      item.className = "member-item" + (m.id === selectedMemberId ? " active" : "");
      item.innerHTML = `
        <div class="member-item-left">
          <span class="member-item-emoji">${escapeHtml(m.avatar_emoji || "👤")}</span>
          <div>
            <div class="member-item-name">${escapeHtml(m.name)}</div>
            <div class="member-item-count">${count} ${count === 1 ? "doc" : "docs"}</div>
          </div>
        </div>
      `;
      item.addEventListener("click", () => {
        selectedMemberId = m.id;
        renderMembersList();
        renderWorkspace();
      });
      membersList.appendChild(item);
    });
  }

  function renderWorkspace() {
    const member = members.find((m) => m.id === selectedMemberId);
    if (!member) {
      emptyState.classList.remove("hidden");
      memberWorkspace.classList.add("hidden");
      return;
    }

    emptyState.classList.add("hidden");
    memberWorkspace.classList.remove("hidden");

    const memberDocs = documents.filter((d) => d.member_id === member.id);
    activeMemberEmoji.textContent = member.avatar_emoji || "👤";
    activeMemberName.textContent = member.name;
    activeMemberSub.textContent = `${memberDocs.length} ${memberDocs.length === 1 ? "document" : "documents"} saved`;
    activeMemberKeywords.textContent = member.match_keywords
      ? `Auto-match keywords: ${member.match_keywords}`
      : "No auto-match keywords set yet";
    savedDocsMemberTitle.textContent = member.name;
    savedDocsCount.textContent = String(memberDocs.length);

    renderSavedDocs(memberDocs, member);
  }

  function renderSavedDocs(memberDocs, member) {
    savedDocsList.innerHTML = "";
    if (!memberDocs.length) {
      savedDocsList.innerHTML = `<p style="color:#5a6862;">No documents saved for <strong>${escapeHtml(member.name)}</strong> yet. Upload a batch above and we'll route them here automatically!</p>`;
      return;
    }

    memberDocs.forEach((doc) => {
      const card = document.createElement("div");
      card.className = "saved-doc-card";

      const moveOpts = members
        .map(
          (m) =>
            `<option value="${m.id}" ${m.id === doc.member_id ? "selected" : ""}>Owner: ${escapeHtml(m.name)}</option>`
        )
        .join("");

      const isPdf = (doc.mime_type || "").includes("pdf") || (doc.file_name || "").toLowerCase().endsWith(".pdf");
      const previewUrl = signedUrlCache.get(doc.thumb_path || doc.storage_path) || "";

      card.innerHTML = `
        <div class="saved-doc-top">
          <div>
            <strong>${escapeHtml(doc.title)}</strong>
            <div class="saved-doc-meta">${escapeHtml(doc.doc_type)} &bull; ${escapeHtml(doc.file_name || "file")}</div>
          </div>
          <button type="button" class="btn-outline btn-sm doc-save-changes">Save Edits</button>
        </div>
        <div class="saved-doc-preview">
          ${
            isPdf
              ? `<span style="font-size:13px;color:#5a6862;">📄 Loading PDF preview...</span>`
              : previewUrl
                ? `<img src="${previewUrl}" alt="${escapeHtml(doc.title)}" loading="lazy" />`
                : `<span style="font-size:13px;color:#5a6862;">🖼️ Preview unavailable</span>`
          }
        </div>
        <div class="form-row">
          <input type="text" class="doc-edit-input edit-title" value="${escapeHtml(doc.title)}" placeholder="Title" />
          <input type="text" class="doc-edit-input edit-number" value="${escapeHtml(doc.doc_number)}" placeholder="ID / Document Number" />
        </div>
        <textarea class="doc-edit-textarea edit-text" rows="3" placeholder="Extracted / Copyable text...">${escapeHtml(doc.extracted_text)}</textarea>
        <div class="saved-doc-actions">
          <select class="doc-move-select">${moveOpts}</select>
          <button type="button" class="btn-danger-outline btn-sm doc-delete-btn">Delete</button>
        </div>
      `;

      const titleIn = card.querySelector(".edit-title");
      const numIn = card.querySelector(".edit-number");
      const textIn = card.querySelector(".edit-text");
      const moveSel = card.querySelector(".doc-move-select");

      card.querySelector(".doc-save-changes").addEventListener("click", async () => {
        const { error } = await sb
          .from("documents")
          .update({
            title: titleIn.value.trim() || doc.title,
            doc_number: numIn.value.trim(),
            extracted_text: textIn.value.trim(),
            member_id: Number(moveSel.value),
          })
          .eq("id", doc.id);

        if (error) return showToast("Could not update: " + error.message);
        await loadAll();
        showToast("Document updated!");
      });

      card.querySelector(".doc-delete-btn").addEventListener("click", async () => {
        if (!confirm(`Delete "${doc.title}" permanently?`)) return;
        const paths = [doc.storage_path, doc.thumb_path].filter(Boolean);
        if (paths.length) await sb.storage.from(bucket).remove(paths);
        const { error } = await sb.from("documents").delete().eq("id", doc.id);
        if (error) return showToast("Delete failed: " + error.message);
        await loadAll();
        showToast("Document deleted");
      });

      savedDocsList.appendChild(card);
      if (isPdf) {
        renderSavedPdfPreview(card.querySelector(".saved-doc-preview"), doc);
      }
    });
  }

  async function renderSavedPdfPreview(containerEl, doc) {
    const cached = pdfThumbCache.get(doc.storage_path);
    if (cached) {
      containerEl.innerHTML = `<img src="${cached}" alt="${escapeHtml(doc.title)}" />`;
      return;
    }
    const url = signedUrlCache.get(doc.storage_path);
    if (!url || !window.pdfjsLib) {
      containerEl.innerHTML = `<span style="font-size:13px;color:#5a6862;">📄 ${escapeHtml(doc.file_name || "PDF")}</span>`;
      return;
    }
    try {
      if (window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      }
      const pdf = await window.pdfjsLib.getDocument(url).promise;
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: 0.9 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
      pdfThumbCache.set(doc.storage_path, dataUrl);
      containerEl.innerHTML = `<img src="${dataUrl}" alt="${escapeHtml(doc.title)}" />`;
    } catch (_) {
      containerEl.innerHTML = `<span style="font-size:13px;color:#5a6862;">📄 ${escapeHtml(doc.file_name || "PDF")}</span>`;
    }
  }

  // -------------------- Smart Batch Upload & Auto-Routing --------------------
  chooseBatchBtn.addEventListener("click", () => batchFileInput.click());

  batchFileInput.addEventListener("change", () => {
    if (batchFileInput.files.length) {
      enqueueFiles(batchFileInput.files);
      batchFileInput.value = "";
    }
  });

  ["dragenter", "dragover"].forEach((evt) => {
    smartDropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      smartDropZone.classList.add("drag-over");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    smartDropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      smartDropZone.classList.remove("drag-over");
    });
  });

  smartDropZone.addEventListener("drop", (e) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length) {
      enqueueFiles(e.dataTransfer.files);
    }
  });

  clearQueueBtn.addEventListener("click", () => {
    if (isSavingBatch) return;
    smartQueue.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    smartQueue = [];
    smartQueueSection.classList.add("hidden");
  });

  async function enqueueFiles(fileList) {
    const valid = Array.from(fileList).filter(
      (f) => f.type.startsWith("image/") || f.type === "application/pdf" || /\.(jpe?g|png|webp|pdf)$/i.test(f.name)
    );
    if (!valid.length) {
      showToast("Please select images (JPG/PNG/WebP) or PDF files.");
      return;
    }

    smartQueueSection.classList.remove("hidden");

    const newItems = valid.map((file) => ({
      localId: uid(),
      file,
      isImage: file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name),
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : "",
      status: "scanning",
      statusMsg: "Scanning...",
      docType: "Other",
      customTypeName: "",
      useCustomType: false,
      title: file.name.replace(/\.[^.]+$/, ""),
      docNumber: "",
      extractedText: "",
      notes: "",
      memberChoice: selectedMemberId ? String(selectedMemberId) : "",
      newPersonName: "",
      newPersonEmoji: "👤",
      matchConfidence: "none",
      candidateName: "",
      saved: false,
    }));

    smartQueue.push(...newItems);
    renderSmartQueue();

    // Generate PDF page-1 previews for queued PDFs too
    newItems.forEach(async (item) => {
      if (!item.isImage && window.pdfjsLib) {
        try {
          if (window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc =
              "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
          }
          const buf = await item.file.arrayBuffer();
          const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
          const page = await pdf.getPage(1);
          const viewport = page.getViewport({ scale: 0.9 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
          item.pdfPreviewDataUrl = canvas.toDataURL("image/jpeg", 0.8);
          const imgBox = document.querySelector(`[data-qid="${item.localId}"] .queue-preview-box`);
          if (imgBox) imgBox.innerHTML = `<img src="${item.pdfPreviewDataUrl}" alt="${escapeHtml(item.file.name)}" />`;
        } catch (_) {}
      }
    });

    // Analyze sequentially so phones don't run out of memory running 10 Tesseract workers simultaneously
    for (const item of newItems) {
      try {
        const analysis = await window.SmartDocEngine.analyzeFile({
          file: item.file,
          members,
          existingDocs: documents,
          onProgress: (label, pct) => {
            item.statusMsg = `${label} ${pct}%`;
            updateQueueItemBadge(item);
          },
        });

        item.extractedText = analysis.rawText || "";
        item.docNumber = analysis.docNumber || "";
        item.title = analysis.title || item.title;
        item.candidateName = analysis.candidateName || "";

        if (analysis.isNewType) {
          item.docType = CUSTOM_TYPE_SENTINEL;
          item.useCustomType = true;
          item.customTypeName = "";
        } else {
          item.docType = analysis.docType || "Other";
          item.useCustomType = false;
        }

        if (analysis.matchedMemberId) {
          item.memberChoice = String(analysis.matchedMemberId);
          item.matchConfidence = analysis.confidence;
        } else if (analysis.suggestedNewMemberName) {
          item.memberChoice = NEW_PERSON_SENTINEL;
          item.newPersonName = analysis.suggestedNewMemberName;
          item.matchConfidence = "none";
        } else if (selectedMemberId) {
          item.memberChoice = String(selectedMemberId);
          item.matchConfidence = "none";
        } else if (members.length) {
          item.memberChoice = String(members[0].id);
          item.matchConfidence = "none";
        }

        item.status = item.matchConfidence !== "none" && !item.useCustomType ? "matched" : "review";
        item.statusMsg =
          item.status === "matched"
            ? "Auto-matched ✓"
            : item.useCustomType
              ? "New doc type — name it below"
              : "Check person / folder";
      } catch (err) {
        item.status = "review";
        item.statusMsg = "Needs manual review";
      }
      renderSmartQueue();
    }
  }

  function updateQueueItemBadge(item) {
    const el = document.querySelector(`[data-qid="${item.localId}"] .status-badge`);
    if (el) el.textContent = item.statusMsg;
  }

  function updateQueueSummary() {
    const pending = smartQueue.filter((i) => !i.saved);
    const scanning = pending.filter((i) => i.status === "scanning").length;
    const matched = pending.filter((i) => i.status === "matched").length;
    const review = pending.filter((i) => i.status === "review").length;

    if (scanning > 0) {
      queueSummaryTitle.textContent = `Analyzing ${pending.length} document(s)...`;
      queueSummarySub.textContent = `Reading text & detecting Aadhaar/PAN/members (${scanning} remaining)`;
    } else {
      queueSummaryTitle.textContent = `${pending.length} document(s) ready`;
      queueSummarySub.textContent = `${matched} auto-matched • ${review} need quick review`;
    }

    saveAllQueueBtn.textContent = `Save All (${pending.length})`;
    saveAllQueueBtn.disabled = isSavingBatch || scanning > 0 || pending.length === 0;
  }

  function renderSmartQueue() {
    smartQueueList.innerHTML = "";
    updateQueueSummary();

    smartQueue.forEach((item) => {
      if (item.saved) return;
      const card = document.createElement("div");
      card.className = `queue-card ${item.status}`;
      card.dataset.qid = item.localId;

      const memberOptions = members
        .map(
          (m) =>
            `<option value="${m.id}" ${item.memberChoice === String(m.id) ? "selected" : ""}>${escapeHtml(m.avatar_emoji || "👤")} ${escapeHtml(m.name)}</option>`
        )
        .join("");

      const stdTypes = window.SmartDocEngine.STANDARD_TYPES.filter((t) => t !== "Other");
      const typeOptions = stdTypes
        .map((t) => `<option value="${escapeHtml(t)}" ${item.docType === t ? "selected" : ""}>${escapeHtml(t)}</option>`)
        .join("");

      const showNewPerson = item.memberChoice === NEW_PERSON_SENTINEL;
      const showCustomType = item.docType === CUSTOM_TYPE_SENTINEL;

      const queuePreviewSrc = item.previewUrl || item.pdfPreviewDataUrl || "";

      card.innerHTML = `
        <div class="queue-card-top">
          <div class="queue-file-info">
            <div>
              <div class="queue-filename">${escapeHtml(item.file.name)}</div>
              <div class="queue-status-row">
                <span class="status-badge ${item.status}">${escapeHtml(item.statusMsg)}</span>
                ${
                  item.candidateName
                    ? `<span style="font-size:11px;color:#5a6862;">Detected name: <strong>${escapeHtml(item.candidateName)}</strong></span>`
                    : ""
                }
              </div>
            </div>
          </div>
          <button type="button" class="q-remove-btn" title="Remove">&times;</button>
        </div>

        <div class="queue-preview-box">
          ${
            queuePreviewSrc
              ? `<img src="${queuePreviewSrc}" alt="${escapeHtml(item.file.name)}" />`
              : `<span style="font-size:13px;color:#5a6862;">📄 ${escapeHtml(item.file.name)}</span>`
          }
        </div>

        <div class="queue-grid">
          <div class="field">
            <span>Person Folder</span>
            <select class="q-select q-member-sel">
              ${memberOptions}
              <option value="${NEW_PERSON_SENTINEL}" ${showNewPerson ? "selected" : ""}>+ Create New Person Folder...</option>
            </select>
            <div class="inline-new-box ${showNewPerson ? "" : "hidden"}">
              <input type="text" class="q-input q-new-person-name" value="${escapeHtml(item.newPersonName)}" placeholder="New person name (e.g. Ankit)" />
              <input type="text" class="q-input q-new-person-emoji" value="${escapeHtml(item.newPersonEmoji)}" maxlength="4" placeholder="👤" />
            </div>
          </div>

          <div class="field">
            <span>Document Type</span>
            <select class="q-select q-type-sel">
              ${typeOptions}
              <option value="${CUSTOM_TYPE_SENTINEL}" ${showCustomType ? "selected" : ""}>+ Rename / Custom Type...</option>
            </select>
            <input
              type="text"
              class="q-input inline-custom-type q-custom-type-input ${showCustomType ? "" : "hidden"}"
              value="${escapeHtml(item.customTypeName)}"
              placeholder="Enter type (e.g. Property Deed, Medical)"
            />
          </div>
        </div>

        <div class="queue-grid">
          <label class="field">
            <span>Document Title</span>
            <input type="text" class="q-input q-title-input" value="${escapeHtml(item.title)}" />
          </label>
          <label class="field">
            <span>ID / Document Number</span>
            <input type="text" class="q-input q-number-input" value="${escapeHtml(item.docNumber)}" placeholder="e.g. 1234 5678 9012" />
          </label>
        </div>

        <details ${item.extractedText ? "" : ""}>
          <summary style="font-size:12px;font-weight:600;color:#0f4c3a;cursor:pointer;">
            View / Edit Copyable Text (${item.extractedText ? item.extractedText.length + " chars scanned" : "empty"})
          </summary>
          <textarea class="q-textarea q-text-input" rows="3" style="margin-top:8px;">${escapeHtml(item.extractedText)}</textarea>
        </details>
      `;

      card.querySelector(".q-remove-btn").addEventListener("click", () => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        smartQueue = smartQueue.filter((x) => x.localId !== item.localId);
        if (!smartQueue.length) smartQueueSection.classList.add("hidden");
        else renderSmartQueue();
      });

      const memSel = card.querySelector(".q-member-sel");
      const newBox = card.querySelector(".inline-new-box");
      const newPersonIn = card.querySelector(".q-new-person-name");
      const newEmojiIn = card.querySelector(".q-new-person-emoji");

      memSel.addEventListener("change", () => {
        item.memberChoice = memSel.value;
        newBox.classList.toggle("hidden", item.memberChoice !== NEW_PERSON_SENTINEL);
      });
      newPersonIn.addEventListener("input", () => (item.newPersonName = newPersonIn.value));
      newEmojiIn.addEventListener("input", () => (item.newPersonEmoji = newEmojiIn.value || "👤"));

      const typeSel = card.querySelector(".q-type-sel");
      const customTypeIn = card.querySelector(".q-custom-type-input");
      const titleIn = card.querySelector(".q-title-input");
      const numIn = card.querySelector(".q-number-input");
      const textIn = card.querySelector(".q-text-input");

      typeSel.addEventListener("change", () => {
        item.docType = typeSel.value;
        item.useCustomType = item.docType === CUSTOM_TYPE_SENTINEL;
        customTypeIn.classList.toggle("hidden", !item.useCustomType);
        if (!item.useCustomType && (!titleIn.value.trim() || window.SmartDocEngine.STANDARD_TYPES.includes(titleIn.value.trim()))) {
          item.title = item.docType;
          titleIn.value = item.docType;
        }
      });

      customTypeIn.addEventListener("input", () => {
        item.customTypeName = customTypeIn.value;
        if (item.useCustomType && customTypeIn.value.trim()) {
          item.title = customTypeIn.value.trim();
          titleIn.value = item.title;
        }
      });

      titleIn.addEventListener("input", () => (item.title = titleIn.value));
      numIn.addEventListener("input", () => (item.docNumber = numIn.value));
      textIn.addEventListener("input", () => (item.extractedText = textIn.value));

      smartQueueList.appendChild(card);
    });
  }

  async function resizeImageToJpegBlob(file, maxEdge, quality) {
    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imgUrl;
      });
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const scale = Math.min(1, maxEdge / Math.max(w, h));
      const tw = Math.max(1, Math.round(w * scale));
      const th = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement("canvas");
      canvas.width = tw;
      canvas.height = th;
      canvas.getContext("2d").drawImage(img, 0, 0, tw, th);
      return await new Promise((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas failed"))), "image/jpeg", quality);
      });
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  async function getOrCreateTargetMember(item, createdCacheByName) {
    if (item.memberChoice !== NEW_PERSON_SENTINEL) {
      const found = members.find((m) => String(m.id) === String(item.memberChoice));
      if (found) return found;
    }

    const rawName = (item.newPersonName || "").trim();
    if (!rawName) {
      throw new Error(`Please enter a person name for "${item.file.name}"`);
    }

    const key = rawName.toLowerCase();
    if (createdCacheByName.has(key)) return createdCacheByName.get(key);

    // Check if already exists case-insensitively
    const existing = members.find((m) => m.name.toLowerCase() === key);
    if (existing) {
      createdCacheByName.set(key, existing);
      return existing;
    }

    let slug = slugify(rawName);
    if (members.some((m) => m.slug === slug)) slug += "-" + Date.now().toString(36).slice(-3);
    const nextOrder = members.reduce((acc, m) => Math.max(acc, m.sort_order || 0), 0) + 1;

    const { data, error } = await sb
      .from("family_members")
      .insert({
        name: rawName,
        slug,
        relation: rawName,
        avatar_emoji: (item.newPersonEmoji || "👤").trim() || "👤",
        match_keywords: item.candidateName && item.candidateName.toLowerCase() !== key
          ? `${rawName}, ${item.candidateName}`
          : rawName,
        sort_order: nextOrder,
      })
      .select()
      .single();

    if (error) throw error;
    members.push(data);
    createdCacheByName.set(key, data);
    return data;
  }

  saveAllQueueBtn.addEventListener("click", async () => {
    if (isSavingBatch) return;
    const pending = smartQueue.filter((i) => !i.saved);
    if (!pending.length) return;

    isSavingBatch = true;
    saveAllQueueBtn.disabled = true;
    saveAllQueueBtn.textContent = "Saving...";

    const createdCacheByName = new Map();
    let savedCount = 0;

    for (const item of pending) {
      item.statusMsg = "Uploading...";
      updateQueueItemBadge(item);

      try {
        const targetMember = await getOrCreateTargetMember(item, createdCacheByName);
        const resolvedDocType =
          item.docType === CUSTOM_TYPE_SENTINEL
            ? (item.customTypeName || "").trim() || "Other"
            : item.docType;
        const resolvedTitle = (item.title || "").trim() || resolvedDocType;

        const basePath = `${targetMember.slug}/${uid()}`;
        let storagePath = "";
        let thumbPath = "";
        let mimeType = item.file.type || "application/octet-stream";

        if (item.isImage) {
          const [webBlob, thumbBlob] = await Promise.all([
            resizeImageToJpegBlob(item.file, 2200, 0.9),
            resizeImageToJpegBlob(item.file, 700, 0.8),
          ]);
          storagePath = `${basePath}.jpg`;
          thumbPath = `${basePath}_thumb.jpg`;
          mimeType = "image/jpeg";

          const [u1, u2] = await Promise.all([
            sb.storage.from(bucket).upload(storagePath, webBlob, { contentType: "image/jpeg" }),
            sb.storage.from(bucket).upload(thumbPath, thumbBlob, { contentType: "image/jpeg" }),
          ]);
          if (u1.error) throw u1.error;
          if (u2.error) throw u2.error;
        } else {
          const safeName = item.file.name.replace(/[^a-zA-Z0-9._-]+/g, "_");
          storagePath = `${basePath}_${safeName}`;
          const u1 = await sb.storage.from(bucket).upload(storagePath, item.file, { contentType: mimeType });
          if (u1.error) throw u1.error;
        }

        const { error: dbErr } = await sb.from("documents").insert({
          member_id: targetMember.id,
          title: resolvedTitle,
          doc_type: resolvedDocType,
          doc_number: item.docNumber.trim(),
          extracted_text: item.extractedText.trim(),
          notes: item.notes.trim(),
          storage_path: storagePath,
          thumb_path: thumbPath,
          file_name: item.file.name,
          mime_type: mimeType,
          file_size: item.file.size,
          uploaded_by: currentUserEmail,
        });
        if (dbErr) throw dbErr;

        item.saved = true;
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        savedCount++;
      } catch (err) {
        item.status = "err";
        item.statusMsg = err.message || "Upload failed";
        updateQueueItemBadge(item);
      }
    }

    isSavingBatch = false;
    smartQueue = smartQueue.filter((i) => !i.saved);
    if (!smartQueue.length) {
      smartQueueSection.classList.add("hidden");
    }

    await loadAll();
    showToast(`Saved ${savedCount} document(s) into family folders!`);
  });

  // -------------------- Member Modal (Add / Edit / Delete) --------------------
  function openMemberModal(member = null) {
    if (member) {
      memberModalTitle.textContent = "Edit Family Member";
      modalMemberId.value = String(member.id);
      modalMemberName.value = member.name;
      modalMemberRelation.value = member.relation || "";
      modalMemberEmoji.value = member.avatar_emoji || "👤";
      modalMemberKeywords.value = member.match_keywords || "";
    } else {
      memberModalTitle.textContent = "Add Family Member";
      modalMemberId.value = "";
      modalMemberName.value = "";
      modalMemberRelation.value = "";
      modalMemberEmoji.value = "👤";
      modalMemberKeywords.value = "";
    }
    memberModal.classList.remove("hidden");
    modalMemberName.focus();
  }

  function closeMemberModal() {
    memberModal.classList.add("hidden");
  }

  addMemberBtn.addEventListener("click", () => openMemberModal(null));
  editMemberBtn.addEventListener("click", () => {
    const m = members.find((x) => x.id === selectedMemberId);
    if (m) openMemberModal(m);
  });
  closeMemberModalBtn.addEventListener("click", closeMemberModal);
  cancelMemberModalBtn.addEventListener("click", closeMemberModal);
  memberModalBackdrop.addEventListener("click", closeMemberModal);

  memberModalForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = modalMemberId.value;
    const name = modalMemberName.value.trim();
    if (!name) return;

    const payload = {
      name,
      relation: modalMemberRelation.value.trim(),
      avatar_emoji: modalMemberEmoji.value.trim() || "👤",
      match_keywords: modalMemberKeywords.value.trim(),
    };

    if (id) {
      const { error } = await sb.from("family_members").update(payload).eq("id", Number(id));
      if (error) return showToast("Update failed: " + error.message);
      closeMemberModal();
      await loadAll();
      showToast("Member updated!");
    } else {
      let slug = slugify(name);
      if (members.some((m) => m.slug === slug)) slug += "-" + Date.now().toString(36).slice(-3);
      const nextOrder = members.reduce((m, x) => Math.max(m, x.sort_order || 0), 0) + 1;
      const { data, error } = await sb
        .from("family_members")
        .insert({ ...payload, slug, sort_order: nextOrder })
        .select()
        .single();
      if (error) return showToast("Could not add member: " + error.message);
      closeMemberModal();
      selectedMemberId = data.id;
      await loadAll();
      showToast(`Added ${name}!`);
    }
  });

  deleteMemberBtn.addEventListener("click", async () => {
    const member = members.find((m) => m.id === selectedMemberId);
    if (!member) return;
    const memberDocs = documents.filter((d) => d.member_id === member.id);
    if (!confirm(`Delete "${member.name}" and all ${memberDocs.length} saved documents?`)) return;

    const paths = [];
    memberDocs.forEach((d) => {
      if (d.storage_path) paths.push(d.storage_path);
      if (d.thumb_path) paths.push(d.thumb_path);
    });
    if (paths.length) await sb.storage.from(bucket).remove(paths);

    const { error } = await sb.from("family_members").delete().eq("id", member.id);
    if (error) return showToast("Could not delete: " + error.message);
    selectedMemberId = null;
    await loadAll();
    showToast(`Deleted ${member.name}`);
  });

  boot();
})();
