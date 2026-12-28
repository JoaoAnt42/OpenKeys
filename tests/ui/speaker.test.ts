// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { voiceFor } from '../../src/ui/practice/speaker';

const voice = (name: string, lang: string, { offline = true, preset = false } = {}) => ({ name, lang, localService: offline, default: preset });

function chosen(lang: string, voices: object[]) {
  Object.assign(window, { speechSynthesis: { getVoices: () => voices }, SpeechSynthesisUtterance: class {} });
  return voiceFor(lang)?.name;
}

describe('the voice that speaks', () => {
  it.each<[string, string, object[], string | undefined]>([
    ['the exact region over offline', 'de-DE', [voice('Austrian', 'de-AT'), voice('German', 'de-DE', { offline: false })], 'German'],
    ['offline over online', 'de-DE', [voice('online', 'de-DE', { offline: false, preset: true }), voice('offline', 'de-DE')], 'offline'],
    ['a region written with an underscore', 'pt-PT', [voice('Brazil', 'pt-BR', { preset: true }), voice('Portugal', 'pt_PT')], 'Portugal'],
    ['the default of two that are otherwise alike', 'en-US', [voice('other', 'en-US'), voice('default', 'en-US', { preset: true })], 'default'],
    ['none in another language', 'pt-PT', [voice('English', 'en-US', { preset: true })], undefined],
    ['the browser\'s language for an invalid one', 'not a language', [voice('German', 'de-DE'), voice('English', 'en-US')], 'English'],
  ])('is %s', (_, lang, voices, name) => {
    expect(chosen(lang, voices)).toBe(name);
  });
});
