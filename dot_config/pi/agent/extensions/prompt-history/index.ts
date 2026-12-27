import {
  CustomEditor,
  type ExtensionAPI,
  type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { loadRecentPrompts, MAX_PROMPTS } from "./history.js";

type HistoryEditor = {
  addToHistory?: (text: string) => void;
};

function seedEditorHistory(editor: HistoryEditor, promptsNewestFirst: string[]): void {
  if (typeof editor.addToHistory !== "function") {
    return;
  }
  // addToHistory は先頭に追加するため、古い順に渡して最新を先頭にする。
  for (const prompt of [...promptsNewestFirst].reverse()) {
    editor.addToHistory(prompt);
  }
}

function installPromptHistory(ctx: ExtensionContext): (promptsNewestFirst: string[]) => void {
  const previousEditorFactory = ctx.ui.getEditorComponent();
  const seededEditors = new WeakSet<object>();
  let activeEditor: HistoryEditor | undefined;
  let prompts: string[] = [];

  const seedIfNeeded = (editor: HistoryEditor | undefined): void => {
    if (!editor || prompts.length === 0 || seededEditors.has(editor)) {
      return;
    }
    seedEditorHistory(editor, prompts);
    seededEditors.add(editor);
  };

  ctx.ui.setEditorComponent((tui, theme, keybindings) => {
    const editor =
      previousEditorFactory?.(tui, theme, keybindings) ??
      new CustomEditor(tui, theme, keybindings);
    activeEditor = editor as HistoryEditor;
    seedIfNeeded(activeEditor);
    return editor;
  });

  return (nextPrompts: string[]) => {
    prompts = nextPrompts;
    seedIfNeeded(activeEditor);
  };
}

export default function (pi: ExtensionAPI) {
  let loadVersion = 0;

  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== "tui") {
      return;
    }

    const currentLoadVersion = ++loadVersion;
    const applyPrompts = installPromptHistory(ctx);

    void loadRecentPrompts(ctx.sessionManager.getSessionDir(), ctx.cwd, MAX_PROMPTS)
      .then((prompts) => {
        if (currentLoadVersion !== loadVersion || prompts.length === 0) {
          return;
        }
        applyPrompts(prompts);
      })
      .catch(() => undefined);
  });

  pi.on("session_shutdown", () => {
    loadVersion += 1;
  });
}
