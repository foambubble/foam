import { describe, expect, it } from 'vitest';

import { AutocompleteInput } from './autocomplete-input';

const mountInput = async (options: string[]) => {
  const element = new AutocompleteInput();
  element.options = options;
  document.body.append(element);
  await element.updateComplete;
  return element;
};

const field = (element: AutocompleteInput) =>
  element.shadowRoot!.querySelector('input')!;

const optionList = (element: AutocompleteInput) =>
  element.shadowRoot!.querySelector('ul');

describe('foam-autocomplete-input', () => {
  it('closes the option list as soon as the input loses focus', async () => {
    const element = await mountInput(['alpha', 'beta']);
    field(element).dispatchEvent(new Event('focus'));
    await element.updateComplete;
    expect(optionList(element)).not.toBeNull();

    field(element).dispatchEvent(new Event('blur'));
    await element.updateComplete;

    expect(optionList(element)).toBeNull();
    element.remove();
  });

  it('selects an option picked with the mouse without taking focus from the input', async () => {
    const element = await mountInput(['alpha', 'beta']);
    const values: string[] = [];
    element.addEventListener('value-change', event =>
      values.push((event as CustomEvent<string>).detail)
    );
    field(element).dispatchEvent(new Event('focus'));
    await element.updateComplete;

    const press = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });
    element.shadowRoot!.querySelectorAll('li')[1].dispatchEvent(press);

    expect(values).toEqual(['beta']);
    expect(press.defaultPrevented).toBe(true);
    element.remove();
  });

  it('reopens the option list when the still-focused input is clicked after a pick', async () => {
    const element = await mountInput(['alpha', 'beta']);
    field(element).dispatchEvent(new Event('focus'));
    await element.updateComplete;
    element
      .shadowRoot!.querySelectorAll('li')[1]
      .dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      );
    await element.updateComplete;
    expect(optionList(element)).toBeNull();

    field(element).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await element.updateComplete;

    expect(optionList(element)).not.toBeNull();
    element.remove();
  });
});
