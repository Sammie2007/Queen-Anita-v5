import test from 'node:test';
import assert from 'node:assert/strict';
import { createBot } from '../src/bot.js';
import { readConfig } from '../src/config.js';

const bot = createBot(readConfig({ BOT_NAME: 'Sammie-MD', PREFIX: '!', OWNER_ID: 'owner' }));
const send = (text, senderId = 'guest') => bot.handle({ text, senderId });

test('plain chat and bare prefix are ignored', () => {
  assert.equal(send('hello'), null);
  assert.equal(send('!'), null);
});
test('command routing is case insensitive', () => assert.equal(send('!PiNG'), 'Pong!'));
test('echo handles multiline input and bounds output', () => {
  assert.equal(send('!echo hello\nworld'), 'hello\nworld');
  assert.equal(send('!echo ' + 'a'.repeat(1000)).length, 500);
});
test('unknown command points to help', () => assert.equal(send('!not-a-command'), 'Unknown command. Use !help.'));
test('help only lists owner commands for the configured owner', () => {
  assert.doesNotMatch(send('!help'), /settings/);
  assert.match(send('!help', 'owner'), /settings/);
});
test('owner command requires explicit configuration and matching sender', () => {
  assert.match(send('!settings'), /restricted/);
  assert.match(send('!settings', 'owner'), /Transport: offline/);
  assert.match(createBot().handle({ text: '.settings', senderId: '' }), /restricted/);
});
test('invalid configuration fails fast', () => {
  assert.throws(() => readConfig({ PREFIX: 'abc' }));
  assert.throws(() => readConfig({ BOT_NAME: 'x'.repeat(61) }));
});
test('rejects malformed and oversized inputs', () => {
  assert.equal(bot.handle({ text: {} }), null);
  assert.equal(send('!echo ' + 'x'.repeat(4001)), null);
});
