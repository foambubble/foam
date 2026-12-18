import { URI } from '../model/uri';
import { Location } from '../model/location';
import { ResourceLink } from '../model/note';
import { NoteCreationTrigger } from './note-creation-types';

export class TriggerFactory {
  static createCommandTrigger(
    command: string,
    params?: Record<string, any>
  ): NoteCreationTrigger {
    return { type: 'command', command, params };
  }

  static createPlaceholderTrigger(
    sourceUri: URI,
    sourceTitle: string,
    location: Location<ResourceLink>
  ): NoteCreationTrigger {
    return {
      type: 'placeholder',
      sourceNote: {
        uri: sourceUri.toString(),
        title: sourceTitle,
        location,
      },
    };
  }
}
