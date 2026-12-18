import { Range } from './range';
import { URI } from './uri';

export interface Location<T> {
  uri: URI;
  range: Range;
  data: T;
}

// eslint-disable-next-line no-unused-vars -- a class merging with the Location interface must repeat its type parameter
export abstract class Location<T> {
  static create<T>(uri: URI, range: Range, data: T): Location<T> {
    return { uri, range, data };
  }

  static forObjectWithRange<T extends { range: Range }>(
    uri: URI,
    obj: T
  ): Location<T> {
    return Location.create(uri, obj.range, obj);
  }
}
