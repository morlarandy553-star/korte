import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./themes.css', import.meta.url), 'utf8');

function declarations(block) {
  return Object.fromEntries([...block.matchAll(/(--ui-[\w-]+):\s*([^;]+);/g)]
    .map(([, name, value]) => [name, value.trim()]));
}

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map((pair) => {
    const channel = Number.parseInt(pair, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const values = [luminance(a), luminance(b)];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

describe.each(['light', 'dark'])('Contraste de los tokens A8.3.1 en tema %s', (theme) => {
  const palette = css.split(`[data-theme='${theme}'] {`)[1].split('}')[0];
  const aliases = css.split("[data-theme='dark']) {")[1];
  const tokens = { ...declarations(palette), ...declarations(aliases) };

  function color(name) {
    const token = tokens[`--ui-${name}`];
    const alias = /^var\(--ui-([\w-]+)\)$/.exec(token);
    if (alias) return color(alias[1]);
    expect(token).toMatch(/^#[\dA-F]{6}$/i);
    return token;
  }

  it('mantiene 4.5:1 para texto de cuerpo, botones y estados', () => {
    const pairs = [
      ['text', 'canvas'], ['text', 'surface'], ['text', 'raised'], ['muted', 'canvas'], ['muted', 'surface'],
      ['text', 'hover'], ['text', 'pressed'], ['danger', 'canvas'], ['danger', 'surface'],
      ['on-brand', 'brand'], ['on-brand', 'brand-hover'], ['on-brand', 'brand-pressed'],
      ['on-danger', 'danger'], ['on-danger', 'danger-hover'], ['on-danger', 'danger-pressed'],
      ...['confirmed', 'completed', 'cancelled', 'unavailable', 'payment-pending', 'payment-verified', 'request-pending']
        .map((status) => [`status-${status}`, `status-${status}-bg`]),
    ];
    for (const [foreground, background] of pairs) {
      expect(contrast(color(foreground), color(background)), `${foreground} sobre ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('mantiene contraste AA en la próxima cita, sus estados y las acciones de Inicio', () => {
    for (const background of ['inicio-card', 'inicio-card-hover']) {
      for (const text of ['inicio-title', 'inicio-secondary', 'inicio-price']) {
        expect(contrast(color(text), color(background)), `${text} sobre ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const text of ['brand', 'muted', 'text']) {
      expect(contrast(color(text), color('brand-soft'))).toBeGreaterThanOrEqual(4.5);
    }
    for (const text of ['brand', 'brand-hover', 'warning', 'success']) {
      expect(contrast(color(text), color('canvas'))).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(color('focus'), color('brand-soft'))).toBeGreaterThanOrEqual(3);
  });

  it('mantiene 3:1 para el foco y los bordes de controles sobre las superficies', () => {
    for (const indicator of ['focus', 'control-border']) {
      for (const surface of ['canvas', 'surface', 'raised']) {
        expect(contrast(color(indicator), color(surface)), `${indicator} sobre ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
