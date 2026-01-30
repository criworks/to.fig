# DOM to Figma Capture - Browser Extension

Chrome/Firefox extension that captures DOM elements with their computed styles and exports to JSON for the Figma plugin.

## Features

- **Two capture modes:**
  - 📄 Full Page: Captures entire `body` element
  - 🎯 Select Element: Click any element to capture it and its children

- **Smart filtering:**
  - Only captures visually relevant elements
  - Ignores divs without visual styles (no background, border, padding, shadow)
  - Skips invisible elements (display: none, opacity: 0, size < 1px)
  - Filters out script, style, meta tags

- **Complete style extraction:**
  - Layout: display, position, flex, grid properties
  - Colors: background, text, border colors (converted to hex)
  - Spacing: padding, margin
  - Typography: font size, weight, family, line-height
  - Effects: box-shadow, opacity, border-radius

- **Optimized JSON output:**
  - Clean hierarchy with parent-child relationships
  - Rounded pixel values
  - RGB colors converted to hex
  - Metadata: URL, viewport, timestamp

## Installation

### Chrome

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top-right)
3. Click **Load unpacked**
4. Select the `browser-extension` folder
5. Extension icon should appear in toolbar

### Firefox

1. Open Firefox and go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on**
3. Navigate to `browser-extension` folder
4. Select `manifest.json`
5. Extension icon should appear in toolbar

## Usage

1. **Navigate** to any webpage you want to capture
2. **Click** the extension icon in toolbar
3. **Choose** capture mode:
   - **Capture Full Page**: Captures entire page immediately
   - **Select Element**: Click any element on the page to capture it
4. **JSON file** downloads automatically with timestamp

## JSON Structure

```json
{
  "meta": {
    "url": "https://example.com",
    "viewport": { "width": 1920, "height": 1080 },
    "captureMode": "fullPage",
    "timestamp": "2026-01-30T12:00:00.000Z"
  },
  "tree": [
    {
      "id": "node-0",
      "tag": "div",
      "parentId": null,
      "bounds": { "x": 0, "y": 0, "width": 1200, "height": 800 },
      "styles": {
        "display": "flex",
        "backgroundColor": "#ffffff",
        "padding": "20px",
        ...
      },
      "content": null,
      "children": ["node-1", "node-2"]
    }
  ]
}
```

## What Gets Captured

### ✅ Captured

- Divs with visual styles (background, border, padding, shadow, opacity)
- All text elements (p, span, h1-h6, a, li)
- Images (as img tag)
- Sections, headers, footers, articles
- Nested elements with different visual contributions

### ❌ Ignored

- Divs without any visual styles
- Invisible elements (display: none, visibility: hidden, opacity: 0)
- Elements smaller than 1px
- Script, style, meta, link tags
- Elements with no computed size

## File Structure

```
browser-extension/
├── manifest.json          # Extension configuration
├── popup.html            # Extension popup UI
├── popup.js              # Popup logic
├── content-script.js     # Main capture logic (injected in pages)
├── background.js         # Service worker
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

## Tips

- **For best results**: Capture smaller sections rather than entire pages
- **Reload page**: If extension doesn't work, reload the page and try again
- **Complex layouts**: Grid and flex layouts are captured with their properties
- **Text content**: Only direct text nodes are captured (not nested text)

## Next Step

Use the exported JSON file with the **Figma Plugin** to recreate the design in Figma.

## Troubleshooting

**Extension not working:**

- Reload the webpage
- Check if extension is enabled in `chrome://extensions/`
- Open DevTools Console to see any errors

**Too many elements captured:**

- Use "Select Element" mode instead of "Full Page"
- The JSON is automatically optimized to ~500-1000 lines

**Missing styles:**

- Make sure element is visible on screen
- Check if element has computed styles (DevTools → Computed)

## License

MIT
