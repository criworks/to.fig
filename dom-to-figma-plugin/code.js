// Main plugin code for Figma
// ES5/ES6 Compatible - No optional chaining (?.) or nullish coalescing (??)

figma.showUI(__html__, { width: 400, height: 500 });

var isCancelled = false;

// Listen for messages from UI
figma.ui.onmessage = async function (msg) {
  if (msg.type === "cancel") {
    isCancelled = true;
    return;
  }

  if (msg.type === "import") {
    try {
      isCancelled = false;
      await importDOMTree(msg.data);
    } catch (error) {
      figma.ui.postMessage({
        type: "error",
        message: error.message,
      });
      console.error("Import error:", error);
    }
  }
};

// ========================================
// MAIN IMPORT FUNCTION
// ========================================

async function importDOMTree(data) {
  var meta = data.meta;
  var tree = data.tree;

  if (!tree || tree.length === 0) {
    throw new Error("Empty tree");
  }

  console.log("Starting import:", tree.length, "nodes");

  // Create a map of DOM nodes for quick lookup
  var domNodeMap = {};
  for (var i = 0; i < tree.length; i++) {
    domNodeMap[tree[i].id] = tree[i];
  }

  // Create a container frame for the entire import
  var containerFrame = figma.createFrame();

  // Extract hostname from URL manually
  var hostname = "imported-page";
  try {
    var urlMatch = meta.url.match(/https?:\/\/([^\/]+)/);
    if (urlMatch) {
      hostname = urlMatch[1];
    }
  } catch (e) {
    console.warn("Could not parse URL:", e);
  }

  containerFrame.name = "Import from " + hostname;
  containerFrame.resize(meta.viewport.width, meta.viewport.height);
  containerFrame.x = figma.viewport.center.x - meta.viewport.width / 2;
  containerFrame.y = figma.viewport.center.y - meta.viewport.height / 2;

  // NO background, NO clipping
  containerFrame.fills = [];
  containerFrame.clipsContent = false;

  // Map to store created nodes by their ID
  var nodeMap = {};

  // Step 1: Create all nodes first
  var processed = 0;
  var total = tree.length;

  for (var i = 0; i < tree.length; i++) {
    var domNode = tree[i];

    if (isCancelled) {
      containerFrame.remove();
      figma.ui.postMessage({ type: "error", message: "Cancelled by user" });
      return;
    }

    try {
      var figmaNode = await createNodeByType(domNode);
      if (figmaNode) {
        nodeMap[domNode.id] = figmaNode;
      }
    } catch (error) {
      console.warn("Failed to create node", domNode.id, error);
    }

    processed++;

    if (processed % 10 === 0 || processed === total) {
      figma.ui.postMessage({
        type: "progress",
        current: processed,
        total: total,
      });
    }
  }

  console.log("Created", Object.keys(nodeMap).length, "nodes");

  // Step 2: Build hierarchy
  for (var i = 0; i < tree.length; i++) {
    var domNode = tree[i];

    if (isCancelled) {
      containerFrame.remove();
      return;
    }

    var figmaNode = nodeMap[domNode.id];
    if (!figmaNode) continue;

    if (domNode.parentId) {
      var parent = nodeMap[domNode.parentId];
      if (parent && parent.appendChild) {
        parent.appendChild(figmaNode);
      }
    } else {
      containerFrame.appendChild(figmaNode);
    }
  }

  console.log("Built hierarchy");

  // Step 3: Apply styles and positions
  for (var i = 0; i < tree.length; i++) {
    var domNode = tree[i];

    if (isCancelled) {
      containerFrame.remove();
      return;
    }

    var figmaNode = nodeMap[domNode.id];
    if (!figmaNode) continue;

    try {
      await applyStyles(figmaNode, domNode, domNodeMap);
    } catch (error) {
      console.warn("Failed to apply styles to", domNode.id, error);
    }
  }

  console.log("Applied styles");

  // Select the container
  figma.currentPage.selection = [containerFrame];
  figma.viewport.scrollAndZoomIntoView([containerFrame]);

  figma.ui.postMessage({
    type: "complete",
    count: Object.keys(nodeMap).length,
  });
}

// ========================================
// NODE CREATION FUNCTIONS
// ========================================

// Create Figma node based on DOM element type
async function createNodeByType(domNode) {
  var tag = domNode.tag;

  // Handle icons first
  if (domNode.icon) {
    if (domNode.icon.svg) {
      var iconNode = await createIconFromSVG(domNode.icon.svg, domNode);
      if (iconNode) {
        return iconNode;
      }
    }

    if (domNode.icon.notFound || !domNode.icon.svg) {
      return createIconPlaceholder(domNode);
    }
  }

  // SVG element
  if (tag === "svg") {
    return createFrameNode(domNode);
  }

  // Text elements
  var textTags = [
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
    "strong",
    "em",
    "b",
    "i",
    "small",
    "mark",
    "del",
    "ins",
    "sub",
    "sup",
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
  ];

  if (textTags.indexOf(tag) !== -1 && domNode.content) {
    return await createTextNode(domNode);
  }

  // Image elements
  if (tag === "img") {
    return createImagePlaceholder(domNode);
  }

  // Input elements
  if (tag === "input" || tag === "textarea" || tag === "select") {
    return createInputPlaceholder(domNode);
  }

  // Button with text
  if (tag === "button" && domNode.content) {
    return await createTextNode(domNode);
  }

  // All other elements become frames
  return createFrameNode(domNode);
}

// Create Frame node
function createFrameNode(domNode) {
  var frame = figma.createFrame();
  frame.name = domNode.tag + "#" + domNode.id;

  var width = Math.max(1, domNode.bounds.width);
  var height = Math.max(1, domNode.bounds.height);
  frame.resize(width, height);

  // NO fill, NO clipping
  frame.fills = [];
  frame.clipsContent = false;

  return frame;
}

// Create Text node
async function createTextNode(domNode) {
  var text = figma.createText();
  text.name = domNode.tag + "#" + domNode.id;

  // Load default font first
  await figma.loadFontAsync({ family: "Inter", style: "Regular" });

  // Set text content
  var textContent = domNode.content || domNode.tag || "text";
  textContent = textContent.trim();

  if (textContent.length === 0) {
    textContent = domNode.tag;
  }

  text.characters = textContent;

  // Set text box size
  if (domNode.bounds.width > 0 && domNode.bounds.height > 0) {
    text.resize(
      Math.max(1, domNode.bounds.width),
      Math.max(1, domNode.bounds.height),
    );
    text.textAutoResize = "NONE";
  }

  return text;
}

// Create image placeholder
function createImagePlaceholder(domNode) {
  var frame = figma.createFrame();

  var fileName = "";
  if (domNode.src) {
    fileName = getFileName(domNode.src);
  }
  frame.name = "img#" + domNode.id + (fileName ? " (" + fileName + ")" : "");

  var width = Math.max(1, domNode.bounds.width);
  var height = Math.max(1, domNode.bounds.height);
  frame.resize(width, height);

  // Light gray background to indicate image placeholder
  frame.fills = [
    {
      type: "SOLID",
      color: { r: 0.9, g: 0.9, b: 0.9 },
    },
  ];
  frame.clipsContent = false;

  return frame;
}

// Create input placeholder
function createInputPlaceholder(domNode) {
  var frame = figma.createFrame();
  frame.name = domNode.tag + "#" + domNode.id;

  var width = Math.max(1, domNode.bounds.width);
  var height = Math.max(1, domNode.bounds.height);
  frame.resize(width, height);

  frame.fills = [
    {
      type: "SOLID",
      color: { r: 1, g: 1, b: 1 },
    },
  ];

  frame.strokes = [
    {
      type: "SOLID",
      color: { r: 0.8, g: 0.8, b: 0.8 },
    },
  ];
  frame.strokeWeight = 1;
  frame.cornerRadius = 4;
  frame.clipsContent = false;

  return frame;
}

// ========================================
// ICON FUNCTIONS
// ========================================

// Create icon from SVG string
async function createIconFromSVG(svgString, domNode) {
  try {
    var vectorNode = figma.createNodeFromSvg(svgString);

    // Name the icon
    var iconName = "icon";
    if (domNode.icon && domNode.icon.iconName) {
      iconName = domNode.icon.iconName;
    }
    vectorNode.name = "icon-" + iconName + "#" + domNode.id;

    // Apply color if exists
    if (domNode.icon && domNode.icon.color) {
      var color = parseColor(domNode.icon.color);
      if (color) {
        var children = vectorNode.findAll(function (n) {
          return n.type === "VECTOR";
        });
        for (var i = 0; i < children.length; i++) {
          children[i].fills = [
            {
              type: "SOLID",
              color: { r: color.r, g: color.g, b: color.b },
            },
          ];
        }
      }
    }

    // Scale to original size
    var targetWidth = 24;
    var targetHeight = 24;
    if (domNode.bounds) {
      targetWidth = domNode.bounds.width || 24;
      targetHeight = domNode.bounds.height || 24;
    }

    if (vectorNode.width > 0 && vectorNode.height > 0) {
      var scaleX = targetWidth / vectorNode.width;
      var scaleY = targetHeight / vectorNode.height;
      var scale = Math.min(scaleX, scaleY);

      vectorNode.resize(vectorNode.width * scale, vectorNode.height * scale);
    }

    return vectorNode;
  } catch (error) {
    console.warn("Failed to create SVG node:", error);
    return null;
  }
}

// Create placeholder for icon not found
function createIconPlaceholder(domNode) {
  var frame = figma.createFrame();

  var iconName = "unknown";
  if (domNode.icon && domNode.icon.iconName) {
    iconName = domNode.icon.iconName;
  }
  frame.name = "icon-" + iconName + "#" + domNode.id + " (not found)";

  var width = 24;
  var height = 24;
  if (domNode.bounds) {
    width = Math.max(16, domNode.bounds.width || 24);
    height = Math.max(16, domNode.bounds.height || 24);
  }
  frame.resize(width, height);

  frame.fills = [{ type: "SOLID", color: { r: 0.95, g: 0.95, b: 0.95 } }];
  frame.strokes = [{ type: "SOLID", color: { r: 0.8, g: 0.8, b: 0.8 } }];
  frame.strokeWeight = 1;
  frame.cornerRadius = 4;
  frame.clipsContent = false;

  return frame;
}

// ========================================
// STYLE APPLICATION
// ========================================

// Apply styles to node
async function applyStyles(node, domNode, domNodeMap) {
  var bounds = domNode.bounds;
  var styles = domNode.styles || {};

  // Calculate relative positions
  if (domNode.parentId && domNodeMap[domNode.parentId]) {
    var parentBounds = domNodeMap[domNode.parentId].bounds;
    node.x = bounds.x - parentBounds.x;
    node.y = bounds.y - parentBounds.y;
  } else {
    node.x = bounds.x;
    node.y = bounds.y;
  }

  // For FrameNode
  if (node.type === "FRAME") {
    await applyFrameStyles(node, styles, domNode);
  }

  // For TextNode
  if (node.type === "TEXT") {
    await applyTextStyles(node, styles, domNode);
  }
}

// Apply styles to Frame
async function applyFrameStyles(frame, styles, domNode) {
  var fills = [];

  // Background color
  if (styles.backgroundColor) {
    var bgColor = parseColor(styles.backgroundColor);
    if (bgColor && !isTransparent(bgColor)) {
      var opacity = 1;
      if (bgColor.a !== undefined) {
        opacity = bgColor.a;
      }
      fills.push({
        type: "SOLID",
        color: { r: bgColor.r, g: bgColor.g, b: bgColor.b },
        opacity: opacity,
      });
    }
  }

  if (fills.length > 0) {
    frame.fills = fills;
  }

  // Border handling
  var borderWidth = parseFloat(styles.borderWidth) || 0;
  var borderTopWidth = parseFloat(styles.borderTopWidth) || borderWidth;
  var borderRightWidth = parseFloat(styles.borderRightWidth) || borderWidth;
  var borderBottomWidth = parseFloat(styles.borderBottomWidth) || borderWidth;
  var borderLeftWidth = parseFloat(styles.borderLeftWidth) || borderWidth;

  var maxBorderWidth = Math.max(
    borderTopWidth,
    borderRightWidth,
    borderBottomWidth,
    borderLeftWidth,
  );

  if (maxBorderWidth > 0) {
    var borderColorStr =
      styles.borderColor || styles.borderTopColor || "#000000";
    var borderColor = parseColor(borderColorStr);

    if (borderColor) {
      frame.strokes = [
        {
          type: "SOLID",
          color: { r: borderColor.r, g: borderColor.g, b: borderColor.b },
        },
      ];
      frame.strokeWeight = maxBorderWidth;
    }
  }

  // Border radius
  if (styles.borderRadius) {
    var radius = parseFloat(styles.borderRadius);
    if (!isNaN(radius) && radius > 0) {
      frame.cornerRadius = radius;
    }
  }

  // Individual corner radii
  if (
    styles.borderTopLeftRadius ||
    styles.borderTopRightRadius ||
    styles.borderBottomLeftRadius ||
    styles.borderBottomRightRadius
  ) {
    frame.topLeftRadius = parseFloat(styles.borderTopLeftRadius) || 0;
    frame.topRightRadius = parseFloat(styles.borderTopRightRadius) || 0;
    frame.bottomLeftRadius = parseFloat(styles.borderBottomLeftRadius) || 0;
    frame.bottomRightRadius = parseFloat(styles.borderBottomRightRadius) || 0;
  }

  // Box shadow
  if (styles.boxShadow && styles.boxShadow !== "none") {
    var shadows = parseBoxShadow(styles.boxShadow);
    if (shadows.length > 0) {
      frame.effects = shadows;
    }
  }

  // Opacity
  if (styles.opacity) {
    var opacity = parseFloat(styles.opacity);
    if (!isNaN(opacity) && opacity < 1) {
      frame.opacity = opacity;
    }
  }
}

// Apply styles to Text
async function applyTextStyles(text, styles, domNode) {
  // Font size
  if (styles.fontSize) {
    var size = parseFloat(styles.fontSize);
    if (!isNaN(size) && size > 0) {
      text.fontSize = size;
    }
  }

  // Font weight and style
  var fontStyle = "Regular";
  if (styles.fontWeight) {
    var weight = parseInt(styles.fontWeight);
    if (weight >= 700) {
      fontStyle = "Bold";
    } else if (weight >= 600) {
      fontStyle = "Semi Bold";
    } else if (weight >= 500) {
      fontStyle = "Medium";
    }
  }

  if (styles.fontStyle === "italic") {
    if (fontStyle === "Regular") {
      fontStyle = "Italic";
    } else {
      fontStyle = fontStyle + " Italic";
    }
  }

  // Load and apply font
  try {
    await figma.loadFontAsync({ family: "Inter", style: fontStyle });
    text.fontName = { family: "Inter", style: fontStyle };
  } catch (error) {
    var fallbackStyles = ["Regular", "Bold", "Medium", "Semi Bold"];
    var loaded = false;

    for (var i = 0; i < fallbackStyles.length && !loaded; i++) {
      try {
        await figma.loadFontAsync({
          family: "Inter",
          style: fallbackStyles[i],
        });
        text.fontName = { family: "Inter", style: fallbackStyles[i] };
        loaded = true;
      } catch (e) {
        // Continue trying
      }
    }
  }

  // Text color
  if (styles.color) {
    var color = parseColor(styles.color);
    if (color) {
      var opacity = 1;
      if (color.a !== undefined) {
        opacity = color.a;
      }
      text.fills = [
        {
          type: "SOLID",
          color: { r: color.r, g: color.g, b: color.b },
          opacity: opacity,
        },
      ];
    }
  }

  // Text align
  if (styles.textAlign) {
    var align = styles.textAlign.toUpperCase();
    if (align === "LEFT" || align === "START") {
      text.textAlignHorizontal = "LEFT";
    } else if (align === "CENTER") {
      text.textAlignHorizontal = "CENTER";
    } else if (align === "RIGHT" || align === "END") {
      text.textAlignHorizontal = "RIGHT";
    } else if (align === "JUSTIFY") {
      text.textAlignHorizontal = "JUSTIFIED";
    }
  }

  // Line height
  if (styles.lineHeight && styles.lineHeight !== "normal") {
    var lineHeight = parseFloat(styles.lineHeight);
    if (!isNaN(lineHeight) && lineHeight > 0) {
      text.lineHeight = { value: lineHeight, unit: "PIXELS" };
    }
  }

  // Letter spacing
  if (styles.letterSpacing && styles.letterSpacing !== "normal") {
    var letterSpacing = parseFloat(styles.letterSpacing);
    if (!isNaN(letterSpacing)) {
      text.letterSpacing = { value: letterSpacing, unit: "PIXELS" };
    }
  }
}

// ========================================
// COLOR PARSING
// ========================================

function parseColor(colorStr) {
  if (!colorStr) return null;

  colorStr = colorStr.trim();

  // Handle "transparent"
  if (colorStr === "transparent") {
    return { r: 0, g: 0, b: 0, a: 0 };
  }

  // Handle rgba(r, g, b, a)
  var rgbaMatch = colorStr.match(
    /rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/,
  );
  if (rgbaMatch) {
    var a = 1;
    if (rgbaMatch[4] !== undefined) {
      a = parseFloat(rgbaMatch[4]);
    }
    return {
      r: parseInt(rgbaMatch[1]) / 255,
      g: parseInt(rgbaMatch[2]) / 255,
      b: parseInt(rgbaMatch[3]) / 255,
      a: a,
    };
  }

  // Handle hex colors
  if (colorStr.charAt(0) === "#") {
    var hex = colorStr.substring(1);

    // Handle 3-char hex (#fff)
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }

    // Handle 8-char hex with alpha (#ffffffaa)
    if (hex.length === 8) {
      return {
        r: parseInt(hex.substring(0, 2), 16) / 255,
        g: parseInt(hex.substring(2, 4), 16) / 255,
        b: parseInt(hex.substring(4, 6), 16) / 255,
        a: parseInt(hex.substring(6, 8), 16) / 255,
      };
    }

    // Handle 6-char hex
    if (hex.length === 6) {
      return {
        r: parseInt(hex.substring(0, 2), 16) / 255,
        g: parseInt(hex.substring(2, 4), 16) / 255,
        b: parseInt(hex.substring(4, 6), 16) / 255,
        a: 1,
      };
    }
  }

  return null;
}

// Check if color is transparent
function isTransparent(color) {
  if (!color) return true;
  if (color.a !== undefined && color.a === 0) return true;
  return false;
}

// ========================================
// BOX SHADOW PARSING
// ========================================

function parseBoxShadow(boxShadowStr) {
  var effects = [];

  if (!boxShadowStr || boxShadowStr === "none") {
    return effects;
  }

  var shadows = splitBoxShadows(boxShadowStr);

  for (var i = 0; i < shadows.length; i++) {
    var shadow = shadows[i].trim();
    if (!shadow) continue;

    var effect = parseSingleBoxShadow(shadow);
    if (effect) {
      effects.push(effect);
    }
  }

  return effects;
}

// Split multiple box shadows
function splitBoxShadows(str) {
  var result = [];
  var current = "";
  var parenDepth = 0;

  for (var i = 0; i < str.length; i++) {
    var char = str.charAt(i);

    if (char === "(") {
      parenDepth++;
      current += char;
    } else if (char === ")") {
      parenDepth--;
      current += char;
    } else if (char === "," && parenDepth === 0) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }

  if (current) {
    result.push(current);
  }

  return result;
}

// Parse a single box-shadow value
function parseSingleBoxShadow(shadow) {
  var isInset = shadow.indexOf("inset") !== -1;
  shadow = shadow.replace("inset", "").trim();

  // Extract color first
  var colorMatch = shadow.match(
    /(rgba?\s*\([^)]+\)|#[a-fA-F0-9]+|\b[a-z]+\b(?:\s|$))/,
  );
  var color = { r: 0, g: 0, b: 0, a: 0.25 };

  if (colorMatch) {
    var parsedColor = parseColor(colorMatch[0].trim());
    if (parsedColor) {
      color = parsedColor;
    }
    shadow = shadow.replace(colorMatch[0], "").trim();
  }

  // Extract numeric values
  var values = shadow.match(/([-\d.]+)px/g);
  if (!values || values.length < 2) {
    return null;
  }

  var offsetX = parseFloat(values[0]) || 0;
  var offsetY = parseFloat(values[1]) || 0;
  var blur = values.length > 2 ? parseFloat(values[2]) || 0 : 0;
  var spread = values.length > 3 ? parseFloat(values[3]) || 0 : 0;

  var alphaValue = 0.25;
  if (color.a !== undefined) {
    alphaValue = color.a;
  }

  return {
    type: isInset ? "INNER_SHADOW" : "DROP_SHADOW",
    color: {
      r: color.r,
      g: color.g,
      b: color.b,
      a: alphaValue,
    },
    offset: { x: offsetX, y: offsetY },
    radius: blur,
    spread: spread,
    visible: true,
    blendMode: "NORMAL",
  };
}

// ========================================
// UTILITY FUNCTIONS
// ========================================

// Get filename from URL
function getFileName(url) {
  if (!url) return "";
  try {
    var parts = url.split("/");
    var filename = parts[parts.length - 1].split("?")[0];
    return filename.substring(0, 20);
  } catch (e) {
    return "";
  }
}

// Clone array (avoid reference issues)
function cloneArray(arr) {
  if (!arr) return [];
  var result = [];
  for (var i = 0; i < arr.length; i++) {
    result.push(arr[i]);
  }
  return result;
}
