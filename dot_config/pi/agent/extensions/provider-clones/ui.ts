import {
  DynamicBorder,
  type ExtensionCommandContext,
  getSelectListTheme,
  LoginDialogComponent,
} from "@earendil-works/pi-coding-agent";
import {
  Container,
  fuzzyFilter,
  Input,
  type SelectItem,
  SelectList,
  Spacer,
  Text,
} from "@earendil-works/pi-tui";

export async function searchableSelect(
  ctx: ExtensionCommandContext,
  title: string,
  items: SelectItem[],
): Promise<string | undefined> {
  if (items.length === 0) return undefined;

  if (ctx.mode !== "tui") {
    const labelMap = new Map<string, string>();
    const options = items.map((item) => {
      const text = item.description ? `${item.label} — ${item.description}` : item.label;
      labelMap.set(text, item.value);
      return text;
    });
    const choice = await ctx.ui.select(title, options);
    return choice ? labelMap.get(choice) : undefined;
  }

  return ctx.ui.custom<string | undefined>(
    (tui, theme, keybindings, done) => {
      const searchInput = new Input();
      const maxVisible = Math.min(Math.max(items.length, 1), 10);
      const listTheme = getSelectListTheme();

      const makeSelectList = (filtered: SelectItem[]) => {
        const list = new SelectList(filtered, maxVisible, listTheme);
        list.onSelect = (item) => done(item.value);
        list.onCancel = () => done(undefined);
        return list;
      };

      let selectList = makeSelectList(items);
      let lastQuery = "";

      const container = new Container();
      const rebuildContainer = () => {
        container.clear();
        container.addChild(new DynamicBorder((str) => theme.fg("accent", str)));
        container.addChild(new Text(theme.fg("accent", theme.bold(title))));
        container.addChild(new Spacer(1));
        container.addChild(searchInput);
        container.addChild(new Spacer(1));
        container.addChild(selectList);
        container.addChild(new Spacer(1));
        container.addChild(
          new Text(theme.fg("dim", "type to search • ↑↓ navigate • enter select • esc cancel")),
        );
        container.addChild(new DynamicBorder((str) => theme.fg("accent", str)));
      };
      rebuildContainer();

      const updateFilter = () => {
        const query = searchInput.getValue().trim();
        if (query === lastQuery) return;
        lastQuery = query;
        const filtered = query
          ? fuzzyFilter(
              items,
              query,
              (item) => `${item.value} ${item.label} ${item.description ?? ""}`,
            )
          : items;
        selectList = makeSelectList(filtered);
        rebuildContainer();
      };

      let isFocused = false;

      return {
        get focused() {
          return isFocused;
        },
        set focused(value: boolean) {
          isFocused = value;
          searchInput.focused = value;
        },
        capturesViewportInput: true,
        render(width: number) {
          return container.render(width);
        },
        invalidate() {
          container.invalidate();
        },
        handleInput(data: string) {
          if (keybindings.matches(data, "tui.select.cancel")) {
            done(undefined);
            return;
          }
          if (
            keybindings.matches(data, "tui.select.up") ||
            keybindings.matches(data, "tui.select.down") ||
            keybindings.matches(data, "tui.select.pageUp") ||
            keybindings.matches(data, "tui.select.pageDown") ||
            keybindings.matches(data, "tui.select.confirm")
          ) {
            selectList.handleInput(data);
            tui.requestRender();
            return;
          }
          searchInput.handleInput(data);
          updateFilter();
          tui.requestRender();
        },
      };
    },
    { blocked: { kind: "question", message: title } },
  );
}

export async function runLoginFlow(
  ctx: ExtensionCommandContext,
  providerId: string,
  displayName: string,
): Promise<{ ok: boolean; cancelled?: boolean; message?: string }> {
  const runtime = (ctx.modelRegistry as any)?.runtime;
  if (ctx.mode !== "tui" || typeof runtime?.login !== "function") {
    return {
      ok: false,
      message: `Run /login ${providerId} to configure credentials.`,
    };
  }

  const provider = ctx.modelRegistry.getProvider?.(providerId);
  const hasApiKey = Boolean(provider?.auth?.apiKey);
  const hasOAuth = Boolean(provider?.auth?.oauth);

  let method: "apiKey" | "oauth" = "apiKey";
  if (hasApiKey && hasOAuth) {
    const methodChoice = await searchableSelect(ctx, `Login method for ${displayName}`, [
      {
        value: "apiKey",
        label: "API Key",
        description: provider.auth.apiKey.name || "Enter an API key or !command",
      },
      {
        value: "oauth",
        label: "OAuth",
        description: provider.auth.oauth.name || "Sign in via browser or device flow",
      },
    ]);
    if (!methodChoice) {
      return { ok: false, cancelled: true, message: "Login cancelled" };
    }
    method = methodChoice as "apiKey" | "oauth";
  } else if (hasOAuth && !hasApiKey) {
    method = "oauth";
  }

  return ctx.ui.custom<{ ok: boolean; cancelled?: boolean; message?: string }>(
    (tui, _theme, _kb, done) => {
      let settled = false;
      const finish = (result: { ok: boolean; cancelled?: boolean; message?: string }) => {
        if (settled) return;
        settled = true;
        done(result);
      };

      const dialog = new LoginDialogComponent(
        tui,
        providerId,
        (success: boolean, message?: string) => {
          finish({
            ok: success,
            cancelled: !success && message === "Login cancelled",
            message,
          });
        },
        displayName,
      );

      const promptAuth = async (prompt: any): Promise<string> => {
        let response: Promise<string>;
        if (prompt.type === "select" && Array.isArray(prompt.options)) {
          const list = prompt.options
            .map((o: any, i: number) => `${i + 1}. ${o.label ?? o.value}`)
            .join("\n");
          const raw = await dialog.showPrompt(`${prompt.message}\n${list}`, prompt.placeholder);
          const idx = Number.parseInt(raw.trim(), 10) - 1;
          response = Promise.resolve(
            idx >= 0 && idx < prompt.options.length
              ? String(prompt.options[idx].value ?? prompt.options[idx].label)
              : raw,
          );
        } else if (prompt.type === "manual_code") {
          response = dialog.showManualInput(prompt.message);
        } else {
          response = dialog.showPrompt(prompt.message, prompt.placeholder);
        }

        if (!prompt.signal) return response;
        if (prompt.signal.aborted) throw new Error("Login cancelled");
        return new Promise<string>((resolve, reject) => {
          const onAbort = () => reject(new Error("Login cancelled"));
          prompt.signal.addEventListener("abort", onAbort, { once: true });
          response.then(
            (val) => {
              prompt.signal.removeEventListener("abort", onAbort);
              resolve(val);
            },
            (err) => {
              prompt.signal.removeEventListener("abort", onAbort);
              reject(err);
            },
          );
        });
      };

      const notifyAuth = (event: any) => {
        if (event.type === "auth_url") {
          dialog.showAuth(event.url, event.instructions);
        } else if (event.type === "device_code") {
          dialog.showDeviceCode(event);
          dialog.showWaiting("Waiting for authentication...");
        } else if (event.type === "info") {
          dialog.showInfo(event.message, event.links);
        } else {
          dialog.showProgress(event.message);
        }
      };

      void runtime
        .login(providerId, method, {
          signal: dialog.signal,
          prompt: promptAuth,
          notify: notifyAuth,
        })
        .then(
          () => finish({ ok: true }),
          (err: unknown) => {
            const msg = err instanceof Error ? err.message : String(err);
            finish({
              ok: false,
              cancelled: dialog.signal.aborted || msg === "Login cancelled",
              message: msg,
            });
          },
        );

      return dialog;
    },
    { blocked: { kind: "auth", message: `Log in to ${displayName}` } },
  );
}
