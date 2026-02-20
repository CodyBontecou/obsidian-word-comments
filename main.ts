import {
	App,
	Editor,
	ItemView,
	MarkdownView,
	Modal,
	Plugin,
	PluginSettingTab,
	Setting,
	WorkspaceLeaf,
	debounce,
	setIcon,
} from "obsidian";
import {
	ViewPlugin,
	ViewUpdate,
	Decoration,
	DecorationSet,
	EditorView,
	WidgetType,
} from "@codemirror/view";
import { RangeSetBuilder } from "@codemirror/state";

// ─── Constants ───────────────────────────────────────────────────────────────

const VIEW_TYPE = "word-comments-sidebar-view";
const ICON_NAME = "message-square";
const COMMENT_REGEX = /==(.*?)==%%(.*?)%%/g;

// ─── Types ───────────────────────────────────────────────────────────────────

interface WordCommentsSettings {
	highlightColor: string;
	autoOpenSidebar: boolean;
}

const DEFAULT_SETTINGS: WordCommentsSettings = {
	highlightColor: "#ffd54f",
	autoOpenSidebar: false,
};

interface CommentItem {
	highlightedText: string;
	commentText: string;
	line: number;
	ch: number;
	matchLength: number;
}

// ─── Parser ──────────────────────────────────────────────────────────────────

function parseComments(content: string): CommentItem[] {
	const items: CommentItem[] = [];
	const lines = content.split("\n");

	for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
		const line = lines[lineIdx];
		const regex = new RegExp(COMMENT_REGEX.source, "g");

		for (const m of line.matchAll(regex)) {
			items.push({
				highlightedText: m[1],
				commentText: m[2],
				line: lineIdx,
				ch: m.index!,
				matchLength: m[0].length,
			});
		}
	}

	return items;
}

// ─── Comment Input Modal ─────────────────────────────────────────────────────

class CommentModal extends Modal {
	private result: string = "";
	private onSubmit: (result: string) => void;

	constructor(app: App, onSubmit: (result: string) => void) {
		super(app);
		this.onSubmit = onSubmit;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.createEl("h3", { text: "Add Comment" });

		const input = contentEl.createEl("textarea", {
			cls: "word-comments-modal-input",
		});
		input.placeholder = "Enter your comment…";
		input.rows = 4;
		input.addEventListener("input", () => {
			this.result = input.value;
		});

		const btnContainer = contentEl.createDiv({
			cls: "word-comments-modal-buttons",
		});

		const submitBtn = btnContainer.createEl("button", {
			text: "Add Comment",
			cls: "mod-cta",
		});
		submitBtn.addEventListener("click", () => {
			this.close();
			this.onSubmit(this.result);
		});

		const cancelBtn = btnContainer.createEl("button", {
			text: "Cancel",
		});
		cancelBtn.addEventListener("click", () => {
			this.close();
		});

		// Focus the textarea
		setTimeout(() => input.focus(), 10);

		// Submit on Ctrl/Cmd+Enter
		input.addEventListener("keydown", (e: KeyboardEvent) => {
			if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
				this.close();
				this.onSubmit(this.result);
			}
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

// ─── CM6 Comment Tooltip Widget ──────────────────────────────────────────────

class CommentTooltipWidget extends WidgetType {
	constructor(readonly comment: string) {
		super();
	}

	toDOM(): HTMLElement {
		const span = document.createElement("span");
		span.className = "word-comments-tooltip-icon";
		span.setAttribute("aria-label", this.comment);
		span.textContent = "💬";
		return span;
	}

	ignoreEvent(): boolean {
		return true;
	}
}

// ─── CM6 ViewPlugin ──────────────────────────────────────────────────────────

function buildDecorations(view: EditorView, color: string): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const doc = view.state.doc;

	for (let i = 1; i <= doc.lines; i++) {
		const line = doc.line(i);
		const text = line.text;
		const regex = new RegExp(COMMENT_REGEX.source, "g");
		let match;

		while ((match = regex.exec(text)) !== null) {
			const from = line.from + match.index;
			const highlightEnd = line.from + match.index + 2 + match[1].length + 2; // ==text==
			const fullEnd = line.from + match.index + match[0].length;

			// Underline decoration on the highlighted text portion (==text==)
			builder.add(
				from,
				highlightEnd,
				Decoration.mark({
					class: "word-comments-cm-highlight",
					attributes: {
						style: `border-bottom: 2px solid ${color}; padding-bottom: 1px;`,
					},
				})
			);

			// Add a small comment icon widget after the full match
			builder.add(
				fullEnd,
				fullEnd,
				Decoration.widget({
					widget: new CommentTooltipWidget(match[2]),
					side: 1,
				})
			);
		}
	}

	return builder.finish();
}

function createCommentViewPlugin(plugin: WordCommentsPlugin) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;

			constructor(view: EditorView) {
				this.decorations = buildDecorations(
					view,
					plugin.settings.highlightColor
				);
			}

			update(update: ViewUpdate): void {
				if (update.docChanged || update.viewportChanged) {
					this.decorations = buildDecorations(
						update.view,
						plugin.settings.highlightColor
					);
				}
			}
		},
		{
			decorations: (v) => v.decorations,
		}
	);
}

// ─── Sidebar View ────────────────────────────────────────────────────────────

class WordCommentsSidebarView extends ItemView {
	private plugin: WordCommentsPlugin;

	constructor(leaf: WorkspaceLeaf, plugin: WordCommentsPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Word Comments";
	}

	getIcon(): string {
		return ICON_NAME;
	}

	async onOpen(): Promise<void> {
		this.renderContent();
	}

	async onClose(): Promise<void> {
		this.contentEl.empty();
	}

	// ── Rendering ──────────────────────────────────────────────────────────

	renderContent(): void {
		const container = this.contentEl;
		container.empty();
		container.addClass("word-comments-sidebar");

		const activeView =
			this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!activeView) {
			container.createEl("p", {
				text: "Open a note to see its comments.",
				cls: "word-comments-sidebar-empty",
			});
			return;
		}

		const content = activeView.editor.getValue();
		const items = parseComments(content);

		if (items.length === 0) {
			container.createEl("p", {
				text: "No comments found in this note.",
				cls: "word-comments-sidebar-empty",
			});
			return;
		}

		// Section header
		const section = container.createDiv({
			cls: "word-comments-sidebar-section",
		});

		const header = section.createDiv({
			cls: "word-comments-sidebar-header",
		});

		const chevron = header.createSpan({
			cls: "word-comments-sidebar-chevron",
		});
		setIcon(chevron, "chevron-down");

		const headerIcon = header.createSpan({
			cls: "word-comments-sidebar-header-icon",
		});
		setIcon(headerIcon, "message-square");

		header.createSpan({
			text: `Comments (${items.length})`,
			cls: "word-comments-sidebar-header-text",
		});

		const listContainer = section.createDiv({
			cls: "word-comments-sidebar-list",
		});

		let collapsed = false;
		listContainer.style.display = "block";

		header.addEventListener("click", () => {
			collapsed = !collapsed;
			listContainer.style.display = collapsed ? "none" : "block";
			chevron.empty();
			setIcon(chevron, collapsed ? "chevron-right" : "chevron-down");
			if (collapsed) {
				chevron.addClass("is-collapsed");
			} else {
				chevron.removeClass("is-collapsed");
			}
		});

		for (const item of items) {
			const row = listContainer.createDiv({
				cls: "word-comments-sidebar-item",
			});

			// Highlighted text badge
			const highlightSpan = row.createSpan({
				cls: "word-comments-sidebar-item-highlight",
			});
			highlightSpan.style.borderLeftColor =
				this.plugin.settings.highlightColor;
			highlightSpan.createSpan({
				text: item.highlightedText,
				cls: "word-comments-sidebar-item-highlight-text",
			});

			// Comment text
			row.createSpan({
				text: item.commentText,
				cls: "word-comments-sidebar-item-comment",
			});

			// Line number
			row.createSpan({
				text: `L${item.line + 1}`,
				cls: "word-comments-sidebar-item-line",
			});

			row.addEventListener("click", () => {
				this.scrollToItem(item);
			});
		}
	}

	// ── Scroll-to-source ───────────────────────────────────────────────────

	private scrollToItem(item: CommentItem): void {
		const activeView =
			this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!activeView) return;

		const editor: Editor = activeView.editor;

		editor.setCursor({ line: item.line, ch: item.ch });
		editor.scrollIntoView(
			{
				from: { line: item.line, ch: item.ch },
				to: { line: item.line, ch: item.ch + item.matchLength },
			},
			true
		);

		editor.setSelection(
			{ line: item.line, ch: item.ch },
			{ line: item.line, ch: item.ch + item.matchLength }
		);

		activeView.editor.focus();
	}
}

// ─── Settings Tab ────────────────────────────────────────────────────────────

class WordCommentsSettingTab extends PluginSettingTab {
	plugin: WordCommentsPlugin;

	constructor(app: App, plugin: WordCommentsPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "Word-Style Comments Settings" });

		new Setting(containerEl)
			.setName("Highlight color")
			.setDesc(
				"Color used for the comment underline in the editor and sidebar accent."
			)
			.addColorPicker((cp) =>
				cp
					.setValue(this.plugin.settings.highlightColor)
					.onChange(async (value) => {
						this.plugin.settings.highlightColor = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Auto-open sidebar")
			.setDesc(
				"Automatically open the comments sidebar when the plugin loads."
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.autoOpenSidebar)
					.onChange(async (value) => {
						this.plugin.settings.autoOpenSidebar = value;
						await this.plugin.saveSettings();
					})
			);
	}
}

// ─── Plugin ──────────────────────────────────────────────────────────────────

export default class WordCommentsPlugin extends Plugin {
	settings: WordCommentsSettings = DEFAULT_SETTINGS;

	private debouncedRefresh = debounce(
		() => this.refreshView(),
		300,
		true
	);

	async onload(): Promise<void> {
		await this.loadSettings();

		// Register the custom sidebar view
		this.registerView(VIEW_TYPE, (leaf) => {
			return new WordCommentsSidebarView(leaf, this);
		});

		// Ribbon icon
		this.addRibbonIcon(ICON_NAME, "Toggle Comments Sidebar", () => {
			this.toggleView();
		});

		// ── Commands ───────────────────────────────────────────────────────

		this.addCommand({
			id: "toggle-word-comments-sidebar",
			name: "Toggle Comments Sidebar",
			callback: () => this.toggleView(),
		});

		this.addCommand({
			id: "add-word-comment",
			name: "Add comment to selection",
			editorCallback: (editor: Editor, view: MarkdownView) => {
				const selection = editor.getSelection();
				if (!selection) {
					return;
				}

				new CommentModal(this.app, (comment: string) => {
					if (!comment) return;
					const wrapped = `==${selection}==%%${comment}%%`;
					editor.replaceSelection(wrapped);
				}).open();
			},
		});

		this.addCommand({
			id: "remove-word-comment",
			name: "Remove comment from selection",
			editorCallback: (editor: Editor, view: MarkdownView) => {
				const selection = editor.getSelection();
				if (!selection) return;

				// Try to unwrap ==text==%%comment%%
				const regex = new RegExp(COMMENT_REGEX.source, "g");
				const replaced = selection.replace(regex, "$1");

				if (replaced !== selection) {
					editor.replaceSelection(replaced);
				}
			},
		});

		// ── CM6 ViewPlugin for live preview ────────────────────────────────

		this.registerEditorExtension(createCommentViewPlugin(this));

		// ── MarkdownPostProcessor for reading mode ─────────────────────────

		this.registerMarkdownPostProcessor((el, ctx) => {
			this.postProcessComments(el);
		});

		// ── Auto-refresh sidebar ───────────────────────────────────────────

		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => {
				this.debouncedRefresh();
			})
		);

		this.registerEvent(
			this.app.workspace.on("editor-change", () => {
				this.debouncedRefresh();
			})
		);

		// Settings tab
		this.addSettingTab(new WordCommentsSettingTab(this.app, this));

		// Auto-open sidebar if configured
		if (this.settings.autoOpenSidebar) {
			this.app.workspace.onLayoutReady(() => {
				this.activateView();
			});
		}
	}

	async onunload(): Promise<void> {
		this.app.workspace.detachLeavesOfType(VIEW_TYPE);
	}

	// ── Settings ───────────────────────────────────────────────────────────

	async loadSettings(): Promise<void> {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			await this.loadData()
		);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	// ── Reading mode post-processor ────────────────────────────────────────

	private postProcessComments(el: HTMLElement): void {
		const walker = document.createTreeWalker(
			el,
			NodeFilter.SHOW_TEXT,
			null
		);

		const textNodes: Text[] = [];
		let node: Text | null;
		while ((node = walker.nextNode() as Text | null)) {
			textNodes.push(node);
		}

		for (const textNode of textNodes) {
			const text = textNode.textContent || "";
			const regex = new RegExp(COMMENT_REGEX.source, "g");

			if (!regex.test(text)) continue;

			// Reset lastIndex after test
			regex.lastIndex = 0;

			const frag = document.createDocumentFragment();
			let lastIndex = 0;
			let match;

			while ((match = regex.exec(text)) !== null) {
				// Text before the match
				if (match.index > lastIndex) {
					frag.appendChild(
						document.createTextNode(
							text.slice(lastIndex, match.index)
						)
					);
				}

				// Highlighted text with underline
				const span = document.createElement("span");
				span.className = "word-comments-reading-highlight";
				span.style.borderBottom = `2px solid ${this.settings.highlightColor}`;
				span.style.paddingBottom = "1px";
				span.textContent = match[1];
				span.setAttribute("aria-label", match[2]);
				span.classList.add("word-comments-has-tooltip");
				frag.appendChild(span);

				// Comment icon
				const icon = document.createElement("span");
				icon.className = "word-comments-reading-icon";
				icon.textContent = "💬";
				icon.setAttribute("aria-label", match[2]);
				frag.appendChild(icon);

				lastIndex = match.index + match[0].length;
			}

			// Remaining text
			if (lastIndex < text.length) {
				frag.appendChild(
					document.createTextNode(text.slice(lastIndex))
				);
			}

			textNode.parentNode?.replaceChild(frag, textNode);
		}
	}

	// ── View helpers ───────────────────────────────────────────────────────

	private async toggleView(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE);

		if (existing.length > 0) {
			existing.forEach((leaf) => leaf.detach());
		} else {
			await this.activateView();
		}
	}

	async activateView(): Promise<void> {
		const { workspace } = this.app;

		let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];

		if (!leaf) {
			const rightLeaf = workspace.getRightLeaf(false);
			if (rightLeaf) {
				leaf = rightLeaf;
				await leaf.setViewState({ type: VIEW_TYPE, active: true });
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	private refreshView(): void {
		const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE);
		for (const leaf of leaves) {
			const view = leaf.view;
			if (view instanceof WordCommentsSidebarView) {
				view.renderContent();
			}
		}
	}
}
