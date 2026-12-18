import { TemplateContext } from './note-creation-types';
import { URI } from '../model/uri';
import { toSlug } from '../utils/slug';
import { Logger } from '../utils/log';
import dayjs from 'dayjs';

/**
 * Builds the globals exposed to a JavaScript template. This is NOT a security
 * sandbox.
 */
export function createTemplateGlobals(context: TemplateContext) {
  return {
    console: {
      log: (...args: any[]) =>
        Logger.info(`[Template] ${args[0]}`, ...args.slice(1)),
      warn: (...args: any[]) =>
        Logger.warn(`[Template] ${args[0]}`, ...args.slice(1)),
      error: (...args: any[]) =>
        Logger.error(`[Template] ${args[0]}`, ...args.slice(1)),
    },

    dayjs,
    slugify: toSlug,
    URI,
  };
}
