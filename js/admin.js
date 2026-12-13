(() => {
  const EMAIL_KEY = "family_vault_email_v1";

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
  const editMemberBtn = document.getElementById("editMemberBtn");
  const deleteMemberBtn = document.getElementById("deleteMemberBtn");
  const step2MemberName = document.getElementById("step2MemberName");

  // Document form
  const docForm = document.getElementById("docForm");
  const typeChips = document.getElementById("typeChips");
  const docFileInput = document.getElementById("docFileInput");
  const chooseFileBtn = document.getElementById("chooseFileBtn");
  const selectedFileLabel = document.getElementById("selectedFileLabel");
  const ocrStatusBox = document.getElementById("ocrStatusBox");
  const ocrStatusText = document.getElementById("ocrStatusText");
  const ocrFill = document.getElementById("ocrFill");
  const docTitleInput = document.getElementById("docTitleInput");
  const docNumberInput = document.getElementById("docNumberInput");
  const docTextInput = document.getElementById("docTextInput");
  const docNotesInput = document.getElementById("docNotesInput");
  const rescanBtn = document.getElementById("rescanBtn");
  const saveDocBtn = document.getElementById("saveDocBtn");

  // Saved docs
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

  const toastEl = document.getElementById("toast");

  const sb = window.VaultBackend.getClient();
  const bucket = window.VaultBackend.bucket;

  let members = [];
  let documents = [];
  let selectedMemberId = null;
  let selectedDocType = "Aadhaar Card";
  let selectedFile = null;
  let currentUserEmail = "Family";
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
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 3000);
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

    if (!selectedMemberId || !members.some((m) => m.id === selectedMemberId)) {
      selectedMemberId = members.length ? members[0].id : null;
    }

    renderMembersList();
    renderWorkspace();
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
    step2MemberName.textContent = member.name;
    savedDocsCount.textContent = String(memberDocs.length);

    renderSavedDocs(memberDocs, member);
  }

  function renderSavedDocs(memberDocs, member) {
    savedDocsList.innerHTML = "";
    if (!memberDocs.length) {
      savedDocsList.innerHTML = `<p style="color:#5a6862;">No documents saved for <strong>${escapeHtml(member.name)}</strong> yet.</p>`;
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

      card.innerHTML = `
        <div class="saved-doc-top">
          <div>
            <strong>${escapeHtml(doc.title)}</strong>
            <div class="saved-doc-meta">${escapeHtml(doc.doc_type)} &bull; ${escapeHtml(doc.file_name || "file")}</div>
          </div>
          <button type="button" class="btn-outline btn-sm doc-save-changes">Save Edits</button>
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

        if (error) {
          showToast("Could not update: " + error.message);
          return;
        }
        await loadAll();
        showToast("Document updated!");
      });

      card.querySelector(".doc-delete-btn").addEventListener("click", async () => {
        if (!confirm(`Delete "${doc.title}" permanently?`)) return;
        const paths = [doc.storage_path, doc.thumb_path].filter(Boolean);
        if (paths.length) await sb.storage.from(bucket).remove(paths);
        const { error } = await sb.from("documents").delete().eq("id", doc.id);
        if (error) {
          showToast("Delete failed: " + error.message);
          return;
        }
        await loadAll();
        showToast("Document deleted");
      });

      savedDocsList.appendChild(card);
    });
  }

  // -------------------- Document Type Chips --------------------
  typeChips.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    const prevType = selectedDocType;
    selectedDocType = chip.dataset.type;
    document.querySelectorAll("#typeChips .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    if (!docTitleInput.value.trim() || docTitleInput.value.trim() === prevType) {
      docTitleInput.value = selectedDocType;
    }
  });

  // -------------------- File Picker & Auto OCR --------------------
  chooseFileBtn.addEventListener("click", () => docFileInput.click());

  docFileInput.addEventListener("change", () => {
    if (!docFileInput.files.length) return;
    selectedFile = docFileInput.files[0];
    selectedFileLabel.textContent = `${selectedFile.name} (${(selectedFile.size / 1024 / 1024).toFixed(2)} MB)`;
    const isImage = selectedFile.type.startsWith("image/");
    rescanBtn.classList.toggle("hidden", !isImage);
    if (isImage) {
      runOcrScan(selectedFile);
    }
  });

  rescanBtn.addEventListener("click", () => {
    if (selectedFile && selectedFile.type.startsWith("image/")) {
      runOcrScan(selectedFile);
    }
  });

  function detectIdNumber(rawText) {
    // Detect Indian PAN (e.g. ABCDE1234F)
    const panMatch = rawText.toUpperCase().match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/);
    // Detect Aadhaar 12-digit number (e.g. 1234 5678 9012)
    const aadhaarMatch = rawText.match(/\b[2-9][0-9]{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4}\b/);

    if (selectedDocType.includes("PAN") && panMatch) return panMatch[0];
    if (selectedDocType.includes("Aadhaar") && aadhaarMatch) return aadhaarMatch[0].replace(/[-\s]+/g, " ");
    return (aadhaarMatch && aadhaarMatch[0].replace(/[-\s]+/g, " ")) || (panMatch && panMatch[0]) || "";
  }

  async function runOcrScan(file) {
    if (!window.Tesseract) return;
    ocrStatusBox.classList.remove("hidden");
    ocrStatusText.textContent = "Reading text from photo...";
    ocrFill.style.width = "10%";

    try {
      const result = await window.Tesseract.recognize(file, "eng", {
        logger: (m) => {
          if (m.status === "recognizing text" && typeof m.progress === "number") {
            const pct = Math.max(15, Math.round(m.progress * 100));
            ocrFill.style.width = `${pct}%`;
            ocrStatusText.textContent = `Reading text from photo... ${pct}%`;
          }
        },
      });
      const text = (result?.data?.text || "").trim();
      if (text) {
        docTextInput.value = text;
        const detected = detectIdNumber(text);
        if (detected && !docNumberInput.value.trim()) {
          docNumberInput.value = detected;
        }
        showToast("Text scanned! Review and tap Save.");
      } else {
        showToast("No readable text found; you can type it manually.");
      }
    } catch (err) {
      console.warn("OCR error:", err);
      showToast("Auto-scan unavailable; you can still type/paste text.");
    } finally {
      ocrStatusBox.classList.add("hidden");
    }
  }

  // -------------------- Image Optimization & Save Document --------------------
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

  docForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const member = members.find((m) => m.id === selectedMemberId);
    if (!member) return;
    if (!selectedFile) {
      showToast("Please choose a photo or PDF file first.");
      return;
    }

    saveDocBtn.disabled = true;
    saveDocBtn.textContent = "Encrypting & Saving...";

    try {
      const basePath = `${member.slug}/${uid()}`;
      const isImage = selectedFile.type.startsWith("image/");
      let storagePath = "";
      let thumbPath = "";
      let mimeType = selectedFile.type || "application/octet-stream";

      if (isImage) {
        const [webBlob, thumbBlob] = await Promise.all([
          resizeImageToJpegBlob(selectedFile, 2200, 0.9),
          resizeImageToJpegBlob(selectedFile, 700, 0.8),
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
        const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]+/g, "_");
        storagePath = `${basePath}_${safeName}`;
        const u1 = await sb.storage.from(bucket).upload(storagePath, selectedFile, { contentType: mimeType });
        if (u1.error) throw u1.error;
      }

      const { error: dbErr } = await sb.from("documents").insert({
        member_id: member.id,
        title: docTitleInput.value.trim() || selectedDocType,
        doc_type: selectedDocType,
        doc_number: docNumberInput.value.trim(),
        extracted_text: docTextInput.value.trim(),
        notes: docNotesInput.value.trim(),
        storage_path: storagePath,
        thumb_path: thumbPath,
        file_name: selectedFile.name,
        mime_type: mimeType,
        file_size: selectedFile.size,
        uploaded_by: currentUserEmail,
      });
      if (dbErr) throw dbErr;

      // Reset form cleanly
      selectedFile = null;
      docFileInput.value = "";
      selectedFileLabel.textContent = "Tap to take a photo or choose an image / PDF";
      docNumberInput.value = "";
      docTextInput.value = "";
      docNotesInput.value = "";
      rescanBtn.classList.add("hidden");

      await loadAll();
      showToast(`Saved "${docTitleInput.value.trim()}" for ${member.name}!`);
    } catch (err) {
      showToast("Save failed: " + (err.message || "Unknown error"));
    } finally {
      saveDocBtn.disabled = false;
      saveDocBtn.textContent = "Save Document Securely";
    }
  });

  // -------------------- Member Modal (Add / Rename / Delete) --------------------
  function openMemberModal(member = null) {
    if (member) {
      memberModalTitle.textContent = "Rename Family Member";
      modalMemberId.value = String(member.id);
      modalMemberName.value = member.name;
      modalMemberRelation.value = member.relation || "";
      modalMemberEmoji.value = member.avatar_emoji || "👤";
    } else {
      memberModalTitle.textContent = "Add Family Member";
      modalMemberId.value = "";
      modalMemberName.value = "";
      modalMemberRelation.value = "";
      modalMemberEmoji.value = "👤";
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
