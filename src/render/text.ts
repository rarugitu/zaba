/** The generated pixel font (B.6) as a Phaser bitmap font with proportional spacing. */
import Phaser from 'phaser';

export const FONT_KEY = 'zaba-font';

interface FontJson { cellW: number; cellH: number; lineHeight?: number; perRow: number; chars: string; advance: number[] }

export function registerFont(scene: Phaser.Scene) {
  const json = scene.cache.json.get('font.json') as FontJson;
  const entry = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: 'font', width: json.cellW, height: json.cellH, chars: json.chars, charsPerRow: json.perRow,
    offset: { x: 0, y: 0 }, spacing: { x: 0, y: 0 }, lineSpacing: (json.lineHeight ?? json.cellH + 1) - json.cellH,
  } as unknown as Phaser.Types.GameObjects.BitmapText.RetroFontConfig) as unknown as { data: Phaser.Types.GameObjects.BitmapText.BitmapFontData; texture: string; frame: null };
  [...json.chars].forEach((ch, i) => {
    const c = entry.data.chars[ch.charCodeAt(0)];
    if (c) (c as unknown as { xAdvance: number }).xAdvance = json.advance[i] ?? json.cellW;
  });
  scene.cache.bitmapFont.add(FONT_KEY, entry);
}

/** Pixel width of a string. */
export function textWidth(scene: Phaser.Scene, s: string): number {
  const json = scene.cache.json.get('font.json') as FontJson;
  let w = 0;
  for (const ch of s) { const i = json.chars.indexOf(ch); w += i >= 0 ? json.advance[i] : json.cellW; }
  return w;
}

/** Wrap text to a pixel width; keeps blank lines. */
export function wrap(scene: Phaser.Scene, s: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of s.split('\n')) {
    if (para.trim() === '') { out.push(''); continue; }
    let line = '';
    for (const word of para.split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (textWidth(scene, test) > maxW && line) { out.push(line); line = word; }
      else line = test;
    }
    out.push(line);
  }
  return out;
}

export function addText(scene: Phaser.Scene, x: number, y: number, s: string, color = 0xfbf7ef, shadow = true): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  if (shadow) c.add(scene.add.bitmapText(1, 1, FONT_KEY, s).setTint(0x1f2433));
  c.add(scene.add.bitmapText(0, 0, FONT_KEY, s).setTint(color));
  return c;
}
