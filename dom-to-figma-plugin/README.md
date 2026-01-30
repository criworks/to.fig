# DOM to Figma - Figma Plugin

Figma plugin that imports JSON files exported from the browser extension and recreates the DOM structure as Figma elements.

## Features

- **Drag & drop JSON import** with validation
- **Real-time progress tracking** during import
- **Smart node creation:**
  - `<div>`, `<section>`, `<header>`, `<footer>` → FrameNode
  - `<p>`, `<span>`, `<h1-6>`, `<a>`, `<li>` → TextNode
  - `<img>` → Empty FrameNode (placeholder)
  - Grid/Flex layouts → Static frames with positioned children

- **Complete style conversion:**
  - Background colors, borders, border-radius
  - Box shadows, opacity
  - Text styles: size, weight, color, alignment, line-height
  - Maintains hierarchy and positioning

- **Optimized processing:**
  - Batch creation in 3 steps: create → hierarchy → styles
  - Progress updates every 10 nodes
  - Cancel operation anytime
  - Proper object cloning to avoid "not extensible" errors

## Installation

### Development Mode

1. **Open Figma Desktop** (plugin development requires desktop app)
2. Go to **Menu → Plugins → Development → Import plugin from manifest...**
3. Navigate to `figma-plugin` folder and select **manifest.json**
4. Plugin will appear in **Plugins → Development → DOM to Figma**

### Running the Plugin

1. Open any Figma file
2. Go to **Menu → Plugins → Development → DOM to Figma**
3. Plugin window will open

## Usage

1. **Export JSON** from the browser extension
2. **Open plugin** in Figma
3. **Drag & drop** the JSON file or click to browse
4. **Wait** for import to complete (progress bar shows status)
5. **Done!** All elements are created in a container frame

## How It Works

### Import Process (3 Steps)

**Step 1: Create Nodes**

- Reads JSON tree
- Creates all Figma nodes (Frames, Text, etc.)
- Stores in nodeMap for reference

**Step 2: Build Hierarchy**

- Establishes parent-child relationships
- Appends nodes to correct parents
- Creates nested structure

**Step 3: Apply Styles**

- Sets positions (x, y)
- Applies colors, borders, shadows
- Sets text properties
- Maintains visual fidelity

### Node Mapping

| HTML Element                                              | Figma Node        | Notes                               |
| --------------------------------------------------------- | ----------------- | ----------------------------------- |
| `<div>`, `<section>`, `<header>`, `<footer>`, `<article>` | FrameNode         | With backgrounds, borders, shadows  |
| `<p>`, `<span>`, `<h1-6>`, `<a>`, `<li>`                  | TextNode          | With font styles, colors            |
| `<img>`                                                   | FrameNode (empty) | No placeholder fill                 |
| `display: flex`                                           | FrameNode         | Static positioning (no Auto Layout) |
| `display: grid`                                           | FrameNode         | Static positioning                  |

### Style Conversion

**Frame Styles:**

- `backgroundColor` → Solid fill
- `border` → Stroke with weight
- `borderRadius` → Corner radius
- `boxShadow` → Drop shadow effect
- `opacity` → Node opacity

**Text Styles:**

- `fontSize` → Font size
- `fontWeight` → Font style (Regular, Medium, SemiBold, Bold)
- `color` → Text fill color
- `textAlign` → Text alignment
- `lineHeight` → Line height (pixels)
- Font family: Uses **Inter** (Figma default)

## File Structure

```
figma-plugin/
├── manifest.json      # Plugin configuration
├── code.js           # Main plugin logic (runs in Figma sandbox)
├── ui.html           # Plugin UI
├── ui.js             # UI logic and file handling
└── README.md
```

## Important Technical Details

### Avoiding "Object Not Extensible" Error

The plugin uses proper cloning method (NOT `JSON.parse(JSON.stringify())`):

```javascript
function clone(val) {
  if (Array.isArray(val)) {
    return val.map((item) => clone(item));
  }
  if (typeof val === "object" && val !== null) {
    const result = {};
    for (const key in val) {
      result[key] = clone(val[key]);
    }
    return result;
  }
  return val;
}
```

All `fills`, `strokes`, and `effects` are cloned before modification.

### Font Loading

Text nodes require async font loading:

```javascript
await figma.loadFontAsync({ family: "Inter", style: "Regular" });
text.fontName = { family: "Inter", style: "Regular" };
```

### No Auto Layout

Flex and Grid layouts are converted to **static frames** with absolute positioning to maintain exact layout from DOM.

## Limitations

- **Fonts**: Only Inter font family (Figma default)
- **Images**: Not downloaded, empty frames created as placeholders
- **Complex shadows**: Only basic box-shadow parsing
- **Gradients**: Not supported yet
- **Transforms**: Not converted (rotate, scale, skew)
- **Max nodes**: ~10,000 nodes per import (Figma API limit)

## Troubleshooting

**Plugin won't open:**

- Use Figma Desktop (not browser)
- Re-import manifest if needed

**"Object not extensible" error:**

- Already fixed with proper clone() function
- Make sure using latest code.js

**Missing styles:**

- Check JSON has complete style objects
- Some CSS properties may not have equivalents in Figma

**Text rendering incorrectly:**

- Font weight mapping: 700+ = Bold, 600 = SemiBold, 500 = Medium
- Line-height needs to be in pixels

**Import cancelled:**

- Click Cancel button during import
- Container frame is automatically removed

## Performance

- **Small imports** (<100 nodes): Instant
- **Medium imports** (100-500 nodes): 2-5 seconds
- **Large imports** (500-1000 nodes): 5-15 seconds
- Progress bar updates every 10 nodes to avoid UI blocking

## Next Steps

### Potential Enhancements

- [ ] Support for background images
- [ ] Gradient fills
- [ ] Transform properties
- [ ] Multiple font families
- [ ] Component detection for repeated patterns
- [ ] SVG support
- [ ] Better shadow parsing

## Development

### Testing

1. Make changes to code.js or ui files
2. In Figma: **Plugins → Development → DOM to Figma** (it auto-reloads)
3. Test with sample JSON files

### Debugging

- Console logs appear in Figma Desktop DevTools
- Open with: **Plugins → Development → Open Console**

## License

MIT
