// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isBlackKey, midiToName } from '../../src/core/music';
import { builtInEntries, builtInScore } from '../../src/core/progress/library';
import { songById } from '../../src/core/content/songs';

const OPENINGS: Record<string, { title: string; opening: string; blackKeys?: string[] }> = {
  pombinhas: { title: 'As pombinhas da Catrina', opening: 'G4 G4 C5 C5 A4 G4 B4 B4 A4 G4' },
  atireiOPau: { title: 'Atirei o pau ao gato', opening: 'G4 F4 E4 D4 E4 F4 G4 G4 G4 A4' },
  caminhoDeViseu: { title: 'Indo eu a caminho de Viseu', opening: 'C4 E4 G4 A4 A4 G4 D4 E4 F4 F4' },
  machadinha: { title: 'Machadinha', opening: 'E4 E4 A4 A4 B4 C5 B4 A4 E4 E4' },
  malhao: { title: 'Malhão', opening: 'C5 C5 C5 B4 G4 B4 B4 B4 G4 C5' },
  oliveiraDaSerra: { title: 'Oliveira da serra', opening: 'G4 E4 G4 F4 E4 E4 D4 A3 F4 D4' },
  alecrim: { title: 'Alecrim', opening: 'G4 F4 E4 E4 D4 E4 G4 F4 F4 F4' },
  josezito: { title: 'Josezito, já te tenho dito', opening: 'E4 E4 A4 A4 E4 E4 C5 C5 B4 B4', blackKeys: ['G♯4'] },
  marEnrola: { title: 'O mar enrola na areia', opening: 'G4 E4 G4 E4 G4 G4 F4 B4 G4 F4' },
  papagaioLoiro: { title: 'Papagaio loiro', opening: 'G4 G4 E4 F4 G4 G4 G4 A4 G4 F4' },
  marianita: { title: 'Os olhos da Marianita', opening: 'G3 C4 C4 C4 C4 E4 G4 G4 A4 G4' },
  donaAnica: { title: 'Senhora Dona Anica', opening: 'G4 C5 C5 G4 G4 C5 C5 G4 G4 E5' },
  eraUmaVezUmCavalo: { title: 'Era uma vez um cavalo', opening: 'G4 E4 G4 C5 B4 A4 G4 E4 G4 G4' },
  chapeuTresBicos: { title: 'O meu chapéu tem três bicos', opening: 'G4 C5 G4 G4 F4 E4 F4 D4 D4 E4' },
  regadinho: { title: 'Regadinho', opening: 'G4 G4 G4 G4 G4 G4 G4 E4 C4 D4' },
  viraDoMinho: { title: 'Vira do Minho', opening: 'E4 A4 C5 B4 A4 G♯4 A4 E4 A4 F4', blackKeys: ['G♯4'] },
  oRama: { title: 'Ó rama, ó que linda rama', opening: 'G3 C4 C4 C4 B3 C4 D4 E4 D4 C4' },
  barata: { title: 'A barata diz que tem', opening: 'G4 F4 E4 D4 E4 F4 G4 G4 A4 F4' },
  meninoDormindo: { title: 'O Menino está dormindo', opening: 'G4 G4 G4 E4 F4 G4 A4 B4 B4 A4' },
};

describe('the Portuguese songs', () => {
  it.each(Object.entries(OPENINGS))('%s is in the Library, credited as traditional', (id, { title }) => {
    const entry = builtInEntries().find((e) => e.id === `builtin-${id}-easy`);
    expect(entry).toMatchObject({ title, composer: expect.stringMatching(/^Traditional/) });
  });

  it.each(Object.entries(OPENINGS))('%s has its tune in the right hand and a left hand, on white keys except where listed', (id, { opening, blackKeys = [] }) => {
    const { notes } = builtInScore(songById(id)!, 'easy');
    const tune = notes.filter((n) => n.hand === 'R').sort((a, b) => a.startBeat - b.startBeat);
    expect(tune.slice(0, 10).map((n) => midiToName(n.midi)).join(' ')).toBe(opening);
    expect(notes.some((n) => n.hand === 'L')).toBe(true);
    expect([...new Set(notes.filter((n) => isBlackKey(n.midi)).map((n) => midiToName(n.midi)))]).toEqual(blackKeys);
  });
});
