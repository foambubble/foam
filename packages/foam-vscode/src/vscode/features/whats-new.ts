import { ExtensionContext, Uri, commands, window, workspace } from 'vscode';
import { hash } from '@foam/core';

export const WHATS_NEW_LAST_SEEN_KEY = 'foam.whatsNew.lastSeen';

/** The first h1's text; `undefined` without one. */
export function parseWhatsNewTitle(content: string): string | undefined {
  const match = content.match(/^#\s+(.+)$/m);
  return match?.[1].trim();
}

/** `undefined` when the extension's WHATS_NEW.md can't be read. */
export async function readWhatsNewFile(
  extensionUri: Uri
): Promise<string | undefined> {
  const fileUri = Uri.joinPath(extensionUri, 'WHATS_NEW.md');
  try {
    const bytes = await workspace.fs.readFile(fileUri);
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return undefined;
  }
}

export async function showWhatsNew(extensionUri: Uri) {
  const uri = Uri.joinPath(extensionUri, 'WHATS_NEW.md');
  await commands.executeCommand('markdown.showPreview', uri);
}

export default async function activate(context: ExtensionContext) {
  context.subscriptions.push(
    commands.registerCommand('foam-vscode.show-whats-new', () =>
      showWhatsNew(context.extensionUri)
    )
  );

  const content = await readWhatsNewFile(context.extensionUri);
  if (!content) {
    return;
  }

  const contentHash = hash(content);
  const lastSeen = context.globalState.get<string>(WHATS_NEW_LAST_SEEN_KEY);
  if (lastSeen === contentHash) {
    return;
  }

  await context.globalState.update(WHATS_NEW_LAST_SEEN_KEY, contentHash);

  const title = parseWhatsNewTitle(content);
  const message = title ? `What's new in Foam: ${title}` : "What's new in Foam";

  void window
    .showInformationMessage(message, 'Show me', 'Dismiss')
    .then(choice => {
      if (choice === 'Show me') {
        void showWhatsNew(context.extensionUri);
      }
    });
}
