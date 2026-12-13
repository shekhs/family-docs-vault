// Smart Indian Document Classifier, OCR & Person Auto-Router
window.SmartDocEngine = (() => {
  const STANDARD_TYPES = [
    "Aadhaar Card",
    "PAN Card",
    "Passport",
    "Driving License",
    "Voter ID",
    "Vehicle RC",
    "Bank / Insurance",
    "Certificate",
    "Other",
  ];

  const HEADER_STOPWORDS = [
    "government of india",
    "govt of india",
    "govt. of india",
    "income tax department",
    "permanent account number",
    "unique identification",
    "uidai",
    "authority of india",
    "republic of india",
    "election commission",
    "elector",
    "indian union",
    "driving licence",
    "driving license",
    "transport department",
    "certificate of registration",
    "mera aadhaar",
    "aadhaar",
    "enrollment",
    "enrolment",
    "information",
    "address",
    "signature",
  ];

  async function downscaleForOcr(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const maxEdge = 1800;
      const scale = Math.min(1, maxEdge / Math.max(w, h));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function extractTextFromPdf(file, onProgress) {
    if (!window.pdfjsLib) return "";
    try {
      if (window.VaultPdf) {
        window.VaultPdf.configureWorker();
      } else if (window.pdfjsLib.GlobalWorkerOptions) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = "js/pdf.worker.min.js";
      }
      const buf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      let fullText = "";
      const maxPages = Math.min(pdf.numPages || 1, 2);
      for (let p = 1; p <= maxPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const pageText = (content.items || []).map((it) => it.str).join(" ");
        fullText += pageText + "\n";
      }
      fullText = fullText.trim();

      // If scanned PDF with no embedded text, render page 1 and run OCR
      if (fullText.length < 20 && window.Tesseract) {
        if (onProgress) onProgress("Scanning PDF image...", 20);
        const page = await pdf.getPage(1);
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
        const ocrRes = await window.Tesseract.recognize(canvas, "eng", {
          logger: (m) => {
            if (m.status === "recognizing text" && typeof m.progress === "number" && onProgress) {
              onProgress("Reading PDF text...", Math.max(20, Math.round(m.progress * 100)));
            }
          },
        });
        fullText = (ocrRes?.data?.text || "").trim();
      }
      return fullText;
    } catch (err) {
      console.warn("PDF extraction warning:", err);
      return "";
    }
  }

  async function extractTextFromFile(file, onProgress) {
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (isPdf) {
      if (onProgress) onProgress("Reading PDF...", 15);
      return await extractTextFromPdf(file, onProgress);
    }

    if (file.type.startsWith("image/") && window.Tesseract) {
      if (onProgress) onProgress("Preparing photo...", 10);
      const canvas = await downscaleForOcr(file);
      const res = await window.Tesseract.recognize(canvas, "eng", {
        logger: (m) => {
          if (m.status === "recognizing text" && typeof m.progress === "number" && onProgress) {
            onProgress("Reading text...", Math.max(15, Math.round(m.progress * 100)));
          }
        },
      });
      return (res?.data?.text || "").trim();
    }
    return "";
  }

  function detectDocumentTypeAndNumber(rawText, filename) {
    const text = rawText || "";
    const lower = `${filename || ""}\n${text}`.toLowerCase();
    const upper = text.toUpperCase();

    // 1. PAN Card
    const panMatch = upper.match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/);
    const hasPanCue = /income tax|permanent account|pan[\s_-]*card|\bpan\b/.test(lower);
    if (panMatch || (hasPanCue && !/passport|aadhaar/.test(lower))) {
      return {
        docType: "PAN Card",
        title: "PAN Card",
        docNumber: panMatch ? panMatch[0] : "",
        confidence: panMatch ? "high" : "medium",
      };
    }

    // 2. Aadhaar Card (avoid 16-digit VID)
    const aadhaarMatch = text.match(/(?<!\d)[2-9][0-9]{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4}(?!\d)/);
    const hasAadhaarCue = /aadhaar|aadhar|uidai|unique identification|mera aadhaar|enrolment/.test(lower);
    if (hasAadhaarCue || aadhaarMatch) {
      const cleanAadhaar = aadhaarMatch ? aadhaarMatch[0].replace(/[-\s]+/g, " ").trim() : "";
      return {
        docType: "Aadhaar Card",
        title: "Aadhaar Card",
        docNumber: cleanAadhaar,
        confidence: aadhaarMatch && hasAadhaarCue ? "high" : aadhaarMatch || hasAadhaarCue ? "medium" : "low",
      };
    }

    // 3. Passport
    const mrzMatch = upper.match(/P<IND([A-Z<]+)/);
    const passportNumMatch = upper.match(/\b[A-Z][1-9][0-9]{6}\b/);
    const hasPassportCue = /republic of india|passport|nationality\s*[:\-]?\s*ind|p<ind/.test(lower);
    if (hasPassportCue) {
      return {
        docType: "Passport",
        title: "Indian Passport",
        docNumber: passportNumMatch ? passportNumMatch[0] : "",
        confidence: passportNumMatch ? "high" : "medium",
        mrzName: mrzMatch
          ? mrzMatch[1].replace(/<<+/g, " ").replace(/</g, " ").trim()
          : "",
      };
    }

    // 4. Driving License
    const dlMatch = upper.match(/\b[A-Z]{2}[- ]?[0-9]{2}[- ]?(?:19|20)[0-9]{2}[0-9]{6,7}\b/);
    const hasDlCue = /driving licen|indian union|transport department|dl[\s_-]*no|motor vehicle/.test(lower);
    if (hasDlCue || dlMatch) {
      return {
        docType: "Driving License",
        title: "Driving License",
        docNumber: dlMatch ? dlMatch[0] : "",
        confidence: dlMatch ? "high" : "medium",
      };
    }

    // 5. Voter ID (EPIC)
    const epicMatch = upper.match(/\b[A-Z]{3}[0-9]{7}\b/);
    const hasVoterCue = /election commission|elector|voter|epic/.test(lower);
    if (hasVoterCue || (epicMatch && /identity card/.test(lower))) {
      return {
        docType: "Voter ID",
        title: "Voter ID (EPIC)",
        docNumber: epicMatch ? epicMatch[0] : "",
        confidence: epicMatch ? "high" : "medium",
      };
    }

    // 6. Vehicle RC
    if (/registration certificate|chassis|engine no|regn\.?\s*no|\brc\b/.test(lower)) {
      const regMatch = upper.match(/\b[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}\b/);
      return {
        docType: "Vehicle RC",
        title: "Vehicle RC",
        docNumber: regMatch ? regMatch[0] : "",
        confidence: regMatch ? "high" : "medium",
      };
    }

    // 7. PRAN / NPS Card
    if (/\bpran\b|permanent retirement|pfrda|national pension/.test(lower)) {
      const pranNum = text.match(/\b[0-9]{12}\b/);
      return {
        docType: "Bank / Insurance",
        title: "PRAN / NPS Card",
        docNumber: pranNum ? pranNum[0] : "",
        confidence: "high",
      };
    }

    // 8. Bank / Insurance
    if (/ifsc|passbook|account\s*no|policy\s*no|insurance|lic\b|bank/.test(lower)) {
      const policyOrAcc = upper.match(/\b[0-9]{9,18}\b/);
      return {
        docType: "Bank / Insurance",
        title: /insurance|policy|lic/.test(lower) ? "Insurance Policy" : "Bank Document",
        docNumber: policyOrAcc ? policyOrAcc[0] : "",
        confidence: "medium",
      };
    }

    // 9. Certificate / Marksheet (including Vaccination Certificate)
    if (/certificate|marksheet|university|board of|birth|marriage|degree|vaccine|vaccination|cowin|co-win/.test(lower)) {
      return {
        docType: "Certificate",
        title: /vaccine|vaccination|cowin|co-win/.test(lower)
          ? "Vaccination Certificate"
          : /birth/.test(lower)
            ? "Birth Certificate"
            : /marriage/.test(lower)
              ? "Marriage Certificate"
              : "Certificate",
        docNumber: "",
        confidence: "medium",
      };
    }

    // Unknown / New Type
    const baseTitle = (filename || "Document")
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .trim();
    return {
      docType: "Other",
      title: baseTitle || "New Document",
      docNumber: "",
      confidence: "none",
      isNewType: true,
    };
  }

  function extractCandidateHolderName(rawText, docType, mrzName) {
    if (mrzName) {
      return toTitleCase(mrzName);
    }
    const lines = (rawText || "")
      .split(/\r?\n/)
      .map((l) => l.replace(/[^a-zA-Z\s.]/g, " ").replace(/\s+/g, " ").trim())
      .filter((l) => l.length >= 3 && l.length <= 45);

    const isHeader = (line) => {
      const low = line.toLowerCase();
      return HEADER_STOPWORDS.some((sw) => low.includes(sw));
    };

    const isNameLike = (line) => {
      if (isHeader(line)) return false;
      const words = line.split(" ").filter((w) => w.length >= 2);
      if (words.length < 1 || words.length > 4) return false;
      return /^[A-Za-z.\s]+$/.test(line);
    };

    // Look for explicit "Name:" label
    for (const rawLine of (rawText || "").split(/\r?\n/)) {
      const m = rawLine.match(/(?:^|\b)(?:holder\s*)?name\s*[:\-]\s*([A-Za-z][A-Za-z\s.]{2,40})/i);
      if (m && !/father|mother|husband|wife/i.test(rawLine)) {
        const cleaned = m[1].replace(/\s+/g, " ").trim();
        if (isNameLike(cleaned)) return toTitleCase(cleaned);
      }
    }

    // On PAN / Aadhaar, holder's name usually sits right before Father's Name or DOB / Year of Birth
    const rawLines = (rawText || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    for (let i = 1; i < rawLines.length; i++) {
      const curLow = rawLines[i].toLowerCase();
      if (
        curLow.includes("father") ||
        curLow.includes("dob") ||
        curLow.includes("year of birth") ||
        /\b(s\/o|d\/o|w\/o|c\/o)\b/i.test(curLow)
      ) {
        const prevClean = rawLines[i - 1].replace(/[^a-zA-Z\s.]/g, " ").replace(/\s+/g, " ").trim();
        if (isNameLike(prevClean)) return toTitleCase(prevClean);
      }
    }

    // Fallback: first clean name-like line
    for (const line of lines) {
      if (isNameLike(line)) return toTitleCase(line);
    }
    return "";
  }

  function toTitleCase(str) {
    return str
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }

  function stripRelationLinesForMatching(rawText) {
    // Avoid matching "Father's Name: Rajesh" directly to Father if this is actually Sister's PAN card
    return (rawText || "")
      .split(/\r?\n/)
      .filter((line) => !/father'?s?\s*name|mother'?s?\s*name|husband'?s?\s*name|s\/o|d\/o|w\/o/i.test(line))
      .join("\n");
  }

  function matchFamilyMember({ rawText, filename, candidateName, members, existingDocs }) {
    const fileLow = (filename || "").toLowerCase();
    const cleanedBodyLow = stripRelationLinesForMatching(rawText).toLowerCase();
    const holderLow = (candidateName || "").toLowerCase();

    let best = null;
    let bestScore = 0;

    // Build known names per member from their existing docs
    const learnedNamesByMember = new Map();
    (existingDocs || []).forEach((d) => {
      if (!learnedNamesByMember.has(d.member_id)) learnedNamesByMember.set(d.member_id, []);
      const nm = extractCandidateHolderName(d.extracted_text || "", d.doc_type, "");
      if (nm) learnedNamesByMember.get(d.member_id).push(nm.toLowerCase());
    });

    (members || []).forEach((m) => {
      let score = 0;
      const keywords = new Set();

      keywords.add(m.name.toLowerCase());
      if (m.relation) keywords.add(m.relation.toLowerCase());
      (m.match_keywords || "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length >= 2)
        .forEach((k) => keywords.add(k));

      keywords.forEach((kw) => {
        if (!kw || kw.length < 2) return;
        const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`\\b${escaped}\\b`, "i");

        if (re.test(fileLow)) score += 6;
        if (holderLow && re.test(holderLow)) score += 7;
        else if (re.test(cleanedBodyLow)) score += 3;
      });

      // Match against previously saved document holder names for this member
      const learned = learnedNamesByMember.get(m.id) || [];
      if (holderLow) {
        learned.forEach((knownName) => {
          if (knownName === holderLow) score += 8;
          else {
            const parts = knownName.split(/\s+/).filter((p) => p.length >= 4);
            const overlap = parts.filter((p) => holderLow.includes(p)).length;
            if (overlap >= 1) score += overlap * 3;
          }
        });
      }

      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    });

    if (best && bestScore >= 3) {
      return {
        matchedMemberId: best.id,
        confidence: bestScore >= 6 ? "high" : "medium",
        suggestedNewMemberName: "",
      };
    }

    return {
      matchedMemberId: null,
      confidence: "none",
      suggestedNewMemberName: candidateName || "",
    };
  }

  function classifyFromText({ rawText, filename, members, existingDocs }) {
    const typeInfo = detectDocumentTypeAndNumber(rawText, filename);
    const candidateName = extractCandidateHolderName(rawText, typeInfo.docType, typeInfo.mrzName);
    const memberMatch = matchFamilyMember({
      rawText,
      filename,
      candidateName,
      members,
      existingDocs,
    });

    return {
      rawText,
      ...typeInfo,
      candidateName,
      ...memberMatch,
    };
  }

  async function analyzeFile({ file, members, existingDocs, onProgress }) {
    const rawText = await extractTextFromFile(file, onProgress);
    return classifyFromText({ rawText, filename: file.name, members, existingDocs });
  }

  return {
    STANDARD_TYPES,
    classifyFromText,
    analyzeFile,
  };
})();
