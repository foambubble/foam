import {
  ExportArtifactSet,
  FoamGraph,
  FoamWorkspace,
  PublishTarget,
  ResourceParser,
  URI,
} from '@foam/core';
import {
  renderReport,
  AttachmentReader,
  AttachmentLinkMode,
  NoteReader,
} from '../render-report';
import { commonPathBase } from '../slug';
import { htmlPageAssetStrategy } from './asset-strategy';
import { htmlPageLinkRewriter } from './link-rewriter';
import { createHtmlPageLocator } from './locator';

export interface HtmlPageTargetOptions {
  title: string;
  generatedAt: Date;
  workspace: FoamWorkspace;
  graph: FoamGraph;
  parser: ResourceParser;
  noteUris: URI[];
  /** Reads attachment bytes for inlining; returns null to leave a link alone. */
  readAttachment: AttachmentReader;
  readNote: NoteReader;
  /** How markdown links to attachments render. Defaults to `'ignore'`. */
  attachmentLinks?: AttachmentLinkMode;
  /** Callback invoked once `emit` has produced the HTML string. */
  onEmit: (html: string) => Promise<void>;
}

export class HtmlPageTarget implements PublishTarget {
  readonly locator;
  readonly assetStrategy = htmlPageAssetStrategy;
  readonly linkRewriter = htmlPageLinkRewriter;

  constructor(private readonly options: HtmlPageTargetOptions) {
    this.locator = createHtmlPageLocator({
      slugBase: commonPathBase(options.noteUris),
    });
  }

  async emit(artifactSet: ExportArtifactSet): Promise<void> {
    const noteContent = new Map<string, string>();
    for (const note of artifactSet.notes) {
      noteContent.set(note.sourceUri.toString(), note.body);
    }

    const noteUris = artifactSet.notes.map(n => n.sourceUri);

    const html = await renderReport({
      workspace: this.options.workspace,
      graph: this.options.graph,
      parser: this.options.parser,
      noteUris,
      noteContent,
      title: this.options.title,
      generatedAt: this.options.generatedAt,
      readAttachment: this.options.readAttachment,
      readNote: this.options.readNote,
      attachmentLinks: this.options.attachmentLinks,
    });

    await this.options.onEmit(html);
  }
}
