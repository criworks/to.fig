// UI script for Figma plugin

const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");
const progressContainer = document.getElementById("progressContainer");
const progressFill = document.getElementById("progressFill");
const progressText = document.getElementById("progressText");
const cancelBtn = document.getElementById("cancelBtn");
const statusDiv = document.getElementById("status");

let isProcessing = false;

// Show status message
function showStatus(message, type = "info") {
  statusDiv.textContent = message;
  statusDiv.className = `status show ${type}`;

  if (type === "success" || type === "error") {
    setTimeout(() => {
      statusDiv.className = "status";
    }, 5000);
  }
}

// Update progress
function updateProgress(current, total) {
  const percent = Math.round((current / total) * 100);
  progressFill.style.width = percent + "%";
  progressText.textContent = `Creating nodes: ${current} / ${total} (${percent}%)`;
}

// Handle file selection
function handleFile(file) {
  if (!file) return;

  if (!file.name.endsWith(".json")) {
    showStatus("Please select a JSON file", "error");
    return;
  }

  const reader = new FileReader();

  reader.onload = (e) => {
    try {
      const jsonData = JSON.parse(e.target.result);

      // Validate JSON structure
      if (!validateJSON(jsonData)) {
        showStatus("Invalid JSON structure", "error");
        return;
      }

      // Send to plugin code
      isProcessing = true;
      progressContainer.classList.add("show");
      cancelBtn.classList.add("show");

      parent.postMessage(
        {
          pluginMessage: {
            type: "import",
            data: jsonData,
          },
        },
        "*",
      );
    } catch (error) {
      showStatus("Invalid JSON file: " + error.message, "error");
    }
  };

  reader.onerror = () => {
    showStatus("Failed to read file", "error");
  };

  reader.readAsText(file);
}

// Validate JSON structure
function validateJSON(data) {
  if (!data || typeof data !== "object") {
    return false;
  }

  if (!data.meta || !data.tree) {
    showStatus("Missing required fields: meta, tree", "error");
    return false;
  }

  if (!Array.isArray(data.tree)) {
    showStatus("tree must be an array", "error");
    return false;
  }

  if (data.tree.length === 0) {
    showStatus("tree is empty", "error");
    return false;
  }

  // Validate first node has required fields
  const firstNode = data.tree[0];
  if (
    !firstNode.id ||
    !firstNode.tag ||
    !firstNode.bounds ||
    !firstNode.styles
  ) {
    showStatus(
      "Invalid node structure: missing id, tag, bounds, or styles",
      "error",
    );
    return false;
  }

  return true;
}

// Drop zone events
dropZone.addEventListener("click", () => {
  if (!isProcessing) {
    fileInput.click();
  }
});

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  e.stopPropagation();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", (e) => {
  e.preventDefault();
  e.stopPropagation();
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  e.stopPropagation();
  dropZone.classList.remove("dragover");

  if (isProcessing) return;

  const files = e.dataTransfer.files;
  if (files.length > 0) {
    handleFile(files[0]);
  }
});

// File input change
fileInput.addEventListener("change", (e) => {
  if (e.target.files.length > 0) {
    handleFile(e.target.files[0]);
  }
});

// Cancel button
cancelBtn.addEventListener("click", () => {
  parent.postMessage({ pluginMessage: { type: "cancel" } }, "*");
  isProcessing = false;
  progressContainer.classList.remove("show");
  cancelBtn.classList.remove("show");
  showStatus("Import cancelled", "error");
});

// Listen for messages from plugin code
window.onmessage = (event) => {
  const msg = event.data.pluginMessage;

  if (msg.type === "progress") {
    updateProgress(msg.current, msg.total);
  }

  if (msg.type === "complete") {
    isProcessing = false;
    progressContainer.classList.remove("show");
    cancelBtn.classList.remove("show");
    showStatus(`✓ Successfully created ${msg.count} elements`, "success");
  }

  if (msg.type === "error") {
    isProcessing = false;
    progressContainer.classList.remove("show");
    cancelBtn.classList.remove("show");
    showStatus("Error: " + msg.message, "error");
  }
};
