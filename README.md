# Word-Style Comments for Obsidian

Add Microsoft Word-style inline comments to your Obsidian notes.

## Syntax

Comments use Obsidian-native highlight and comment syntax:

```
==highlighted text==%%your comment here%%
```

This keeps your comments compatible with standard Obsidian rendering — the highlighted text shows as a highlight, and the comment is hidden in preview mode by default.

## Features

- **Add Comment** command: Select text, run the command, and type your comment in the modal
- **Remove Comment** command: Select a commented region and strip the `==...==%%...%%` wrapper
- **Sidebar panel**: View all comments in the current note at a glance
- **Click-to-jump**: Click any comment in the sidebar to navigate to its location in the editor
- **Live preview styling**: Commented text is underlined with a colored indicator + 💬 icon in edit mode (CM6 ViewPlugin)
- **Reading mode support**: Comments render with underline and tooltip in reading mode (MarkdownPostProcessor)
- **Settings**: Customize highlight color and toggle sidebar auto-open
- **Ribbon icon**: Quick toggle for the comments sidebar

## Commands

| Command | Description |
|---|---|
| `Add comment to selection` | Wraps the current selection in `==selection==%%comment%%` |
| `Remove comment from selection` | Strips comment wrapper, leaving plain text |
| `Toggle Comments Sidebar` | Show/hide the comments sidebar panel |

## Settings

| Setting | Description | Default |
|---|---|---|
| Highlight color | Color for the underline in editor and sidebar accent | `#ffd54f` |
| Auto-open sidebar | Open the comments sidebar automatically on plugin load | `false` |

## Installation

### From Community Plugins

1. Open **Settings → Community Plugins → Browse**
2. Search for "Word-Style Comments"
3. Click **Install**, then **Enable**

### Manual Installation

1. Copy `main.js`, `manifest.json`, and `styles.css` to your vault's `.obsidian/plugins/obsidian-word-comments/` directory
2. Enable the plugin in Obsidian Settings → Community Plugins

## Development

```bash
npm install
npm run build    # production build
npm run dev      # development build with sourcemaps
```


## Inspiration

This plugin was built in response to a request by u/usrnamechecksoutx in [this Reddit thread](https://www.reddit.com/r/ObsidianMD/comments/1r8vw0w/anyone_have_a_plugin_request/) — Word-style inline comments with a sidebar panel.

## Author

Cody Bontecou

## License

MIT
