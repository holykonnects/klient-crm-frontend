import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import SalesEntityAutocomplete from './SalesEntityAutocomplete';

let host;
let root;
const show = (props) => act(() => {
  root.render(<SalesEntityAutocomplete {...props} />);
});
const combo = () => host.querySelector('[role="combobox"]');
const choices = () => [...document.querySelectorAll('[role="option"]')];

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  // MUI Popper requires an anchor with bounds in JSDOM.
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 10, y: 10, width: 300, height: 36, top: 10, left: 10, bottom: 46, right: 310,
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.restoreAllMocks();
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

test.each(['Account', 'Deal', 'Order'])('%s field filters on typing and selects the original label', (entityType) => {
  const onChange = jest.fn();
  const options = ['ID-1 - Example School', 'ID-2 - Other Club'];
  show({ entityType, options, onChange });
  const input = combo();
  act(() => {
    input.focus();
    input.value = 'school';
    Simulate.change(input);
  });
  expect(choices().map(option => option.textContent)).toEqual([options[0]]);
  expect(onChange).not.toHaveBeenCalled();
  act(() => Simulate.click(choices()[0]));
  expect(onChange).toHaveBeenCalledWith(options[0]);
});

test('unselected link type is disabled; changing type clears the old typed search', () => {
  show({ entityType: '', options: [], onChange: jest.fn() });
  expect(combo().disabled).toBe(true);
  show({ entityType: 'Account', options: ['ABC school'], onChange: jest.fn() });
  act(() => {
    combo().focus();
    combo().value = 'abc';
    Simulate.change(combo());
  });
  show({ entityType: 'Deal', options: ['DEF club'], onChange: jest.fn() });
  expect(combo().value).toBe('');
});

test('a saved legacy sale link is displayed unchanged', () => {
  show({ entityType: 'Order', options: ['ORD-2'], value: 'Legacy ORD-1', onChange: jest.fn() });
  expect(combo().value).toBe('Legacy ORD-1');
});
