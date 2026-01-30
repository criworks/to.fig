// DOM to Figma - Background Service Worker
// FIXED VERSION - handles missing APIs gracefully

"use strict";

// ========================================
// INSTALLATION HANDLER
// ========================================

chrome.runtime.onInstalled.addListener((details) => {
  console.log("[DOM2Figma] onInstalled event:", details.reason);

  if (details.reason === "install") {
    console.log("[DOM2Figma] Extension installed");

    // Set default options
    chrome.storage.local.set({
      dom2figmaOptions: {
        includeHidden: false,
        captureImages: true,
        deepCapture: true,
      },
    });

    // Create context menu
    createContextMenu();
  } else if (details.reason === "update") {
    console.log(
      "[DOM2Figma] Extension updated to version",
      chrome.runtime.getManifest().version,
    );

    // Recreate context menu on update
    createContextMenu();
  }
});

// ========================================
// CONTEXT MENU (with safety checks)
// ========================================

function createContextMenu() {
  // Check if contextMenus API is available
  if (!chrome.contextMenus) {
    console.warn("[DOM2Figma] contextMenus API not available");
    return;
  }

  // Remove existing menu items first to avoid duplicates
  chrome.contextMenus.removeAll(() => {
    if (chrome.runtime.lastError) {
      console.warn(
        "[DOM2Figma] removeAll error:",
        chrome.runtime.lastError.message,
      );
      return;
    }

    chrome.contextMenus.create(
      {
        id: "dom2figma-capture-element",
        title: "Capture this element for Figma",
        contexts: ["all"],
      },
      () => {
        if (chrome.runtime.lastError) {
          console.warn(
            "[DOM2Figma] Context menu create error:",
            chrome.runtime.lastError.message,
          );
        } else {
          console.log("[DOM2Figma] Context menu created successfully");
        }
      },
    );
  });
}

// Context menu click handler - ONLY if API exists
if (chrome.contextMenus && chrome.contextMenus.onClicked) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    console.log("[DOM2Figma] Context menu clicked:", info.menuItemId);

    if (info.menuItemId === "dom2figma-capture-element") {
      if (tab && tab.id) {
        chrome.tabs
          .sendMessage(tab.id, { action: "captureElement" })
          .catch((error) => {
            console.error("[DOM2Figma] Failed to send message:", error);
          });
      }
    }
  });
} else {
  console.warn("[DOM2Figma] contextMenus.onClicked not available");
}

// ========================================
// MESSAGE HANDLER
// ========================================

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log("[DOM2Figma] Message received:", request.action);

  if (request.action === "downloadJSON") {
    handleDownload(request.data, request.filename)
      .then(() => sendResponse({ success: true }))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true; // Keep channel open for async response
  }

  if (request.action === "getTabInfo") {
    chrome.tabs
      .query({ active: true, currentWindow: true })
      .then((tabs) => {
        if (tabs[0]) {
          sendResponse({
            url: tabs[0].url,
            title: tabs[0].title,
          });
        } else {
          sendResponse({ error: "No active tab" });
        }
      })
      .catch((error) => {
        sendResponse({ error: error.message });
      });
    return true;
  }

  return false;
});

// ========================================
// DOWNLOAD HANDLER
// ========================================

async function handleDownload(data, filename) {
  try {
    const jsonString = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonString], { type: "application/json" });

    // Convert blob to data URL
    const dataUrl = await blobToDataUrl(blob);

    // Download the file
    await chrome.downloads.download({
      url: dataUrl,
      filename: filename || "dom-capture.json",
      saveAs: false,
    });

    console.log("[DOM2Figma] Download started:", filename);
  } catch (error) {
    console.error("[DOM2Figma] Download error:", error);
    throw error;
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Failed to read blob"));
    reader.readAsDataURL(blob);
  });
}

// ========================================
// STARTUP
// ========================================

console.log("[DOM2Figma] Service worker started");

// Try to create context menu on startup
try {
  createContextMenu();
} catch (error) {
  console.warn("[DOM2Figma] Failed to create context menu on startup:", error);
}
