import { extractProjectContext, generateReadmeWithAI, ingestProjectSources } from "./api.js";

const form = document.getElementById("readmeForm");
const fileInput = document.getElementById("projectFiles");
const githubUrlInput = document.getElementById("githubUrl");
const projectNotes = document.getElementById("projectNotes");
const fileList = document.getElementById("fileList");
const fileCount = document.getElementById("fileCount");
const contextChips = document.getElementById("contextChips");
const output = document.getElementById("output");
const generateBtn = document.getElementById("generateBtn");
const generateBtnLabel = document.getElementById("generateBtnLabel");
const generateSpinner = document.getElementById("generateSpinner");
const headerResetBtn = document.getElementById("headerResetBtn");
const headerResetBtnLabel = document.getElementById("headerResetBtnLabel");
const outputResetBtn = document.getElementById("outputResetBtn");
const outputResetBtnLabel = document.getElementById("outputResetBtnLabel");
const copyBtn = document.getElementById("copyBtn");
const downloadBtn = document.getElementById("downloadBtn");
const downloadBar = document.getElementById("downloadBar");
const statusMessage = document.getElementById("statusMessage");
const heroCta = document.getElementById("heroCta");
const workspace = document.getElementById("workspace");
const uploadZone = fileInput.closest(".upload-zone");

let currentMarkdown = "# Your README will appear here";
let currentProjectContext = null;
let selectedFiles = [];
let selectedSourceFiles = [];
let resetConfirmationActive = false;
let resetConfirmationTimeout = null;

renderContextChips(null);
renderEmptyPreview();

heroCta.addEventListener("click", () => {
  workspace.scrollIntoView({ behavior: "smooth", block: "start" });
});

headerResetBtn.addEventListener("click", handleReset);
outputResetBtn.addEventListener("click", handleReset);

fileInput.addEventListener("change", async (event) => {
  selectedSourceFiles = Array.from(event.target.files || []);
  await syncProjectSources();
});

githubUrlInput.addEventListener("change", async () => {
  await syncProjectSources();
});

["dragenter", "dragover"].forEach((eventName) => {
  uploadZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    uploadZone.classList.add("is-dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  uploadZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    uploadZone.classList.remove("is-dragging");
  });
});

uploadZone.addEventListener("drop", async (event) => {
  const files = Array.from(event.dataTransfer?.files || []);
  if (!files.length) {
    return;
  }

  selectedSourceFiles = files;
  fileInput.files = event.dataTransfer.files;
  await syncProjectSources();
});

projectNotes.addEventListener("input", () => {
  if (!selectedFiles.length && !projectNotes.value.trim()) {
    renderContextChips(null);
    return;
  }

  currentProjectContext = extractProjectContext(selectedFiles, projectNotes.value.trim());
  renderContextChips(currentProjectContext);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!selectedFiles.length && !projectNotes.value.trim()) {
    if (selectedSourceFiles.length || githubUrlInput.value.trim()) {
      await syncProjectSources();
    }
  }

  if (!selectedFiles.length && !projectNotes.value.trim()) {
    statusMessage.textContent = "Add files, a GitHub URL, or project notes first.";
    return;
  }

  if (!currentProjectContext) {
    currentProjectContext = extractProjectContext(selectedFiles, projectNotes.value.trim());
    renderContextChips(currentProjectContext);
  }

  setLoadingState(true, "Generating README...");

  try {
    const markdown = await generateReadmeWithAI(currentProjectContext);
    currentMarkdown = markdown;
    renderMarkdown(markdown);
    downloadBar.classList.remove("is-hidden");
    setLoadingState(false, "README generated successfully.");
  } catch (error) {
    setLoadingState(false, error.message || "Generation failed.");
  }
});

copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(currentMarkdown);
    statusMessage.textContent = "Markdown copied to clipboard.";
  } catch (error) {
    statusMessage.textContent = "Clipboard copy failed.";
  }
});

downloadBtn.addEventListener("click", () => {
  const blob = new Blob([currentMarkdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "README.md";
  link.click();
  URL.revokeObjectURL(url);
  statusMessage.textContent = "README.md downloaded.";
});

async function readProjectFile(file) {
  const content = await file.text();

  return {
    name: file.name,
    size: file.size,
    type: file.type,
    content
  };
}

async function syncProjectSources() {
  const githubUrl = githubUrlInput.value.trim();

  if (!selectedSourceFiles.length && !githubUrl) {
    selectedFiles = [];
    currentProjectContext = null;
    renderFileList([]);
    renderContextChips(null);
    renderEmptyPreview();
    downloadBar.classList.add("is-hidden");
    statusMessage.textContent = "Upload files to begin.";
    return;
  }

  statusMessage.textContent = "Reading files...";

  try {
    if (needsServerIngest(selectedSourceFiles, githubUrl)) {
      selectedFiles = await ingestProjectSources(selectedSourceFiles, githubUrl);
    } else {
      selectedFiles = await Promise.all(selectedSourceFiles.map(readProjectFile));
    }

    renderFileList(selectedFiles);
    currentProjectContext = extractProjectContext(selectedFiles, projectNotes.value.trim());
    renderContextChips(currentProjectContext);
    statusMessage.textContent = "Sources loaded. Generate the README when ready.";
  } catch (error) {
    statusMessage.textContent = error.message || "File reading failed.";
  }
}

function needsServerIngest(files, githubUrl) {
  return Boolean(githubUrl) || files.some((file) => file.name.toLowerCase().endsWith(".zip"));
}

function renderFileList(files) {
  fileCount.textContent = `${files.length} ${files.length === 1 ? "file" : "files"}`;

  if (!files.length) {
    fileList.innerHTML = `
      <li class="file-list-empty">
        <span class="file-empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path>
            <path d="M14 3v5h5"></path>
          </svg>
        </span>
        <span>No files uploaded yet</span>
      </li>
    `;
    return;
  }

  fileList.innerHTML = files
    .map((file) => `<li><strong>${escapeHtml(file.name)}</strong><span>${formatBytes(file.size)}</span></li>`)
    .join("");
}

function renderContextChips(projectContext) {
  if (!projectContext) {
    contextChips.innerHTML = [
      createChip("Project", "\u2014"),
      createChip("Tech Stack", "\u2014"),
      createChip("Files", "\u2014")
    ].join("");
    return;
  }

  const stackLabel = projectContext.techStack.length ? projectContext.techStack.join(", ") : "\u2014";
  const projectLabel = projectContext.projectName || "Untitled Project";
  const fileLabel = `${projectContext.files.length} uploaded`;

  contextChips.innerHTML = [
    createChip("Project", projectLabel),
    createChip("Tech Stack", stackLabel),
    createChip("Files", fileLabel)
  ].join("");
}

function createChip(label, value) {
  return `<span class="context-chip"><strong>${escapeHtml(label)}</strong><span>${escapeHtml(value)}</span></span>`;
}

function renderMarkdown(markdown) {
  output.innerHTML = markdownToHtml(markdown);
}

function renderEmptyPreview() {
  output.innerHTML = `
    <div class="preview-empty-state">
      <span class="preview-empty-illustration" aria-hidden="true">
        <svg viewBox="0 0 120 120" fill="none">
          <rect x="28" y="18" width="64" height="84" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"></rect>
          <path d="M43 43h34" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"></path>
          <path d="M43 57h34" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"></path>
          <path d="M43 71h24" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"></path>
        </svg>
      </span>
      <h1>Your README will appear here</h1>
      <p>Upload files, a zip, or a GitHub repo to see the rendered markdown preview.</p>
    </div>
  `;
}

function markdownToHtml(markdown) {
  const lines = markdown.replace(/\r/g, "").split("\n");
  const html = [];
  let inCodeBlock = false;
  let codeLines = [];
  let listItems = [];
  let paragraphLines = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (line.startsWith("```")) {
      flushParagraph();
      flushList();

      if (inCodeBlock) {
        html.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length;
      html.push(`<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      listItems.push(line.replace(/^[-*]\s+/, ""));
      continue;
    }

    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();

  if (inCodeBlock) {
    html.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }

  return html.join("");

  function flushParagraph() {
    if (!paragraphLines.length) {
      return;
    }

    html.push(`<p>${renderInlineMarkdown(paragraphLines.join(" "))}</p>`);
    paragraphLines = [];
  }

  function flushList() {
    if (!listItems.length) {
      return;
    }

    html.push(`<ul>${listItems.map((item) => `<li>${renderInlineMarkdown(item)}</li>`).join("")}</ul>`);
    listItems = [];
  }
}

function renderInlineMarkdown(text) {
  let value = escapeHtml(text);
  value = value.replace(/`([^`]+)`/g, "<code>$1</code>");
  value = value.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  value = value.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return value;
}

function formatBytes(value) {
  if (value < 1024) {
    return `${value} B`;
  }

  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }

  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function setLoadingState(isLoading, message) {
  generateBtn.disabled = isLoading;
  generateBtn.classList.toggle("is-loading", isLoading);
  generateSpinner.classList.toggle("visible", isLoading);
  generateBtnLabel.textContent = isLoading ? "Generating\u2026" : "Generate README";
  statusMessage.textContent = message;
}

function handleReset() {
  if (!resetConfirmationActive) {
    resetConfirmationActive = true;
    setResetButtonLabels("Are you sure?");
    clearTimeout(resetConfirmationTimeout);
    resetConfirmationTimeout = setTimeout(() => {
      resetConfirmationActive = false;
      setResetButtonLabelsToDefault();
    }, 3000);
    return;
  }

  clearTimeout(resetConfirmationTimeout);
  resetConfirmationActive = false;
  setResetButtonLabelsToDefault();
  resetProjectState();
}

function resetProjectState() {
  selectedFiles = [];
  selectedSourceFiles = [];
  currentProjectContext = null;
  currentMarkdown = "# Your README will appear here";
  fileInput.value = "";
  githubUrlInput.value = "";
  projectNotes.value = "";
  renderFileList([]);
  renderContextChips(null);
  renderEmptyPreview();
  downloadBar.classList.add("is-hidden");
  statusMessage.textContent = "Upload files to begin.";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setResetButtonLabels(value) {
  headerResetBtnLabel.textContent = value;
  outputResetBtnLabel.textContent = value;
}

function setResetButtonLabelsToDefault() {
  headerResetBtnLabel.textContent = "New Project";
  outputResetBtnLabel.textContent = "Start New Project";
}
