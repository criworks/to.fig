// Content script - injected into web pages
// IMPROVED VERSION with better text extraction, styles, and debugging

let isSelectMode = false;
let hoveredElement = null;
let highlightOverlay = null;

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "captureFullPage") {
    try {
      console.log("[DOM2Figma] Starting full page capture...");
      const data = captureDOMTree(document.body, "fullPage");
      console.log("[DOM2Figma] Captured", data.tree.length, "nodes");
      sendResponse({ success: true, data });
    } catch (error) {
      console.error("[DOM2Figma] Capture error:", error);
      sendResponse({ success: false, error: error.message });
    }
    return true;
  }

  if (request.action === "captureElement") {
    enableSelectMode();
    sendResponse({ success: true });
    return true;
  }

  if (request.action === "captureViewport") {
    try {
      console.log("[DOM2Figma] Starting viewport capture...");
      const data = captureDOMTree(document.body, "viewport", true);
      console.log("[DOM2Figma] Captured", data.tree.length, "visible nodes");
      sendResponse({ success: true, data });
    } catch (error) {
      console.error("[DOM2Figma] Capture error:", error);
      sendResponse({ success: false, error: error.message });
    }
    return true;
  }
});

// ========================================
// ELEMENT SELECTION MODE
// ========================================

function enableSelectMode() {
  isSelectMode = true;
  document.body.style.cursor = "crosshair";

  // Create highlight overlay
  createHighlightOverlay();

  document.addEventListener("mouseover", handleMouseOver, true);
  document.addEventListener("mouseout", handleMouseOut, true);
  document.addEventListener("click", handleClick, true);
  document.addEventListener("keydown", handleKeyDown, true);
}

function disableSelectMode() {
  isSelectMode = false;
  document.body.style.cursor = "";
  removeHighlightOverlay();

  document.removeEventListener("mouseover", handleMouseOver, true);
  document.removeEventListener("mouseout", handleMouseOut, true);
  document.removeEventListener("click", handleClick, true);
  document.removeEventListener("keydown", handleKeyDown, true);
}

function createHighlightOverlay() {
  highlightOverlay = document.createElement("div");
  highlightOverlay.id = "dom2figma-highlight";
  highlightOverlay.style.cssText = `
    position: fixed;
    pointer-events: none;
    border: 2px solid #0066ff;
    background: rgba(0, 102, 255, 0.1);
    z-index: 999999;
    transition: all 0.1s ease;
  `;
  document.body.appendChild(highlightOverlay);
}

function removeHighlightOverlay() {
  if (highlightOverlay && highlightOverlay.parentNode) {
    highlightOverlay.parentNode.removeChild(highlightOverlay);
  }
  highlightOverlay = null;
}

function handleMouseOver(e) {
  if (!isSelectMode) return;
  e.stopPropagation();
  hoveredElement = e.target;

  if (highlightOverlay && hoveredElement) {
    const bounds = hoveredElement.getBoundingClientRect();
    highlightOverlay.style.left = bounds.left + "px";
    highlightOverlay.style.top = bounds.top + "px";
    highlightOverlay.style.width = bounds.width + "px";
    highlightOverlay.style.height = bounds.height + "px";
    highlightOverlay.style.display = "block";
  }
}

function handleMouseOut(e) {
  if (!isSelectMode) return;
  e.stopPropagation();
}

function handleKeyDown(e) {
  if (!isSelectMode) return;
  if (e.key === "Escape") {
    disableSelectMode();
  }
}

function handleClick(e) {
  if (!isSelectMode) return;
  e.preventDefault();
  e.stopPropagation();

  const element = hoveredElement || e.target;
  disableSelectMode();

  // Capture and download
  try {
    console.log("[DOM2Figma] Capturing element:", element.tagName);
    const data = captureDOMTree(element, "element");
    console.log("[DOM2Figma] Captured", data.tree.length, "nodes");

    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
    const filename = `dom-capture-${timestamp}.json`;
    downloadJSON(data, filename);
  } catch (error) {
    console.error("[DOM2Figma] Capture error:", error);
    alert("Error capturing element: " + error.message);
  }
}

// ========================================
// MAIN CAPTURE FUNCTION
// ========================================

function captureDOMTree(rootElement, mode, viewportOnly = false) {
  const tree = [];
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  const metadata = {
    url: window.location.href,
    title: document.title,
    viewport: {
      width: viewportWidth,
      height: viewportHeight,
    },
    scrollPosition: {
      x: window.scrollX,
      y: window.scrollY,
    },
    captureMode: mode,
    timestamp: new Date().toISOString(),
    userAgent: navigator.userAgent,
  };

  let nodeIdCounter = 0;
  const elementMap = new Map(); // Track element -> nodeId mapping

  function traverse(element, parentId = null, depth = 0) {
    // Limit depth to prevent infinite recursion
    if (depth > 50) {
      console.warn("[DOM2Figma] Max depth reached, stopping traversal");
      return null;
    }

    // Skip non-visual elements
    if (
      !shouldCaptureElement(
        element,
        viewportOnly,
        viewportWidth,
        viewportHeight,
      )
    ) {
      // But still traverse children - parent might be invisible but children visible
      for (let child of element.children) {
        traverse(child, parentId, depth + 1);
      }
      return null;
    }

    const nodeId = `node-${nodeIdCounter++}`;
    elementMap.set(element, nodeId);

    const bounds = element.getBoundingClientRect();
    const styles = window.getComputedStyle(element);

    // Extract all relevant styles
    const relevantStyles = extractStyles(element, styles);

    // ========================================
    // FIX #1: IMPROVED TEXT EXTRACTION
    // ========================================
    const content = extractTextContent(element);

    // Get additional element info
    const elementInfo = extractElementInfo(element);

    // ========================================
    // NUEVO: Detectar si es un icono
    // ========================================
    let iconData = null;
    if (window.__DOM2FIGMA_ICONS__) {
      const iconInfo = window.__DOM2FIGMA_ICONS__.isIconElement(element);
      if (iconInfo.isIcon) {
        // Es un icono - extraerlo
        try {
          // Usamos versión síncrona para SVG inline, async para otros
          if (iconInfo.type === "svg-inline") {
            iconData = window.__DOM2FIGMA_ICONS__.extractInlineSVG(element);
          } else if (
            iconInfo.type === "font-awesome" ||
            iconInfo.type === "material-icons"
          ) {
            iconData = window.__DOM2FIGMA_ICONS__.getIconFontSVG
              ? window.__DOM2FIGMA_ICONS__.getIconFontSVG(iconInfo, element)
              : null;
          }
          // Para SVG externos, los marcamos para procesar después
          else if (
            iconInfo.type === "svg-img" ||
            iconInfo.type === "svg-background"
          ) {
            iconData = {
              type: "icon",
              originalType: iconInfo.type,
              src: iconInfo.src || iconInfo.backgroundImage,
              needsFetch: true,
              width: element.getBoundingClientRect().width,
              height: element.getBoundingClientRect().height,
            };
          }
        } catch (error) {
          console.warn("[DOM2Figma] Failed to extract icon:", error);
        }
      }
    }

    const node = {
      id: nodeId,
      tag: element.tagName.toLowerCase(),
      parentId,
      bounds: {
        x: Math.round(bounds.left + window.scrollX),
        y: Math.round(bounds.top + window.scrollY),
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
      },
      // Also store viewport-relative bounds
      viewportBounds: {
        x: Math.round(bounds.left),
        y: Math.round(bounds.top),
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
      },
      styles: relevantStyles,
      content,
      ...elementInfo,
      // NUEVO: Añadir datos de icono si existe
      icon: iconData,
      children: [],
    };

    tree.push(node);

    // Traverse children
    for (let child of element.children) {
      const childId = traverse(child, nodeId, depth + 1);
      if (childId) {
        node.children.push(childId);
      }
    }

    return nodeId;
  }

  traverse(rootElement);

  // Post-process: calculate relative positions
  for (let node of tree) {
    if (node.parentId) {
      const parent = tree.find((n) => n.id === node.parentId);
      if (parent) {
        node.relativePosition = {
          x: node.bounds.x - parent.bounds.x,
          y: node.bounds.y - parent.bounds.y,
        };
      }
    }
  }

  return {
    meta: metadata,
    tree,
  };
}

// ========================================
// FIX #1: IMPROVED TEXT EXTRACTION
// ========================================

function extractTextContent(element) {
  const tag = element.tagName.toLowerCase();

  // For input elements, get value and placeholder
  if (tag === "input") {
    return (
      element.value ||
      element.placeholder ||
      element.getAttribute("aria-label") ||
      null
    );
  }

  // For textarea
  if (tag === "textarea") {
    return (
      element.value ||
      element.placeholder ||
      element.getAttribute("aria-label") ||
      null
    );
  }

  // For select, get selected option text
  if (tag === "select") {
    const selectedOption = element.options[element.selectedIndex];
    return selectedOption
      ? selectedOption.text
      : element.getAttribute("aria-label");
  }

  // For button, get text content
  if (tag === "button") {
    return (
      element.textContent.trim() || element.getAttribute("aria-label") || null
    );
  }

  // For images, get alt text
  if (tag === "img") {
    return element.alt || element.getAttribute("aria-label") || null;
  }

  // For links and other text elements - get direct text content
  // First try: Only direct text nodes (not nested elements)
  let directText = "";
  for (let child of element.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      directText += child.textContent;
    }
  }
  directText = directText.trim();

  if (directText) {
    return directText;
  }

  // Second try: If no direct text, use innerText for leaf nodes
  // (nodes with no element children, only text)
  if (element.children.length === 0) {
    const innerText = element.innerText || element.textContent;
    if (innerText) {
      return innerText.trim();
    }
  }

  // For elements that typically contain text, try textContent as last resort
  const textTags = [
    "p",
    "span",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "a",
    "li",
    "label",
    "td",
    "th",
    "dt",
    "dd",
    "figcaption",
    "blockquote",
    "cite",
    "q",
    "abbr",
    "code",
    "pre",
    "small",
    "strong",
    "em",
    "b",
    "i",
    "mark",
  ];

  if (textTags.includes(tag) && element.children.length === 0) {
    return element.textContent.trim() || null;
  }

  return null;
}

// Extract additional element information
function extractElementInfo(element) {
  const info = {};
  const tag = element.tagName.toLowerCase();

  // Class name (useful for debugging)
  if (element.className && typeof element.className === "string") {
    info.className = element.className.trim().substring(0, 100); // Limit length
  }

  // Element ID
  if (element.id) {
    info.elementId = element.id;
  }

  // For images
  if (tag === "img") {
    info.src = element.src;
    info.alt = element.alt;
  }

  // For links
  if (tag === "a") {
    info.href = element.href;
  }

  // For inputs
  if (tag === "input") {
    info.inputType = element.type;
    info.placeholder = element.placeholder;
  }

  // ARIA attributes
  const ariaLabel = element.getAttribute("aria-label");
  if (ariaLabel) {
    info.ariaLabel = ariaLabel;
  }

  return info;
}

// ========================================
// ELEMENT FILTERING
// ========================================

function shouldCaptureElement(
  element,
  viewportOnly,
  viewportWidth,
  viewportHeight,
) {
  if (!element || element.nodeType !== Node.ELEMENT_NODE) {
    return false;
  }

  const tag = element.tagName.toLowerCase();

  // Always skip these tags
  const skipTags = [
    "script",
    "style",
    "noscript",
    "meta",
    "link",
    "head",
    "template",
    "slot",
  ];
  if (skipTags.includes(tag)) {
    return false;
  }

  // Skip our own overlay
  if (element.id === "dom2figma-highlight") {
    return false;
  }

  const styles = window.getComputedStyle(element);

  // Skip elements with display: none
  if (styles.display === "none") {
    return false;
  }

  // Skip elements with visibility: hidden (but children might be visible)
  if (styles.visibility === "hidden") {
    return false;
  }

  const bounds = element.getBoundingClientRect();

  // Skip elements with zero size
  if (bounds.width < 1 || bounds.height < 1) {
    return false;
  }

  // If viewport only mode, skip elements outside viewport
  if (viewportOnly) {
    if (
      bounds.right < 0 ||
      bounds.bottom < 0 ||
      bounds.left > viewportWidth ||
      bounds.top > viewportHeight
    ) {
      return false;
    }
  }

  // For divs and spans without visual styles, still capture if they have children
  // This ensures proper hierarchy
  if ((tag === "div" || tag === "span") && !hasVisualStyles(styles)) {
    // Check if it has visible children
    if (element.children.length === 0 && !element.textContent.trim()) {
      return false;
    }
  }

  return true;
}

// Check if element has visual styles
function hasVisualStyles(styles) {
  // Has background color (not transparent)
  if (styles.backgroundColor && !isTransparentColor(styles.backgroundColor)) {
    return true;
  }

  // Has background image
  if (styles.backgroundImage && styles.backgroundImage !== "none") {
    return true;
  }

  // Has any border
  const borderWidths = [
    parseFloat(styles.borderTopWidth),
    parseFloat(styles.borderRightWidth),
    parseFloat(styles.borderBottomWidth),
    parseFloat(styles.borderLeftWidth),
  ];
  if (borderWidths.some((w) => w > 0)) {
    return true;
  }

  // Has box shadow
  if (styles.boxShadow && styles.boxShadow !== "none") {
    return true;
  }

  // Has border radius
  if (styles.borderRadius && parseFloat(styles.borderRadius) > 0) {
    return true;
  }

  // Has outline
  if (styles.outlineWidth && parseFloat(styles.outlineWidth) > 0) {
    return true;
  }

  // Has transform
  if (styles.transform && styles.transform !== "none") {
    return true;
  }

  // Has filter effects
  if (styles.filter && styles.filter !== "none") {
    return true;
  }

  // Has backdrop filter
  if (styles.backdropFilter && styles.backdropFilter !== "none") {
    return true;
  }

  return false;
}

// Check if a color is transparent
function isTransparentColor(color) {
  if (!color) return true;
  if (color === "transparent") return true;
  if (color === "rgba(0, 0, 0, 0)") return true;

  // Check for rgba with 0 alpha
  const match = color.match(/rgba\([^)]+,\s*([\d.]+)\s*\)/);
  if (match && parseFloat(match[1]) === 0) {
    return true;
  }

  return false;
}

// ========================================
// FIX #3: IMPROVED STYLE EXTRACTION
// ========================================

function extractStyles(element, styles) {
  const relevant = {};
  const tag = element.tagName.toLowerCase();

  // ========================================
  // LAYOUT PROPERTIES
  // ========================================
  relevant.display = styles.display;
  relevant.position = styles.position;

  // Flexbox properties
  if (styles.display === "flex" || styles.display === "inline-flex") {
    relevant.flexDirection = styles.flexDirection;
    relevant.flexWrap = styles.flexWrap;
    relevant.justifyContent = styles.justifyContent;
    relevant.alignItems = styles.alignItems;
    relevant.alignContent = styles.alignContent;
    relevant.gap = styles.gap;
    relevant.rowGap = styles.rowGap;
    relevant.columnGap = styles.columnGap;
  }

  // Grid properties
  if (styles.display === "grid" || styles.display === "inline-grid") {
    relevant.gridTemplateColumns = styles.gridTemplateColumns;
    relevant.gridTemplateRows = styles.gridTemplateRows;
    relevant.gap = styles.gap;
    relevant.rowGap = styles.rowGap;
    relevant.columnGap = styles.columnGap;
  }

  // Overflow
  relevant.overflow = styles.overflow;
  relevant.overflowX = styles.overflowX;
  relevant.overflowY = styles.overflowY;

  // ========================================
  // BACKGROUND
  // ========================================
  if (styles.backgroundColor && !isTransparentColor(styles.backgroundColor)) {
    relevant.backgroundColor = styles.backgroundColor; // Keep original format
  }

  if (styles.backgroundImage && styles.backgroundImage !== "none") {
    relevant.hasBackgroundImage = true;
    relevant.backgroundImage = styles.backgroundImage.substring(0, 200); // Truncate long URLs
    relevant.backgroundSize = styles.backgroundSize;
    relevant.backgroundPosition = styles.backgroundPosition;
    relevant.backgroundRepeat = styles.backgroundRepeat;
  }

  // ========================================
  // FIX #3: INDIVIDUAL BORDER PROPERTIES
  // ========================================
  // Border widths
  const borderTopWidth = parseFloat(styles.borderTopWidth) || 0;
  const borderRightWidth = parseFloat(styles.borderRightWidth) || 0;
  const borderBottomWidth = parseFloat(styles.borderBottomWidth) || 0;
  const borderLeftWidth = parseFloat(styles.borderLeftWidth) || 0;

  if (
    borderTopWidth > 0 ||
    borderRightWidth > 0 ||
    borderBottomWidth > 0 ||
    borderLeftWidth > 0
  ) {
    relevant.borderTopWidth = styles.borderTopWidth;
    relevant.borderRightWidth = styles.borderRightWidth;
    relevant.borderBottomWidth = styles.borderBottomWidth;
    relevant.borderLeftWidth = styles.borderLeftWidth;

    // General border width (for backwards compatibility)
    relevant.borderWidth = styles.borderWidth;

    // Border colors
    relevant.borderTopColor = styles.borderTopColor;
    relevant.borderRightColor = styles.borderRightColor;
    relevant.borderBottomColor = styles.borderBottomColor;
    relevant.borderLeftColor = styles.borderLeftColor;
    relevant.borderColor = styles.borderColor;

    // Border styles
    relevant.borderTopStyle = styles.borderTopStyle;
    relevant.borderRightStyle = styles.borderRightStyle;
    relevant.borderBottomStyle = styles.borderBottomStyle;
    relevant.borderLeftStyle = styles.borderLeftStyle;
    relevant.borderStyle = styles.borderStyle;
  }

  // ========================================
  // FIX #4: INDIVIDUAL BORDER RADIUS
  // ========================================
  const radiusProps = [
    "borderTopLeftRadius",
    "borderTopRightRadius",
    "borderBottomLeftRadius",
    "borderBottomRightRadius",
  ];

  let hasRadius = false;
  for (let prop of radiusProps) {
    if (parseFloat(styles[prop]) > 0) {
      hasRadius = true;
      break;
    }
  }

  if (hasRadius) {
    relevant.borderRadius = styles.borderRadius;
    relevant.borderTopLeftRadius = styles.borderTopLeftRadius;
    relevant.borderTopRightRadius = styles.borderTopRightRadius;
    relevant.borderBottomLeftRadius = styles.borderBottomLeftRadius;
    relevant.borderBottomRightRadius = styles.borderBottomRightRadius;
  }

  // ========================================
  // SPACING
  // ========================================
  relevant.padding = styles.padding;
  relevant.paddingTop = styles.paddingTop;
  relevant.paddingRight = styles.paddingRight;
  relevant.paddingBottom = styles.paddingBottom;
  relevant.paddingLeft = styles.paddingLeft;

  relevant.margin = styles.margin;
  relevant.marginTop = styles.marginTop;
  relevant.marginRight = styles.marginRight;
  relevant.marginBottom = styles.marginBottom;
  relevant.marginLeft = styles.marginLeft;

  // ========================================
  // TYPOGRAPHY (for text elements)
  // ========================================
  const textTags = [
    "p",
    "span",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "a",
    "li",
    "label",
    "button",
    "input",
    "textarea",
    "td",
    "th",
    "dt",
    "dd",
    "figcaption",
    "blockquote",
    "cite",
    "q",
    "code",
    "pre",
    "small",
    "strong",
    "em",
    "b",
    "i",
  ];

  if (textTags.includes(tag) || element.textContent.trim()) {
    relevant.fontSize = styles.fontSize;
    relevant.fontWeight = styles.fontWeight;
    relevant.fontFamily = styles.fontFamily;
    relevant.fontStyle = styles.fontStyle;
    relevant.lineHeight = styles.lineHeight;
    relevant.letterSpacing = styles.letterSpacing;
    relevant.textAlign = styles.textAlign;
    relevant.textDecoration = styles.textDecoration;
    relevant.textTransform = styles.textTransform;
    relevant.whiteSpace = styles.whiteSpace;
    relevant.wordBreak = styles.wordBreak;

    if (styles.color) {
      relevant.color = styles.color; // Keep original format
    }
  }

  // ========================================
  // EFFECTS
  // ========================================
  // Box shadow (keep original format for proper parsing)
  if (styles.boxShadow && styles.boxShadow !== "none") {
    relevant.boxShadow = styles.boxShadow;
  }

  // Text shadow
  if (styles.textShadow && styles.textShadow !== "none") {
    relevant.textShadow = styles.textShadow;
  }

  // Opacity
  if (styles.opacity && parseFloat(styles.opacity) < 1) {
    relevant.opacity = styles.opacity;
  }

  // ========================================
  // FIX #5: TRANSFORM PROPERTIES
  // ========================================
  if (styles.transform && styles.transform !== "none") {
    relevant.transform = styles.transform;
    relevant.transformOrigin = styles.transformOrigin;
  }

  // Filter effects
  if (styles.filter && styles.filter !== "none") {
    relevant.filter = styles.filter;
  }

  // Backdrop filter (for glassmorphism effects)
  if (styles.backdropFilter && styles.backdropFilter !== "none") {
    relevant.backdropFilter = styles.backdropFilter;
  }

  // Mix blend mode
  if (styles.mixBlendMode && styles.mixBlendMode !== "normal") {
    relevant.mixBlendMode = styles.mixBlendMode;
  }

  // ========================================
  // Z-INDEX (for layering)
  // ========================================
  if (styles.zIndex && styles.zIndex !== "auto") {
    relevant.zIndex = styles.zIndex;
  }

  // ========================================
  // CURSOR (useful info)
  // ========================================
  if (styles.cursor && styles.cursor !== "auto") {
    relevant.cursor = styles.cursor;
  }

  return relevant;
}

// ========================================
// UTILITY FUNCTIONS
// ========================================

// Convert rgb/rgba to hex (optional, keep for compatibility)
function rgbToHex(rgb) {
  if (!rgb || rgb === "transparent") return null;

  // Already hex
  if (rgb.startsWith("#")) return rgb;

  const match = rgb.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (!match) return null;

  const r = parseInt(match[1]);
  const g = parseInt(match[2]);
  const b = parseInt(match[3]);

  return (
    "#" +
    [r, g, b]
      .map((x) => {
        const hex = x.toString(16);
        return hex.length === 1 ? "0" + hex : hex;
      })
      .join("")
  );
}

// Download JSON file
function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  console.log("[DOM2Figma] Downloaded:", filename);
}

// ========================================
// DEBUG HELPERS
// ========================================

// Expose for debugging in console
window.__DOM2FIGMA_DEBUG__ = {
  captureElement: (selector) => {
    const element = document.querySelector(selector);
    if (element) {
      return captureDOMTree(element, "debug");
    }
    return null;
  },
  captureFullPage: () => {
    return captureDOMTree(document.body, "fullPage");
  },
  testStyles: (selector) => {
    const element = document.querySelector(selector);
    if (element) {
      const styles = window.getComputedStyle(element);
      return extractStyles(element, styles);
    }
    return null;
  },
};

console.log(
  "[DOM2Figma] Content script loaded. Debug available at window.__DOM2FIGMA_DEBUG__",
);
