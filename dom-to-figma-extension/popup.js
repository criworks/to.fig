// DOM to Figma - Popup Script

document.addEventListener("DOMContentLoaded", () => {
  // Elements
  const btnViewport = document.getElementById("btn-viewport");
  const btnFullpage = document.getElementById("btn-fullpage");
  const btnElement = document.getElementById("btn-element");
  const btnHelp = document.getElementById("btn-help");

  const statusEl = document.getElementById("status");
  const statusIcon = document.getElementById("status-icon");
  const statusText = document.getElementById("status-text");

  const progressContainer = document.getElementById("progress-container");
  const progressFill = document.getElementById("progress-fill");
  const progressText = document.getElementById("progress-text");

  // Options
  const optHidden = document.getElementById("opt-hidden");
  const optImages = document.getElementById("opt-images");
  const optDeep = document.getElementById("opt-deep");

  // Load saved options
  loadOptions();

  // ========================================
  // EVENT LISTENERS
  // ========================================

  btnViewport.addEventListener("click", () => {
    captureAction("captureViewport");
  });

  btnFullpage.addEventListener("click", () => {
    captureAction("captureFullPage");
  });

  btnElement.addEventListener("click", () => {
    captureAction("captureElement");
  });

  btnHelp.addEventListener("click", (e) => {
    e.preventDefault();
    showHelp();
  });

  // Save options when changed
  [optHidden, optImages, optDeep].forEach((opt) => {
    opt.addEventListener("change", saveOptions);
  });

  // ========================================
  // CAPTURE FUNCTIONS
  // ========================================

  async function captureAction(action) {
    // Disable buttons
    setButtonsEnabled(false);

    if (action === "captureElement") {
      showStatus(
        "info",
        "Click on an element in the page to capture it. Press ESC to cancel.",
      );

      // Send message and close popup
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        await chrome.tabs.sendMessage(tab.id, {
          action: "captureElement",
          options: getOptions(),
        });

        // Close popup after small delay
        setTimeout(() => {
          window.close();
        }, 500);
      } catch (error) {
        showStatus(
          "error",
          "Failed to start element selection: " + error.message,
        );
        setButtonsEnabled(true);
      }
      return;
    }

    // For viewport and fullpage capture
    showStatus("loading", "Capturing page...");
    showProgress(0, "Analyzing DOM...");

    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });

      // Check if we can inject into this tab
      if (
        tab.url.startsWith("chrome://") ||
        tab.url.startsWith("chrome-extension://")
      ) {
        throw new Error("Cannot capture browser internal pages");
      }

      const response = await chrome.tabs.sendMessage(tab.id, {
        action: action,
        options: getOptions(),
      });

      if (response && response.success) {
        const data = response.data;
        const nodeCount = data.tree.length;

        showProgress(100, `Captured ${nodeCount} elements`);

        // Download the file
        downloadJSON(data, generateFilename(action));

        showStatus(
          "success",
          `✓ Captured ${nodeCount} elements. JSON file downloaded!`,
        );
      } else {
        throw new Error(response?.error || "Unknown error");
      }
    } catch (error) {
      console.error("Capture error:", error);
      showStatus("error", "Capture failed: " + error.message);
    }

    hideProgress();
    setButtonsEnabled(true);
  }

  // ========================================
  // UI HELPERS
  // ========================================

  function showStatus(type, message) {
    statusEl.className = "status show " + type;

    // Set icon based on type
    if (type === "loading") {
      statusIcon.innerHTML = '<div class="spinner"></div>';
    } else if (type === "success") {
      statusIcon.innerHTML = `
        <svg class="status-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
      `;
    } else if (type === "error") {
      statusIcon.innerHTML = `
        <svg class="status-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <line x1="15" y1="9" x2="9" y2="15"/>
          <line x1="9" y1="9" x2="15" y2="15"/>
        </svg>
      `;
    } else {
      statusIcon.innerHTML = `
        <svg class="status-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="16" x2="12" y2="12"/>
          <line x1="12" y1="8" x2="12.01" y2="8"/>
        </svg>
      `;
    }

    statusText.textContent = message;
  }

  function hideStatus() {
    statusEl.className = "status";
  }

  function showProgress(percent, text) {
    progressContainer.className = "progress-container show";
    progressFill.style.width = percent + "%";
    progressText.textContent = text;
  }

  function hideProgress() {
    setTimeout(() => {
      progressContainer.className = "progress-container";
    }, 1000);
  }

  function setButtonsEnabled(enabled) {
    btnViewport.disabled = !enabled;
    btnFullpage.disabled = !enabled;
    btnElement.disabled = !enabled;
  }

  function showHelp() {
    chrome.tabs.create({
      url: "https://github.com/your-repo/dom-to-figma#readme",
    });
  }

  // ========================================
  // OPTIONS
  // ========================================

  function getOptions() {
    return {
      includeHidden: optHidden.checked,
      captureImages: optImages.checked,
      deepCapture: optDeep.checked,
    };
  }

  function saveOptions() {
    const options = getOptions();
    chrome.storage.local.set({ dom2figmaOptions: options });
  }

  function loadOptions() {
    chrome.storage.local.get("dom2figmaOptions", (result) => {
      if (result.dom2figmaOptions) {
        optHidden.checked = result.dom2figmaOptions.includeHidden || false;
        optImages.checked = result.dom2figmaOptions.captureImages !== false;
        optDeep.checked = result.dom2figmaOptions.deepCapture !== false;
      }
    });
  }

  // ========================================
  // UTILITIES
  // ========================================

  function generateFilename(action) {
    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
    const type = action === "captureViewport" ? "viewport" : "fullpage";
    return `dom-capture-${type}-${timestamp}.json`;
  }

  function downloadJSON(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);

    chrome.downloads.download(
      {
        url: url,
        filename: filename,
        saveAs: false,
      },
      (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error("Download error:", chrome.runtime.lastError);
          // Fallback: open in new tab
          chrome.tabs.create({ url: url });
        }
      },
    );
  }
});
