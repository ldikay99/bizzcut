import { describe, expect, it } from 'vitest';
import { avatarColour, initials, parseComments, parsePastedComments, readComments, serializeComments } from '../src/model/comments';

describe('comments param', () => {
  it('reads the JSON the editor writes, with aliases, and drops empty items when drawing', () => {
    const v = JSON.stringify([
      { name: 'Ana Ruiz', handle: '@ana', text: 'how did you edit this?', avatar: 'C:/a.png' },
      { image: 'C:/shot.png' },
      { name: 'only a name' },
      'just text',
      { Author: 'Luis', Comment: 'wow' },
    ]);
    expect(readComments(v)).toHaveLength(5);
    const it = parseComments(v);
    expect(it).toHaveLength(4);
    expect(it[0]).toEqual({ name: 'Ana Ruiz', handle: '@ana', avatar: 'C:/a.png', text: 'how did you edit this?', image: '' });
    expect(it[1].image).toBe('C:/shot.png');
    expect(it[2].text).toBe('just text');
    expect([it[3].name, it[3].text]).toEqual(['Luis', 'wow']);
  });

  it('reads plain lines like the engine', () => {
    const it = parseComments('Ana::love it|plain one\nLuis::where?::@3.5');
    expect(it.map((x) => [x.name, x.text, x.avatar])).toEqual([
      ['Ana', 'love it', ''],
      ['', 'plain one', ''],
      ['Luis', 'where?', '@3.5'],
    ]);
    expect(parseComments('')).toEqual([]);
    expect(parseComments('[not json')[0].text).toBe('[not json');
  });

  it('serialises only the fields that are set, and round-trips', () => {
    const items = readComments('Ana::hi');
    const s = serializeComments([...items, { name: '', handle: '@b', avatar: '', text: 'yo', image: '' }])!;
    expect(JSON.parse(s)).toEqual([{ name: 'Ana', text: 'hi' }, { handle: '@b', text: 'yo' }]);
    expect(readComments(s)).toEqual(readComments(s).map((x) => ({ ...x })));
    expect(serializeComments([])).toBeNull();
    // "|" and "::" inside a comment survive (JSON, not lines)
    const tricky = serializeComments([{ name: 'A', handle: '', avatar: '', text: 'a | b :: c', image: '' }]);
    expect(parseComments(tricky)[0].text).toBe('a | b :: c');
  });

  it('splits pasted comments into items', () => {
    const got = parsePastedComments('Ana: how did you edit this??\n\n@luis where can I get it\nso clean\nMarta Gomez\nnecesito el tutorial\n@pepe\nfirst!\nhttps://example.com/x');
    expect(got.map((x) => [x.name, x.handle, x.text])).toEqual([
      ['Ana', '', 'how did you edit this??'],
      ['', '@luis', 'where can I get it'],
      ['', '', 'so clean'],
      ['Marta Gomez', '', 'necesito el tutorial'],
      ['', '@pepe', 'first!'],
      ['', '', 'https://example.com/x'],
    ]);
    expect(parsePastedComments('Luis - send it please')[0]).toMatchObject({ name: 'Luis', text: 'send it please' });
    expect(parsePastedComments('')).toEqual([]);
  });

  it('initials and avatar colours match the engine', () => {
    expect(initials('Ana Ruiz Diaz')).toBe('AR');
    expect(initials('@juan')).toBe('J');
    expect(initials('')).toBe('?');
    // fx.avatar_colour: sum of code points of the name, mod 8 -> 'Ana' = 65 + 110 + 97 = 272 -> 0
    expect(avatarColour({ name: 'Ana', handle: '' })).toEqual([233, 90, 140]);
    expect(avatarColour({ name: '', handle: '@b' })).toEqual(avatarColour({ name: '@b', handle: '' }));
  });
});
