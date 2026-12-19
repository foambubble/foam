/**
 * Mock implementation of VS Code API for testing
 * Reuses existing Foam implementations where possible
 */

import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import { Position as FoamPosition } from '@foam/core';
import { Range as FoamRange } from '@foam/core';
import { URI } from '@foam/core';
import { Logger } from '@foam/core';
import { TextEdit as FoamTextEdit } from '@foam/core';
import { Foam, bootstrap } from '@foam/core';
import { createMarkdownParser } from '@foam/core';
import { GenericDataStore, AlwaysIncludeMatcher, IWatcher } from '@foam/core';
import { MarkdownResourceProvider } from '@foam/core';
import { randomString } from './test-utils';
import micromatch from 'micromatch';
import markdownItKatex from '@vscode/markdown-it-katex';
import { Emitter } from '@foam/core';

interface Thenable<T> {
  then<TResult>(
    onfulfilled?: (value: T) => TResult | Thenable<TResult>,
    onrejected?: (reason: any) => TResult | Thenable<TResult>
  ): Thenable<TResult>;
  then<TResult>(
    onfulfilled?: (value: T) => TResult | Thenable<TResult>,
    onrejected?: (reason: any) => void
  ): Thenable<TResult>;
}

// ===== Basic VS Code Types =====

export class Position implements FoamPosition {
  public readonly line: number;
  public readonly character: number;
  constructor(line: number, character: number) {
    this.line = line;
    this.character = character;
  }
  static create(line: number, character: number): Position {
    return new Position(line, character);
  }

  // Instance methods
  compareTo(other: Position): number {
    if (this.line < other.line) return -1;
    if (this.line > other.line) return 1;
    if (this.character < other.character) return -1;
    if (this.character > other.character) return 1;
    return 0;
  }

  isAfter(other: Position): boolean {
    return this.compareTo(other) > 0;
  }

  isAfterOrEqual(other: Position): boolean {
    return this.compareTo(other) >= 0;
  }

  isBefore(other: Position): boolean {
    return this.compareTo(other) < 0;
  }

  isBeforeOrEqual(other: Position): boolean {
    return this.compareTo(other) <= 0;
  }

  isEqual(other: Position): boolean {
    return this.compareTo(other) === 0;
  }

  translate(lineDelta?: number, characterDelta?: number): Position;

  translate(change: { lineDelta?: number; characterDelta?: number }): Position;

  translate(
    lineDeltaOrChange?:
      number | { lineDelta?: number; characterDelta?: number },
    characterDelta?: number
  ): Position {
    let lineDelta: number;
    let charDelta: number;

    if (typeof lineDeltaOrChange === 'object') {
      lineDelta = lineDeltaOrChange.lineDelta ?? 0;
      charDelta = lineDeltaOrChange.characterDelta ?? 0;
    } else {
      lineDelta = lineDeltaOrChange ?? 0;
      charDelta = characterDelta ?? 0;
    }

    return new Position(this.line + lineDelta, this.character + charDelta);
  }

  with(line?: number, character?: number): Position;

  with(change: { line?: number; character?: number }): Position;

  with(
    lineOrChange?: number | { line?: number; character?: number },
    character?: number
  ): Position {
    let line: number;
    let char: number;

    if (typeof lineOrChange === 'object') {
      line = lineOrChange.line ?? this.line;
      char = lineOrChange.character ?? this.character;
    } else {
      line = lineOrChange ?? this.line;
      char = character ?? this.character;
    }

    return new Position(line, char);
  }

  // Static helper methods
  static isAfter(a: Position, b: Position): boolean {
    return a.isAfter(b);
  }

  static isAfterOrEqual(a: Position, b: Position): boolean {
    return a.isAfterOrEqual(b);
  }

  static isBefore(a: Position, b: Position): boolean {
    return a.isBefore(b);
  }

  static isBeforeOrEqual(a: Position, b: Position): boolean {
    return a.isBeforeOrEqual(b);
  }

  static isEqual(a: Position, b: Position): boolean {
    return a.isEqual(b);
  }

  static compareTo(a: Position, b: Position): number {
    return a.compareTo(b);
  }
}

// VS Code Range class
export class Range implements FoamRange {
  public readonly start: Position;
  public readonly end: Position;

  constructor(start: Position, end: Position);
  constructor(
    startLine: number,
    startCharacter: number,
    endLine: number,
    endCharacter: number
  );
  constructor(
    startOrLine: Position | number,
    endOrCharacter: Position | number,
    endLine?: number,
    endCharacter?: number
  ) {
    if (typeof startOrLine === 'number') {
      this.start = new Position(startOrLine, endOrCharacter as number);
      this.end = new Position(endLine!, endCharacter!);
    } else {
      this.start = startOrLine;
      this.end = endOrCharacter as Position;
    }
  }

  // Add static methods that were being used by other parts of the code
  static create(
    startLine: number,
    startChar: number,
    endLine?: number,
    endChar?: number
  ): Range {
    return new Range(
      startLine,
      startChar,
      endLine ?? startLine,
      endChar ?? startChar
    );
  }

  static createFromPosition(start: Position, end?: Position): Range {
    return new Range(start, end ?? start);
  }
}

// Create VS Code-compatible Uri interface that wraps Foam's URI
export interface Uri {
  readonly scheme: string;
  readonly authority: string;
  readonly path: string;
  readonly query: string;
  readonly fragment: string;
  readonly fsPath: string;

  with(change: {
    scheme?: string;
    authority?: string;
    path?: string;
    query?: string;
    fragment?: string;
  }): Uri;

  toString(): string;
  toJSON(): any;
}

// Adapter to convert Foam URI to VS Code Uri
export function createVSCodeUri(foamUri: URI): Uri {
  const uri: Uri = Object.defineProperties(
    {
      scheme: foamUri.scheme,
      authority: foamUri.authority,
      path: foamUri.path,
      query: foamUri.query,
      fragment: foamUri.fragment,
      fsPath: foamUri.toFsPath(),
    },
    {
      with: {
        value(change: Parameters<Uri['with']>[0]) {
          return createVSCodeUri(foamUri.with(change));
        },
        enumerable: false,
      },
      toString: {
        value() {
          return foamUri.toString();
        },
        enumerable: false,
      },
      toJSON: {
        value() {
          return {
            scheme: foamUri.scheme,
            authority: foamUri.authority,
            path: foamUri.path,
            query: foamUri.query,
            fragment: foamUri.fragment,
            fsPath: foamUri.toFsPath(),
          };
        },
        enumerable: false,
      },
    }
  ) as Uri;
  return uri;
}

/**
 * Convert VS Code Uri to Foam URI
 */
export function fromVsCodeUri(vsCodeUri: Uri): URI {
  return URI.file(vsCodeUri.fsPath);
}

// VS Code Uri static methods

export const Uri = {
  file(path: string): Uri {
    return createVSCodeUri(URI.file(path));
  },

  parse(value: string): Uri {
    return createVSCodeUri(URI.parse(value, 'file'));
  },

  from(components: {
    scheme: string;
    authority?: string;
    path?: string;
    query?: string;
    fragment?: string;
  }): Uri {
    // Create URI from components
    const uriString = `${components.scheme}://${components.authority || ''}${
      components.path || ''
    }${components.query ? '?' + components.query : ''}${
      components.fragment ? '#' + components.fragment : ''
    }`;
    return createVSCodeUri(URI.parse(uriString, 'file'));
  },

  joinPath(base: Uri, ...pathSegments: string[]): Uri {
    const baseUri = URI.parse(base.toString(), 'file');
    return createVSCodeUri(baseUri.joinPath(...pathSegments));
  },
};

// VS Code Location class
export class Location {
  constructor(
    public uri: Uri,
    public range: Range
  ) {}
}

// VS Code DocumentLink class
export class DocumentLink {
  public tooltip?: string;
  constructor(
    public range: Range,
    public target?: Uri
  ) {}
}

export class RelativePattern {
  public baseUri: Uri;
  constructor(
    base: Uri | { uri: Uri } | string,
    public pattern: string
  ) {
    this.baseUri =
      typeof base === 'string'
        ? createVSCodeUri(URI.file(base))
        : 'uri' in base
          ? base.uri
          : base;
  }
}

// VS Code SymbolKind enum
export enum SymbolKind {
  File = 0,
  Module = 1,
  Namespace = 2,
  Package = 3,
  Class = 4,
  Method = 5,
  Property = 6,
  Field = 7,
  Constructor = 8,
  Enum = 9,
  Interface = 10,
  Function = 11,
  Variable = 12,
  Constant = 13,
  String = 14,
  Number = 15,
  Boolean = 16,
  Array = 17,
  Object = 18,
  Key = 19,
  Null = 20,
  EnumMember = 21,
  Struct = 22,
  Event = 23,
  Operator = 24,
  TypeParameter = 25,
}

// VS Code SymbolInformation class
export class SymbolInformation {
  constructor(
    public name: string,
    public kind: SymbolKind,
    public containerName: string,
    public location: Location
  ) {}
}

// Selection extends Range
export class Selection extends Range {
  public readonly anchor: Position;
  public readonly active: Position;

  constructor(anchor: Position, active: Position);
  constructor(
    anchorLine: number,
    anchorCharacter: number,
    activeLine: number,
    activeCharacter: number
  );
  constructor(
    anchorOrLine: Position | number,
    activeOrCharacter: Position | number,
    activeLine?: number,
    activeCharacter?: number
  ) {
    let anchor: Position;
    let active: Position;

    if (typeof anchorOrLine === 'number') {
      anchor = new Position(anchorOrLine, activeOrCharacter as number);
      active = new Position(activeLine!, activeCharacter!);
    } else {
      anchor = anchorOrLine;
      active = activeOrCharacter as Position;
    }
    super(anchor, active);
    this.anchor = anchor;
    this.active = active;
  }

  get isReversed(): boolean {
    return Position.isAfter(this.anchor, this.active);
  }

  get isEmpty(): boolean {
    return Position.isEqual(this.anchor, this.active);
  }
}

// Basic enums
export enum EndOfLine {
  LF = 1,
  CRLF = 2,
}

export enum ViewColumn {
  Active = -1,
  Beside = -2,
  One = 1,
  Two = 2,
  Three = 3,
}

export enum FileType {
  Unknown = 0,
  File = 1,
  Directory = 2,
  SymbolicLink = 64,
}

export enum CompletionItemKind {
  Text = 0,
  Method = 1,
  Function = 2,
  Constructor = 3,
  Field = 4,
  Variable = 5,
  Class = 6,
  Interface = 7,
  Module = 8,
  Property = 9,
  Unit = 10,
  Value = 11,
  Enum = 12,
  Keyword = 13,
  Snippet = 14,
  Color = 15,
  File = 16,
  Reference = 17,
  Folder = 18,
  EnumMember = 19,
  Constant = 20,
  Struct = 21,
  Event = 22,
  Operator = 23,
  TypeParameter = 24,
}

export enum DiagnosticSeverity {
  Error = 0,
  Warning = 1,
  Information = 2,
  Hint = 3,
}

export enum ProgressLocation {
  SourceControl = 1,
  Window = 10,
  Notification = 15,
}

// ===== Code Actions =====

export class CodeActionKind {
  public static readonly QuickFix = new CodeActionKind('quickfix');
  public static readonly Refactor = new CodeActionKind('refactor');
  public static readonly RefactorExtract = new CodeActionKind(
    'refactor.extract'
  );
  public static readonly RefactorInline = new CodeActionKind('refactor.inline');
  public static readonly RefactorMove = new CodeActionKind('refactor.move');
  public static readonly RefactorRewrite = new CodeActionKind(
    'refactor.rewrite'
  );
  public static readonly Source = new CodeActionKind('source');
  public static readonly SourceOrganizeImports = new CodeActionKind(
    'source.organizeImports'
  );
  public static readonly SourceFixAll = new CodeActionKind('source.fixAll');

  constructor(public readonly value: string) {}
}

export class CodeAction {
  public title: string;
  public edit?: WorkspaceEdit;
  public diagnostics?: any[];
  public kind?: CodeActionKind;
  public command?: any;
  public isPreferred?: boolean;
  public disabled?: { reason: string };

  constructor(title: string, kind?: CodeActionKind) {
    this.title = title;
    this.kind = kind;
  }
}

// ===== Completion Items =====

export class CompletionItem {
  public label: string;
  public kind?: CompletionItemKind;
  public detail?: string;
  public documentation?: string;
  public sortText?: string;
  public filterText?: string;
  public insertText?: string;
  public range?: Range;
  public command?: any;
  public textEdit?: any;
  public additionalTextEdits?: any[];

  constructor(label: string, kind?: CompletionItemKind) {
    this.label = label;
    this.kind = kind;
  }
}

export class CompletionList {
  public isIncomplete: boolean;
  public items: CompletionItem[];

  constructor(items: CompletionItem[] = [], isIncomplete = false) {
    this.items = items;
    this.isIncomplete = isIncomplete;
  }
}

// ===== Hover =====

export class MarkdownString {
  public value: string;
  public isTrusted?: boolean | { readonly enabledCommands: readonly string[] };

  constructor(value?: string) {
    this.value = value || '';
  }

  appendText(value: string): MarkdownString {
    this.value += value;
    return this;
  }

  appendMarkdown(value: string): MarkdownString {
    this.value += value;
    return this;
  }

  appendCodeblock(value: string, language?: string): MarkdownString {
    this.value += `\`\`\`${language || ''}\n${value}\n\`\`\``;
    return this;
  }
}

export class Hover {
  public contents: (MarkdownString | string)[];
  public range?: Range;

  constructor(
    contents: (MarkdownString | string)[] | MarkdownString | string,
    range?: Range
  ) {
    if (Array.isArray(contents)) {
      this.contents = contents;
    } else {
      this.contents = [contents];
    }
    this.range = range;
  }
}

// ===== Tree Items =====

export class TreeItem {
  public label?: string;
  public id?: string;
  public iconPath?: string | Uri | { light: string | Uri; dark: string | Uri };
  public description?: string;
  public tooltip?: string;
  public command?: any;
  public collapsibleState?: number;
  public contextValue?: string;
  public resourceUri?: Uri;

  constructor(label: string, collapsibleState?: number) {
    this.label = label;
    this.collapsibleState = collapsibleState;
  }
}

export enum TreeItemCollapsibleState {
  None = 0,
  Collapsed = 1,
  Expanded = 2,
}

export enum DecorationRangeBehavior {
  OpenOpen = 0,
  ClosedClosed = 1,
  OpenClosed = 2,
  ClosedOpen = 3,
}

// ===== Theme Classes =====

export class ThemeColor {
  constructor(public readonly id: string) {}
}

export class ThemeIcon {
  public readonly id: string;
  public readonly color?: ThemeColor;

  constructor(id: string, color?: ThemeColor) {
    this.id = id;
    this.color = color;
  }

  static readonly File = new ThemeIcon('file');
  static readonly Folder = new ThemeIcon('folder');
}

// ===== Event System =====

export interface Event<T> {
  (listener: (e: T) => any, thisArg?: any): { dispose(): void };
}

export interface Disposable {
  dispose(): void;
}

// ===== Cancellation =====

export interface CancellationToken {
  readonly isCancellationRequested: boolean;
  readonly onCancellationRequested: Event<any>;
}

export class CancellationTokenSource {
  private _token: CancellationToken | undefined;
  private _emitter: EventEmitter<any> | undefined;
  private _isCancelled = false;

  get token(): CancellationToken {
    if (!this._token) {
      this._emitter = new EventEmitter<any>();
      this._token = {
        isCancellationRequested: this._isCancelled,
        onCancellationRequested: this._emitter.event,
      };
    }
    return this._token;
  }

  cancel(): void {
    if (!this._isCancelled) {
      this._isCancelled = true;
      if (this._emitter) {
        this._emitter.fire(undefined);
      }
      // Update token state
      if (this._token) {
        (this._token as any).isCancellationRequested = true;
      }
    }
  }

  dispose(): void {
    if (this._emitter) {
      this._emitter.dispose();
      this._emitter = undefined;
    }
    this._token = undefined;
  }
}

// ===== Progress =====

export interface Progress<T> {
  report(value: T): void;
}

export class EventEmitter<T> {
  private listeners: ((e: T) => any)[] = [];

  get event(): Event<T> {
    return (listener: (e: T) => any, thisArg?: any) => {
      const boundListener = thisArg ? listener.bind(thisArg) : listener;
      this.listeners.push(boundListener);
      return {
        dispose: () => {
          const index = this.listeners.indexOf(boundListener);
          if (index >= 0) {
            this.listeners.splice(index, 1);
          }
        },
      };
    };
  }

  fire(data: T): void {
    this.listeners.forEach(listener => {
      try {
        listener(data);
      } catch (error) {
        console.error('Error in event listener:', error);
      }
    });
  }

  dispose(): void {
    this.listeners = [];
  }
}

// ===== Diagnostics =====

export class Diagnostic {
  public range: Range;
  public message: string;
  public severity: DiagnosticSeverity;
  public source?: string;
  public code?: string | number;
  public relatedInformation?: any[];

  constructor(range: Range, message: string, severity?: DiagnosticSeverity) {
    this.range = range;
    this.message = message;
    this.severity = severity || DiagnosticSeverity.Error;
  }
}

// ===== SnippetString =====

export class SnippetString {
  public readonly value: string;

  constructor(value?: string) {
    this.value = value || '';
  }

  appendText(string: string): SnippetString {
    return new SnippetString(this.value + string);
  }

  appendTabstop(number?: number): SnippetString {
    return new SnippetString(this.value + `$${number || 0}`);
  }

  appendPlaceholder(
    value: string | ((snippet: SnippetString) => void),
    number?: number
  ): SnippetString {
    const placeholder = typeof value === 'string' ? value : '';
    return new SnippetString(this.value + `\${${number || 1}:${placeholder}}`);
  }

  appendChoice(values: string[], number?: number): SnippetString {
    return new SnippetString(
      this.value + `\${${number || 1}|${values.join(',')}|}`
    );
  }

  appendVariable(
    name: string,
    defaultValue: string | ((snippet: SnippetString) => void)
  ): SnippetString {
    const def = typeof defaultValue === 'string' ? defaultValue : '';
    return new SnippetString(this.value + `\${${name}:${def}}`);
  }
}

// ===== Configuration =====

export interface WorkspaceConfiguration {
  get<T>(section: string): T | undefined;
  get<T>(section: string, defaultValue: T): T;
  has(section: string): boolean;
  inspect<T>(section: string):
    | {
        key: string;
        defaultValue?: T;
        globalValue?: T;
        workspaceValue?: T;
        workspaceFolderValue?: T;
      }
    | undefined;
  update(
    section: string,
    value: any,
    configurationTarget?: any
  ): Thenable<void>;
  [key: string]: any;
}

class MockWorkspaceConfiguration implements WorkspaceConfiguration {
  private _config: Map<string, any> = new Map();

  get<T>(section: string, defaultValue?: T): T {
    return this._config.get(section) ?? defaultValue;
  }

  has(section: string): boolean {
    return this._config.has(section);
  }

  inspect<T>(section: string):
    | {
        key: string;
        defaultValue?: T;
        globalValue?: T;
        workspaceValue?: T;
        workspaceFolderValue?: T;
      }
    | undefined {
    return {
      key: section,
      workspaceValue: this._config.get(section),
    };
  }

  update(
    section: string,
    value: any,
    configurationTarget?: any
  ): Thenable<void> {
    this._config.set(section, value);
    return Promise.resolve();
  }
}

// ===== Document Management =====

export interface TextLine {
  readonly lineNumber: number;
  readonly text: string;
  readonly range: Range;
  readonly rangeIncludingLineBreak: Range;
  readonly firstNonWhitespaceCharacterIndex: number;
  readonly isEmptyOrWhitespace: boolean;
}

export interface TextDocument {
  readonly uri: Uri;
  readonly fileName: string;
  readonly isUntitled: boolean;
  readonly languageId: string;
  readonly version: number;
  readonly isDirty: boolean;
  readonly isClosed: boolean;
  readonly eol: EndOfLine;
  readonly lineCount: number;

  save(): Thenable<boolean>;
  getText(range?: Range): string;
  lineAt(line: number): TextLine;
  lineAt(position: Position): TextLine;
  offsetAt(position: Position): number;
  positionAt(offset: number): Position;
  validatePosition(position: Position): Position;
  validateRange(range: Range): Range;
  getWordRangeAtPosition(position: Position): Range | undefined;
}

class MockTextDocument implements TextDocument {
  public readonly uri: Uri;
  public readonly fileName: string;
  public readonly isUntitled: boolean = false;
  public readonly languageId: string = 'markdown';
  public readonly version: number = 1;
  public readonly isDirty: boolean = false;
  public readonly isClosed: boolean = false;
  public readonly eol: EndOfLine = EndOfLine.LF;

  private _content: string = '';
  private _lines: string[] = [];

  constructor(uri: Uri, content?: string) {
    this.uri = uri;
    this.fileName = uri.fsPath;

    if (content !== undefined) {
      this._content = content;
      // Write the content to file if provided. An untitled document lives
      // only in memory until it is saved, as in VS Code.
      try {
        if (uri.scheme === 'untitled') {
          this._lines = this._content.split(/\r?\n/);
          return;
        }
        const existed = fs.existsSync(uri.fsPath);
        const dir = path.dirname(uri.fsPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(uri.fsPath, content);

        // Manually fire watcher events (can't use async workspace.fs in constructor)
        for (const watcher of mockState.fileWatchers) {
          if (existed) {
            watcher._fireChange(uri);
          } else {
            watcher._fireCreate(uri);
          }
        }
      } catch {
        // Ignore write errors in mock
      }
    } else {
      // Try to read from file system
      try {
        this._content = fs.readFileSync(uri.fsPath, 'utf8');
      } catch {
        this._content = '';
      }
    }

    this._lines = this._content.split(/\r?\n/);
  }

  get lineCount(): number {
    return Math.max(1, this._lines.length);
  }

  async save(): Promise<boolean> {
    // As in VS Code, the edits that will-save participants hand to
    // `waitUntil` are applied to the document being saved.
    const results = await fireWillEvent(
      mockState.onWillSaveTextDocumentListeners,
      { document: this }
    );
    const edits = results
      .flat()
      .filter((e): e is TextEdit => e instanceof TextEdit);
    if (edits.length > 0) {
      applyTextEdits(this, edits);
    }
    try {
      await fs.promises.writeFile(this.uri.fsPath, this._content);
      // Saving changes the file on disk, so the file watcher fires — same as
      // every other write path in this mock, and as VS Code does for real.
      for (const watcher of mockState.fileWatchers) {
        watcher._fireChange(this.uri);
      }
      return true;
    } catch {
      return false;
    }
  }

  getText(range?: Range): string {
    // use the range to get specific parts if needed
    if (range) {
      const startOffset = this.offsetAt(range.start);
      const endOffset = this.offsetAt(range.end);
      return this._content.slice(startOffset, endOffset);
    }
    return this._content;
  }

  lineAt(lineOrPosition: number | Position): TextLine {
    const lineNumber =
      typeof lineOrPosition === 'number' ? lineOrPosition : lineOrPosition.line;
    const text = this._lines[lineNumber] || '';
    const range = Range.create(lineNumber, 0, lineNumber, text.length);
    const rangeIncludingLineBreak = Range.create(
      lineNumber,
      0,
      lineNumber + 1,
      0
    );

    return {
      lineNumber,
      text,
      range,
      rangeIncludingLineBreak,
      firstNonWhitespaceCharacterIndex: text.search(/\S/),
      isEmptyOrWhitespace: text.trim().length === 0,
    };
  }

  offsetAt(position: Position): number {
    let offset = 0;
    for (let i = 0; i < position.line && i < this._lines.length; i++) {
      offset += this._lines[i].length + 1; // +1 for newline
    }
    return (
      offset +
      Math.min(position.character, this._lines[position.line]?.length || 0)
    );
  }

  positionAt(offset: number): Position {
    let currentOffset = 0;
    for (let line = 0; line < this._lines.length; line++) {
      const lineLength = this._lines[line].length;
      if (currentOffset + lineLength >= offset) {
        return Position.create(line, offset - currentOffset);
      }
      currentOffset += lineLength + 1; // +1 for newline
    }
    return Position.create(
      this._lines.length - 1,
      this._lines[this._lines.length - 1]?.length || 0
    );
  }

  validatePosition(position: Position): Position {
    const line = Math.max(0, Math.min(position.line, this.lineCount - 1));
    const character = Math.max(
      0,
      Math.min(position.character, this._lines[line]?.length || 0)
    );
    return Position.create(line, character);
  }

  validateRange(range: Range): Range {
    const start = this.validatePosition(range.start);
    const end = this.validatePosition(range.end);
    return Range.createFromPosition(start, end);
  }

  getWordRangeAtPosition(position: Position): Range | undefined {
    const line = this._lines[position.line];
    if (!line) return undefined;

    const wordRegex = /\w+/g;
    let match;
    while ((match = wordRegex.exec(line)) !== null) {
      const start = Position.create(position.line, match.index);
      const end = Position.create(position.line, match.index + match[0].length);
      if (
        Position.isBeforeOrEqual(start, position) &&
        Position.isAfterOrEqual(end, position)
      ) {
        return Range.createFromPosition(start, end);
      }
    }
    return undefined;
  }

  // Internal method to update content
  _updateContent(content: string): void {
    this._content = content;
    this._lines = content.split(/\r?\n/);
    // An untitled document lives only in memory until it is saved.
    if (this.uri.scheme === 'untitled') {
      return;
    }
    // Write the content to file immediately so it persists
    try {
      const dir = path.dirname(this.uri.fsPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.uri.fsPath, content);
    } catch (error) {
      Logger.error('vscode-mock: Failed to write file', error);
      throw error;
    }
  }
}

export interface TextEditor {
  readonly document: TextDocument;
  selection: Selection;
  selections: Selection[];
  readonly visibleRanges: Range[];
  readonly viewColumn: ViewColumn | undefined;

  edit(callback: (editBuilder: any) => void): Thenable<boolean>;
  insertSnippet(snippet: any): Thenable<boolean>;
  setDecorations(decorationType: any, ranges: Range[]): void;
  revealRange(range: Range): void;
  show(column?: ViewColumn): void;
  hide(): void;
}

/**
 * Resolves what VS Code resolves when a snippet is inserted: tabstops, with or
 * without placeholder text, and the TM_ file variables. Anything else is left
 * as written.
 */
function resolveSnippet(text: string, uri: Uri): string {
  const basename = path.basename(uri.fsPath);
  const variables: Record<string, string> = {
    TM_FILENAME: basename,
    TM_FILENAME_BASE: basename.replace(/\.[^.]+$/, ''),
    TM_DIRECTORY: path.dirname(uri.fsPath),
    TM_FILEPATH: uri.fsPath,
  };
  return text
    .replace(/\$\{\d+:([^}]*)\}/g, (_, placeholder) => placeholder)
    .replace(/\$\{\d+\}/g, '')
    .replace(/\$\d+/g, '')
    .replace(
      /\$\{(TM_[A-Z_]+)(?::([^}]*))?\}/g,
      (match, name, fallback) => variables[name] ?? fallback ?? match
    )
    .replace(/\$(TM_[A-Z_]+)/g, (match, name) => variables[name] ?? match);
}

class MockTextEditor implements TextEditor {
  public readonly document: TextDocument;
  public selection: Selection;
  public selections: Selection[];
  public readonly visibleRanges: Range[] = [];
  public readonly viewColumn: ViewColumn | undefined;

  constructor(document: TextDocument, viewColumn?: ViewColumn) {
    this.document = document;
    this.viewColumn = viewColumn;
    this.selection = new Selection(0, 0, 0, 0);
    this.selections = [this.selection];
  }

  async edit(callback: (editBuilder: any) => void): Promise<boolean> {
    // Simplified edit implementation
    const edits: { range: Range; newText: string }[] = [];
    const editBuilder = {
      replace: (range: Range, newText: string) => {
        edits.push({ range, newText });
      },
    };
    callback(editBuilder);

    // Apply edits in reverse order to avoid offset issues
    const document = this.document as MockTextDocument;
    let content = document.getText();
    edits
      .sort(
        (a, b) =>
          document.offsetAt(b.range.start) - document.offsetAt(a.range.start)
      )
      .forEach(edit => {
        const startOffset = document.offsetAt(edit.range.start);
        const endOffset = document.offsetAt(edit.range.end);
        content =
          content.substring(0, startOffset) +
          edit.newText +
          content.substring(endOffset);
      });

    document._updateContent(content);
    return true;
  }

  async insertSnippet(snippet: any): Promise<boolean> {
    // Insert snippet at current selection
    if (snippet && typeof snippet === 'object' && snippet.value) {
      const document = this.document as MockTextDocument;
      const text = resolveSnippet(snippet.value, document.uri);

      // Replace selection with snippet text
      const startOffset = document.offsetAt(this.selection.start);
      const endOffset = document.offsetAt(this.selection.end);
      let content = document.getText();
      content =
        content.substring(0, startOffset) + text + content.substring(endOffset);

      document._updateContent(content);

      // Move cursor to end of inserted text
      const newPosition = document.positionAt(startOffset + text.length);
      this.selection = new Selection(newPosition, newPosition);
      this.selections = [this.selection];
    }
    return true;
  }

  setDecorations(decorationType: any, ranges: Range[]): void {
    // No-op for mock
  }

  revealRange(range: Range): void {
    // No-op for mock
  }

  show(column?: ViewColumn): void {
    // No-op for mock
  }

  hide(): void {
    // No-op for mock
  }
}

// ===== TextEdit =====

export class TextEdit {
  constructor(
    public range: Range,
    public newText: string
  ) {}

  static replace(range: Range, newText: string): TextEdit {
    return new TextEdit(range, newText);
  }

  static insert(position: Position, newText: string): TextEdit {
    return new TextEdit(new Range(position, position), newText);
  }

  static delete(range: Range): TextEdit {
    return new TextEdit(range, '');
  }
}

// ===== WorkspaceEdit =====

export class WorkspaceEdit {
  private _edits: Map<string, any[]> = new Map();

  replace(uri: Uri, range: Range, newText: string): void {
    const key = uri.toString();
    if (!this._edits.has(key)) {
      this._edits.set(key, []);
    }
    this._edits.get(key)!.push(new TextEdit(range, newText));
  }

  insert(uri: Uri, position: Position, newText: string): void {
    const key = uri.toString();
    if (!this._edits.has(key)) {
      this._edits.set(key, []);
    }
    this._edits
      .get(key)!
      .push(new TextEdit(new Range(position, position), newText));
  }

  delete(uri: Uri, range: Range): void {
    const key = uri.toString();
    if (!this._edits.has(key)) {
      this._edits.set(key, []);
    }
    this._edits.get(key)!.push(new TextEdit(range, ''));
  }

  deleteFile(
    uri: Uri,
    options?: { recursive?: boolean; ignoreIfNotExists?: boolean }
  ): void {
    const key = uri.toString();
    if (!this._edits.has(key)) {
      this._edits.set(key, []);
    }
    this._edits.get(key)!.push({ type: 'delete', uri, options });
  }

  renameFile(
    oldUri: Uri,
    newUri: Uri,
    options?: { overwrite?: boolean; ignoreIfExists?: boolean }
  ): void {
    const key = oldUri.toString();
    if (!this._edits.has(key)) {
      this._edits.set(key, []);
    }
    this._edits.get(key)!.push({ type: 'rename', oldUri, newUri, options });
  }

  set(uri: Uri, edits: TextEdit[]): void {
    const key = uri.toString();
    if (!this._edits.has(key)) {
      this._edits.set(key, []);
    }
    this._edits.get(key)!.push(...edits);
  }

  get(uri: Uri): TextEdit[] | undefined {
    const key = uri.toString();
    return this._edits.get(key) as TextEdit[] | undefined;
  }

  entries(): [Uri, TextEdit[]][] {
    const result: [Uri, TextEdit[]][] = [];
    for (const [key, edits] of this._edits) {
      const uri = createVSCodeUri(URI.parse(key, 'file'));
      result.push([
        uri,
        edits.filter(e => e instanceof TextEdit || e.range) as TextEdit[],
      ]);
    }
    return result;
  }

  // Internal method to get edits for applying
  _getEdits(): Map<string, any[]> {
    return this._edits;
  }

  get size(): number {
    return this._edits.size;
  }
}

// ===== FileSystem Mock =====

export interface FileSystem {
  readFile(uri: Uri): Thenable<Uint8Array>;
  writeFile(uri: Uri, content: Uint8Array): Thenable<void>;
  delete(uri: Uri, options?: { recursive?: boolean }): Thenable<void>;
  stat(
    uri: Uri
  ): Thenable<{ type: number; size: number; mtime: number; ctime: number }>;
  readDirectory(uri: Uri): Thenable<[string, number][]>;
  createDirectory(uri: Uri): Thenable<void>;
  copy(
    source: Uri,
    target: Uri,
    options?: { overwrite?: boolean }
  ): Thenable<void>;
  rename(
    source: Uri,
    target: Uri,
    options?: { overwrite?: boolean }
  ): Thenable<void>;
}

class MockFileSystem implements FileSystem {
  async readFile(uri: Uri): Promise<Uint8Array> {
    const content = await fs.promises.readFile(uri.fsPath);
    return new Uint8Array(content);
  }

  async writeFile(uri: Uri, content: Uint8Array): Promise<void> {
    // Check if file exists before writing
    const existed = await this.exists(uri);

    // Ensure directory exists
    const dir = path.dirname(uri.fsPath);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(uri.fsPath, content);

    // Fire watcher events
    for (const watcher of mockState.fileWatchers) {
      if (existed) {
        watcher._fireChange(uri);
      } else {
        watcher._fireCreate(uri);
      }
    }
  }

  private async exists(uri: Uri): Promise<boolean> {
    try {
      await fs.promises.access(uri.fsPath);
      return true;
    } catch {
      return false;
    }
  }

  async delete(uri: Uri, options?: { recursive?: boolean }): Promise<void> {
    // No file-operation event here: `workspace.fs` is a plain filesystem API,
    // and VS Code reports it only through the file watcher.

    if (options?.recursive) {
      // Use rmdir with recursive option for older Node.js versions
      try {
        await fs.promises.rmdir(uri.fsPath, { recursive: true });
      } catch {
        // Fallback for very old Node.js versions
        await fs.promises.unlink(uri.fsPath);
      }
    } else {
      await fs.promises.unlink(uri.fsPath);
    }

    // Fire watcher events
    for (const watcher of mockState.fileWatchers) {
      watcher._fireDelete(uri);
    }
  }

  async stat(
    uri: Uri
  ): Promise<{ type: number; size: number; mtime: number; ctime: number }> {
    const stats = await fs.promises.stat(uri.fsPath);
    return {
      type: stats.isFile() ? 1 : stats.isDirectory() ? 2 : 0,
      size: stats.size,
      mtime: stats.mtime.getTime(),
      ctime: stats.ctime.getTime(),
    };
  }

  async readDirectory(uri: Uri): Promise<[string, number][]> {
    const entries = await fs.promises.readdir(uri.fsPath, {
      withFileTypes: true,
    });
    return entries.map(entry => [
      entry.name,
      entry.isFile() ? 1 : entry.isDirectory() ? 2 : 0,
    ]);
  }

  async createDirectory(uri: Uri): Promise<void> {
    await fs.promises.mkdir(uri.fsPath, { recursive: true });
  }

  async copy(
    source: Uri,
    target: Uri,
    options?: { overwrite?: boolean }
  ): Promise<void> {
    await fs.promises.copyFile(source.fsPath, target.fsPath);
  }

  async rename(
    source: Uri,
    target: Uri,
    options?: { overwrite?: boolean }
  ): Promise<void> {
    await fs.promises.rename(source.fsPath, target.fsPath);

    // Fire watcher events (rename = delete + create)
    for (const watcher of mockState.fileWatchers) {
      watcher._fireDelete(source);
      watcher._fireCreate(target);
    }
  }
}

// ===== File System Watcher =====

export interface FileSystemWatcher extends Disposable {
  onDidCreate: Event<Uri>;
  onDidChange: Event<Uri>;
  onDidDelete: Event<Uri>;
  ignoreCreateEvents: boolean;
  ignoreChangeEvents: boolean;
  ignoreDeleteEvents: boolean;
}

class MockFileSystemWatcher implements FileSystemWatcher {
  private onDidCreateEmitter = new Emitter<Uri>();
  private onDidChangeEmitter = new Emitter<Uri>();
  private onDidDeleteEmitter = new Emitter<Uri>();

  onDidCreate = this.onDidCreateEmitter.event;
  onDidChange = this.onDidChangeEmitter.event;
  onDidDelete = this.onDidDeleteEmitter.event;

  ignoreCreateEvents = false;
  ignoreChangeEvents = false;
  ignoreDeleteEvents = false;

  private readonly pattern: string;
  private readonly baseUri: Uri | undefined;

  constructor(globPattern: string | RelativePattern) {
    if (typeof globPattern === 'string') {
      this.pattern = globPattern;
      this.baseUri = undefined;
    } else {
      this.pattern = globPattern.pattern;
      this.baseUri = globPattern.baseUri;
    }
    // Register this watcher in mockState (will be added to mockState)
    if (mockState.fileWatchers) {
      mockState.fileWatchers.push(this);
    }
  }

  // Internal methods called by MockFileSystem
  _fireCreate(uri: Uri) {
    if (!this.ignoreCreateEvents && this.matches(uri)) {
      this.onDidCreateEmitter.fire(uri);
    }
  }

  _fireChange(uri: Uri) {
    if (!this.ignoreChangeEvents && this.matches(uri)) {
      this.onDidChangeEmitter.fire(uri);
    }
  }

  _fireDelete(uri: Uri) {
    if (!this.ignoreDeleteEvents && this.matches(uri)) {
      this.onDidDeleteEmitter.fire(uri);
    }
  }

  private matches(uri: Uri): boolean {
    // A RelativePattern scopes matching to its base folder; a plain string
    // pattern is matched relative to the first workspace folder.
    const baseFsPath =
      this.baseUri?.fsPath ?? mockState.workspaceFolders[0]?.uri.fsPath;
    if (!baseFsPath) return false;

    const relativePath = path
      .relative(baseFsPath, uri.fsPath)
      .split(path.sep)
      .join('/');
    // A path outside the base folder (starts with '..') is not watched.
    if (relativePath.startsWith('..')) return false;
    // Use micromatch (already imported) for glob matching
    return micromatch.isMatch(relativePath, this.pattern);
  }

  dispose() {
    if (mockState.fileWatchers) {
      const index = mockState.fileWatchers.indexOf(this);
      if (index >= 0) {
        mockState.fileWatchers.splice(index, 1);
      }
    }
    this.onDidCreateEmitter.dispose();
    this.onDidChangeEmitter.dispose();
    this.onDidDeleteEmitter.dispose();
  }
}

// ===== Workspace Folder =====

export interface WorkspaceFolder {
  readonly uri: Uri;
  readonly name: string;
  readonly index: number;
}

// ===== Extension Context =====

export interface ExtensionContext {
  subscriptions: Disposable[];
  workspaceState: any;
  globalState: any;
  extensionPath: string;
  extensionUri: Uri;
  storageUri: Uri | undefined;
  globalStorageUri: Uri;
  logUri: Uri;
  secrets: any;
  environmentVariableCollection: any;
  asAbsolutePath(relativePath: string): string;
  storagePath: string | undefined;
  globalStoragePath: string;
  logPath: string;
  extensionMode: number;
  extension: any;
  languageModelAccessInformation: any;
}

export function createMockExtensionContext(): ExtensionContext {
  return {
    subscriptions: [],
    workspaceState: {
      get: () => undefined,
      update: () => Promise.resolve(),
    },
    globalState: {
      get: () => undefined,
      update: () => Promise.resolve(),
    },
    extensionPath: '/mock/extension/path',
    extensionUri: createVSCodeUri(
      URI.parse('file:///mock/extension/path', null)
    ),
    storageUri: undefined,
    globalStorageUri: createVSCodeUri(
      URI.parse('file:///mock/global/storage', null)
    ),
    logUri: createVSCodeUri(URI.parse('file:///mock/logs', null)),
    secrets: {
      get: () => Promise.resolve(undefined),
      store: () => Promise.resolve(),
      delete: () => Promise.resolve(),
    },
    environmentVariableCollection: {
      clear: () => {},
      get: () => undefined,
      set: () => {},
      delete: () => {},
    },
    asAbsolutePath: (relativePath: string) =>
      path.join('/mock/extension/path', relativePath),
    storagePath: '/mock/storage',
    globalStoragePath: '/mock/global/storage',
    logPath: '/mock/logs',
    extensionMode: 1,
    extension: {
      id: 'foam.foam-vscode',
      packageJSON: {},
    },
    languageModelAccessInformation: {
      onDidChange: () => ({ dispose: () => {} }),
      canSendRequest: () => undefined,
    },
  };
}

// ===== Extension API =====

export interface Extension<T> {
  id: string;
  extensionPath: string;
  isActive: boolean;
  packageJSON: any;
  exports: T;
  activate(): Thenable<T>;
}

class MockExtension<T> implements Extension<T> {
  constructor(
    public id: string,
    public exports: T,
    public isActive: boolean = true
  ) {}

  extensionPath = '/mock/extension/path';
  packageJSON = {};

  activate(): Thenable<T> {
    this.isActive = true;
    return Promise.resolve(this.exports);
  }
}

// ===== File System Helpers =====

async function collectFilesRecursively(dir: string): Promise<string[]> {
  const files: string[] = [];
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const subFiles = await collectFilesRecursively(fullPath);
        files.push(...subFiles);
      } else if (entry.isFile()) {
        files.push(fullPath);
      }
    }
  } catch {
    // Ignore errors
  }
  return files;
}

// ===== Foam Commands Lazy Initialization =====

class TestFoam {
  private static instance: Foam | null = null;

  static async getInstance(): Promise<Foam> {
    if (!TestFoam.instance) {
      TestFoam.instance = await TestFoam.bootstrap();
    }
    return TestFoam.instance;
  }

  static async bootstrap(): Promise<Foam> {
    const workspaceFolder = mockState.workspaceFolders[0];
    if (!workspaceFolder) {
      throw new Error('No workspace folder available for mock Foam');
    }

    // Create real file system implementations
    const listFiles = async (): Promise<URI[]> => {
      // Recursively find all markdown files in the workspace
      const findMarkdownFiles = async (dir: string): Promise<URI[]> => {
        const files: URI[] = [];
        try {
          const entries = await fs.promises.readdir(dir, {
            withFileTypes: true,
          });

          for (const entry of entries) {
            const fullPath = path.join(dir, entry.name);

            if (entry.isDirectory()) {
              const subFiles = await findMarkdownFiles(fullPath);
              files.push(...subFiles);
            } else if (entry.isFile() && entry.name.endsWith('.md')) {
              files.push(URI.file(fullPath));
            }
          }
        } catch {
          // Ignore errors accessing directories
        }

        return files;
      };

      return findMarkdownFiles(workspaceFolder.uri.fsPath);
    };

    // Fails on a missing file, as `workspace.fs.readFile` does
    const readFile = (uri: URI): Promise<string> =>
      fs.promises.readFile(uri.toFsPath(), 'utf8');

    // Create services
    const dataStore = new GenericDataStore(listFiles, readFile);
    const parser = createMarkdownParser();
    const matcher = new AlwaysIncludeMatcher(); // Accept all markdown files

    // Create resource providers
    const providers = [new MarkdownResourceProvider(dataStore, parser)];

    // Create file watcher for automatic workspace updates
    const vsCodeWatcher = workspace.createFileSystemWatcher('**/*');

    // Convert VS Code Uri events to Foam URI events
    const onDidCreateEmitter = new Emitter<URI>();
    const onDidChangeEmitter = new Emitter<URI>();
    const onDidDeleteEmitter = new Emitter<URI>();

    vsCodeWatcher.onDidCreate(uri =>
      onDidCreateEmitter.fire(fromVsCodeUri(uri))
    );
    vsCodeWatcher.onDidChange(uri =>
      onDidChangeEmitter.fire(fromVsCodeUri(uri))
    );
    vsCodeWatcher.onDidDelete(uri =>
      onDidDeleteEmitter.fire(fromVsCodeUri(uri))
    );

    const foamWatcher: IWatcher = {
      onDidCreate: onDidCreateEmitter.event,
      onDidChange: onDidChangeEmitter.event,
      onDidDelete: onDidDeleteEmitter.event,
    };

    // Use the bootstrap function with file watcher
    const foam = await bootstrap({
      roots: [fromVsCodeUri(workspaceFolder.uri)],
      matcher,
      watcher: foamWatcher,
      dataStore,
      parser,
      providers,
    });

    Logger.info('Mock Foam instance created with file watcher');
    return foam;
  }

  static async reloadFoamWorkspace(): Promise<void> {
    // Simple reload: clear workspace and reload all files
    const foam = await TestFoam.getInstance();
    foam.workspace.clear();

    // Re-read all markdown files from the filesystem
    const files = await foam.services.dataStore.list();
    for (const file of files) {
      await foam.workspace.fetchAndSet(file);
    }

    foam.graph.update();
    foam.tags.update();

    Logger.debug(`Reloaded workspace with ${files.length} files`);
  }

  static dispose() {
    if (TestFoam.instance) {
      try {
        TestFoam.instance.dispose();
      } catch {
        // Ignore disposal errors
      }
      TestFoam.instance = null;
    }
  }
}

export async function getTestFoam(): Promise<Foam> {
  return TestFoam.getInstance();
}

// ===== VS Code Namespaces =====

// Global state
const mockState = {
  activeTextEditor: undefined as TextEditor | undefined,
  visibleTextEditors: [] as TextEditor[],
  workspaceFolders: [] as WorkspaceFolder[],
  commands: new Map<string, (...args: any[]) => any>(),
  fileSystem: new MockFileSystem(),
  configuration: new MockWorkspaceConfiguration(),
  fileWatchers: [] as MockFileSystemWatcher[],
  onWillRenameFilesListeners: [] as ((e: any) => any)[],
  onDidRenameFilesListeners: [] as ((e: any) => any)[],
  onWillDeleteFilesListeners: [] as ((e: any) => any)[],
  onWillSaveTextDocumentListeners: [] as ((e: any) => any)[],
  openDocuments: new Map<string, MockTextDocument>(),
  tabs: [] as MockTab[],
  activeTab: undefined as MockTab | undefined,
};

interface MockTab {
  input: { uri: Uri; viewType?: string };
  label: string;
}

/**
 * The `workbench.editorAssociations` entry that applies to `uri`, if any.
 *
 * Matching is deliberately literal — the file name, `*.ext`, or the full path —
 * rather than VS Code's glob and priority resolution. The mock only has to make
 * the "opened in an associated editor" branch observable; the e2e suite is what
 * asserts against the real resolver.
 */
function matchingEditorAssociation(uri: Uri): string | undefined {
  const associations =
    workspace
      .getConfiguration()
      .get<Record<string, string>>('workbench.editorAssociations') ?? {};
  const name = path.basename(uri.fsPath);
  const extension = path.extname(name);
  for (const [pattern, viewType] of Object.entries(associations)) {
    if (viewType === 'default') {
      continue;
    }
    if (
      pattern === name ||
      pattern === `*${extension}` ||
      pattern === uri.fsPath
    ) {
      return viewType;
    }
  }
  return undefined;
}

/**
 * Records a tab as the active one, replacing any tab already open for the same
 * URI and view type. `window.tabGroups` is what `getActiveTabUri()` reads, so a
 * feature acting on "the current note" only sees what is recorded here.
 */
function setActiveTab(input: { uri: Uri; viewType?: string }): void {
  const tab: MockTab = { input, label: path.basename(input.uri.fsPath) };
  const existing = mockState.tabs.findIndex(
    t =>
      t.input.uri.toString() === input.uri.toString() &&
      t.input.viewType === input.viewType
  );
  if (existing >= 0) {
    mockState.tabs[existing] = tab;
  } else {
    mockState.tabs.push(tab);
  }
  mockState.activeTab = tab;
}

// Window namespace
export const window = {
  get activeTextEditor(): TextEditor | undefined {
    return mockState.activeTextEditor;
  },

  set activeTextEditor(editor: TextEditor | undefined) {
    mockState.activeTextEditor = editor;
  },

  get visibleTextEditors(): TextEditor[] {
    return mockState.visibleTextEditors;
  },

  createTextEditorDecorationType(_options: any): any {
    return { dispose: () => {} };
  },

  createTreeView(viewId: string, options: any): any {
    const noop = () => ({ dispose: () => {} });
    return {
      dispose: () => {},
      onDidChangeSelection: noop,
      onDidChangeVisibility: noop,
      onDidExpandElement: noop,
      onDidCollapseElement: noop,
    };
  },

  registerTreeDataProvider(_viewId: string, _provider: any): Disposable {
    return { dispose: () => {} };
  },

  onDidChangeActiveTextEditor(listener: (editor: any) => any): Disposable {
    return { dispose: () => {} };
  },

  onDidChangeVisibleTextEditors(listener: (editors: any[]) => any): Disposable {
    return { dispose: () => {} };
  },

  tabGroups: {
    get activeTabGroup() {
      return { activeTab: mockState.activeTab, tabs: mockState.tabs };
    },
    get all() {
      return [this.activeTabGroup];
    },
    onDidChangeTabs(_listener: (e: any) => any): Disposable {
      return { dispose: () => {} };
    },
    onDidChangeTabGroups(_listener: (e: any) => any): Disposable {
      return { dispose: () => {} };
    },
  },

  async showInputBox(options?: {
    value?: string;
    prompt?: string;
    placeHolder?: string;
    password?: boolean;
    validateInput?: (value: string) => string | undefined;
  }): Promise<string | undefined> {
    // This will be mocked in tests
    return undefined;
  },

  async showQuickPick(items: any[], options?: any): Promise<any> {
    throw new Error(
      'showQuickPick not implemented - should be mocked in tests'
    );
  },

  async showTextDocument(
    documentOrUri: TextDocument | Uri,
    options?: {
      viewColumn?: ViewColumn;
      preserveFocus?: boolean;
      preview?: boolean;
      selection?: Range;
    }
  ): Promise<TextEditor> {
    let document: TextDocument;

    if ('uri' in documentOrUri) {
      document = documentOrUri;
    } else {
      document = await workspace.openTextDocument(documentOrUri);
    }

    const editor = new MockTextEditor(document, options?.viewColumn);

    if (options?.selection) {
      editor.selection = new Selection(
        options.selection.start,
        options.selection.end
      );
      editor.selections = [editor.selection];
    }

    mockState.activeTextEditor = editor;

    if (!mockState.visibleTextEditors.includes(editor)) {
      mockState.visibleTextEditors.push(editor);
    }
    setActiveTab({ uri: document.uri });

    return editor;
  },

  async showInformationMessage(
    message: string,
    ..._items: string[]
  ): Promise<string | undefined> {
    // Mock implementation - do nothing
    return undefined;
  },

  async showWarningMessage(
    message: string,
    ..._items: string[]
  ): Promise<string | undefined> {
    // Mock implementation - do nothing
    return undefined;
  },

  async showErrorMessage(
    message: string,
    ..._items: string[]
  ): Promise<string | undefined> {
    throw new Error(
      'showErrorMessage called - should be mocked in tests if error handling is expected. Message was: ' +
        message
    );
  },

  async withProgress<R>(
    options: {
      location: ProgressLocation;
      title?: string;
      cancellable?: boolean;
    },
    task: (
      progress: Progress<{ message?: string; increment?: number }>,
      token: CancellationToken
    ) => Thenable<R>
  ): Promise<R> {
    const tokenSource = new CancellationTokenSource();
    const progress: Progress<{ message?: string; increment?: number }> = {
      report: () => {
        // No-op in mock, but can be overridden in tests
      },
    };

    try {
      return await task(progress, tokenSource.token);
    } finally {
      tokenSource.dispose();
    }
  },
};

// Workspace namespace
/**
 * Fires a `will` event (file operation or save) the way VS Code does: a
 * listener's own promise is not awaited, only the thenables it hands to
 * `waitUntil`. Resolves to what those thenables resolved to.
 *
 * A participant that rejects is reported and the operation carries on, as VS
 * Code does — a misbehaving listener must not cancel the edit.
 */
async function fireWillEvent(
  listeners: ((e: any) => any)[],
  payload: object
): Promise<unknown[]> {
  const participants: Thenable<unknown>[] = [];
  const event = {
    ...payload,
    waitUntil: (thenable: Thenable<unknown>) => participants.push(thenable),
  };
  for (const listener of listeners) {
    listener(event);
  }
  const outcomes = await Promise.allSettled(participants);
  const values: unknown[] = [];
  for (const outcome of outcomes) {
    if (outcome.status === 'rejected') {
      Logger.error('waitUntil participant failed', outcome.reason);
    } else {
      values.push(outcome.value);
    }
  }
  return values;
}

function applyTextEdits(document: MockTextDocument, edits: TextEdit[]): void {
  let content = document.getText();
  const sorted = [...edits].sort((a, b) =>
    Position.compareTo(b.range.start, a.range.start)
  );
  for (const e of sorted) {
    content = FoamTextEdit.apply(content, {
      newText: e.newText,
      range: e.range,
    });
  }
  document._updateContent(content);
}

export const workspace = {
  get workspaceFolders(): WorkspaceFolder[] | undefined {
    return mockState.workspaceFolders.length > 0
      ? mockState.workspaceFolders
      : undefined;
  },

  get fs(): FileSystem {
    return mockState.fileSystem;
  },

  get textDocuments(): TextDocument[] {
    return Array.from(mockState.openDocuments.values());
  },

  createFileSystemWatcher(
    globPattern: string | RelativePattern
  ): FileSystemWatcher {
    return new MockFileSystemWatcher(globPattern);
  },

  getConfiguration(section?: string): WorkspaceConfiguration {
    if (section) {
      // Return a scoped configuration for the specific section
      const scopedConfig = new MockWorkspaceConfiguration();
      // Copy relevant config values that start with the section
      for (const [key, value] of (mockState.configuration as any)._config) {
        if (key.startsWith(`${section}.`)) {
          const sectionKey = key.substring(section.length + 1);
          (scopedConfig as any)._config.set(sectionKey, value);
        }
      }
      return scopedConfig;
    }
    return mockState.configuration;
  },

  async findFiles(
    include: string | RelativePattern,
    exclude?: string | RelativePattern,
    maxResults?: number
  ): Promise<Uri[]> {
    // Simple implementation that recursively finds files. As in VS Code, a
    // RelativePattern searches under its own base rather than the workspace
    // folder, and its pattern is relative to that base. The exclude pattern is
    // matched against the include's base: every caller passes the same base for
    // both, so the two-base case isn't modelled.
    const includePattern =
      include instanceof RelativePattern ? include.pattern : include;
    const excludePattern =
      exclude instanceof RelativePattern ? exclude.pattern : exclude;
    const base =
      include instanceof RelativePattern
        ? include.baseUri
        : mockState.workspaceFolders[0]?.uri;

    if (!base) {
      return [];
    }

    const findFilesRecursive = async (dir: string): Promise<string[]> => {
      const files: string[] = [];
      try {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });

        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          const relativePath = path
            .relative(base.fsPath, fullPath)
            .split(path.sep)
            .join('/');

          if (entry.isDirectory()) {
            const subFiles = await findFilesRecursive(fullPath);
            files.push(...subFiles);
          } else if (entry.isFile()) {
            // Check if file matches include pattern
            if (micromatch.isMatch(relativePath, includePattern)) {
              // Check if file matches exclude pattern
              if (
                !excludePattern ||
                !micromatch.isMatch(relativePath, excludePattern)
              ) {
                files.push(fullPath);
              }
            }
          }
        }
      } catch {
        // Ignore errors accessing directories
      }

      return files;
    };

    try {
      const files = await findFilesRecursive(base.fsPath);

      let result = files.map(file => createVSCodeUri(URI.file(file)));

      if (maxResults && result.length > maxResults) {
        result = result.slice(0, maxResults);
      }

      return result;
    } catch {
      return [];
    }
  },

  getWorkspaceFolder(uri: Uri): WorkspaceFolder | undefined {
    const workspaceFolder = mockState.workspaceFolders.find(folder =>
      uri.fsPath.startsWith(folder.uri.fsPath)
    );
    return workspaceFolder;
  },

  onWillSaveTextDocument(listener: (e: any) => void): Disposable {
    mockState.onWillSaveTextDocumentListeners.push(listener);
    return {
      dispose: () => {
        const idx = mockState.onWillSaveTextDocumentListeners.indexOf(listener);
        if (idx >= 0) {
          mockState.onWillSaveTextDocumentListeners.splice(idx, 1);
        }
      },
    };
  },

  onWillRenameFiles(listener: (e: any) => any): Disposable {
    mockState.onWillRenameFilesListeners.push(listener);
    return {
      dispose: () => {
        const idx = mockState.onWillRenameFilesListeners.indexOf(listener);
        if (idx >= 0) {
          mockState.onWillRenameFilesListeners.splice(idx, 1);
        }
      },
    };
  },

  onDidRenameFiles(listener: (e: any) => any): Disposable {
    mockState.onDidRenameFilesListeners.push(listener);
    return {
      dispose: () => {
        const idx = mockState.onDidRenameFilesListeners.indexOf(listener);
        if (idx >= 0) {
          mockState.onDidRenameFilesListeners.splice(idx, 1);
        }
      },
    };
  },

  onWillDeleteFiles(listener: (e: any) => any): Disposable {
    mockState.onWillDeleteFilesListeners.push(listener);
    return {
      dispose: () => {
        const idx = mockState.onWillDeleteFilesListeners.indexOf(listener);
        if (idx >= 0) {
          mockState.onWillDeleteFilesListeners.splice(idx, 1);
        }
      },
    };
  },

  onDidChangeConfiguration(listener: (e: any) => void): Disposable {
    return { dispose: () => {} };
  },

  onDidChangeTextDocument(listener: (e: any) => void): Disposable {
    return { dispose: () => {} };
  },

  onDidCloseTextDocument(listener: (e: any) => void): Disposable {
    return { dispose: () => {} };
  },

  async openTextDocument(
    uriOrFileNameOrOptions:
      Uri | string | { language?: string; content?: string }
  ): Promise<TextDocument> {
    let uri: Uri;
    let content: string | undefined;

    if (typeof uriOrFileNameOrOptions === 'string') {
      uri = createVSCodeUri(URI.file(uriOrFileNameOrOptions));
    } else if ('scheme' in uriOrFileNameOrOptions) {
      uri = uriOrFileNameOrOptions;
      // Like VS Code, refuse an untitled document whose associated path
      // already exists on disk.
      if (uri.scheme === 'untitled' && fs.existsSync(uri.fsPath)) {
        throw new Error(
          `cannot open ${uri.toString()}. Detail: file already exists`
        );
      }
    } else {
      // Create untitled document
      uri = createVSCodeUri(
        URI.parse(`untitled:Untitled-${Date.now()}`, 'file')
      );
      content = uriOrFileNameOrOptions.content || '';
    }

    // Return cached instance so edits via applyEdit are reflected in test references
    const key = uri.toString();
    const existing = mockState.openDocuments.get(key);
    if (existing && content === undefined) {
      return existing;
    }

    const document = new MockTextDocument(uri, content);
    mockState.openDocuments.set(key, document);
    return document;
  },

  async applyEdit(edit: WorkspaceEdit): Promise<boolean> {
    try {
      // Collect the file operations, to announce them before processing
      const renames: { oldUri: Uri; newUri: Uri }[] = [];
      const deletions: { uri: Uri; options?: any }[] = [];
      for (const [, edits] of edit._getEdits()) {
        for (const e of edits) {
          if (e.type === 'rename') {
            renames.push(e);
          }
          if (e.type === 'delete') {
            deletions.push(e);
          }
        }
      }

      if (
        renames.length > 0 &&
        mockState.onWillRenameFilesListeners.length > 0
      ) {
        await fireWillEvent(mockState.onWillRenameFilesListeners, {
          files: renames,
        });
      }
      if (
        deletions.length > 0 &&
        mockState.onWillDeleteFilesListeners.length > 0
      ) {
        await fireWillEvent(mockState.onWillDeleteFilesListeners, {
          files: deletions.map(d => d.uri),
        });
      }

      for (const [uriString, edits] of edit._getEdits()) {
        const uri = createVSCodeUri(URI.parse(uriString, 'file'));

        // Apply text edits
        const textEdits = edits.filter(e => e instanceof TextEdit || e.range);
        if (textEdits.length > 0) {
          const document = await workspace.openTextDocument(uri);
          if (document instanceof MockTextDocument) {
            applyTextEdits(document, textEdits);
          }
        }

        // Handle file renames
        const otherEdits = edits.filter(
          e => !(e instanceof TextEdit || e.range)
        );
        for (const e of otherEdits) {
          if (e.type === 'rename') {
            // Build the list of (oldUri, newUri) pairs to fire events for.
            // For directory renames, expand to individual files; for files, it's a single pair.
            let isDirectory = false;
            try {
              const stat = await fs.promises.stat(e.oldUri.fsPath);
              isDirectory = stat.isDirectory();
            } catch {
              // Not a directory or doesn't exist
            }

            const filePairs: { oldFileUri: Uri; newFileUri: Uri }[] = [];
            if (isDirectory) {
              const oldFiles = await collectFilesRecursively(e.oldUri.fsPath);
              for (const oldFilePath of oldFiles) {
                const relPath = path.relative(e.oldUri.fsPath, oldFilePath);
                const newFilePath = path.join(e.newUri.fsPath, relPath);
                filePairs.push({
                  oldFileUri: createVSCodeUri(URI.file(oldFilePath)),
                  newFileUri: createVSCodeUri(URI.file(newFilePath)),
                });
              }
            } else {
              filePairs.push({ oldFileUri: e.oldUri, newFileUri: e.newUri });
            }

            await fs.promises.rename(e.oldUri.fsPath, e.newUri.fsPath);
            mockState.openDocuments.delete(e.oldUri.toString());
            for (const { oldFileUri, newFileUri } of filePairs) {
              for (const watcher of mockState.fileWatchers) {
                watcher._fireDelete(oldFileUri);
                watcher._fireCreate(newFileUri);
              }
            }
          }
          if (e.type === 'delete') {
            let deletedFiles: string[] = [];
            try {
              const stat = await fs.promises.stat(e.uri.fsPath);
              deletedFiles = stat.isDirectory()
                ? await collectFilesRecursively(e.uri.fsPath)
                : [e.uri.fsPath];
            } catch {
              // already gone: VS Code still reports the operation
            }
            try {
              await fs.promises.rm(e.uri.fsPath, {
                recursive: e.options?.recursive ?? false,
                force: e.options?.ignoreIfNotExists ?? false,
              });
            } catch (err) {
              if (!e.options?.ignoreIfNotExists) {
                throw err;
              }
              // Nothing was removed: announcing the deletion would tell the
              // watchers that files still on disk are gone.
              Logger.error(
                `vscode-mock: could not delete ${e.uri.fsPath}`,
                err
              );
              continue;
            }
            mockState.openDocuments.delete(e.uri.toString());
            for (const deleted of deletedFiles) {
              const deletedUri = createVSCodeUri(URI.file(deleted));
              mockState.openDocuments.delete(deletedUri.toString());
              for (const watcher of mockState.fileWatchers) {
                watcher._fireDelete(deletedUri);
              }
            }
          }
        }
      }

      // Fire onDidRenameFiles after all renames are complete
      if (
        renames.length > 0 &&
        mockState.onDidRenameFilesListeners.length > 0
      ) {
        const event = { files: renames };
        for (const listener of mockState.onDidRenameFilesListeners) {
          listener(event);
        }
      }

      return true;
    } catch (e) {
      Logger.error('vscode-mock: Failed to apply edit', e);
      return false;
    }
  },

  asRelativePath(
    pathOrUri: string | Uri,
    includeWorkspaceFolder?: boolean
  ): string {
    const workspaceFolder = mockState.workspaceFolders[0];
    if (!workspaceFolder) {
      return typeof pathOrUri === 'string' ? pathOrUri : pathOrUri.fsPath;
    }

    const fsPath = typeof pathOrUri === 'string' ? pathOrUri : pathOrUri.fsPath;
    const relativePath = path.relative(workspaceFolder.uri.fsPath, fsPath);

    if (includeWorkspaceFolder) {
      return `${workspaceFolder.name}/${relativePath}`;
    }

    return relativePath;
  },

  get isTrusted(): boolean {
    // Mock workspace as trusted for testing
    return true;
  },
};

// Commands namespace
export const commands = {
  registerCommand(
    command: string,
    callback: (...args: any[]) => any
  ): { dispose(): void } {
    mockState.commands.set(command, callback);
    return {
      dispose() {
        mockState.commands.delete(command);
      },
    };
  },

  async executeCommand<T = unknown>(
    command: string,
    ...args: any[]
  ): Promise<T> {
    const handler = mockState.commands.get(command);
    if (!handler) {
      throw new Error(`Command '${command}' not found`);
    }

    return handler(...args);
  },
};

// Languages namespace
export const languages = {
  registerCodeLensProvider(selector: any, provider: any): Disposable {
    // Mock code lens provider registration
    return {
      dispose: () => {
        // No-op
      },
    };
  },

  registerWorkspaceSymbolProvider(provider: any): Disposable {
    // Mock workspace symbol provider registration
    return {
      dispose: () => {
        // No-op
      },
    };
  },

  registerCompletionItemProvider(
    selector: any,
    provider: any,
    ..._triggerChars: string[]
  ): Disposable {
    return { dispose: () => {} };
  },

  registerDefinitionProvider(selector: any, provider: any): Disposable {
    return { dispose: () => {} };
  },

  registerDocumentLinkProvider(selector: any, provider: any): Disposable {
    return { dispose: () => {} };
  },

  registerHoverProvider(selector: any, provider: any): Disposable {
    return { dispose: () => {} };
  },

  registerReferenceProvider(selector: any, provider: any): Disposable {
    return { dispose: () => {} };
  },

  registerRenameProvider(selector: any, provider: any): Disposable {
    return { dispose: () => {} };
  },

  registerCodeActionsProvider(
    selector: any,
    provider: any,
    metadata?: any
  ): Disposable {
    return { dispose: () => {} };
  },

  createDiagnosticCollection(_name?: string): any {
    const items = new Map<any, any[]>();
    return {
      set: (uri: any, diagnostics: any[]) => items.set(uri, diagnostics),
      delete: (uri: any) => items.delete(uri),
      clear: () => items.clear(),
      dispose: () => items.clear(),
    };
  },
};

// Extensions namespace
/**
 * Exports of VS Code's built-in `vscode.markdown-math` extension, mirroring
 * extensions/markdown-math/src/extension.ts in the VS Code repository.
 */
const markdownMath = {
  extendMarkdownIt(md: any) {
    const config = workspace.getConfiguration('markdown');
    if (!config.get<boolean>('math.enabled', true)) {
      return md;
    }
    const settingsMacros = config.get<Record<string, string>>(
      'math.macros',
      {}
    );
    const options = {
      enableFencedBlocks: true,
      globalGroup: true,
      macros: { ...settingsMacros },
    };
    md.core.ruler.push('reset-katex-macros', () => {
      options.macros = { ...settingsMacros };
    });
    return md.use(markdownItKatex, options);
  },
};

export const extensions = {
  getExtension<T = any>(extensionId: string): Extension<T> | undefined {
    if (extensionId === 'vscode.markdown-math') {
      return new MockExtension<any>(extensionId, markdownMath) as Extension<T>;
    }
    if (extensionId === 'foam.foam-vscode') {
      return new MockExtension<any>(
        extensionId,
        {
          get foam() {
            return TestFoam.getInstance();
          },
        },
        true
      ) as Extension<T>;
    }
    return undefined;
  },

  get all(): Extension<any>[] {
    const foamExtension = new MockExtension<any>(
      'foam.foam-vscode',
      {
        get foam() {
          return TestFoam.getInstance();
        },
      },
      true
    );
    return [foamExtension];
  },
};

// Env namespace
export enum UIKind {
  Desktop = 1,
  Web = 2,
}

export const env = {
  uiKind: UIKind.Desktop,
  __mockClipboard: '',
  clipboard: {
    async writeText(value: string): Promise<void> {
      env.__mockClipboard = value;
    },

    async readText(): Promise<string> {
      return env.__mockClipboard || '';
    },
  },

  // Other common env properties
  appName: 'Visual Studio Code',
  appRoot: '/mock/vscode',
  language: 'en',
  sessionId: 'mock-session',
  machineId: 'mock-machine',
};

// ===== Initialization Helper =====

export function initializeWorkspace(workspaceRoot: string): void {
  const uri = createVSCodeUri(URI.file(workspaceRoot));
  const folder: WorkspaceFolder = {
    uri,
    name: path.basename(workspaceRoot),
    index: 0,
  };

  mockState.workspaceFolders = [folder];
}

// ===== Utility Functions =====

// Clean up state for tests
export function resetMockState(): void {
  // Clean up existing Foam instance
  TestFoam.dispose();
  mockState.activeTextEditor = undefined;
  mockState.visibleTextEditors = [];
  mockState.workspaceFolders = [];
  mockState.commands.clear();
  mockState.onWillRenameFilesListeners = [];
  mockState.onDidRenameFilesListeners = [];
  mockState.onWillDeleteFilesListeners = [];
  mockState.openDocuments.clear();
  mockState.tabs = [];
  mockState.activeTab = undefined;
  mockState.configuration = new MockWorkspaceConfiguration();

  // Create a default workspace folder for tests
  const defaultWorkspaceRoot = path.join(
    os.tmpdir(),
    'foam-mock-workspace-' + randomString(3)
  );
  fs.mkdirSync(defaultWorkspaceRoot, { recursive: true });

  initializeWorkspace(defaultWorkspaceRoot);

  // Register built-in VS Code commands
  commands.registerCommand('workbench.action.closeAllEditors', () => {
    mockState.activeTextEditor = undefined;
    mockState.visibleTextEditors = [];
    mockState.openDocuments.clear();
    mockState.tabs = [];
    mockState.activeTab = undefined;
    return Promise.resolve();
  });

  commands.registerCommand('vscode.open', async uri => {
    const viewType = matchingEditorAssociation(uri);
    if (viewType) {
      // VS Code opens the file in the associated editor, so there is no text
      // editor for it — only a custom-editor tab.
      mockState.activeTextEditor = undefined;
      setActiveTab({ uri, viewType });
      return undefined;
    }
    return window.showTextDocument(uri);
  });

  commands.registerCommand('setContext', (key: string, value: any) => {
    // Mock command for setting VS Code context
    return Promise.resolve();
  });

  commands.registerCommand('markdown.preview.refresh', () => Promise.resolve());

  // Only moves by character, across line breaks like VS Code does
  commands.registerCommand(
    'cursorMove',
    ({ to, by, value = 1 }: { to: string; by: string; value?: number }) => {
      if ((to !== 'left' && to !== 'right') || by !== 'character') {
        throw new Error(`cursorMove to ${to} by ${by} is not mocked`);
      }
      const editor = mockState.activeTextEditor;
      if (editor) {
        const { document } = editor;
        const offset =
          document.offsetAt(editor.selection.active) +
          (to === 'left' ? -value : value);
        const position = document.positionAt(offset);
        editor.selection = new Selection(position, position);
        editor.selections = [editor.selection];
      }
      return Promise.resolve();
    }
  );
}

// Initialize the mock state when the module is loaded
resetMockState();

// ===== Force Cleanup for Test Files =====

export async function forceCleanup(): Promise<void> {
  // Clean up existing Foam instance
  TestFoam.dispose();

  // Clear all event listeners by resetting emitters
  mockState.activeTextEditor = undefined;
  mockState.visibleTextEditors = [];
  mockState.tabs = [];
  mockState.activeTab = undefined;

  // Close any open file handles by clearing the file system
  mockState.fileSystem = new MockFileSystem();

  // Clear configuration
  mockState.configuration = new MockWorkspaceConfiguration();

  // Force garbage collection
  if (global.gc) {
    global.gc();
  }

  // Wait for any pending file system operations to complete
  await new Promise(resolve => setTimeout(resolve, 10));
}
