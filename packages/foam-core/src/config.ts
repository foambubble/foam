/**
 * The `foam.openDailyNote.*` settings, which Foam ignores; a setting the user
 * did not set is `undefined`.
 */
export interface LegacyDailyNoteSettings {
  directory?: string;
  filenameFormat?: string;
  fileExtension?: string;
  titleFormat?: string;
}

/**
 * What `foam.edit.linkReferenceDefinitions` asks for. Each value describes the
 * end state of the definitions Foam owns — those whose label matches one of
 * the note's wikilinks:
 *
 * - `withExtensions` / `withoutExtensions`: every owned definition's URL
 *   matches the setting
 * - `none`: the note has no owned definitions
 * - `off`: Foam doesn't manage definitions, and changes nothing
 */
export type WikilinkDefinitionSetting =
  'withExtensions' | 'withoutExtensions' | 'none' | 'off';

export interface IFoamConfig {
  getFilesInclude(): string[];
  getFilesExclude(): string[];
  getExcludeGitIgnore(): boolean;
  getDefaultNoteExtension(): string;
  getNotesExtensions(): string[];
  getAttachmentExtensions(): string[];
  getNewNotePath(): 'root' | 'currentDir';
  getTemplatesFolder(): string;
  getLegacyDailyNoteSettings(): LegacyDailyNoteSettings;
  getOpenDailyNoteOnStartup(): boolean;
  getDateLocale(): string;
  getDateSnippetsAfterCompletion(): 'noop' | 'createNote' | 'navigateToNote';
  getLinksDirectoryMode(): 'resolve' | 'disabled';
  getLinksSyncEnable(): boolean;
  getLinksHoverEnable(): boolean;
  getEditLinkReferenceDefinitions(): WikilinkDefinitionSetting;
  getCompletionLabel(): 'path' | 'title' | 'identifier';
  getCompletionUseAlias(): 'never' | 'whenPathDiffersFromTitle';
  getCompletionLinkFormat(): 'wikilink' | 'link';
  getPreviewEmbedNoteType():
    'full-inline' | 'full-card' | 'content-inline' | 'content-card';
  getGraphOnStartup(): boolean;
  getGraphNavigateToPreview(): boolean;
  getGraphStyle(): object;
  getSupportedLanguages(): string[];
}

/**
 * A partial config source — represents one layer of a cascade.
 *
 * Each getter may return a value (the source has an opinion for that key) or
 * be omitted entirely (no opinion; defer to lower-priority sources).
 */
export type IFoamConfigSource = {
  [K in keyof IFoamConfig]?: IFoamConfig[K];
};

/**
 * Composes layered config sources. Higher-priority sources come first; the
 * cascade returns the first defined value for each getter, else `fallback`'s.
 */
export function cascadeFoamConfig(
  sources: readonly IFoamConfigSource[],
  fallback: IFoamConfig
): IFoamConfig {
  const get = <K extends keyof IFoamConfig>(
    key: K
  ): ReturnType<IFoamConfig[K]> => {
    for (const source of sources) {
      const method = source[key];
      if (method !== undefined) {
        const value = (method as () => ReturnType<IFoamConfig[K]>).call(source);
        if (value !== undefined) {
          return value;
        }
      }
    }
    return fallback[key]() as ReturnType<IFoamConfig[K]>;
  };

  return {
    getFilesInclude: () => get('getFilesInclude'),
    getFilesExclude: () => get('getFilesExclude'),
    getExcludeGitIgnore: () => get('getExcludeGitIgnore'),
    getDefaultNoteExtension: () => get('getDefaultNoteExtension'),
    getNotesExtensions: () => get('getNotesExtensions'),
    getAttachmentExtensions: () => get('getAttachmentExtensions'),
    getNewNotePath: () => get('getNewNotePath'),
    getTemplatesFolder: () => get('getTemplatesFolder'),
    getLegacyDailyNoteSettings: () => get('getLegacyDailyNoteSettings'),
    getOpenDailyNoteOnStartup: () => get('getOpenDailyNoteOnStartup'),
    getDateLocale: () => get('getDateLocale'),
    getDateSnippetsAfterCompletion: () => get('getDateSnippetsAfterCompletion'),
    getLinksDirectoryMode: () => get('getLinksDirectoryMode'),
    getLinksSyncEnable: () => get('getLinksSyncEnable'),
    getLinksHoverEnable: () => get('getLinksHoverEnable'),
    getEditLinkReferenceDefinitions: () =>
      get('getEditLinkReferenceDefinitions'),
    getCompletionLabel: () => get('getCompletionLabel'),
    getCompletionUseAlias: () => get('getCompletionUseAlias'),
    getCompletionLinkFormat: () => get('getCompletionLinkFormat'),
    getPreviewEmbedNoteType: () => get('getPreviewEmbedNoteType'),
    getGraphOnStartup: () => get('getGraphOnStartup'),
    getGraphNavigateToPreview: () => get('getGraphNavigateToPreview'),
    getGraphStyle: () => get('getGraphStyle'),
    getSupportedLanguages: () => get('getSupportedLanguages'),
  };
}

export class DefaultFoamConfig implements IFoamConfig {
  getFilesInclude() {
    return ['**/*'];
  }
  getFilesExclude() {
    return [];
  }
  getExcludeGitIgnore() {
    return false;
  }
  getDefaultNoteExtension() {
    return '.md';
  }
  getNotesExtensions() {
    return ['.md'];
  }
  getAttachmentExtensions() {
    return 'pdf mp3 webm wav m4a mp4 avi mov rtf txt doc docx pages xls xlsx numbers ppt pptm pptx'
      .split(' ')
      .map(e => '.' + e);
  }
  getNewNotePath(): 'root' | 'currentDir' {
    return 'root';
  }
  getTemplatesFolder() {
    return '.foam/templates';
  }
  getLegacyDailyNoteSettings(): LegacyDailyNoteSettings {
    return {};
  }
  getOpenDailyNoteOnStartup() {
    return false;
  }
  getDateLocale() {
    return 'default';
  }
  getDateSnippetsAfterCompletion(): 'noop' | 'createNote' | 'navigateToNote' {
    return 'createNote';
  }
  getLinksDirectoryMode(): 'resolve' | 'disabled' {
    return 'resolve';
  }
  getLinksSyncEnable() {
    return true;
  }
  getLinksHoverEnable() {
    return true;
  }
  getEditLinkReferenceDefinitions(): WikilinkDefinitionSetting {
    return 'off';
  }
  getCompletionLabel(): 'path' | 'title' | 'identifier' {
    return 'path';
  }
  getCompletionUseAlias(): 'never' | 'whenPathDiffersFromTitle' {
    return 'never';
  }
  getCompletionLinkFormat(): 'wikilink' | 'link' {
    return 'wikilink';
  }
  getPreviewEmbedNoteType():
    'full-inline' | 'full-card' | 'content-inline' | 'content-card' {
    return 'full-card';
  }
  getGraphOnStartup() {
    return false;
  }
  getGraphNavigateToPreview() {
    return false;
  }
  getGraphStyle() {
    return {};
  }
  getSupportedLanguages() {
    return ['markdown'];
  }
}

/**
 * Static accessor for the active {@link IFoamConfig}: global state that
 * returns {@link DefaultFoamConfig}'s values until
 * {@link Config.setDefaultConfig} installs another config.
 */
export class Config {
  private static defaultConfig: IFoamConfig = new DefaultFoamConfig();

  static setDefaultConfig(config: IFoamConfig): void {
    Config.defaultConfig = config;
  }

  static getFilesInclude(): string[] {
    return Config.defaultConfig.getFilesInclude();
  }
  static getFilesExclude(): string[] {
    return Config.defaultConfig.getFilesExclude();
  }
  static getExcludeGitIgnore(): boolean {
    return Config.defaultConfig.getExcludeGitIgnore();
  }
  static getDefaultNoteExtension(): string {
    return Config.defaultConfig.getDefaultNoteExtension();
  }
  static getNotesExtensions(): string[] {
    return Config.defaultConfig.getNotesExtensions();
  }
  static getAttachmentExtensions(): string[] {
    return Config.defaultConfig.getAttachmentExtensions();
  }
  static getNewNotePath(): 'root' | 'currentDir' {
    return Config.defaultConfig.getNewNotePath();
  }
  static getTemplatesFolder(): string {
    return Config.defaultConfig.getTemplatesFolder();
  }
  static getLegacyDailyNoteSettings(): LegacyDailyNoteSettings {
    return Config.defaultConfig.getLegacyDailyNoteSettings();
  }
  static getOpenDailyNoteOnStartup(): boolean {
    return Config.defaultConfig.getOpenDailyNoteOnStartup();
  }
  static getDateLocale(): string {
    return Config.defaultConfig.getDateLocale();
  }
  static getDateSnippetsAfterCompletion():
    'noop' | 'createNote' | 'navigateToNote' {
    return Config.defaultConfig.getDateSnippetsAfterCompletion();
  }
  static getLinksDirectoryMode(): 'resolve' | 'disabled' {
    return Config.defaultConfig.getLinksDirectoryMode();
  }
  static getLinksSyncEnable(): boolean {
    return Config.defaultConfig.getLinksSyncEnable();
  }
  static getLinksHoverEnable(): boolean {
    return Config.defaultConfig.getLinksHoverEnable();
  }
  static getEditLinkReferenceDefinitions(): WikilinkDefinitionSetting {
    return Config.defaultConfig.getEditLinkReferenceDefinitions();
  }
  static getCompletionLabel(): 'path' | 'title' | 'identifier' {
    return Config.defaultConfig.getCompletionLabel();
  }
  static getCompletionUseAlias(): 'never' | 'whenPathDiffersFromTitle' {
    return Config.defaultConfig.getCompletionUseAlias();
  }
  static getCompletionLinkFormat(): 'wikilink' | 'link' {
    return Config.defaultConfig.getCompletionLinkFormat();
  }
  static getPreviewEmbedNoteType():
    'full-inline' | 'full-card' | 'content-inline' | 'content-card' {
    return Config.defaultConfig.getPreviewEmbedNoteType();
  }
  static getGraphOnStartup(): boolean {
    return Config.defaultConfig.getGraphOnStartup();
  }
  static getGraphNavigateToPreview(): boolean {
    return Config.defaultConfig.getGraphNavigateToPreview();
  }
  static getGraphStyle(): object {
    return Config.defaultConfig.getGraphStyle();
  }
  static getSupportedLanguages(): string[] {
    return Config.defaultConfig.getSupportedLanguages();
  }
}
